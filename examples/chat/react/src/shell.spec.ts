import {
  completeDelivery,
  streamingDelivery,
  type Message,
} from '@threadplane/core';
import { describe, expect, it, vi } from 'vitest';
import { createShell, type DemoSession } from './shell';

const FENCE =
  'Try it:\n\n```answer-ui-v1\nfunction Answer() { return <stack><text>hi</text></stack> }\n```\n';
const assistant = (id: string, streaming = false): Message => ({
  id,
  role: 'assistant',
  content: FENCE,
  delivery: streaming
    ? streamingDelivery('run')
    : completeDelivery(id, 'success'),
});
const said = (id: string): Message => ({
  id,
  role: 'user',
  content: id,
  delivery: completeDelivery(id, 'success'),
});

/** The members the shell touches, with a run the test finishes by hand. */
function fakeSession(threadId: string | null, branching = true) {
  let messages: readonly Message[] = [];
  let finish: (outcome: 'success') => void = () => undefined;
  const run = () =>
    new Promise<'success'>((resolve) => {
      finish = resolve;
    });
  const submit =
    vi.fn<(input: unknown, options?: unknown) => Promise<'success'>>(run);
  const regenerate =
    vi.fn<(messageId: string, options?: unknown) => Promise<'success'>>(run);
  const edit =
    vi.fn<
      (
        messageId: string,
        content: string,
        options?: unknown
      ) => Promise<'success'>
    >(run);
  const dispose = vi.fn(async () => undefined);
  const session = {
    get threadId() {
      return threadId ?? undefined;
    },
    getSnapshot: () => ({ messages }),
    subscribe: () => () => undefined,
    submit,
    // A session has these two exactly when its transport can branch.
    ...(branching ? { regenerate, edit } : {}),
    dispose,
  } as unknown as DemoSession;
  return {
    session,
    submit,
    regenerate,
    edit,
    dispose,
    show(next: readonly Message[]) {
      messages = next;
    },
    async finish() {
      finish('success');
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

function harness(
  mode: 'a2ui' | 'json-render' | 'answer-ui' = 'a2ui',
  branching = true
) {
  const opened: ReturnType<typeof fakeSession>[] = [];
  const contexts: { threadId: string | null; onThreadId(id: string): void }[] =
    [];
  const onThreadChange = vi.fn();
  const onModeChange = vi.fn();
  const shell = createShell({
    open(context) {
      contexts.push(context);
      const fake = fakeSession(context.threadId, branching);
      opened.push(fake);
      return fake.session;
    },
    threadId: 'thread-1',
    mode,
    onThreadChange,
    onModeChange,
  });
  return { shell, opened, contexts, onThreadChange, onModeChange };
}

describe('the React chat shell', () => {
  it('opens the conversation it was started on, once, and makes no run', () => {
    const { shell, opened, contexts } = harness();
    expect(contexts.map((context) => context.threadId)).toEqual(['thread-1']);
    expect(shell.getSnapshot().session.threadId).toBe('thread-1');
    expect(opened[0].submit).not.toHaveBeenCalled();
  });

  it.each(['a2ui', 'json-render', 'answer-ui'] as const)(
    'sends the %s preference as gen_ui_mode in the run input state',
    (mode) => {
      const { shell, opened } = harness(mode);
      void shell.getSnapshot().session.submit('Show me something');
      expect(opened[0].submit.mock.calls[0][0]).toEqual({
        message: 'Show me something',
        state: { gen_ui_mode: mode, answer_ui_settings: [] },
      });
    }
  );

  it('sends the preference chosen at submit time, and keeps the session when it changes', () => {
    const { shell, opened, onModeChange } = harness();
    const before = shell.getSnapshot();
    const notify = vi.fn();
    shell.subscribe(notify);
    shell.setMode('answer-ui');
    expect(notify).toHaveBeenCalledTimes(1);
    expect(onModeChange).toHaveBeenCalledWith('answer-ui');
    expect(shell.getSnapshot().mode).toBe('answer-ui');
    expect(shell.getSnapshot().session).toBe(before.session);
    void before.session.submit({
      message: 'Again',
      state: { gen_ui_mode: 'x' },
    });
    expect(opened[0].submit.mock.calls[0][0]).toEqual({
      message: 'Again',
      state: { gen_ui_mode: 'answer-ui', answer_ui_settings: [] },
    });
  });

  it('sends where the person left the controls with every kind of turn', () => {
    const { shell, opened } = harness('answer-ui');
    const { session } = shell.getSnapshot();
    opened[0].show([said('u1'), assistant('a1')]);
    const used = { message: 'a1', block: 0, controls: [], shows: ['$42'] };
    const forget = shell.settings.track(() => used);
    expect(opened[0].submit).not.toHaveBeenCalled();
    const sent = {
      gen_ui_mode: 'answer-ui',
      answer_ui_settings: [used],
    };
    void session.submit('With what I set there');
    expect(opened[0].submit.mock.calls[0][0]).toEqual({
      message: 'With what I set there',
      state: sent,
    });
    opened[0].show([said('u1'), assistant('a1'), said('u2'), assistant('a2')]);
    void session.regenerate?.('a2');
    expect(opened[0].regenerate).toHaveBeenCalledWith('a2', { metadata: sent });
    void session.edit?.('u2', 'Again');
    expect(opened[0].edit).toHaveBeenCalledWith('u2', 'Again', {
      metadata: sent,
    });
    forget();
    void session.submit('Next');
    expect(opened[0].submit.mock.calls[1][0]).toEqual({
      message: 'Next',
      state: { gen_ui_mode: 'answer-ui', answer_ui_settings: [] },
    });
  });

  it('uses the live reply before the prompt on submit, regenerate and edit', () => {
    const { shell, opened } = harness('answer-ui');
    const { session } = shell.getSnapshot();
    const before = { message: 'a1', controls: ['number'], changed: true } as const;
    const latest = { message: 'a2', controls: ['text'], changed: false } as const;
    opened[0].show([said('u1'), assistant('a1'), said('u2'), assistant('a2')]);
    shell.settings.track(
      () => undefined,
      (id) => (id === before.message ? before : undefined)
    );
    const release = shell.settings.track(
      () => undefined,
      (id) => (id === latest.message ? latest : undefined)
    );

    void session.submit('What is in the box?');
    expect(opened[0].submit.mock.calls[0][0]).toMatchObject({
      state: { answer_ui_rendered: latest, answer_ui_settings: [] },
    });
    void session.regenerate?.('a2');
    void session.edit?.('u2', 'Again');
    const rerun = { metadata: { answer_ui_rendered: before } };
    expect(opened[0].regenerate.mock.calls[0][1]).toMatchObject(rerun);
    expect(opened[0].edit.mock.calls[0][2]).toMatchObject(rerun);

    release();
    void session.submit({
      message: 'Next',
      state: { answer_ui_rendered: latest },
    });
    expect(opened[0].submit.mock.calls[1][0]).toMatchObject({
      state: { answer_ui_rendered: undefined },
    });
  });

  it('clears prior rendered hints when switching formats', () => {
    const { shell, opened } = harness('answer-ui');
    const { session } = shell.getSnapshot();
    const live = { message: 'a1', controls: ['drag'], changed: true } as const;
    opened[0].show([said('u1'), assistant('a1')]);
    shell.settings.track(() => undefined, () => live);
    shell.setMode('json-render');
    void session.submit('Next');
    expect(opened[0].submit.mock.calls[0][0]).toEqual({
      message: 'Next',
      state: { gen_ui_mode: 'json-render', answer_ui_settings: [] },
    });
    opened[0].show([said('u1'), assistant('a1'), said('u2'), assistant('a2')]);
    void session.regenerate?.('a2', { metadata: { answer_ui_rendered: live } });
    expect(opened[0].regenerate.mock.calls[0][1]).toMatchObject({
      metadata: { gen_ui_mode: 'json-render', answer_ui_rendered: undefined },
    });
  });

  it('counts what was said after a control moved, for every kind of turn', () => {
    const { shell, opened } = harness('answer-ui');
    const { session } = shell.getSnapshot();
    const counts: (number | undefined)[] = [];
    void session.submit('One');
    opened[0].show([said('u1'), assistant('a1')]);
    // Moved after the first message.
    const moved = shell.settings.sent();
    shell.settings.track((since) => {
      counts.push(since?.(moved));
      return undefined;
    });
    void session.submit('Two');
    opened[0].show([said('u1'), assistant('a1'), said('u2'), assistant('a2')]);
    void session.regenerate?.('a2');
    void session.edit?.('u2', 'Two again');
    void session.submit('Three');
    void session.edit?.('u1', 'One again');
    // The second message is the first since, also when it is sent again.
    expect(counts).toEqual([0, 0, 0, 1, 0]);
  });

  it('passes a run without a message through untouched', () => {
    const { shell, opened } = harness('answer-ui');
    void shell.getSnapshot().session.submit(null);
    expect(opened[0].submit).toHaveBeenCalledWith(null, undefined);
    expect(shell.accepts(assistant('a1', true))).toBe(false);
  });

  it('sends an A2UI action as one user turn carrying the preference', () => {
    const { shell, opened } = harness('json-render');
    const action = { version: '1.0', action: { name: 'preview_alert' } };
    shell.sendAction(action);
    expect(opened[0].submit).toHaveBeenCalledTimes(1);
    expect(opened[0].submit.mock.calls[0][0]).toEqual({
      message: JSON.stringify(action),
      state: { gen_ui_mode: 'json-render', answer_ui_settings: [] },
    });
  });

  it('authorizes only the answer of a turn it sent in Answer UI mode', async () => {
    const { shell, opened } = harness('a2ui');
    const { session } = shell.getSnapshot();
    opened[0].show([assistant('old')]);

    void session.submit('In A2UI mode');
    expect(shell.accepts(assistant('a1', true))).toBe(false);
    await opened[0].finish();

    shell.setMode('answer-ui');
    opened[0].show([assistant('old'), assistant('a1')]);
    void session.submit('In Answer UI mode');
    expect(shell.accepts(assistant('old', true))).toBe(false);
    expect(shell.accepts(assistant('a1', true))).toBe(false);
    expect(shell.accepts(assistant('a2', true))).toBe(true);
    await opened[0].finish();

    // The turn is over: its answer stays authorized, nothing new is.
    expect(shell.accepts(assistant('a2'))).toBe(true);
    expect(shell.accepts(assistant('a3', true))).toBe(false);
  });

  // Regenerate and edit restart the turn from the checkpoint saved before
  // its prompt and resend only text. That checkpoint holds an earlier turn's
  // mode, or none, so the preference travels as the run's metadata.
  it.each(['a2ui', 'json-render', 'answer-ui'] as const)(
    'regenerates an answer in the %s preference, sent as run metadata',
    (mode) => {
      const { shell, opened } = harness(mode);
      void shell.getSnapshot().session.regenerate?.('a1');
      expect(opened[0].regenerate).toHaveBeenCalledTimes(1);
      expect(opened[0].regenerate).toHaveBeenCalledWith('a1', {
        metadata: { gen_ui_mode: mode, answer_ui_settings: [] },
      });
      expect(opened[0].submit).not.toHaveBeenCalled();
    }
  );

  it("sends an edited prompt in the preference chosen at that time, keeping the caller's run options", () => {
    const { shell, opened } = harness('a2ui');
    const { session } = shell.getSnapshot();
    shell.setMode('answer-ui');
    const signal = new AbortController().signal;
    const config = { tags: ['demo'], configurable: { tenant: 't1' } };
    void session.edit?.('u1', 'Simulate a delay', {
      signal,
      config,
      metadata: { source: 'edit', gen_ui_mode: 'x' },
    });
    expect(opened[0].edit).toHaveBeenCalledWith('u1', 'Simulate a delay', {
      signal,
      config,
      metadata: {
        source: 'edit',
        gen_ui_mode: 'answer-ui',
        answer_ui_settings: [],
      },
    });
  });

  it('authorizes the answer of a turn it regenerated or edited in Answer UI mode', async () => {
    const { shell, opened } = harness('answer-ui');
    const { session } = shell.getSnapshot();
    opened[0].show([assistant('old')]);

    void session.regenerate?.('old');
    // The answer being replaced was not produced by this turn.
    expect(shell.accepts(assistant('old', true))).toBe(false);
    expect(shell.accepts(assistant('again', true))).toBe(true);
    await opened[0].finish();
    expect(shell.accepts(assistant('again'))).toBe(true);
    expect(shell.accepts(assistant('later', true))).toBe(false);

    opened[0].show([assistant('again')]);
    void session.edit?.('u1', 'Another delay');
    expect(shell.accepts(assistant('edited', true))).toBe(true);
    await opened[0].finish();
    expect(shell.accepts(assistant('later', true))).toBe(false);
  });

  it('does not authorize the answer of a turn it regenerated in another mode', async () => {
    const { shell, opened } = harness('a2ui');
    void shell.getSnapshot().session.regenerate?.('old');
    expect(shell.accepts(assistant('again', true))).toBe(false);
    await opened[0].finish();
    expect(shell.accepts(assistant('again'))).toBe(false);
  });

  it('ends the turn when a regenerate is refused', async () => {
    const { shell, opened } = harness('answer-ui');
    opened[0].regenerate.mockRejectedValueOnce(new Error('running'));
    await expect(
      shell.getSnapshot().session.regenerate?.('old')
    ).rejects.toThrow('running');
    expect(shell.accepts(assistant('stray', true))).toBe(false);
  });

  it('offers regenerate and edit only when the session has them', () => {
    const { shell } = harness('answer-ui', false);
    const { session } = shell.getSnapshot();
    expect(session.regenerate).toBeUndefined();
    expect(session.edit).toBeUndefined();
    expect('regenerate' in session).toBe(false);
    expect('edit' in session).toBe(false);
  });

  it('authorizes a reloaded answer by the graph mark alone, and never by its text', () => {
    const { shell } = harness('answer-ui');
    expect(shell.accepts(assistant('restored'))).toBe(false);
    expect(
      shell.accepts({
        ...assistant('restored'),
        extra: {
          additional_kwargs: { generative_ui_format: 'answer-ui' },
        },
      })
    ).toBe(true);
  });

  it('starts an empty conversation, disposes the old one and forgets its turns', async () => {
    const { shell, opened, contexts, onThreadChange } =
      harness('answer-ui');
    const first = shell.getSnapshot().session;
    void first.submit('Simulate');
    expect(shell.accepts(assistant('a1', true))).toBe(true);

    shell.newConversation();
    await Promise.resolve();
    await Promise.resolve();
    expect(contexts.map((context) => context.threadId)).toEqual([
      'thread-1',
      null,
    ]);
    expect(opened[0].dispose).toHaveBeenCalledTimes(1);
    expect(shell.getSnapshot().session).not.toBe(first);
    expect(onThreadChange).toHaveBeenLastCalledWith(null);
    expect(shell.accepts(assistant('a1'))).toBe(false);

    // The first conversation's late thread id is not the current one's.
    contexts[0].onThreadId('late');
    expect(onThreadChange).toHaveBeenLastCalledWith(null);
    contexts[1].onThreadId('thread-2');
    expect(onThreadChange).toHaveBeenLastCalledWith('thread-2');
  });

  it('keeps one authorization function for its whole life', () => {
    const { shell } = harness();
    const accepts = shell.accepts;
    shell.setMode('answer-ui');
    shell.newConversation();
    expect(shell.accepts).toBe(accepts);
  });
});
