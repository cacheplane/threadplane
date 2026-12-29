import { createHash } from 'node:crypto';
import type { Recorded } from './budget.mts';
import type { CollectionSettings, Turn } from './generate.mts';

/** A revised collection depends on the original policy as well as the reviewer. */
export function revisionSettings(
  source: Partial<CollectionSettings>, requestedModel: string, requestedEffort: string, instructions: string, request: string
): CollectionSettings {
  const snapshot = [
    'revise', source.instructionDigest, source.requestedModel, source.requestedEffort,
    requestedModel, requestedEffort, instructions, request,
  ];
  const instructionDigest = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
  return { requestedModel, requestedEffort, instructionDigest };
}

type Revision = Pick<Turn, 'text' | 'model' | 'effort' | 'tokens'>;

/** The original plan and stream marks describe the draft alone. Only costs and elapsed time accumulate. */
export function revisedReply(
  source: Turn, result: Recorded<Revision | string>, model: string, instructions: string, capture: boolean
) {
  const { value, ms, error, requestKeys, usage } = result;
  // Earlier journal entries kept only the output text.
  const answer = typeof value === 'string' ? { text: value } : value;
  const prior = source.usage;
  return {
    question: source.question, text: error ? source.text : answer?.text ?? source.text,
    error: error ?? source.error, marks: [], ms: source.ms + ms, reviseMs: ms,
    model: answer?.model ?? model, effort: answer?.effort, tokens: answer?.tokens,
    instructions: capture ? instructions : undefined, instructionUnits: instructions.length,
    requestKeys: [...(source.requestKeys ?? []), ...requestKeys],
    // With a legacy draft the total is unknown. Preserve the revision debit separately.
    revisionUsage: usage,
    usage: prior && {
      calls: prior.calls + usage.calls,
      inputTokens: prior.inputTokens + usage.inputTokens,
      outputTokens: prior.outputTokens + usage.outputTokens,
      costMicros: prior.costMicros + usage.costMicros,
      estimated: prior.estimated || usage.estimated,
    },
  };
}
