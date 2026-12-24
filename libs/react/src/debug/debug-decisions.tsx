import type { AgentDecision } from '@threadplane/core';

interface AnswerLine {
  readonly id: string;
  readonly text: string;
}

interface DecisionRow {
  readonly key: string;
  readonly heading: string;
  readonly status: string;
  readonly detail: string;
  readonly answers: readonly AnswerLine[];
  readonly meta: readonly string[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function percent(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? `${Math.round(value * 100)}%`
    : '—';
}

function json(value: unknown): string {
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

/** `id percent` for each entry, in key order. */
function levels(probabilities: Record<string, unknown>): string[] {
  return Object.entries(probabilities).map(([id, p]) => `${id} ${percent(p)}`);
}

/** The line for one answer. Stored state may come from another build, so any shape is read defensively. */
function answerText(answer: unknown): string {
  if (!isObject(answer)) return json(answer);
  const type = answer['type'];
  if (type === 'yesNo' && Object.hasOwn(answer, 'probability'))
    return percent(answer['probability']);
  if (
    type === 'choice' &&
    typeof answer['choice'] === 'string' &&
    isObject(answer['probabilities'])
  ) {
    return [answer['choice'], ...levels(answer['probabilities'])].join(' · ');
  }
  if (
    type === 'score' &&
    typeof answer['score'] === 'number' &&
    Number.isFinite(answer['score']) &&
    isObject(answer['probabilities'])
  ) {
    return [
      answer['score'].toFixed(2),
      ...levels(answer['probabilities']),
    ].join(' · ');
  }
  return json(answer);
}

function toRow(record: AgentDecision, index: number): DecisionRow {
  const outcome: Partial<AgentDecision['outcome']> = isObject(record.outcome)
    ? record.outcome
    : {};
  const status = typeof outcome.status === 'string' ? outcome.status : 'unknown';
  const detail: string[] = [];
  if (Array.isArray(outcome.selected) && outcome.selected.length > 0)
    detail.push(outcome.selected.join(', '));
  if (
    status !== 'acted' &&
    typeof outcome.reason === 'string' &&
    outcome.reason
  )
    detail.push(outcome.reason);
  const answers = isObject(record.answers) ? Object.entries(record.answers) : [];
  const meta: string[] = [];
  if (record.model) meta.push(String(record.model));
  if (record.requestId) meta.push(String(record.requestId));
  if (typeof record.latencyMs === 'number' && Number.isFinite(record.latencyMs))
    meta.push(`${record.latencyMs} ms`);
  if (record.at) meta.push(String(record.at));
  return {
    key: `${record.id ?? ''}:${index}`,
    heading: record.version
      ? `${record.name} v${record.version}`
      : String(record.name),
    status,
    detail: detail.join(' · '),
    answers: answers.map(([id, answer]) => ({ id, text: answerText(answer) })),
    meta,
  };
}

/** A passive list of recorded model decisions, newest first. The prop is not mutated. */
export function DebugDecisions({
  decisions,
}: {
  readonly decisions: readonly AgentDecision[];
}) {
  const rows = decisions.map(toRow).reverse();
  if (rows.length === 0)
    return (
      <p className="tp-debug__decisions-empty">
        No model decisions recorded on this thread.
      </p>
    );
  return (
    <ul className="tp-debug__decisions">
      {rows.map((row) => (
        <li key={row.key} className="tp-debug__decision">
          <div className="tp-debug__decision-name">{row.heading}</div>
          <div className="tp-debug__decision-outcome">
            <span className="tp-debug__decision-status">{row.status}</span>
            {row.detail && <span> · {row.detail}</span>}
          </div>
          {row.answers.length > 0 && (
            <ul className="tp-debug__decision-answers">
              {row.answers.map((a) => (
                <li key={a.id}>
                  <span className="tp-debug__decision-qid">{a.id}</span>{' '}
                  {a.text}
                </li>
              ))}
            </ul>
          )}
          {row.meta.length > 0 && (
            <div className="tp-debug__decision-meta">{row.meta.join(' · ')}</div>
          )}
        </li>
      ))}
    </ul>
  );
}
