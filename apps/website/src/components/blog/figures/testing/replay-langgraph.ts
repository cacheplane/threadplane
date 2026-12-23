/** Test support: replays recorded LangGraph runs through the real session. */
import type { AgentTransport, StreamEvent } from '@threadplane/langgraph';

/** Lets the session read what the stream just delivered. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

interface RecordedValues {
  type: string;
  data?: { messages?: { id: string; type: string }[] };
}

/**
 * A real session whose nth run streams the nth recording. `send` delivers a
 * run's events up to an index, as a server would, and `end` delivers the rest
 * and closes. The recording's user message id is swapped for the one this
 * session sent. `history` is what the server returns for the thread.
 */
export async function replayLangGraph(
  runs: readonly (readonly unknown[])[],
  options: { threadId?: string; history?: readonly unknown[] } = {},
) {
  const { createSession } = await import('@threadplane/langgraph');
  const inputs: unknown[] = [];
  const settings: unknown[] = [];
  const queues: { events: StreamEvent[]; closed: boolean; wake: () => void }[] = [];
  const sent: number[] = [];
  let userId: string | undefined;

  const stream: AgentTransport['stream'] = async function* (_assistant, threadId, input, signal, submit) {
    const index = inputs.length;
    if (index === runs.length) throw new Error('No recording answers this run');
    inputs.push(input);
    settings.push(submit);
    userId ??= (input as { messages?: { id?: string }[] } | null)?.messages?.[0]?.id;
    submit?.onRunCreated?.({ run_id: `replayed-run-${index}`, ...(threadId ? { thread_id: threadId } : {}) });
    const queue = { events: [] as StreamEvent[], closed: false, wake: () => undefined as void };
    queues.push(queue);
    sent.push(0);
    while (!signal.aborted) {
      const event = queue.events.shift();
      if (event) yield event;
      else if (queue.closed) return;
      else await new Promise<void>((resolve) => (queue.wake = resolve));
    }
  };
  const session = createSession({
    assistantId: 'replayed',
    threadId: options.threadId,
    transport: {
      stream,
      createThread: async () => 'replayed-thread',
      getHistory: async () => options.history ?? [],
      getRunStatus: async () => 'success',
    } as unknown as AgentTransport,
  });

  const recordedUserId = (runs[0] as readonly RecordedValues[] | undefined)
    ?.find(({ type }) => type === 'values')
    ?.data?.messages?.find(({ type }) => type === 'human')?.id;
  const send = async (run: number, upTo = runs[run].length) => {
    for (const event of runs[run].slice(sent[run], upTo)) {
      const text = JSON.stringify(event);
      queues[run].events.push(JSON.parse(recordedUserId && userId ? text.replaceAll(recordedUserId, userId) : text));
    }
    sent[run] = Math.max(sent[run], upTo);
    queues[run].wake();
    await settle();
  };
  const end = async (run: number) => {
    await send(run);
    queues[run].closed = true;
    queues[run].wake();
    await settle();
  };
  return { session, inputs, settings, send, end };
}
