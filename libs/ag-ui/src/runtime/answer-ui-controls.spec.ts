import { describe, expect, it, vi } from 'vitest';
import { createSession } from './create-session';

const url = 'https://app.invalid/agent';
const answerUiControls = { version: 1, verified: true } as const;
const messages = [{ role: 'assistant' as const, id: 'a', content: 'example' }];
const capture = () => ({
  settings: [
    { message: 'a', block: 0, controls: [{ label: 'Count', value: 4321 }] },
  ],
});

describe('Answer UI receiver', () => {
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
        const options = {
          url,
          answerUiControls,
          messages,
          fetch: fetcher,
          state: { other: 1 },
        };
        const owner = tools
          ? createSession(options, {})
          : createSession(options);
        if (!owner.answerUiControls)
          throw new Error('Expected verified control support');
        const off = owner.answerUiControls.register({ capture });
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
        off();
        await owner.submit('again');
        expect(
          JSON.parse(String(fetcher.mock.calls[1][1].body)).forwardedProps
        ).toEqual({});
        await owner.dispose();
      }
    );
  }
});
