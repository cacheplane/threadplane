import { inspectA2uiMessage, type RuntimeOptions } from '@threadplane/a2ui';
import type { ɵA2uiReportFinding } from '@threadplane/angular/chat/shared';

const marker = '---a2ui_JSON---';
const findingLimit = 50;
const sourceLimit = 500;

/** The non-empty lines of a message, counted as `inspectA2uiMessage` counts them. */
function messageLines(source: string): string[] {
  const start = source.search(/\S/);
  const text =
    start >= 0 && source.startsWith(marker, start)
      ? source.slice(start + marker.length)
      : source;
  return text.split(/\r?\n/).filter((line) => line.trim());
}

/** Whether a newline follows the `line`-th non-empty line, so no more text can change it. */
export function isA2uiLineComplete(source: string, line: number): boolean {
  const ended = source.slice(0, source.lastIndexOf('\n') + 1);
  return messageLines(ended).length >= line;
}

/** The report rows for a finished message: the first 50 findings, errors before warnings, and how many more there are. */
export function describeA2uiMessage(
  source: string,
  runtime?: RuntimeOptions
): { findings: ɵA2uiReportFinding[]; omitted: number } {
  const inspected = inspectA2uiMessage(source, runtime);
  const all = [
    ...inspected.filter(({ severity }) => severity === 'error'),
    ...inspected.filter(({ severity }) => severity === 'warning'),
  ];
  const lines = all.length ? messageLines(source) : [];
  const findings = all
    .slice(0, findingLimit)
    .map(({ fix, ...finding }): ɵA2uiReportFinding => {
      const line =
        finding.line === undefined ? undefined : lines[finding.line - 1];
      return {
        ...finding,
        text: fix,
        ...(line === undefined ? {} : { source: line.slice(0, sourceLimit) }),
      };
    });
  return { findings, omitted: all.length - findings.length };
}

/** The console line for one finding. */
export function a2uiConsoleLine(finding: ɵA2uiReportFinding): string {
  const { severity, line, surfaceId, componentId, path, text } = finding;
  const surface =
    surfaceId === undefined ? 'message' : `surface "${surfaceId}"`;
  if (severity === 'warning') return `[threadplane] A2UI ${surface}: ${text}`;
  if (line === undefined)
    return `[threadplane] A2UI ${surface} not drawn: ${text}`;
  const component = componentId === undefined ? '' : ` ("${componentId}")`;
  return `[threadplane] A2UI message not drawn: line ${line}, ${path}${component}: ${text}`;
}
