// Interrupt wire compatibility for the 1.x → 2.x @ag-ui/mastra bridge.
//
// The 1.x bridge spoke two interrupt dialects at once. A tool suspend sent a
// `CUSTOM on_interrupt` notice AND ended the run with the protocol's interrupt
// outcome; a resume was accepted either as top-level `RunAgentInput.resume`
// or as the (already deprecated) `forwardedProps.command`
// `{ resume, interruptEvent: { toolCallId, runId } }`.
//
// The 2.x bridge speaks only the protocol dialect: no notice, and
// `forwardedProps.command` is ignored — a command resume would run the turn
// again and suspend a second call instead of resuming the first.
//
// This service keeps the wire contract it has always served, so clients
// deployed against it (the `mastra-command` transport, and anything that
// reads the notice) keep working across the bridge upgrade and independently
// of deploy order:
// - `withNativeResume(input)` rewrites a command resume into the one
//   top-level `resume` entry the 2.x bridge reads.
// - `interruptNotices(event)` rebuilds the notice from the interrupt outcome,
//   to be written just ahead of that `RUN_FINISHED`.
//
// Both are pure and derive everything from fields the 2.x bridge documents:
// the interrupt id is `${runId}::${toolCallId}` (approval gates prefix
// `mastra-approval::`), and the suspend's round-trip data lives under
// `metadata.mastra`.

const APPROVAL_TYPE = 'mastra_tool_approval';
const APPROVAL_PREFIX = 'mastra-approval::';

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Rewrite a legacy `forwardedProps.command` resume as a top-level `resume`.
 *
 * Untouched (returned as is) when the request already carries top-level
 * `resume` entries (they win, as they did on 1.x), or when the command is
 * absent or incomplete (1.x ignored those too, and ran the turn normally).
 * A malformed `interruptEvent` is rejected the way 1.x rejected it.
 *
 * `command.resume === false` was the legacy way to decline; it maps to a
 * `cancelled` entry, which the 2.x bridge treats the same way: a suspend ends
 * the run without resuming, an approval gate is declined.
 *
 * @param {Record<string, unknown>} input parsed RunAgentInput.
 * @returns {Record<string, unknown>} `input`, or a copy with `resume` set.
 * @throws {Error} when `interruptEvent` is malformed or names no call.
 */
export function withNativeResume(input) {
  if (!isRecord(input)) return input;
  if (Array.isArray(input.resume) && input.resume.length > 0) return input;
  const command = isRecord(input.forwardedProps) ? input.forwardedProps.command : undefined;
  if (!isRecord(command) || command.resume === undefined || !command.interruptEvent) return input;

  let event = command.interruptEvent;
  if (typeof event === 'string') {
    try {
      event = JSON.parse(event);
    } catch {
      throw new Error('Invalid interruptEvent: malformed JSON');
    }
  }
  if (
    !isRecord(event) ||
    typeof event.toolCallId !== 'string' ||
    !event.toolCallId ||
    typeof event.runId !== 'string' ||
    !event.runId
  ) {
    throw new Error('Invalid interruptEvent: missing toolCallId or runId');
  }

  const prefix = event.type === APPROVAL_TYPE ? APPROVAL_PREFIX : '';
  const interruptId = `${prefix}${event.runId}::${event.toolCallId}`;
  const entry =
    command.resume === false
      ? { interruptId, status: 'cancelled' }
      : { interruptId, status: 'resolved', payload: command.resume };
  return { ...input, resume: [entry] };
}

/**
 * The `CUSTOM on_interrupt` notices for a bridge event: one per interrupt of
 * a `RUN_FINISHED` interrupt outcome that carries Mastra round-trip data, and
 * none for any other event. The value is the JSON string the 1.x bridge sent,
 * field for field.
 *
 * @param {Record<string, unknown>} event an AG-UI event from the bridge.
 * @returns {Array<{ type: 'CUSTOM', name: 'on_interrupt', value: string }>}
 */
export function interruptNotices(event) {
  if (event?.type !== 'RUN_FINISHED' || event.outcome?.type !== 'interrupt') return [];
  const interrupts = Array.isArray(event.outcome.interrupts) ? event.outcome.interrupts : [];
  const notices = [];
  for (const interrupt of interrupts) {
    const mastra = interrupt?.metadata?.mastra;
    if (!isRecord(mastra) || typeof interrupt.toolCallId !== 'string') continue;
    const value =
      mastra.type === APPROVAL_TYPE
        ? {
            type: APPROVAL_TYPE,
            toolCallId: interrupt.toolCallId,
            toolName: mastra.toolName,
            args: mastra.args,
            resumeSchema: mastra.resumeSchema,
            runId: mastra.runId,
          }
        : {
            type: 'mastra_suspend',
            toolCallId: interrupt.toolCallId,
            toolName: mastra.toolName,
            suspendPayload: mastra.suspendPayload,
            args: mastra.args,
            resumeSchema: mastra.resumeSchema,
            runId: mastra.runId,
          };
    notices.push({ type: 'CUSTOM', name: 'on_interrupt', value: JSON.stringify(value) });
  }
  return notices;
}
