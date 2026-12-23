import { signal, type Signal } from '@angular/core';

/** One finding about an A2UI message, as the development record holds it. */
export interface ɵA2uiReportFinding {
  readonly severity: 'error' | 'warning';
  readonly code: string;
  /** A sentence describing what is wrong. */
  readonly text: string;
  readonly path: string;
  readonly line?: number;
  readonly surfaceId?: string;
  readonly componentId?: string;
  /** The offending line of the message, cut to 500 characters. Only when `line` is set. */
  readonly source?: string;
}

/** What one message component reports about its message. */
export interface ɵA2uiMessageReport {
  readonly key: string;
  readonly label: string;
  readonly status: 'streaming' | 'checked';
  /** At most 50. */
  readonly findings: readonly ɵA2uiReportFinding[];
  /** Findings past the first 50. */
  readonly omitted: number;
}

const limit = 100;
// Pure, so a bundler drops the record when unused: a top-level call counts as a side effect.
const reports = /* @__PURE__ */ (() =>
  signal<readonly ɵA2uiMessageReport[]>([]))();

/** The reports of the message components on this page. Written in development builds only. */
export const ɵa2uiMessageReports: Signal<readonly ɵA2uiMessageReport[]> =
  /* @__PURE__ */ (() => reports.asReadonly())();

/** Replaces the entry with the same key in place, else appends. Keeps the latest 100 entries. */
export function ɵwriteA2uiMessageReport(report: ɵA2uiMessageReport): void {
  reports.update((current) =>
    current.some((entry) => entry.key === report.key)
      ? current.map((entry) => (entry.key === report.key ? report : entry))
      : [...current, report].slice(-limit)
  );
}

export function ɵremoveA2uiMessageReport(key: string): void {
  reports.update((current) =>
    current.some((entry) => entry.key === key)
      ? current.filter((entry) => entry.key !== key)
      : current
  );
}
