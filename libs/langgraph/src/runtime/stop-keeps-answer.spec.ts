import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Run, ThreadState } from '@langchain/langgraph-sdk';
import { STOPPED_TOOL_RESULT } from '@threadplane/core';
import { createSession } from './create-session';
import type { AgentTransport, StreamEvent } from './transport.types';
import { controlledTransport } from './testing/controlled-transport';
import { deferred } from './testing/deferred';
import { checkpointEvent } from './testing/checkpoint-fixture';
import {
  ai,
  checkpointThread,
  child,
  contents,
  twoTurns,
} from './testing/checkpoint-thread';

const sessions: { dispose(): Promise<void> }[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(sessions.splice(0).map((session) => session.dispose()));
});

const chunk = (content: string, sseId: string): StreamEvent => ({
  type: 'messages',
  sseId,
  messageMetadata: {},
  messages: [{ type: 'AIMessageChunk', id: 'answer', content }],
});

const saved = (...ids: string[]): ThreadState[] => [
  {
    values: { messages: ids.map((id) => ({ id, type: 'human', content: '' })) },
  } as unknown as ThreadState,
];

/**
 * A transport that can reconnect, cancel and write thread state. The run is
 * `running` until the backend is asked to cancel it; `afterCancel` is what it
 * reports from then on.
 */
function fixture(
  options: {
    afterCancel?: readonly Run['status'][];
    /** What the thread saved, given the id of the question it was sent. */
    history?: (question: string) => Promise<ThreadState[]>;
    updateState?: AgentTransport['updateState'] | null;
    getHistory?: null;
  } = {}
) {
  const streams = [
    controlledTransport<StreamEvent>(),
    controlledTransport<StreamEvent>(),
  ];
  let started = 0;
  const stream = vi.fn<AgentTransport['stream']>(
    (_assistant, _thread, _input, _signal, settings) => {
      const index = started++;
      settings?.onRunCreated?.({
        run_id: `run-${index + 1}`,
        thread_id: 'thread',
      });
      return streams[index].stream;
    }
  );
  const joinStream = vi.fn<NonNullable<AgentTransport['joinStream']>>(
    async function* () {
      /* never joined in these tests */
    }
  );
  let cancelled = false;
  const after = [...(options.afterCancel ?? ['interrupted'])];
  const getRunStatus = vi.fn<NonNullable<AgentTransport['getRunStatus']>>(
    async (): Promise<Run['status']> => {
      if (!cancelled) return 'running';
      return after.length > 1 ? (after.shift() as Run['status']) : after[0];
    }
  );
  const question = (): string => session.getSnapshot().messages[0]?.id ?? '';
  const getHistory = vi.fn<NonNullable<AgentTransport['getHistory']>>(
    async (): Promise<ThreadState[]> =>
      options.history ? options.history(question()) : saved(question())
  );
  const cancelRun = vi.fn<NonNullable<AgentTransport['cancelRun']>>(
    async () => {
      cancelled = true;
    }
  );
  const updateState = vi.fn<NonNullable<AgentTransport['updateState']>>(
    async () => undefined
  );
  const createQueuedRun = vi.fn<NonNullable<AgentTransport['createQueuedRun']>>(
    async () => ({
      id: 'queued-1',
      threadId: 'thread',
      values: undefined,
      createdAt: new Date(),
    })
  );
  const session = createSession({
    assistantId: 'agent',
    threadId: 'thread',
    transport: {
      stream,
      joinStream,
      getRunStatus,
      cancelRun,
      createQueuedRun,
      ...(options.getHistory === null ? {} : { getHistory }),
      ...(options.updateState === null
        ? {}
        : { updateState: options.updateState ?? updateState }),
    },
  });
  sessions.push(session);
  return {
    session,
    streams,
    stream,
    getRunStatus,
    getHistory,
    cancelRun,
    createQueuedRun,
    updateState,
  };
}

async function streaming(f: ReturnType<typeof fixture>, text = 'Partial') {
  const run = f.session.submit('Question');
  await vi.waitFor(() => expect(f.stream).toHaveBeenCalled());
  if (text) {
    f.streams[0].release(chunk(text, '1'));
    await vi.waitFor(() =>
      expect(f.session.getSnapshot().messages[1]?.content).toBe(text)
    );
  }
  // Wrapped: returning the promise itself would make the caller await the run.
  return { run };
}

const contentsOf = (f: ReturnType<typeof fixture>) =>
  f.session.getSnapshot().messages.map((message) => message.content);

/** Lets the stop's background work run to its end. */
async function settled(f: ReturnType<typeof fixture>) {
  await vi.waitFor(() => expect(f.cancelRun).toHaveBeenCalled());
  for (let turn = 0; turn < 20; turn++) await Promise.resolve();
}

describe('stop keeps the answer it interrupted', () => {
  it('writes the text of the stopped answer to the thread', async () => {
    const f = fixture();
    const { run } = await streaming(f);
    await f.session.stop();
    expect(await run).toBe('aborted');
    await vi.waitFor(() => expect(f.updateState).toHaveBeenCalledTimes(1));
    expect(f.updateState).toHaveBeenCalledWith(
      'thread',
      { messages: [{ type: 'ai', id: 'answer', content: 'Partial' }] },
      expect.any(AbortSignal)
    );
    expect(f.session.getSnapshot().messages[1]?.content).toBe('Partial');
    expect(f.session.getSnapshot().error).toBeUndefined();
  });

  it('writes only after the backend reports the run stopped', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const f = fixture({ afterCancel: ['running', 'running', 'interrupted'] });
    await streaming(f);
    await f.session.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(f.cancelRun).toHaveBeenCalledTimes(1);
    expect(f.updateState).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(f.updateState).toHaveBeenCalledTimes(1);
  });

  it('gives up when the backend never reports the run stopped', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const f = fixture({ afterCancel: ['running'] });
    await streaming(f);
    await f.session.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.updateState).not.toHaveBeenCalled();
    const polls = f.getRunStatus.mock.calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.getRunStatus.mock.calls.length).toBe(polls);
  });

  it.each(['success', 'error', 'timeout'] as const)(
    'writes nothing when the run ended as %s after all',
    async (status) => {
      const f = fixture({ afterCancel: [status] });
      await streaming(f);
      await f.session.stop();
      await settled(f);
      expect(f.updateState).not.toHaveBeenCalled();
    }
  );

  it('writes nothing when the thread already holds the answer', async () => {
    const f = fixture({
      history: async (question) => saved(question, 'answer'),
    });
    await streaming(f);
    await f.session.stop();
    await settled(f);
    expect(f.getHistory).toHaveBeenCalled();
    expect(f.updateState).not.toHaveBeenCalled();
  });

  it('writes nothing when the thread saved no state', async () => {
    const f = fixture({ history: async () => [] });
    await streaming(f);
    await f.session.stop();
    await settled(f);
    expect(f.updateState).not.toHaveBeenCalled();
  });

  it('writes nothing when the thread does not hold the question', async () => {
    const f = fixture({ history: async () => saved('another-question') });
    await streaming(f);
    await f.session.stop();
    await settled(f);
    expect(f.getHistory).toHaveBeenCalled();
    expect(f.updateState).not.toHaveBeenCalled();
  });

  it('writes nothing when no answer text had arrived', async () => {
    const f = fixture();
    await streaming(f, '');
    await f.session.stop();
    await settled(f);
    expect(f.updateState).not.toHaveBeenCalled();
  });

  it('stops as before on a transport that cannot write state', async () => {
    const f = fixture({ updateState: null });
    const { run } = await streaming(f);
    await f.session.stop();
    expect(await run).toBe('aborted');
    await settled(f);
    expect(f.session.getSnapshot().error).toBeUndefined();
  });

  it('stops as before on a transport that cannot read history', async () => {
    const f = fixture({ getHistory: null });
    await streaming(f);
    await f.session.stop();
    await settled(f);
    expect(f.updateState).not.toHaveBeenCalled();
  });

  it('stops cleanly when the write fails', async () => {
    const updateState = vi.fn<NonNullable<AgentTransport['updateState']>>(
      async () => {
        throw new Error('conflict');
      }
    );
    const f = fixture({ updateState });
    const { run } = await streaming(f);
    await f.session.stop();
    expect(await run).toBe('aborted');
    await vi.waitFor(() => expect(updateState).toHaveBeenCalledTimes(1));
    expect(f.session.getSnapshot().status).toBe('idle');
    expect(f.session.getSnapshot().error).toBeUndefined();
  });

  it('starts the next run only after the write has finished', async () => {
    const writing = deferred<void>();
    const updateState = vi.fn<NonNullable<AgentTransport['updateState']>>(
      () => writing.promise
    );
    const f = fixture({ updateState });
    await streaming(f);
    await f.session.stop();
    const next = f.session.submit('Again');
    await vi.waitFor(() => expect(updateState).toHaveBeenCalledTimes(1));
    for (let turn = 0; turn < 20; turn++) await Promise.resolve();
    expect(f.stream).toHaveBeenCalledTimes(1);
    writing.resolve();
    await vi.waitFor(() => expect(f.stream).toHaveBeenCalledTimes(2));
    f.streams[1].finish();
    await next;
  });

  it('creates a queued run only after the write and the run ahead of it', async () => {
    const writing = deferred<void>();
    const updateState = vi.fn<NonNullable<AgentTransport['updateState']>>(
      () => writing.promise
    );
    const f = fixture({ updateState });
    await streaming(f);
    await f.session.stop();
    const next = f.session.submit('Again');
    const queued = f.session.submit('And then', {
      run: { multitaskStrategy: 'enqueue' },
    });
    await vi.waitFor(() => expect(updateState).toHaveBeenCalledTimes(1));
    for (let turn = 0; turn < 20; turn++) await Promise.resolve();
    expect(f.stream).toHaveBeenCalledTimes(1);
    expect(f.createQueuedRun).not.toHaveBeenCalled();
    writing.resolve();
    await vi.waitFor(() => expect(f.createQueuedRun).toHaveBeenCalledTimes(1));
    expect(f.stream).toHaveBeenCalledTimes(2);
    expect(f.stream.mock.invocationCallOrder[1]).toBeLessThan(
      f.createQueuedRun.mock.invocationCallOrder[0]
    );
    await f.session.dispose();
    await Promise.all([next, queued]);
  });

  it('writes nothing on dispose', async () => {
    const f = fixture();
    await streaming(f);
    await f.session.dispose();
    for (let turn = 0; turn < 20; turn++) await Promise.resolve();
    expect(f.cancelRun).not.toHaveBeenCalled();
    expect(f.updateState).not.toHaveBeenCalled();
  });
});

describe('stop answers the tool call it interrupted', () => {
  const call = (id: string) => ({ id, name: 'search', args: { q: id } });
  /** The thread as the model step saved it: the answer and its tool calls. */
  const asked = (question: string, ...ids: string[]) => [
    { type: 'human', id: question, content: 'Question' },
    {
      type: 'ai',
      id: 'answer',
      content: 'Looking that up.',
      tool_calls: ids.map(call),
    },
  ];
  const held = (messages: unknown[]): ThreadState[] => [
    { values: { messages } } as unknown as ThreadState,
  ];
  const stoppedResult = (id: string) => ({
    type: 'tool',
    id: `stopped-${id}`,
    tool_call_id: id,
    name: 'search',
    content: STOPPED_TOOL_RESULT,
    status: 'error',
  });

  /** Streams the saved model step, so the session shows the pending calls. */
  async function inTools(f: ReturnType<typeof fixture>, ...ids: string[]) {
    const run = f.session.submit('Question');
    await vi.waitFor(() => expect(f.stream).toHaveBeenCalled());
    const question = f.session.getSnapshot().messages[0].id;
    f.streams[0].release({
      type: 'values',
      data: { messages: asked(question, ...ids) },
    });
    await vi.waitFor(() =>
      expect(f.session.getSnapshot().toolCalls.map((c) => c.id)).toEqual(ids)
    );
    return { run };
  }

  it('writes a result for the call the stop left unanswered', async () => {
    const f = fixture({ history: async (q) => held(asked(q, 'call')) });
    const { run } = await inTools(f, 'call');
    await f.session.stop();
    expect(await run).toBe('aborted');
    await vi.waitFor(() => expect(f.updateState).toHaveBeenCalledTimes(1));
    expect(f.updateState).toHaveBeenCalledWith(
      'thread',
      { messages: [stoppedResult('call')] },
      expect.any(AbortSignal)
    );
    expect(contentsOf(f)).toEqual(['Question', 'Looking that up.']);
  });

  it('answers every call of a parallel batch the thread has no result for', async () => {
    const f = fixture({
      history: async (q) =>
        held([
          ...asked(q, 'one', 'two', 'three'),
          { type: 'tool', id: 't2', tool_call_id: 'two', content: 'Found' },
        ]),
    });
    await inTools(f, 'one', 'two', 'three');
    await f.session.stop();
    await vi.waitFor(() => expect(f.updateState).toHaveBeenCalledTimes(1));
    expect(f.updateState.mock.calls[0][1]).toEqual({
      messages: [stoppedResult('one'), stoppedResult('three')],
    });
  });

  it('writes nothing when the thread holds every result', async () => {
    const f = fixture({
      history: async (q) =>
        held([
          ...asked(q, 'call'),
          { type: 'tool', id: 't', tool_call_id: 'call', content: 'Found' },
        ]),
    });
    await inTools(f, 'call');
    await f.session.stop();
    await settled(f);
    expect(f.getHistory).toHaveBeenCalled();
    expect(f.updateState).not.toHaveBeenCalled();
  });

  it('leaves alone an unanswered call that is not at the end of the thread', async () => {
    const f = fixture({
      history: async (q) =>
        held([
          ...asked(q, 'call'),
          { type: 'human', id: 'later', content: 'Never mind' },
        ]),
    });
    await inTools(f, 'call');
    await f.session.stop();
    await settled(f);
    expect(f.getHistory).toHaveBeenCalled();
    expect(f.updateState).not.toHaveBeenCalled();
  });

  it('writes the text alone when the thread never saved the call', async () => {
    const f = fixture();
    await inTools(f, 'call');
    await f.session.stop();
    await vi.waitFor(() => expect(f.updateState).toHaveBeenCalledTimes(1));
    expect(f.updateState.mock.calls[0][1]).toEqual({
      messages: [{ type: 'ai', id: 'answer', content: 'Looking that up.' }],
    });
  });

  it('starts the next run only after the result is written', async () => {
    const writing = deferred<void>();
    const updateState = vi.fn<NonNullable<AgentTransport['updateState']>>(
      () => writing.promise
    );
    const f = fixture({
      updateState,
      history: async (q) => held(asked(q, 'call')),
    });
    await inTools(f, 'call');
    await f.session.stop();
    await vi.waitFor(() => expect(updateState).toHaveBeenCalledTimes(1));
    const next = f.session.submit('Again');
    for (let turn = 0; turn < 20; turn++) await Promise.resolve();
    expect(f.stream).toHaveBeenCalledTimes(1);
    writing.resolve();
    await vi.waitFor(() => expect(f.stream).toHaveBeenCalledTimes(2));
    f.streams[1].finish();
    await next;
  });
});

describe('stop keeps the answer it interrupted on a checkpoint branch', () => {
  it('writes the stopped regenerate before it reads the branch again', async () => {
    const t = checkpointThread(twoTurns());
    sessions.push(t.session);
    await t.session.load?.();
    let cancelled = false;
    vi.mocked(t.cancelRun).mockImplementation(async () => {
      cancelled = true;
      return undefined;
    });
    vi.mocked(t.transport.getRunStatus!).mockImplementation(async () =>
      cancelled ? 'interrupted' : 'running'
    );
    const writing = deferred<void>();
    const updateState = vi.fn<NonNullable<AgentTransport['updateState']>>(
      async (_thread, values) => {
        await writing.promise;
        const head = t.history[0];
        const written = child(
          'kept',
          String(head.checkpoint.checkpoint_id),
          [
            ...(head.values as { messages: unknown[] }).messages,
            ...(values as { messages: unknown[] }).messages,
          ]
        );
        t.states.set('kept', written);
        t.history.unshift(written);
        return undefined;
      }
    );
    t.transport.updateState = updateState;
    t.transport.stream = vi.fn(async function* (_a, _t, input, signal, options) {
      const from = String(options?.checkpoint?.checkpoint_id);
      options?.onRunCreated?.({ run_id: 'run-held', thread_id: 'thread' });
      const base = (t.states.get(from)?.values as { messages: unknown[] })
        .messages;
      // The run saves its input, streams part of an answer and is stopped.
      const accepted = child('accepted', from, [
        ...base,
        ...((input as { messages?: unknown[] } | null)?.messages ?? []),
      ]);
      t.states.set('accepted', accepted);
      t.history.unshift(accepted);
      yield checkpointEvent(accepted);
      yield chunk('Partial answer', '2');
      await new Promise<void>((resolve) =>
        signal.addEventListener('abort', () => resolve())
      );
    });
    const running = t.session.regenerate?.('a2');
    await vi.waitFor(() =>
      expect(contents(t.session).at(-1)).toBe('Partial answer')
    );
    const reads = t.getHistory.mock.calls.length;
    await t.session.stop();
    expect(await running).toBe('aborted');
    await vi.waitFor(() => expect(updateState).toHaveBeenCalledTimes(1));
    for (let turn = 0; turn < 20; turn++) await Promise.resolve();
    // Only the stop's own look at the newest checkpoint has read the thread.
    expect(
      t.getHistory.mock.calls.slice(reads).map((call) => call[2])
    ).toEqual([{ limit: 1 }]);
    writing.resolve();
    expect(updateState.mock.calls[0][1]).toEqual({
      messages: [ai('answer', 'Partial answer')],
    });
    await vi.waitFor(() =>
      expect(t.session.getSnapshot().inputBlocked).toBeUndefined()
    );
    expect(contents(t.session)).toEqual([
      'First question',
      'First answer',
      'Second question',
      'Partial answer',
    ]);
  });
});
