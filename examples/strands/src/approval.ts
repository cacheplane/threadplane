import {
  createSession,
  interruptSession,
  type Session,
} from '@threadplane/ag-ui';

const object = (v: unknown) =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : undefined;
function parse(v: string) {
  try {
    return object(JSON.parse(v));
  } catch {
    return undefined;
  }
}

// One proposal per demo thread. Keep the pause opaque and recheck it on click.
function proposal(session: Session) {
  const s = session.getSnapshot();
  const p = interruptSession(s);
  const [i] = p.interrupts;
  const reason = object(i?.metadata?.['reason']);
  const calls = s.transcript.flatMap((m) =>
    m.role === 'assistant' && !m.subagentRunId ? m.toolCalls ?? [] : []
  );
  const [call] = calls;
  if (
    s.status !== 'idle' ||
    p.phase !== 'pending' ||
    !p.id ||
    p.command ||
    !p.runId ||
    p.runId !== s.run?.id ||
    p.interrupts.length !== 1 ||
    i.reason !== 'reserve' ||
    i.subagentRunId ||
    i.expiresAt ||
    calls.length !== 1 ||
    call.function.name !== 'reserve' ||
    !reason ||
    reason['decisionId'] !== call.id ||
    reason['slot'] !== 'Tuesday 10:00' ||
    parse(call.function.arguments)?.['slot'] !== reason['slot'] ||
    s.transcript.some((m) => m.role === 'tool')
  )
    return;
  return {
    pause: p.id,
    source: p.runId,
    interruptId: i.id,
    decisionId: call.id,
    slot: reason['slot'],
  };
}

type Receipt = 'Booked' | 'Declined' | 'Slot unavailable';
function receipt(
  value: unknown,
  thread: string,
  id: string
): Receipt | undefined {
  const r = object(value);
  if (
    !r ||
    r['threadId'] !== thread ||
    r['decisionId'] !== id ||
    r['slot'] !== 'Tuesday 10:00'
  )
    return;
  if (
    r['status'] === 'booked' &&
    typeof r['reservation'] === 'string' &&
    r['reservation']
  )
    return 'Booked';
  if (r['reservation'] !== null) return;
  if (r['status'] === 'declined') return 'Declined';
  if (r['status'] === 'unavailable') return 'Slot unavailable';
}

type View = { message: string; actions: { label: string; run: () => void }[] };
const key = 'scheduler:' + location.pathname;
const threadId = sessionStorage.getItem(key) ?? crypto.randomUUID();
sessionStorage.setItem(key, threadId);
const session = createSession({
  url: '/agent',
  threadId,
  persistence: {
    namespace: 'scheduler',
    store: {
      async load(k) {
        return JSON.parse(sessionStorage.getItem(k) ?? 'null');
      },
      async compareAndSwap(k, revision, next) {
        const current = JSON.parse(sessionStorage.getItem(k) ?? 'null');
        if ((current?.revision ?? null) !== revision) return false;
        sessionStorage.setItem(k, JSON.stringify(next));
        return true;
      },
    },
  },
});

let view: View = { message: 'Loading schedule…', actions: [] };
const listeners = new Set<() => void>();
export const read = () => view;
export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function show(message: string, actions: View['actions'] = []) {
  view = { message, actions };
  listeners.forEach((fn) => fn());
}
const reset = {
  label: 'New thread',
  run() {
    sessionStorage.removeItem(key);
    location.reload();
  },
};
function unknown(id: string) {
  show('Outcome unknown. Check the receipt before trying again.', [
    { label: 'Check receipt', run: () => void check(id) },
    reset,
  ]);
}
async function check(id: string) {
  show('Checking receipt…');
  try {
    const response = await fetch(
      '/receipt/' + threadId + '/' + encodeURIComponent(id),
      { cache: 'no-store' }
    );
    const result = response.ok && receipt(await response.json(), threadId, id);
    if (result) return show(result, [reset]);
  } catch {
    /* No evidence of completion. */
  }
  unknown(id);
}

function review() {
  const p = proposal(session);
  if (!p)
    return show('No valid proposal. Check the server and start a new thread.', [
      reset,
    ]);
  const button = (label: string, approved: boolean) => ({
    label,
    run: async () => {
      if (view !== card) return;
      const fresh = proposal(session);
      if (
        !fresh ||
        fresh.pause !== p.pause ||
        fresh.source !== p.source ||
        fresh.interruptId !== p.interruptId ||
        fresh.decisionId !== p.decisionId
      )
        return unknown(p.decisionId);
      show('Sending decision…');
      try {
        // A refresh during delivery must never re-enable a stale proposal.
        sessionStorage.setItem(threadId, p.decisionId);
        const outcome = await session.resume(
          [
            {
              interruptId: p.interruptId,
              status: 'resolved',
              value: { approved, decisionId: p.decisionId },
            },
          ],
          { pause: p.pause }
        );
        const s = session.getSnapshot(),
          end = s.run?.terminal;
        const results = s.transcript.filter(
          (m) => m.role === 'tool' && m.toolCallId === p.decisionId
        );
        const [row] = results;
        if (
          outcome === 'success' &&
          !s.decision &&
          s.run?.outcome === 'success' &&
          end?.type === 'RUN_FINISHED' &&
          end.threadId === threadId &&
          end.runId === s.run.id &&
          end.runId !== p.source &&
          end.outcome?.type === 'success' &&
          !end.outcome.pendingToolCallIds?.length &&
          results.length === 1 &&
          row.role === 'tool' &&
          !row.error &&
          !row.subagentRunId &&
          typeof row.content === 'string'
        ) {
          const result = receipt(parse(row.content), threadId, p.decisionId);
          if (
            result &&
            (approved ? result !== 'Declined' : result === 'Declined')
          )
            return show(result, [reset]);
        }
      } catch {
        /* A broken stream cannot prove the booking failed. */
      }
      unknown(p.decisionId);
    },
  });
  show('Reserve ' + p.slot + '?', [
    button('Approve', true),
    button('Decline', false),
  ]);
  const card = view;
}

async function start() {
  show('Requesting a time…');
  try {
    await session.submit('Reserve Tuesday at 10:00');
    review();
  } catch {
    show('Server unavailable. Start FastAPI and try again.', [reset]);
  }
}
async function restore() {
  await session.ready;
  const previous = sessionStorage.getItem(threadId);
  if (previous) return check(previous);
  if (proposal(session)) return review();
  if (session.getSnapshot().transcript.length)
    return show('Could not restore the proposal.', [reset]);
  show('Tuesday at 10:00 is open for review.', [
    { label: 'Request meeting', run: start },
  ]);
}
void restore().catch(() => show('Could not restore the thread.', [reset]));
