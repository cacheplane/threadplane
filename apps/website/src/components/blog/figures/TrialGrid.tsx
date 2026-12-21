import type { CSSProperties } from 'react';

export type TrialOutcome = 'pass' | 'early' | 'asked';

export interface TrialRow {
  label: string;
  cells: readonly TrialOutcome[];
}

const OUTCOMES: readonly TrialOutcome[] = ['pass', 'early', 'asked'];

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** "18 of 20 passed; 2 searched too early" */
export function trialSummary(cells: readonly TrialOutcome[], legend: Record<TrialOutcome, string>): string {
  const count = (outcome: TrialOutcome) => cells.filter((cell) => cell === outcome).length;
  const misses = OUTCOMES.filter((outcome) => outcome !== 'pass' && count(outcome) > 0).map(
    (outcome) => `${count(outcome)} ${lowerFirst(legend[outcome])}`,
  );
  return [`${count('pass')} of ${cells.length} passed`, ...misses].join('; ');
}

function split<T>(items: readonly T[], sizes: readonly number[]): T[][] {
  const parts: T[][] = [];
  let at = 0;
  for (const size of sizes) {
    parts.push(items.slice(at, at + size));
    at += size;
  }
  if (at < items.length) parts.push(items.slice(at));
  return parts;
}

/**
 * Trial results as a grid: one cell per trial, one row per version, with
 * the row's tally written out beside it.
 */
export function TrialGrid({
  rows,
  groups = [],
  legend,
  note,
}: {
  rows: readonly TrialRow[];
  groups?: readonly { label: string; size: number }[];
  legend: Record<TrialOutcome, string>;
  note?: string;
}) {
  const sizes = groups.map((group) => group.size);
  return (
    <div className="blog-trials">
      {groups.length > 0 ? (
        <div className="blog-trial-row blog-trial-head" aria-hidden="true">
          <span />
          <span className="blog-trial-groups">
            {groups.map((group) => (
              <span key={group.label} className="blog-trial-group-label" style={{ '--group-size': group.size } as CSSProperties}>
                {group.label}
              </span>
            ))}
          </span>
        </div>
      ) : null}
      {rows.map((row) => (
        <div key={row.label} className="blog-trial-row" role="group" aria-label={row.label}>
          <span className="blog-trial-label" aria-hidden="true">
            {row.label}
          </span>
          <span className="blog-trial-groups" aria-hidden="true">
            {split(row.cells, sizes).map((part, index) => (
              <span key={index} className="blog-trial-group" style={{ '--group-size': part.length } as CSSProperties}>
                {part.map((outcome, cell) => (
                  <span key={cell} className="blog-trial-cell" data-outcome={outcome} />
                ))}
              </span>
            ))}
          </span>
          <span className="blog-trial-summary">{trialSummary(row.cells, legend)}</span>
        </div>
      ))}
      <ul className="blog-trial-legend" aria-hidden="true">
        {OUTCOMES.map((outcome) => (
          <li key={outcome}>
            <span className="blog-trial-cell" data-outcome={outcome} />
            {legend[outcome]}
          </li>
        ))}
      </ul>
      {note ? <p className="blog-trial-note">{note}</p> : null}
    </div>
  );
}
