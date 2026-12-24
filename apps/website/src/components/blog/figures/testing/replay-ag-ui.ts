/** Test support: replays recorded AG-UI turns through the real session. */
export interface AgUiEvent {
  type: string;
  [key: string]: unknown;
}
export interface AgUiRequest {
  threadId: string;
  runId: string;
  messages: { id: string; role: string; content?: unknown }[];
  forwardedProps?: unknown;
  resume?: unknown;
}
export interface AgUiTurn {
  request: unknown;
  events: readonly unknown[];
}

type Create = (typeof import('@threadplane/ag-ui'))['createSession'];
type Options = Partial<Parameters<Create>[0]>;

/** Lets the session read what the stream just delivered. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

/**
 * A real session whose `fetch` answers its nth request with the nth recorded
 * turn. `send` delivers a turn's events up to an index, as a server would, and
 * `end` delivers the rest and closes. The recording's run and user message ids
 * are swapped for the ones this session sent.
 */
export async function replayAgUi(turns: readonly AgUiTurn[], options: Options = {}) {
  const { createSession } = await import('@threadplane/ag-ui');
  const recorded = turns.map(({ request }) => request as AgUiRequest);
  const requests: AgUiRequest[] = [];
  const streams: ReadableStreamDefaultController<Uint8Array>[] = [];
  const sent: number[] = [];
  const session = createSession({
    url: 'https://replay.invalid/agent',
    threadId: recorded[0].threadId,
    ...options,
    fetch: (async (_url: unknown, init?: RequestInit) => {
      if (requests.length === turns.length) throw new Error('No recorded turn answers this request');
      requests.push(JSON.parse(String(init?.body)));
      sent.push(0);
      const body = new ReadableStream<Uint8Array>({ start: (controller) => void streams.push(controller) });
      return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
    }) as typeof fetch,
  } as Parameters<Create>[0]);

  const send = async (turn: number, upTo = turns[turn].events.length) => {
    for (const event of turns[turn].events.slice(sent[turn], upTo)) {
      const wire = JSON.stringify(event)
        .replaceAll(recorded[turn].runId, requests[turn].runId)
        .replaceAll(recorded[0].messages[0].id, requests[0].messages[0].id);
      streams[turn].enqueue(new TextEncoder().encode(`data: ${wire}\n\n`));
    }
    sent[turn] = Math.max(sent[turn], upTo);
    await settle();
  };
  const end = async (turn: number) => {
    await send(turn);
    streams[turn].close();
    await settle();
  };
  return { session, requests, send, end };
}
