import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSession } from './create-session';

const apiUrl = 'https://app.invalid/api';
const verified = { version: 1, verified: true } as const;
const options = {
  apiUrl,
  threadId: 'thread',
  assistantId: 'chat',
  autoLoad: false,
};
afterEach(() => vi.unstubAllGlobals());

describe('native Answer UI handoff', () => {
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
    const fetcher = vi.fn(async (_url: unknown, _init: RequestInit) => {
      const reply = { id: 'answer', type: 'ai', content: 'example' };
      return new Response(
        'event: values\ndata: ' +
          JSON.stringify({ messages: [reply] }) +
          '\n\n',
        { headers: { 'content-type': 'text/event-stream' } }
      );
    });
    vi.stubGlobal('fetch', fetcher);
    const session = createSession({ ...options, answerUiControls: verified });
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
    await session.dispose();
  });
});
