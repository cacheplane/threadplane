import { interruptSession } from '@threadplane/ag-ui';
import {
  basicCatalogId,
  createA2uiRuntime,
  type A2uiRuntime,
  type Outbound,
} from '@threadplane/a2ui/v1';
import { startSession } from './session';

const { session, threadId, key } = startSession('/guest-agent');
type View = {
  message: string;
  form?: { runtime: A2uiRuntime; surfaceId: string };
  decline?: () => void;
  button?: { label: string; run: () => void };
};
let view: View = { message: 'Loading…' };
const listeners = new Set<() => void>();
export const read = () => view;
export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function show(next: View) {
  const previous = view.form?.runtime;
  view = next;
  listeners.forEach((fn) => fn());
  if (previous) queueMicrotask(() => previous.dispose());
}
const reset = {
  label: 'New thread',
  run() {
    sessionStorage.removeItem(key);
    location.reload();
  },
};

type Proposal = {
  surfaceId: string;
  guest: string;
  title: string;
  time: string;
};
type Intent = Proposal & { approved: boolean };
function matches(value: unknown, p: Proposal) {
  const row = value as Partial<Proposal> | undefined;
  return (
    row?.surfaceId === p.surfaceId &&
    row?.guest === p.guest &&
    row?.title === p.title &&
    row?.time === p.time
  );
}
function summary(p: Proposal) {
  return [p.title, 'Tuesday ' + p.time, p.guest].join(' · ');
}
async function check(intent: Intent) {
  const { surfaceId, approved } = intent;
  show({ message: 'Checking the server receipt…' });
  try {
    const response = await fetch(
      '/guest-receipt/' + threadId + '/' + encodeURIComponent(surfaceId),
      { cache: 'no-store' }
    );
    const r = response.ok && (await response.json());
    if (
      r &&
      r.threadId === threadId &&
      matches(r, intent) &&
      r.approved === approved
    ) {
      return show({
        message: (approved ? 'Approved' : 'Declined') + ' · ' + summary(intent),
        button: reset,
      });
    }
  } catch {
    /* The server may have saved the guest even if delivery failed. */
  }
  show({
    message: 'Outcome unknown. Check the receipt before trying again.',
    button: {
      label: 'Check receipt',
      run: () => void check(intent),
    },
  });
}

function pending(reason: 'guest' | 'approve_meeting') {
  const s = session.getSnapshot(),
    p = interruptSession(s);
  const [interrupt] = p.interrupts;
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
    interrupt.reason !== reason ||
    interrupt.expiresAt ||
    interrupt.subagentRunId ||
    calls.length !== 1 ||
    call.function.name !== 'review_meeting' ||
    s.transcript.some((m) => m.role === 'tool')
  )
    return;
  return {
    pause: p.id,
    interruptId: interrupt.id,
    surfaceId: call.id,
    reason: interrupt.metadata?.['reason'],
  };
}

// The second pause must refer to the same tool and the exact edits we sent.
function review(proposal: Proposal) {
  const approval = pending('approve_meeting');
  if (
    !approval ||
    approval.surfaceId !== proposal.surfaceId ||
    !matches(approval.reason, proposal)
  )
    return unavailable();
  const { pause, interruptId, surfaceId } = approval;
  async function decide(approved: boolean) {
    if (view !== card) return;
    const current = pending('approve_meeting');
    if (
      current?.pause !== pause ||
      current.interruptId !== interruptId ||
      !matches(current.reason, proposal)
    )
      return unavailable();
    const intent = { ...proposal, approved };
    if (!remember(intent)) return;
    show({ message: 'Recording the decision…' });
    try {
      await session.resume(
        [{ interruptId, status: 'resolved', value: { surfaceId, approved } }],
        { pause }
      );
    } catch {
      /* Only the stored receipt proves completion. */
    }
    await check(intent);
  }
  const card = {
    message: 'Review · ' + summary(proposal),
    button: { label: 'Approve', run: () => void decide(true) },
    decline: () => void decide(false),
  };
  show(card);
}

function remember(value: Proposal | Intent) {
  try {
    sessionStorage.setItem(threadId, JSON.stringify(value));
    return true;
  } catch {
    show({
      message: 'Browser storage unavailable. Nothing sent.',
      button: reset,
    });
    return false;
  }
}

function renderForm() {
  const pendingForm = pending('guest');
  if (!pendingForm) return unavailable();
  const { surfaceId, interruptId, pause } = pendingForm;
  const frame = pendingForm.reason as
    | {
        version?: unknown;
        createSurface?: { surfaceId?: unknown; catalogId?: unknown };
      }
    | undefined;
  if (
    frame?.version !== '1.0' ||
    frame.createSurface?.surfaceId !== surfaceId ||
    frame.createSurface.catalogId !== basicCatalogId
  )
    return unavailable();
  const runtime = createA2uiRuntime({
    send: (outbound) => void save(outbound),
  });
  async function save(outbound: Outbound) {
    if (view.form?.runtime !== runtime || !('action' in outbound)) return;
    const { action } = outbound;
    const current = pending('guest');
    if (
      current?.pause !== pause ||
      current.interruptId !== interruptId ||
      current.surfaceId !== surfaceId ||
      action.surfaceId !== surfaceId ||
      action.sourceComponentId !== 'request' ||
      action.name !== 'requestApproval'
    )
      return;
    const text = (key: string) => {
      const v = action.context[key];
      return typeof v === 'string' ? v.trim() : '';
    };
    const proposal = {
      surfaceId,
      guest: text('guest'),
      title: text('title'),
      time: text('time'),
    };
    const invalid = [proposal.guest, proposal.title].some(
      (v) => !v || Array.from(v).length > 80
    );
    if (invalid || !/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(proposal.time)) {
      view = {
        ...view,
        message: invalid
          ? 'Enter a title and guest of 1 to 80 characters each.'
          : 'Use a 24-hour time such as 14:30.',
      };
      listeners.forEach((fn) => fn());
      return;
    }
    if (!remember(proposal)) return;
    show({ message: 'Requesting approval…' });
    try {
      await session.resume(
        [{ interruptId, status: 'resolved', value: outbound }],
        { pause }
      );
      review(proposal);
    } catch {
      unavailable();
    }
  }
  try {
    runtime.apply(frame);
    show({
      message: 'Edit the details and use a fictional guest.',
      form: { runtime, surfaceId },
    });
  } catch (error) {
    runtime.dispose();
    throw error;
  }
}
function unavailable() {
  show({
    message: 'Could not open the form. Check FastAPI and start a new thread.',
    button: reset,
  });
}
async function request() {
  show({ message: 'Requesting a form…' });
  try {
    await session.submit('Review a meeting with a guest');
    renderForm();
  } catch {
    unavailable();
  }
}
async function restore() {
  await session.ready;
  const previous = sessionStorage.getItem(threadId);
  if (previous) {
    const intent = JSON.parse(previous);
    if (
      typeof intent?.surfaceId !== 'string' ||
      typeof intent.guest !== 'string' ||
      !intent.guest.trim() ||
      typeof intent.title !== 'string' ||
      typeof intent.time !== 'string'
    )
      throw Error('Invalid stored guest');
    return typeof intent.approved === 'boolean'
      ? check(intent)
      : review(intent);
  }
  if (session.getSnapshot().transcript.length) return renderForm();
  show({
    message: 'Ask Strands for a meeting form.',
    button: { label: 'Request form', run: request },
  });
}
void restore().catch(unavailable);
window.addEventListener('pagehide', (event) => {
  if (!event.persisted) view.form?.runtime.dispose();
});
