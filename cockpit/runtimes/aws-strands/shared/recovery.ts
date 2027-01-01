import {
  boundedText,
  ownData,
  ownSnapshot,
  record,
  same,
  type MeetingSnapshot,
  type MeetingApproval,
} from './approval-policy';
import { confirmResume } from './receipt';

type Intent = Readonly<{ approval: MeetingApproval; approved: boolean }>;
interface Attempt {
  intent: Intent;
  runId?: string;
  started?: string;
  result?: { messageId: string; content: string };
}

/** One scheduler session. Only a verified outcome permits another decision on this thread. */
export function createRecovery(seenRuns: Set<string>) {
  const consumed = new Set<string>();
  let current: Attempt | undefined;
  let unknown = false;

  function begin(intent: Intent) {
    if (current || unknown || consumed.has(intent.approval.pause)) return false;
    consumed.add(intent.approval.pause);
    current = { intent };
    return true;
  }

  function abandon() {
    if (current) unknown = true;
    current = undefined;
  }

  // The session publishes the answering attempt before or alongside RUN_STARTED.
  function observe(snapshot: MeetingSnapshot) {
    const active = current;
    if (!active) return;
    const s = ownSnapshot(snapshot, () => current === active);
    if (!s || s.status === 'error') return abandon();
    if (s.status !== 'running') return;
    const d = s.decision;
    const { approval, approved } = active.intent;
    const runId = s.run?.id;
    if (
      d?.kind !== 'native' ||
      d.id !== approval.pause ||
      d.sourceRunId !== approval.sourceRunId ||
      !boundedText(runId, 4000) ||
      d.attempt?.runId !== runId ||
      d.attempt.forwardedProps !== undefined ||
      !same(d.attempt.responses, [
        {
          interruptId: approval.interruptId,
          status: 'resolved',
          payload: { approved },
        },
      ]) ||
      (active.runId ? active.runId !== runId : seenRuns.has(runId)) ||
      runId === approval.sourceRunId
    )
      return abandon();
    active.runId = runId;
    seenRuns.add(runId);
  }

  function event(value: unknown) {
    const active = current;
    if (!active) return;
    try {
      const e = record(ownData(value, () => current === active));
      if (!e || e['subagentRunId'] !== undefined) return;
      const { approval } = active.intent;
      if (e['type'] === 'RUN_STARTED') {
        if (
          active.started ||
          e['threadId'] !== approval.threadId ||
          !boundedText(e['runId'], 4000)
        )
          return abandon();
        active.started = e['runId'];
      }
      if (
        e['type'] === 'TOOL_CALL_RESULT' &&
        e['toolCallId'] === approval.toolCallId
      ) {
        if (
          !active.started ||
          active.result ||
          !boundedText(e['messageId'], 4000) ||
          !boundedText(e['content'], 100000)
        )
          return abandon();
        active.result = { messageId: e['messageId'], content: e['content'] };
      }
    } catch {
      abandon();
    }
  }

  // region settle
  function finish(
    outcome: unknown,
    snapshot: MeetingSnapshot,
    valid: () => boolean
  ) {
    const active = current;
    if (!active) return undefined;
    // Close the pause first. A broken connection cannot authorize a second send.
    abandon();
    if (
      outcome !== 'success' ||
      !active.runId ||
      active.started !== active.runId ||
      !active.result ||
      !valid()
    )
      return undefined;
    const { approval, approved } = active.intent;
    const settled = confirmResume(
      snapshot,
      approval,
      active.runId,
      approved,
      valid
    );
    if (
      !settled ||
      settled.row.id !== active.result.messageId ||
      settled.row.content !== active.result.content ||
      !valid()
    )
      return undefined;
    unknown = false;
    return settled;
  }
  // endregion

  return { begin, observe, event, finish, abandon };
}
