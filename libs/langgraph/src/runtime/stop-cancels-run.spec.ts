import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Run, ThreadState } from '@langchain/langgraph-sdk';
import { createSession } from './create-session';
import type { AgentTransport, StreamEvent } from './transport.types';
import { controlledTransport } from './testing/controlled-transport';

const sessions: { dispose(): Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(sessions.splice(0).map((session) => session.dispose()));
});

const chunk = (content: string, sseId: string): StreamEvent => ({
  type: 'messages',
  sseId,
  messageMetadata: {},
  messages: [{ type: 'AIMessageChunk', id: 'answer', content }],
});

type Created = NonNullable<
  NonNullable<Parameters<AgentTransport['stream']>[4]>['onRunCreated']
>;

/**
 * A transport that can reconnect, so the session asks the backend to keep a
 * run going when the connection closes. `identify` decides whether and how
 * the run reports its id.
 */
function fixture(
  options: {
    identify?: (created: Created | undefined) => void;
    cancelRun?: AgentTransport['cancelRun'] | null;
    status?: Run['status'];
  } = {}
) {
  const active = controlledTransport<StreamEvent>();
  const stream = vi.fn<AgentTransport['stream']>(
    (_assistant, _thread, _input, _signal, settings) => {
      if (options.identify) options.identify(settings?.onRunCreated);
      else settings?.onRunCreated?.({ run_id: 'run-1', thread_id: 'thread' });
      return active.stream;
    }
  );
  const joinStream = vi.fn<NonNullable<AgentTransport['joinStream']>>(
    async function* () {
      /* never joined in these tests */
    }
  );
  const getRunStatus = vi.fn<NonNullable<AgentTransport['getRunStatus']>>(
    async (): Promise<Run['status']> => options.status ?? 'running'
  );
  const getHistory = vi.fn(async (): Promise<ThreadState[]> => []);
  const cancelRun = vi.fn<NonNullable<AgentTransport['cancelRun']>>(
    async () => undefined
  );
  const session = createSession({
    assistantId: 'agent',
    threadId: 'thread',
    transport: {
      stream,
      joinStream,
      getRunStatus,
      getHistory,
      ...(options.cancelRun === null
        ? {}
        : { cancelRun: options.cancelRun ?? cancelRun }),
    },
  });
  sessions.push(session);
  return { session, active, stream, joinStream, getRunStatus, cancelRun };
}

async function streaming(f: ReturnType<typeof fixture>) {
  const run = f.session.submit('Question');
  await vi.waitFor(() => expect(f.stream).toHaveBeenCalled());
  f.active.release(chunk('Partial', '1'));
  await vi.waitFor(() =>
    expect(f.session.getSnapshot().messages[1]?.content).toBe('Partial')
  );
  // Wrapped: returning the promise itself would make the caller await the run.
  return { run };
}

describe('stop cancels the active run on the backend', () => {
  it('asks the backend to cancel the run it stopped', async () => {
    const f = fixture();
    const { run } = await streaming(f);
    await f.session.stop();
    expect(await run).toBe('aborted');
    await vi.waitFor(() => expect(f.cancelRun).toHaveBeenCalledTimes(1));
    expect(f.cancelRun).toHaveBeenCalledWith(
      'thread',
      'run-1',
      expect.any(AbortSignal)
    );
    expect(f.session.getSnapshot().status).toBe('idle');
    expect(f.session.getSnapshot().messages[1]?.content).toBe('Partial');
    expect(f.joinStream).not.toHaveBeenCalled();
  });

  it('cancels once however often stop is called', async () => {
    const f = fixture();
    await streaming(f);
    await f.session.stop();
    await f.session.stop();
    await vi.waitFor(() => expect(f.cancelRun).toHaveBeenCalled());
    await Promise.resolve();
    expect(f.cancelRun).toHaveBeenCalledTimes(1);
  });

  it('stops cleanly when the cancel request fails', async () => {
    const cancelRun = vi.fn<NonNullable<AgentTransport['cancelRun']>>(
      async () => {
        throw new Error('gone');
      }
    );
    const f = fixture({ cancelRun });
    const { run } = await streaming(f);
    await f.session.stop();
    expect(await run).toBe('aborted');
    await vi.waitFor(() => expect(cancelRun).toHaveBeenCalledTimes(1));
    expect(f.session.getSnapshot().status).toBe('idle');
    expect(f.session.getSnapshot().error).toBeUndefined();
  });

  it.each(['success', 'error', 'interrupted', 'timeout'] as const)(
    'sends no cancel when the backend already ended the run as %s',
    async (status) => {
      const f = fixture({ status });
      const { run } = await streaming(f);
      await f.session.stop();
      expect(await run).toBe('aborted');
      await vi.waitFor(() =>
        expect(f.getRunStatus).toHaveBeenCalledWith(
          'thread',
          'run-1',
          expect.any(AbortSignal)
        )
      );
      await Promise.resolve();
      await Promise.resolve();
      expect(f.cancelRun).not.toHaveBeenCalled();
    }
  );

  it('sends no cancel when the status read fails', async () => {
    const f = fixture();
    const { run } = await streaming(f);
    f.getRunStatus.mockRejectedValue(new Error('offline'));
    await f.session.stop();
    expect(await run).toBe('aborted');
    await vi.waitFor(() => expect(f.getRunStatus).toHaveBeenCalled());
    await Promise.resolve();
    await Promise.resolve();
    expect(f.cancelRun).not.toHaveBeenCalled();
    expect(f.session.getSnapshot().error).toBeUndefined();
  });

  it('sends no cancel for a run that never reported its id', async () => {
    const f = fixture({ identify: () => undefined });
    const { run } = await streaming(f);
    await f.session.stop();
    expect(await run).toBe('aborted');
    await Promise.resolve();
    expect(f.cancelRun).not.toHaveBeenCalled();
  });

  it('stops without a cancel when the transport offers none', async () => {
    const f = fixture({ cancelRun: null });
    const { run } = await streaming(f);
    await f.session.stop();
    expect(await run).toBe('aborted');
    expect(f.session.getSnapshot().status).toBe('idle');
  });

  it('leaves a run that finished on its own alone', async () => {
    const f = fixture({ status: 'success' });
    const { run } = await streaming(f);
    f.active.release({
      type: 'values',
      sseId: '2',
      data: { messages: [{ type: 'ai', id: 'answer', content: 'Done' }] },
    });
    f.active.finish();
    expect(await run).toBe('success');
    await f.session.stop();
    await Promise.resolve();
    expect(f.cancelRun).not.toHaveBeenCalled();
  });

  it('does not cancel on dispose, so a reload can rejoin the run', async () => {
    const f = fixture();
    const { run } = await streaming(f);
    await f.session.dispose();
    expect(await run).toBe('aborted');
    await Promise.resolve();
    expect(f.cancelRun).not.toHaveBeenCalled();
  });
});
