/**
 * Records the runs the May and June 2026 posts' figures show, by driving the
 * example servers (see README.md) with the real Threadplane sessions.
 *
 *     npx tsx --tsconfig tsconfig.base.json apps/website/scripts/blog-capture/capture.mts [out-dir]
 *
 * It writes one JSON file per post. Ids and times are the servers' own, so a
 * new capture differs in those only. Each post's `scenario.spec.ts` replays
 * its capture through the sessions and checks every value the figures show.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSession as createAgUi } from '@threadplane/ag-ui';
import { createSession as createLangGraph, FetchStreamTransport } from '@threadplane/langgraph';

const FIGURES = 'apps/website/src/components/blog/figures';
const out = process.argv[2];
const LANGGRAPH = 'http://localhost:2126';
const AG_UI_STREAMING = 'http://localhost:8301/agent';
const AG_UI_INTERRUPTS = 'http://localhost:8302/agent';

const REFUND = 'Refund $47.50 to customer cus_a8x2k — they were charged twice for the same order.';
const TRIP = 'Plan a weekend in Portland';

function save(folder: string, value: unknown) {
  const dir = out ?? join(FIGURES, folder);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, out ? `${folder}.json` : 'capture.json');
  writeFileSync(file, `${pretty(value)}\n`);
  console.log(`wrote ${file}`);
}

/** Indented JSON with each event on one line, so a capture reads as a log. */
function pretty(value: unknown, indent = ''): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (!Array.isArray(value) && 'type' in value) return JSON.stringify(value);
  const inner = `${indent}  `;
  const parts = Array.isArray(value)
    ? value.map((item) => `${inner}${pretty(item, inner)}`)
    : Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => `${inner}${JSON.stringify(key)}: ${pretty(item, inner)}`);
  const [open, close] = Array.isArray(value) ? '[]' : '{}';
  return parts.length ? `${open}\n${parts.join(',\n')}\n${indent}${close}` : `${open}${close}`;
}

/** The session's own transport, keeping a copy of every event it yields. */
class Recorder extends FetchStreamTransport {
  readonly events: unknown[] = [];
  override async *stream(...args: Parameters<FetchStreamTransport['stream']>) {
    for await (const event of super.stream(...args)) {
      // The transport also spreads `data` over the event; `data` alone replays the same.
      const { type, data, messages, messageMetadata, sseId } = structuredClone(event) as Record<string, unknown>;
      this.events.push(type === 'messages' ? { type, messages, messageMetadata, sseId } : { type, data, sseId });
      yield event;
    }
  }
}

/** A `fetch` that keeps each request body and the raw stream that answered it. */
function recordingFetch() {
  const turns: { request: unknown; events: unknown[] }[] = [];
  const pending: Promise<void>[] = [];
  const record = (async (input: string | URL | Request, init?: RequestInit) => {
    const response = await fetch(input, init);
    const turn = { request: JSON.parse(String(init?.body)), events: [] as unknown[] };
    turns.push(turn);
    const copy = response.clone();
    pending.push(copy.text().then((text) => {
      for (const block of text.split('\n\n')) {
        if (!block.startsWith('data: ')) continue;
        // LangGraph's own callback events, which the bridge attaches for debugging, are left out.
        const { rawEvent, ...event } = JSON.parse(block.slice(6));
        void rawEvent;
        if (event.type !== 'RAW') turn.events.push(event);
      }
    }));
    return response;
  }) as typeof fetch;
  return { fetch: record, turns: async () => (await Promise.all(pending), turns) };
}

const langGraph = (assistantId: string, threadId?: string) => {
  const transport = new Recorder(LANGGRAPH);
  let created = threadId;
  const session = createLangGraph({ assistantId, threadId, transport, onThreadId: (id) => (created = id) });
  return { session, transport, threadId: () => created ?? '' };
};

async function streaming() {
  const run = langGraph('streaming');
  const outcome = await run.session.submit(TRIP);
  save('langgraph-streaming', { outcome, events: run.transport.events });
}

const answer = (interruptId: string, value: unknown) => [{ interruptId, status: 'resolved' as const, value }];

async function langGraphApprovals() {
  // The operator asks for a refund, and the graph pauses.
  const first = langGraph('interrupts');
  const paused = {
    outcome: await first.session.submit(REFUND),
    interrupts: first.session.getSnapshot().interrupts,
    events: [...first.transport.events],
  };
  const id = first.session.getSnapshot().interrupts?.[0]?.id ?? '';
  const threadId = first.threadId();

  // The page reloads with the thread ID.
  const reloaded = langGraph('interrupts', threadId);
  const history = await reloaded.transport.getHistory?.(threadId, AbortSignal.timeout(10_000));
  await reloaded.session.load?.();
  const reload = { history, interrupts: reloaded.session.getSnapshot().interrupts };

  // Someone else approves from that page, and then the first page declines.
  await reloaded.session.resume?.(answer(id, { approved: true }));
  first.transport.events.length = 0;
  const lateOutcome = await first.session.resume?.(answer(id, { approved: false }));
  const late = {
    outcome: lateOutcome,
    last: first.session.getSnapshot().messages.at(-1)?.content,
    events: first.transport.events,
  };

  // An operator who types the answer starts the graph again.
  const typed = langGraph('interrupts');
  await typed.session.submit(REFUND);
  const typedReply = {
    outcome: await typed.session.submit('Yes, go ahead'),
    messages: typed.session.getSnapshot().messages.map(({ role, content }) => ({ role, content })),
  };
  save('langgraph-approvals', { threadId, paused, reload, late, typedReply });
}

async function fullstack() {
  const wire = recordingFetch();
  const session = createAgUi({ url: AG_UI_STREAMING, fetch: wire.fetch });
  const outcome = await session.submit(TRIP);
  const [turn] = await wire.turns();
  save('ag-ui-fullstack', { outcome, ...turn });
}

const ANSWERS = {
  approve: { approved: true },
  edit: { approved: true, amount: 40 },
  decline: { approved: false },
};

async function agUiApprovals() {
  const runs: Record<string, unknown> = {};
  for (const [endpoint, url, interruptTransport] of [
    ['bridge', AG_UI_INTERRUPTS, 'auto'],
    ['native', `${AG_UI_INTERRUPTS}/native`, undefined],
  ] as const) {
    const answers: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(ANSWERS)) {
      const wire = recordingFetch();
      const session = createAgUi({ url, fetch: wire.fetch, ...(interruptTransport && { interruptTransport }) });
      const paused = await session.submit(REFUND);
      const interrupts = session.getSnapshot().interrupts;
      const resumed = await session.resume?.([{ interruptId: interrupts?.[0]?.id ?? '', status: 'resolved', value }]);
      const [pause, resume] = await wire.turns();
      answers[name] = {
        value,
        outcomes: [paused, resumed],
        interrupts,
        receipt: session.getSnapshot().messages.at(-1)?.content,
        pause,
        resume,
      };
    }
    runs[endpoint] = answers;
  }
  save('ag-ui-approvals', runs);
}

await streaming();
await langGraphApprovals();
await fullstack();
await agUiApprovals();
