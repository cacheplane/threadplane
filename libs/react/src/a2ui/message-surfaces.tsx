'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  createA2uiMessageReader,
  type A2uiSurfaces,
} from '@threadplane/content/a2ui';
import type { RuntimeOptions } from '@threadplane/a2ui';
import { A2uiSurface, type SurfaceOptions } from './surface.js';
import { a2uiMessageReports } from '../devtools/a2ui-message-reports.js';
import {
  a2uiConsoleLine,
  describeA2uiMessage,
  isA2uiLineComplete,
} from './message-report.js';

declare const process: { readonly env: { readonly NODE_ENV?: string } };

/**
 * The A2UI content of one assistant message. `MessageA2uiContent` from
 * `@threadplane/react/chat`, which `renderA2ui` receives, fits as it is.
 */
export interface A2uiMessageContent {
  /** Identifies the message. A different ID starts over with empty surfaces. */
  readonly messageId?: string;
  /**
   * Newline-delimited A2UI envelopes: the message content after its
   * `---a2ui_JSON---` marker. It may grow while the message streams.
   */
  readonly source: string;
  /** True while the message is still streaming, when the last line may be incomplete. */
  readonly streaming: boolean;
  /** Shown while the message streams and no surface is live yet. */
  readonly skeleton?: ReactNode;
}

/** A cumulative chat message, runtime configuration and callbacks for its surfaces. */
export interface A2uiMessageSurfacesProps extends SurfaceOptions {
  readonly content: A2uiMessageContent;
  readonly runtime?: RuntimeOptions;
}

// Inspection applies the message a second time, and very wide surfaces take seconds.
const componentLimit = 500;
// Not useId: separately hydrated roots give the same ID, and the record is per page.
let reportCount = 0;

/** Whether the chat's reader keeps its session from one to the other. It compares them the same way. */
function sameRuntime(a: RuntimeOptions, b: RuntimeOptions): boolean {
  return (Object.keys({ ...a, ...b }) as (keyof RuntimeOptions)[]).every(
    (key) => key === 'send' || Object.is(a[key], b[key])
  );
}

/** Development only: says why a component's message was not drawn, on the console and in the record. */
function createMessageReporter(key: string) {
  // Only the last inspection is kept. It has no report when inspection threw.
  let last:
    | {
        source: string;
        runtime: RuntimeOptions;
        /** A complete line was refused, so appended text changes nothing. */
        rejected: boolean;
        report: ReturnType<typeof describeA2uiMessage> | undefined;
        /** Its console lines, as one string. */
        printed: string;
      }
    | undefined;
  /** The last source with too many components. Text that extends it has too many as well. */
  let tooLarge: string | undefined;

  function inspect(source: string, runtime: RuntimeOptions) {
    const lines: ['error' | 'warn', string][] = [];
    let report: ReturnType<typeof describeA2uiMessage> | undefined;
    try {
      report = describeA2uiMessage(source, runtime);
      for (const finding of report.findings)
        lines.push([
          finding.severity === 'error' ? 'error' : 'warn',
          a2uiConsoleLine(finding),
        ]);
      if (report.omitted)
        lines.push([
          'warn',
          `[threadplane] A2UI message: ${report.omitted} more ${
            report.omitted === 1 ? 'finding' : 'findings'
          } not shown.`,
        ]);
    } catch (error) {
      lines.push([
        'warn',
        `[threadplane] A2UI message could not be inspected: ${
          error instanceof Error ? error.message : String(error)
        }`,
      ]);
    }
    return { report, lines };
  }

  return {
    update(
      label: string,
      source: string,
      finished: boolean,
      runtime: RuntimeOptions
    ) {
      if (tooLarge !== undefined && source.startsWith(tooLarge)) {
        a2uiMessageReports.remove(key);
        return;
      }
      if (!finished) {
        const entry = a2uiMessageReports
          .getSnapshot()
          .find((report) => report.key === key);
        if (entry?.status !== 'streaming' || entry.label !== label)
          a2uiMessageReports.write({
            key,
            label,
            status: 'streaming',
            findings: [],
            omitted: 0,
          });
        return;
      }
      const previous = last;
      // A message that only grows past a complete bad line is refused there again.
      const changed =
        !previous ||
        !(
          source === previous.source ||
          (previous.rejected && source.startsWith(previous.source))
        );
      // New options start a new session in the chat, which may read the message differently.
      if (changed || !sameRuntime(previous.runtime, runtime)) {
        const components = source.split('"component"').length - 1;
        if (components > componentLimit) {
          console.warn(
            `[threadplane] A2UI message is too large to inspect in development (${components} components).`
          );
          tooLarge = source;
          last = undefined;
          a2uiMessageReports.remove(key);
          return;
        }
        const { report, lines } = inspect(source, runtime);
        const printed = JSON.stringify(lines);
        if (changed || printed !== previous.printed)
          for (const [level, line] of lines) console[level](line);
        const rejected = !!report?.findings.some(
          ({ severity, line }) =>
            severity === 'error' &&
            line !== undefined &&
            isA2uiLineComplete(source, line)
        );
        last = { source, runtime, rejected, report, printed };
      }
      if (!last?.report) {
        a2uiMessageReports.remove(key);
        return;
      }
      // Written again because streaming, or an effect replay, may have replaced or removed the entry.
      const entry = a2uiMessageReports
        .getSnapshot()
        .find((report) => report.key === key);
      if (
        entry?.status !== 'checked' ||
        entry.label !== label ||
        entry.findings !== last.report.findings
      )
        a2uiMessageReports.write({
          key,
          label,
          status: 'checked',
          ...last.report,
        });
    },
    dispose: () => a2uiMessageReports.remove(key),
  };
}

type MessageReporter = ReturnType<typeof createMessageReporter>;

/**
 * One reporter for the component's lifetime. It lives above the per-message
 * session, so a changed message ID relabels the entry instead of repeating it.
 */
function useDevelopmentReporter(): MessageReporter {
  const [reporter] = useState(() =>
    createMessageReporter(`a2ui-message-${++reportCount}`)
  );
  useEffect(() => reporter.dispose, [reporter]);
  return reporter;
}

function useProductionReporter(): undefined {
  // Production builds report nothing.
}

const useMessageReporter: () => MessageReporter | undefined =
  process.env.NODE_ENV !== 'production'
    ? useDevelopmentReporter
    : useProductionReporter;

function Surfaces({
  content,
  runtime,
  reporter,
  ...view
}: A2uiMessageSurfacesProps & { readonly reporter?: MessageReporter }) {
  const { messageId, source, streaming, skeleton } = content;
  const reader = useRef<ReturnType<typeof createA2uiMessageReader> | null>(
    null
  );
  const [result, setResult] = useState<{
    store: A2uiSurfaces;
    rejected: boolean;
  }>(() =>
    createA2uiMessageReader({
      ...runtime,
      readOnly: true,
      send: undefined,
    }).read(source, streaming)
  );
  useEffect(() => {
    const current = createA2uiMessageReader();
    reader.current = current;
    return () => {
      current.dispose();
      reader.current = null;
    };
  }, []);
  useEffect(() => {
    if (!reader.current) return;
    const options = runtime ?? {};
    const next = reader.current.read(source, streaming, options);
    setResult(next);
    // Written out in full so that a production build drops the report.
    if (process.env.NODE_ENV !== 'production')
      reporter?.update(
        messageId === undefined ? 'A2UI message' : `Message ${messageId}`,
        source,
        !streaming || next.rejected,
        options
      );
  }, [messageId, source, streaming, runtime, reporter]);
  if (result?.rejected)
    return <span role="status">This interactive message is unavailable.</span>;
  const surfaces = result?.store.getSnapshot().surfaces;
  if (!surfaces?.length) return streaming ? <>{skeleton}</> : null;
  return (
    <>
      {surfaces.map((surface) => (
        <A2uiSurface
          key={surface.surfaceId}
          {...view}
          surface={surface}
          surfaces={result?.store}
        />
      ))}
    </>
  );
}
/** Process completed JSONL frames in order. Changing the message ID releases the previous session. */
export function A2uiMessageSurfaces(props: A2uiMessageSurfacesProps) {
  const reporter = useMessageReporter();
  return (
    <Surfaces key={props.content.messageId} {...props} reporter={reporter} />
  );
}
