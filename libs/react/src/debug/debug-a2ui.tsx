import type {
  A2uiMessageReport,
  A2uiReportFinding,
} from '../devtools/a2ui-message-reports.js';

/** What became of a message, in a few words. */
export function a2uiOutcome(report: A2uiMessageReport): string {
  if (report.status === 'streaming') return 'Streaming…';
  const errors = report.findings.filter(({ severity }) => severity === 'error');
  if (errors.length > 0) {
    // An error on a line, or about no surface, rejects the whole message.
    if (
      errors.some(
        ({ line, surfaceId }) => line !== undefined || surfaceId === undefined
      )
    )
      return 'Not drawn';
    const surfaces = new Set(errors.map(({ surfaceId }) => surfaceId)).size;
    return surfaces === 1
      ? '1 surface not drawn'
      : `${surfaces} surfaces not drawn`;
  }
  // Errors are listed first, so with none here the omitted are warnings too.
  const warnings = report.findings.length + report.omitted;
  if (warnings === 0) return 'Drawn';
  return warnings === 1 ? 'Drawn, 1 warning' : `Drawn, ${warnings} warnings`;
}

/** The first line of a finding, after its severity. */
function findingDetail(finding: A2uiReportFinding): string {
  const { code, line, surfaceId, componentId } = finding;
  return [
    code,
    ...(line === undefined ? [] : [`line ${line}`]),
    ...(surfaceId === undefined ? [] : [`surface "${surfaceId}"`]),
    ...(componentId === undefined ? [] : [`component "${componentId}"`]),
  ].join(' · ');
}

function Finding({ finding }: { readonly finding: A2uiReportFinding }) {
  const error = finding.severity === 'error';
  return (
    <li className="tp-debug__a2ui-finding">
      <div>
        <span
          className={
            error
              ? 'tp-debug__a2ui-severity tp-debug__a2ui-severity--error'
              : 'tp-debug__a2ui-severity'
          }
        >
          <span aria-hidden="true">{error ? '✕' : '!'}</span>{' '}
          {error ? 'Error' : 'Warning'}
        </span>
        <span className="tp-debug__a2ui-detail">
          {` · ${findingDetail(finding)}`}
        </span>
      </div>
      {finding.path !== '/' && (
        <div className="tp-debug__a2ui-path">{finding.path}</div>
      )}
      <div>{finding.text}</div>
      {finding.source !== undefined && <pre>{finding.source}</pre>}
    </li>
  );
}

/** The record of this page's A2UI messages, newest first. The prop is not mutated. */
export function DebugA2ui({
  reports,
}: {
  readonly reports: readonly A2uiMessageReport[];
}) {
  return (
    <ul className="tp-debug__a2ui">
      {[...reports].reverse().map((report) => (
        <li key={report.key} className="tp-debug__a2ui-report">
          <h3>{report.label}</h3>
          <p className="tp-debug__a2ui-outcome">{a2uiOutcome(report)}</p>
          {report.status === 'checked' && report.findings.length === 0 && (
            <p className="tp-debug__a2ui-clean">No problems found.</p>
          )}
          {report.findings.length > 0 && (
            <ul className="tp-debug__a2ui-findings">
              {report.findings.map((finding, index) => (
                <Finding key={index} finding={finding} />
              ))}
            </ul>
          )}
          {report.omitted > 0 && (
            <p className="tp-debug__a2ui-omitted">
              {`${report.omitted} more ${
                report.omitted === 1 ? 'finding' : 'findings'
              } not shown.`}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
