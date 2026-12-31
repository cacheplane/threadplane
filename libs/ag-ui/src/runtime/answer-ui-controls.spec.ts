import { describe, expect, it, vi } from 'vitest';
import { createSession } from './create-session';
import { memoryStore } from './testing/memory-store';

const url = 'https://app.invalid/agent';
const answerUiControls = { version: 1, verified: true } as const;
const messages = [{ role: 'assistant' as const, id: 'a', content: 'example' }];
const capture = () => ({
  settings: [
    { message: 'a', block: 0, controls: [{ label: 'Count', value: 4321 }] },
  ],
});

describe('Answer UI receiver', () => {
  it('keeps reserved fields out of submitted, restored and saved state even without a receiver', async () => {
    const memory = memoryStore();
    const persistence = { namespace: 'app', store: memory.store };
    const threadId = 'reserved';
    const text = 'What is threadplane_answer_ui?';
    const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
      const { runId } = JSON.parse(String(init.body));
      const events = [
        { type: 'RUN_STARTED', threadId, runId },
        { type: 'STATE_DELTA', delta: [{ op: 'add', path: '/tp_ref', value: 'private marker' }] },
        { type: 'RUN_FINISHED', threadId, runId },
      ];
      return new Response(events.map(e => 'data: ' + JSON.stringify(e) + '\n\n').join(''), {
        headers: { 'content-type': 'text/event-stream' },
      });
    });
    const app = { document: { tp_ref: 'business data' } };
    const session = createSession({
      threadId, url, fetch: fetcher, persistence,
      state: { ...app, threadplane_answer_ui_ref: 'private marker' },
    });
    await session.ready;
    expect(await session.submit({
      message: text, state: { threadplane_answer_ui: 'private marker', answerUiSettings: 'private marker' },
    })).toBe('success');
    expect(session.getSnapshot().state).toEqual(app);
    const body = JSON.parse(String(fetcher.mock.calls[0][1].body));
    expect(body.messages[0].content).toBe(text);
    expect(body.state).toEqual(app);
    await session.dispose();
    const saved = memory.record('app', threadId);
    expect(saved?.state).toEqual(app);
    if (!saved) throw new Error('Expected a saved thread');
    memory.records.set(JSON.stringify(['app', threadId]), {
      ...saved, state: { ...app, threadplaneAnswerUi: 'private marker' },
    });
    const restored = createSession({ threadId, url, fetch: fetcher, persistence });
    await restored.ready;
    expect(restored.getSnapshot().state).toEqual(app);
    expect(await restored.submit('again')).toBe('success');
    expect(JSON.parse(String(fetcher.mock.calls[1][1].body)).state).toEqual(app);
    await restored.dispose();
  });
  for (const tools of [false, true]) {
    it('omits settings revoked at dispatch with client tools = ' + tools, async () => {
      let enabled = true;
      const fetcher = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 422 }));
      const options = {
        url, messages, fetch: fetcher,
        answerUiControls: { ...answerUiControls, enabled: () => enabled },
        telemetry: ({ event }: { event: string }) => {
          if (event === 'tplane:runtime_request_created') enabled = false;
        },
      };
      const session = tools ? createSession(options, {}) : createSession(options);
      const read = vi.fn(capture);
      session.answerUiControls?.register({ capture: read });
      expect(await session.submit('use')).toBe('error');
      expect(read).toHaveBeenCalledOnce();
      expect(String(fetcher.mock.calls[0][1].body)).not.toContain('threadplane_answer_ui');
      await session.dispose();
    });
    it.each(['response', 'rejection', 'event'])(
      'protects reflected control values on %s with client tools = ' + tools,
      async kind => {
        const marker = 'chosen-option-643514';
        const telemetry = vi.fn();
        const raw = vi.fn();
        const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
          if (kind === 'rejection')
            throw Object.assign(new Error('failure'), { request: init.body });
          if (kind === 'event') {
            const event = { type: 'RUN_ERROR', message: String(init.body) };
            return new Response('data: ' + JSON.stringify(event) + '\n\n', {
              headers: { 'content-type': 'text/event-stream' },
            });
          }
          return new Response(String(init.body), {
            status: 422, headers: { 'content-type': 'application/json' },
          });
        });
        const options = { url, messages, telemetry, fetch: fetcher, answerUiControls };
        const owner = tools ? createSession(options, {}) : createSession(options);
        owner.answerUiControls?.register({ capture: () => ({
          settings: [{ message: 'a', block: 0, controls: [{ label: 'choice', value: marker }] }],
        }) });
        owner.onRawEvent?.(raw);
        expect(await owner.submit('use')).toBe('error');
        expect(String(fetcher.mock.calls[0][1].body)).toContain(marker);
        expect(JSON.stringify([owner.getSnapshot(), telemetry.mock.calls, raw.mock.calls])).not.toContain(marker);
        await owner.dispose();
      }
    );
  }
  it('preserves HTTP diagnostics on a plain connection', async () => {
    const session = createSession({
      url, fetch: async () => new Response('useful diagnostic', { status: 422 }),
    });
    expect(await session.submit('go')).toBe('error');
    expect(session.getSnapshot().errorDiagnostic?.message).toContain('useful diagnostic');
    await session.dispose();
  });
  it('keeps ordinary connections render-only', async () => {
    const owner = createSession({ url });
    expect(owner.answerUiControls).toBeUndefined();
    await owner.dispose();
  });
  for (const tools of [false, true]) {
    it(
      'uses only the initial forwarded properties, with client tools = ' +
        tools,
      async () => {
        const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
          const { threadId, runId } = JSON.parse(String(init.body));
          const sse = ['RUN_STARTED', 'RUN_FINISHED']
            .map(
              (type) =>
                'data: ' + JSON.stringify({ type, threadId, runId }) + '\n\n'
            )
            .join('');
          return new Response(sse, {
            headers: { 'content-type': 'text/event-stream' },
          });
        });
        let enabled = true;
        const options = {
          url,
          answerUiControls: { ...answerUiControls, enabled: () => enabled },
          messages,
          fetch: fetcher,
          state: { other: 1 },
        };
        const owner = tools
          ? createSession(options, {})
          : createSession(options);
        if (!owner.answerUiControls)
          throw new Error('Expected verified control support');
        const read = vi.fn(capture);
        const off = owner.answerUiControls.register({ capture: read });
        expect(await owner.submit('use')).toBe('success');
        const init = fetcher.mock.calls[0][1];
        expect(init.redirect).toBe('error');
        const body = JSON.parse(String(init.body));
        expect(
          body.forwardedProps.threadplane_answer_ui.settings[0].controls[0]
            .value
        ).toBe(4321);
        expect(body.state).toEqual({ other: 1 });
        expect(body.context).toEqual([]);
        expect(JSON.stringify(owner.getSnapshot())).not.toContain(
          'threadplane_answer_ui'
        );
        // A cached view can stay mounted after the receiver is rolled back.
        enabled = false;
        expect(await owner.submit('after rollback')).toBe('success');
        expect(read).toHaveBeenCalledOnce();
        const plain = JSON.parse(String(fetcher.mock.calls[1][1].body));
        expect(plain.messages.at(-1).content).toBe('after rollback');
        expect(plain.forwardedProps).toEqual({});
        expect(JSON.stringify(plain)).not.toContain('"value":4321');
        off();
        enabled = true;
        await owner.submit('again');
        expect(
          JSON.parse(String(fetcher.mock.calls[2][1].body)).forwardedProps
        ).toEqual({});
        await owner.dispose();
      }
    );
  }
});
