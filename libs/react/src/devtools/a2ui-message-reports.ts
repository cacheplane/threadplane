/** One finding about an A2UI message, as the development record holds it. */
export interface A2uiReportFinding {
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
export interface A2uiMessageReport {
  readonly key: string;
  readonly label: string;
  readonly status: 'streaming' | 'checked';
  /** At most 50. */
  readonly findings: readonly A2uiReportFinding[];
  /** Findings past the first 50. */
  readonly omitted: number;
}

const limit = 100;
let reports: readonly A2uiMessageReport[] = [];
const listeners = new Set<() => void>();

function publish(next: readonly A2uiMessageReport[]): void {
  reports = next;
  for (const listener of listeners) listener();
}

/** The reports of the message components on this page. Written in development builds only. */
export const a2uiMessageReports = {
  /** The same array until the next write or remove. */
  getSnapshot(): readonly A2uiMessageReport[] {
    return reports;
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  /** Replaces the entry with the same key in place, else appends. Keeps the latest 100 entries. */
  write(report: A2uiMessageReport): void {
    publish(
      reports.some((entry) => entry.key === report.key)
        ? reports.map((entry) => (entry.key === report.key ? report : entry))
        : [...reports, report].slice(-limit)
    );
  },
  remove(key: string): void {
    if (reports.some((entry) => entry.key === key))
      publish(reports.filter((entry) => entry.key !== key));
  },
};
