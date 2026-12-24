/** A closed question a decision model answers. */
export type DecisionQuestion =
  | {
      readonly type: 'yesNo';
      readonly ask: string;
      readonly yes?: string;
      readonly no?: string;
    }
  | {
      readonly type: 'choice';
      readonly ask: string;
      readonly options: Readonly<Record<string, string>>;
    }
  | {
      readonly type: 'score';
      readonly ask: string;
      readonly levels: readonly string[];
    };

/**
 * A decision model's answer to one question.
 *
 * `probability` is the probability of yes. `score.score` is the
 * probability-weighted position and may fall between levels. `confidence` is
 * passed through from the provider when it gives one and is never used by
 * Threadplane's policy helpers.
 */
export type DecisionAnswer =
  | { readonly type: 'yesNo'; readonly probability: number }
  | {
      readonly type: 'choice';
      readonly choice: string;
      readonly probabilities: Readonly<Record<string, number>>;
      readonly confidence?: number;
    }
  | {
      readonly type: 'score';
      readonly score: number;
      /** Keyed by the zero-based level positions as strings (`"0"` is the lowest level). */
      readonly probabilities: Readonly<Record<string, number>>;
      readonly confidence?: number;
    };

/** What a decision's policy did with the answers. */
export interface DecisionOutcome {
  readonly status: 'acted' | 'suggested' | 'abstained' | 'failed';
  /** What the policy selected: a route, component ids, a destination. */
  readonly selected?: readonly string[];
  /** Why not acted: 'low_confidence', 'none_fits', 'error', 'timeout', or an app's own word. */
  readonly reason?: string;
}

/**
 * One recorded model decision. A record never holds the decision's input.
 * Keys are camelCase in stored state in every language.
 */
export interface AgentDecision {
  readonly id: string;
  readonly name: string;
  readonly version?: string;
  /** Where it was asked. */
  readonly site: 'run' | 'client';
  readonly answers: Readonly<Record<string, DecisionAnswer>>;
  readonly outcome: DecisionOutcome;
  /** The model id the provider resolved, and the provider's request id. */
  readonly model?: string;
  readonly requestId?: string;
  readonly latencyMs?: number;
  readonly inputTokens?: number;
  /** ISO 8601 time the answer arrived. */
  readonly at: string;
  /** Optional correlation with the transcript. */
  readonly messageId?: string;
  readonly toolCallId?: string;
  /** Present only when the asker opted in, for debugging. */
  readonly questions?: Readonly<Record<string, DecisionQuestion>>;
}

const STATUSES = new Set<string>(['acted', 'suggested', 'abstained', 'failed']);

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isRecord(entry: unknown): entry is AgentDecision {
  if (!isObject(entry)) return false;
  const { id, name, answers, outcome } = entry;
  return (
    typeof id === 'string' &&
    typeof name === 'string' &&
    isObject(answers) &&
    isObject(outcome) &&
    typeof outcome['status'] === 'string' &&
    STATUSES.has(outcome['status'])
  );
}

/**
 * Reads model decisions from agent state: the `decisions` list a decision
 * helper writes, oldest first. Entries that are not records (no string `id`
 * and `name`, no `answers` object, no valid `outcome.status`) are skipped, and
 * valid records are returned as they are. Undefined when the state holds no
 * such list.
 */
export function agentDecisionsFromState(
  state: unknown
): readonly AgentDecision[] | undefined {
  if (!state || typeof state !== 'object') return undefined;
  const decisions = (state as { decisions?: unknown }).decisions;
  if (!Array.isArray(decisions)) return undefined;
  return decisions.filter(isRecord);
}
