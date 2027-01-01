import {
  boundedText,
  history,
  lookupArgs,
  ownSnapshot,
  parse,
  record,
  rootRows,
  submitCalls,
  type Meeting,
  type MeetingApproval,
  type MeetingSnapshot,
} from './approval-policy';

export interface BookingReceipt extends Meeting {
  readonly decisionId: string;
  readonly status: 'booked' | 'declined';
  readonly reservation: string | null;
}

// region booking-receipt
function readReceipt(
  content: string,
  approval: MeetingApproval,
  approved: boolean
): BookingReceipt | undefined {
  const data = record(parse(content));
  const { toolCallId, meeting } = approval;
  const status = approved ? 'booked' : 'declined';
  const reservation = approved ? 'demo-' + toolCallId : null;
  if (
    !data ||
    data['decisionId'] !== toolCallId ||
    data['topic'] !== meeting.topic ||
    data['slot'] !== meeting.slot ||
    data['status'] !== status ||
    data['reservation'] !== reservation
  )
    return undefined;
  return Object.freeze({
    ...meeting,
    decisionId: toolCallId,
    status,
    reservation,
  });
}
// endregion

/** Inspect only the settled root transcript. Recovery also requires evidence from the answering stream. */
export function confirmResume(
  snapshot: MeetingSnapshot,
  approval: MeetingApproval,
  runId: string,
  approved: boolean,
  valid = () => true
) {
  const s = ownSnapshot(snapshot, valid),
    rows = s && rootRows(s);
  if (
    !s ||
    !rows ||
    !approval ||
    !runId ||
    runId === approval.sourceRunId ||
    s.status !== 'idle' ||
    s.decision ||
    s.run?.id !== runId ||
    s.run.outcome !== 'success'
  )
    return undefined;
  const t = s.run.terminal;
  if (
    t?.type !== 'RUN_FINISHED' ||
    record(t)?.['subagentRunId'] !== undefined ||
    t.threadId !== approval.threadId ||
    t.runId !== runId ||
    t.outcome?.type !== 'success' ||
    !!t.outcome.pendingToolCallIds?.length ||
    !history(approval.transcript, rows)
  )
    return undefined;
  const ownedCalls = submitCalls(approval.transcript),
    calls = submitCalls(rows),
    results = rows.filter(
      (m) => m.role === 'tool' && m.toolCallId === approval.toolCallId
    ),
    pending = ownedCalls.filter(
      (c) =>
        c.id !== approval.toolCallId &&
        !approval.transcript.some(
          (m) => m.role === 'tool' && m.toolCallId === c.id
        )
    );
  if (pending.length > 1) return undefined;
  for (const call of pending) {
    const lookup = rows.filter(
      (m) => m.role === 'tool' && m.toolCallId === call.id
    );
    if (
      call.function.name !== 'check_availability' ||
      !lookupArgs(parse(call.function.arguments)) ||
      lookup.length !== 1 ||
      lookup[0].role !== 'tool' ||
      lookup[0].error ||
      !boundedText(lookup[0].content, 100000)
    )
      return undefined;
  }
  const expected = approved
    ? `Meeting booked for ${approval.meeting.slot}: ${approval.meeting.topic}`
    : `The human declined. Meeting NOT booked: ${approval.meeting.topic}`;
  if (
    results.length !== 1 ||
    results[0].role !== 'tool' ||
    results[0].error ||
    !boundedText(results[0].content, 100000) ||
    rows.some(
      (m) =>
        m.role === 'user' && !approval.transcript.some((p) => p.id === m.id)
    ) ||
    rows.some(
      (m) =>
        m.role === 'tool' &&
        m.toolCallId !== approval.toolCallId &&
        !approval.transcript.some((p) => p.id === m.id) &&
        !pending.some((c) => c.id === m.toolCallId)
    ) ||
    calls.some((c) => !ownedCalls.some((p) => p.id === c.id)) ||
    !valid()
  )
    return undefined;
  const receipt = readReceipt(results[0].content, approval, approved);
  if (!receipt || !valid()) return undefined;
  return Object.freeze({
    transcript: rows,
    result: expected,
    receipt,
    row: results[0],
  });
}
