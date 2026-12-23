'use client';
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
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
/** What the live reader last made of the message, and under which runtime. */
interface LiveRead {
  readonly rejected: boolean;
  readonly runtime: RuntimeOptions;
}

// Inspection applies the message a second time, and very wide surfaces take seconds.
const inspectionLimit = 200_000;
// Not useId: separately hydrated roots give the same ID, and the record is per page.
let reportCount = 0;

/** Development only: says why a component's message was not drawn, on the console and in the record. */
function createMessageReporter(key: string) {
  // Only the last inspection is kept. It has no report when the source was too
  // large or inspection threw.
  let last:
    | {
        source: string;
        /** A complete line was refused, so appended text changes nothing. */
        rejected: boolean;
        report: ReturnType<typeof describeA2uiMessage> | undefined;
      }
    | undefined;

  function inspect(source: string, runtime: RuntimeOptions) {
    if (source.length > inspectionLimit) {
      console.warn(
        `[threadplane] A2UI message is too large to inspect in development (${source.length} characters).`
      );
      return undefined;
    }
    try {
      const result = describeA2uiMessage(source, runtime);
      for (const finding of result.findings)
        console[finding.severity === 'error' ? 'error' : 'warn'](
          a2uiConsoleLine(finding)
        );
      if (result.omitted)
        console.warn(
          `[threadplane] A2UI message: ${result.omitted} more ${
            result.omitted === 1 ? 'finding' : 'findings'
          } not shown.`
        );
      return result;
    } catch (error) {
      console.warn(
        `[threadplane] A2UI message could not be inspected: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
      return undefined;
    }
  }

  return {
    update(
      label: string,
      source: string,
      finished: boolean,
      runtime: RuntimeOptions
    ) {
      if (!finished) {
        a2uiMessageReports.write({
          key,
          label,
          status: 'streaming',
          findings: [],
          omitted: 0,
        });
        return;
      }
      // A message that only grows past a complete bad line is refused there again.
      if (
        !last ||
        !(
          source === last.source ||
          (last.rejected && source.startsWith(last.source))
        )
      ) {
        const report = inspect(source, runtime);
        const rejected = !!report?.findings.some(
          ({ severity, line }) =>
            severity === 'error' &&
            line !== undefined &&
            isA2uiLineComplete(source, line)
        );
        last = { source, rejected, report };
      }
      // Written again because streaming, or an effect replay, may have replaced or removed the entry.
      if (last.report)
        a2uiMessageReports.write({
          key,
          label,
          status: 'checked',
          ...last.report,
        });
      else a2uiMessageReports.remove(key);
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

/** Runs after the effect that reads the message, so `read` is about this source. */
function useDevelopmentReport(
  reporter: MessageReporter | undefined,
  { messageId, source, streaming }: A2uiMessageContent,
  read: RefObject<LiveRead>,
  result: unknown
): void {
  const label =
    messageId === undefined ? 'A2UI message' : `Message ${messageId}`;
  useEffect(() => {
    const { rejected, runtime } = read.current;
    reporter?.update(label, source, !streaming || rejected, runtime);
  }, [reporter, label, source, streaming, read, result]);
}

function useProductionReport(): void {
  // Production builds report nothing.
}

const useMessageReporter: () => MessageReporter | undefined =
  process.env.NODE_ENV !== 'production'
    ? useDevelopmentReporter
    : useProductionReporter;

const useMessageReport: typeof useDevelopmentReport =
  process.env.NODE_ENV !== 'production'
    ? useDevelopmentReport
    : useProductionReport;

function Surfaces({
  content,
  runtime,
  reporter,
  ...view
}: A2uiMessageSurfacesProps & { readonly reporter?: MessageReporter }) {
  const { source, streaming, skeleton } = content;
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
  const read = useRef<LiveRead>({ rejected: false, runtime: {} });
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
    read.current = { rejected: next.rejected, runtime: options };
    setResult(next);
  }, [source, streaming, runtime]);
  useMessageReport(reporter, content, read, result);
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
