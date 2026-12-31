import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSession } from './create-session';
import { bindAnswerUiControls, FetchStreamTransport } from './fetch-stream.transport';

const apiUrl = 'https://app.invalid/api';
type Fetcher = (url: unknown, init: RequestInit) => Promise<Response>;
const verified = { version: 1, verified: true } as const;
const options = {
  apiUrl,
  threadId: 'thread',
  assistantId: 'chat',
  autoLoad: false,
};
afterEach(() => vi.unstubAllGlobals());

describe('native Answer UI handoff', () => {
  it.each(['response', 'rejection', 'event'])(
    'redacts an echoed body only on the marked request, including %s failures',
    async (kind) => {
      const marker = 'chosen-option-6499';
      const fetcher = vi.fn(async (_url: unknown, init: RequestInit) => {
        const body = String(init.body);
        if (kind === 'rejection') throw new Error(body);
        if (kind === 'event')
          return new Response('event: error\ndata: ' + body + '\n\n', {
            headers: { 'content-type': 'text/event-stream' },
          });
        return new Response(body, { status: 422, headers: { 'content-type': 'application/json' } });
      });
      vi.stubGlobal('fetch', fetcher);
      const transport = new FetchStreamTransport(apiUrl, undefined, { maxRetries: 0 });
      const { signal } = new AbortController();
      bindAnswerUiControls(signal, { current: () => true, read: async () => ({
        version: 1,
        settings: [{
          message: 'reply', revision: '0'.repeat(64), block: 0,
          controls: [{ label: 'Choice', value: marker }],
        }],
      }) });
      const read = async () => {
        try {
          for await (const event of transport.stream('chat', 'thread', { note: 'ordinary' }, signal))
            return JSON.stringify(event);
        } catch (error) {
          return String(error) + JSON.stringify(error);
        }
        throw new Error('Expected a failure');
      };
      expect(await read()).not.toContain(marker);
      expect(String(fetcher.mock.calls[0][1].body)).toContain(marker);
      expect(await read()).toContain('ordinary');
      expect(String(fetcher.mock.calls[1][1].body)).not.toContain(marker);
    }
  );
  it('reserves ingress fields on plain sessions while preserving application data', async () => {
    const fetcher = vi.fn<Fetcher>(async () =>
      new Response('event: values\ndata: {"messages":[]}\n\n', {
        headers: { 'content-type': 'text/event-stream' },
      })
    );
    vi.stubGlobal('fetch', fetcher);
    const session = createSession(options);
    const app = { document: { tp_ref: 'business data' } };
    const supplied = {
      ...app,
      tpRef: 'reserved',
      threadplane_answer_ui: { settings: ['reserved'] },
      threadplaneAnswerUiRef: 'reserved',
      answer_ui_rendered: 'reserved',
    };
    await session.submit(
      { message: 'Explain threadplane_answer_ui', state: supplied },
      {
        config: { configurable: supplied },
        metadata: supplied,
        context: supplied,
        run: { command: { update: supplied } },
      }
    );
    const packet = JSON.parse(String(fetcher.mock.calls[0][1].body));
    expect(JSON.stringify(packet)).not.toContain('reserved');
    expect(packet.input.messages[0].content).toBe('Explain threadplane_answer_ui');
    expect(packet.input.document).toEqual(app.document);
    for (const record of [packet.config.configurable, packet.metadata, packet.context, packet.command.update])
      expect(record).toEqual(app);
    expect(supplied.tpRef).toBe('reserved');
    await session.dispose();
  });
  it('drops an admission when only the client-tool continuation uses HTTP', async () => {
    const take = vi.fn().mockReturnValue(null);
    const work = vi.fn(async () => ({ threadplane_answer_ui: 'tool output' }));
    const fetcher = vi.fn<Fetcher>(async () => {
      const message = { type: 'ai', id: 'answer', content: 'example' };
      return new Response(
        'event: values\ndata: ' + JSON.stringify({ messages: [message] }) + '\n\n',
        { headers: { 'content-type': 'text/event-stream' } }
      );
    });
    vi.stubGlobal('fetch', fetcher);
    const session = createSession({
      ...options, answerUiControls: verified, scriptedRuns: { take },
      tools: { work: { description: 'Work', handler: work } },
    });
    await session.submit('first');
    const capture = vi.fn(() => ({
      settings: [{ message: 'answer', block: 0, controls: [{ label: 'Count', value: 71234567 }] }],
    }));
    session.answerUiControls?.register({ capture });
    take.mockReturnValueOnce({ frames: [{
      event: 'values', data: { messages: [{
        type: 'ai', id: 'request', content: '',
        tool_calls: [{ name: 'work', id: 'call', args: {} }],
      }] },
    }] });
    await session.submit('use');
    expect(capture).toHaveBeenCalledOnce();
    expect(work).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledTimes(2);
    const continuation = JSON.parse(String(fetcher.mock.calls[1][1].body));
    expect(continuation.input.messages[0].content).toContain('tool output');
    expect(continuation).not.toHaveProperty('threadplane_answer_ui');
    await session.dispose();
  });
  it('requires a verified owned endpoint and no SDK retries', async () => {
    for (const extra of [
      {},
      { answerUiControls: verified, clientOptions: { maxRetries: 1 } },
    ]) {
      const session = createSession({ ...options, ...extra });
      expect(session.answerUiControls).toBeUndefined();
      await session.dispose();
    }
  });
  it('attaches once at fetch, outside graph input and config', async () => {
    const fetcher = vi.fn<Fetcher>(async () => {
      const reply = { id: 'answer', type: 'ai', content: 'example' };
      return new Response(
        'event: values\ndata: ' +
          JSON.stringify({ messages: [reply] }) +
          '\n\n',
        { headers: { 'content-type': 'text/event-stream' } }
      );
    });
    vi.stubGlobal('fetch', fetcher);
    let enabled = true;
    const session = createSession({
      ...options,
      answerUiControls: { ...verified, enabled: () => enabled },
    });
    await session.submit('first');
    const capture = vi.fn(() => ({
      settings: [
        {
          message: 'answer',
          block: 0,
          controls: [{ label: 'Count', value: 71234567 }],
        },
      ],
    }));
    if (!session.answerUiControls)
      throw new Error('Expected verified control support');
    session.answerUiControls.register({ capture });
    await session.submit('next', { config: { configurable: { app: 'test' } } });
    const init = fetcher.mock.calls[1][1];
    const { threadplane_answer_ui: ui, ...packet } = JSON.parse(
      String(init.body)
    );
    expect(capture).toHaveBeenCalledOnce();
    expect(ui.settings[0].controls[0].value).toBe(71234567);
    expect(init.redirect).toBe('error');
    expect(packet.config.configurable.app).toBe('test');
    expect(JSON.stringify(packet)).not.toContain('71234567');
    expect(JSON.stringify(session.getSnapshot())).not.toContain('71234567');
    // No remount. Removing receiver support must leave ordinary sends intact.
    enabled = false;
    expect(await session.submit('after rollback')).toBe('success');
    const plain = JSON.parse(String(fetcher.mock.calls[2][1].body));
    expect(plain.input.messages[0].content).toBe('after rollback');
    expect(plain).not.toHaveProperty('threadplane_answer_ui');
    expect(JSON.stringify(plain)).not.toContain('71234567');
    expect(capture).toHaveBeenCalledOnce();
    await session.dispose();
  });
});
