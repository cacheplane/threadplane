import type { AgentDecision } from '@threadplane/core';

/** The decision this example records. */
const DECISION_NAME = 'choose-components';

export interface OfferedRow {
  readonly name: string;
  readonly probability: number | undefined;
  readonly offered: boolean;
}

/**
 * What the newest `choose-components` record says about each component.
 *
 * `rows` follow the catalog order. Unless the decision acted, every component
 * was offered. When it acted, a component was offered if the policy selected
 * it or if the decision model gave no answer for it.
 */
export function offeredView(
  decisions: readonly AgentDecision[] | undefined,
  catalog: readonly string[],
): {
  readonly status: 'none' | 'acted' | 'abstained' | 'failed';
  readonly reason?: string;
  readonly rows: readonly OfferedRow[];
} {
  const record = [...(decisions ?? [])]
    .reverse()
    .find((decision) => decision.name === DECISION_NAME);
  const status =
    record === undefined
      ? 'none'
      : record.outcome.status === 'acted'
        ? 'acted'
        : record.outcome.status === 'failed'
          ? 'failed'
          : 'abstained';
  const selected = new Set(record?.outcome.selected ?? []);
  const rows = catalog.map((name): OfferedRow => {
    const answer = record?.answers[name];
    const probability =
      answer?.type === 'yesNo' && Number.isFinite(answer.probability)
        ? answer.probability
        : undefined;
    const offered =
      status !== 'acted' || selected.has(name) || answer === undefined;
    return { name, probability, offered };
  });
  const reason = record?.outcome.reason;
  return reason === undefined ? { status, rows } : { status, reason, rows };
}
