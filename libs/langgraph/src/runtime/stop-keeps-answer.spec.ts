import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Run, ThreadState } from '@langchain/langgraph-sdk';
import { createSession } from './create-session';
import type { AgentTransport, StreamEvent } from './transport.types';
import { controlledTransport } from './testing/controlled-transport';
import { deferred } from './testing/deferred';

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
    history?: () => Promise<ThreadState[]>;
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
  const getHistory = vi.fn<NonNullable<AgentTransport['getHistory']>>(
    options.history ?? (async () => saved('question'))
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
    const f = fixture({ history: async () => saved('question', 'answer') });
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
