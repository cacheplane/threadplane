import type { ThreadState } from '@langchain/langgraph-sdk';
import { describe, expect, it, vi } from 'vitest';
import { createSession } from './create-session';
import { checkpointEvent, fixture, saved } from './testing/checkpoint-fixture';
import { deferred } from './testing/deferred';
import type {
  AgentTransport,
  LangGraphHistoryOptions,
} from './transport.types';

const human = (id: string, content: string) => ({ id, type: 'human', content });
const ai = (id: string, content: string) => ({ id, type: 'ai', content });
const turn1 = [human('u1', 'First question'), ai('a1', 'First answer')];
const turn2 = [
  ...turn1,
  human('u2', 'Second question'),
  ai('a2', 'Second answer'),
];

/** A checkpoint paused on a decision the user has not answered. */
const paused = (id: string, messages: unknown[]) =>
  saved(id, messages, {
    next: ['ask'],
    tasks: [
      {
        id: `task-${id}`,
        name: 'ask',
        path: ['__pregel_pull', 'ask'],
        error: null,
        interrupts: [{ id: `interrupt-${id}`, value: 'Continue?' }],
        checkpoint: null,
        state: null,
        result: null,
      },
    ],
  });

/** A newest-first history that honors `limit` and `before`, as a server does;
 * without a limit it returns the server's default page of ten. */
function pages(history: ThreadState[]) {
  return vi.fn(
    async (
      _thread: string,
      _signal: AbortSignal,
      options?: LangGraphHistoryOptions
    ) => {
      const before = options?.before?.checkpoint_id;
      const start = before
        ? history.findIndex((s) => s.checkpoint.checkpoint_id === before) + 1
        : 0;
      return history.slice(start, start + (options?.limit ?? 10));
    }
  );
}

/** A thread with two finished turns and a checkpoint saved at every step, newest first. */
function thread(
  history = [
    saved('t2-done', turn2),
    saved('t2-input', turn2.slice(0, 3)),
    saved('t1-done', turn1),
    saved('t1-input', turn1.slice(0, 1)),
    saved('start', []),
  ],
  threadId: string | undefined = 'thread',
  read: NonNullable<AgentTransport['getHistory']> = pages(history)
) {
  const f = fixture();
  f.states.clear();
  for (const state of history)
    f.states.set(String(state.checkpoint.checkpoint_id), state);
  const getHistory = vi.fn(read);
  f.transport.getHistory = getHistory;
  const forks: { from: string; input: unknown }[] = [];
  f.transport.stream = vi.fn(async function* (_a, _t, input, _s, options) {
    const from = String(
      (options as { checkpoint?: { checkpoint_id?: string } } | undefined)
        ?.checkpoint?.checkpoint_id
    );
    forks.push({ from, input });
    const id = `edited-${forks.length}`;
    options?.onRunCreated?.({ run_id: `run-${id}`, thread_id: 'thread' });
    const base = (f.states.get(from)?.values as { messages: unknown[] })
      .messages;
    const result = saved(id, [
      ...base,
      ...(input as { messages: unknown[] }).messages,
      ai(`answer-${id}`, `Answer ${forks.length}`),
    ]);
    f.states.set(id, result);
    yield checkpointEvent(result);
  });
  const session = createSession({
    assistantId: 'agent',
    ...(threadId === undefined ? {} : { threadId }),
    transport: f.transport,
  });
  return { ...f, history, getHistory, forks, session };
}
const contents = (session: ReturnType<typeof thread>['session']) =>
  session.getSnapshot().messages.map((message) => message.content);
/** Checkpoints that each hold the first turn, as a long run of steps saves them. */
const steps = (count: number) =>
  Array.from({ length: count }, (_, index) => saved(`step-${index}`, turn1));

describe('edit', () => {
  it('forks from the newest checkpoint without the prompt and sends the new text', async () => {
    const t = thread();
    await t.session.load?.();
    expect(await t.session.edit?.('u2', 'changed')).toBe('success');
    expect(t.forks).toHaveLength(1);
    expect(t.forks[0].from).toBe('t1-done');
    expect(
      (t.forks[0].input as { messages: { type: string; content: string }[] })
        .messages
    ).toMatchObject([{ type: 'human', content: 'changed' }]);
    expect(contents(t.session)).toEqual([
      'First question',
      'First answer',
      'changed',
      'Answer 1',
    ]);
    expect(t.session.getSnapshot().status).toBe('idle');
  });

  it('edits the first prompt and drops what followed it', async () => {
    const t = thread();
    await t.session.load?.();
    expect(await t.session.edit?.('u1', 'Another first question')).toBe(
      'success'
    );
    expect(t.forks[0].from).toBe('start');
    expect(contents(t.session)).toEqual(['Another first question', 'Answer 1']);
  });

  it('sends the run settings it is given with the edited run', async () => {
    const t = thread();
    await t.session.load?.();
    expect(
      await t.session.edit?.('u2', 'changed', {
        config: { configurable: { model: 'small' } },
        metadata: { reason: 'edit' },
        run: { checkpointId: 't2-done' },
      })
    ).toBe('success');
    const sent = vi.mocked(t.transport.stream).mock.calls.at(-1)?.[4];
    expect(sent).toMatchObject({
      config: { configurable: { model: 'small' } },
      metadata: { reason: 'edit' },
      checkpoint: { checkpoint_id: 't1-done' },
    });
  });

  describe('rejects without starting a run', () => {
    const rejects = async (
      t: ReturnType<typeof thread>,
      pending: Promise<unknown> | undefined,
      message: RegExp
    ) => {
      await expect(pending).rejects.toThrow(message);
      expect(t.forks).toHaveLength(0);
      expect(t.transport.stream).not.toHaveBeenCalled();
    };

    it('for the id of an assistant message', async () => {
      const t = thread();
      await t.session.load?.();
      await rejects(t, t.session.edit?.('a2', 'changed'), /user message/);
    });

    it('for an id the transcript does not hold', async () => {
      const t = thread();
      await t.session.load?.();
      await rejects(t, t.session.edit?.('missing', 'changed'), /user message/);
    });

    it('for text that is empty after trimming', async () => {
      const t = thread();
      await t.session.load?.();
      const reads = t.getHistory.mock.calls.length;
      await rejects(t, t.session.edit?.('u2', '  '), /empty/);
      expect(t.getHistory.mock.calls).toHaveLength(reads);
    });

    it('after the session is disposed', async () => {
      const t = thread();
      await t.session.load?.();
      await t.session.dispose();
      await rejects(t, t.session.edit?.('u2', 'changed'), /disposed/);
    });

    it('without a thread', async () => {
      const t = thread(undefined, undefined);
      expect(typeof t.session.edit).toBe('function');
      // A session that has no thread yet holds no message to edit.
      await rejects(
        t,
        t.session.edit?.('u2', 'changed'),
        /user message|thread/
      );
      expect(t.getHistory).not.toHaveBeenCalled();
    });

    it('while a decision is waiting', async () => {
      const t = thread([
        paused('t2-paused', turn2.slice(0, 3)),
        saved('t1-done', turn1),
        saved('start', []),
      ]);
      await t.session.load?.();
      expect(t.session.getSnapshot().interrupts).not.toHaveLength(0);
      await rejects(t, t.session.edit?.('u2', 'changed'), /decision/);
    });

    it('while a response is running', async () => {
      const t = thread();
      await t.session.load?.();
      const held = deferred<void>();
      t.transport.stream = vi.fn(async function* (_a, _t, _i, signal) {
        await Promise.race([
          held.promise,
          new Promise<void>((resolve) =>
            signal.addEventListener('abort', () => resolve())
          ),
        ]);
        // Held until stopped; this run produces no events.
        yield* [];
      });
      const running = t.session.submit('Third question');
      await vi.waitFor(() =>
        expect(t.session.getSnapshot().status).toBe('running')
      );
      await expect(t.session.edit?.('u2', 'changed')).rejects.toThrow(
        /running/
      );
      expect(t.transport.stream).toHaveBeenCalledTimes(1);
      await t.session.stop();
      await running;
    });
  });

  describe('searching older history', () => {
    it('finds the checkpoint on the second page with one read before the first', async () => {
      const t = thread([...steps(50), saved('start', [])]);
      await t.session.load?.();
      const reads = t.getHistory.mock.calls.length;
      expect(await t.session.edit?.('u1', 'changed')).toBe('success');
      expect(t.forks[0].from).toBe('start');
      const search = t.getHistory.mock.calls
        .slice(reads)
        .map(([, , options]) => options);
      expect(search).toEqual([
        { limit: 50 },
        {
          limit: 50,
          before: expect.objectContaining({ checkpoint_id: 'step-49' }),
        },
      ]);
    });

    it('rejects when the checkpoint is beyond five pages', async () => {
      const t = thread([...steps(250), saved('start', [])]);
      await t.session.load?.();
      const reads = t.getHistory.mock.calls.length;
      await expect(t.session.edit?.('u1', 'changed')).rejects.toThrow(
        'The checkpoint before that prompt is not in the loaded history.'
      );
      expect(t.getHistory.mock.calls.length - reads).toBe(5);
      expect(t.forks).toHaveLength(0);
    });

    it('stops when the transport returns the same page again', async () => {
      // Sixty steps, but every read returns the newest fifty.
      const history = [...steps(60), saved('start', [])];
      const t = thread(history, 'thread', async () => history.slice(0, 50));
      await t.session.load?.();
      const reads = t.getHistory.mock.calls.length;
      await expect(t.session.edit?.('u1', 'changed')).rejects.toThrow(
        /not in the loaded history/
      );
      expect(t.getHistory.mock.calls.length - reads).toBe(2);
      expect(t.forks).toHaveLength(0);
    });
  });

  it.each(['getHistory', 'getState', 'getRunStatus', 'joinStream'] as const)(
    'is offered exactly when regenerate is, without %s',
    (capability) => {
      const f = fixture();
      delete f.transport[capability];
      const session = createSession({
        assistantId: 'agent',
        threadId: 'thread',
        transport: f.transport,
      });
      expect(session.edit).toBeUndefined();
      expect(session.regenerate).toBeUndefined();
    }
  );

  it('is offered exactly when regenerate is, on the owned transport', async () => {
    const owned = (clientOptions?: { maxRetries: number }) =>
      createSession({
        assistantId: 'agent',
        threadId: 'thread',
        apiUrl: 'https://runtime.example/api',
        ...(clientOptions ? { clientOptions } : {}),
      });
    const sessions = [
      owned(),
      owned({ maxRetries: 0 }),
      owned({ maxRetries: 2 }),
    ];
    expect(sessions.map((session) => typeof session.edit)).toEqual(
      sessions.map((session) => typeof session.regenerate)
    );
    expect(sessions.map((session) => typeof session.edit)).toEqual([
      'function',
      'function',
      'undefined',
    ]);
    expect(typeof thread().session.edit).toBe('function');
    await Promise.all(sessions.map((session) => session.dispose()));
  });
});
