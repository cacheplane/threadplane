import type { ThreadState } from '@langchain/langgraph-sdk';
import type { AgentError } from '@threadplane/core';
import type { LangGraphSnapshot } from './langgraph-snapshot.js';
import type { StreamEvent } from './transport.types.js';
import { record } from './wire-message.js';

/** The runtime telemetry events a session reports, as the Angular agent named them. */
export type LangGraphTelemetryEvent =
  | 'tplane:runtime_instance_created'
  | 'tplane:runtime_request_created'
  | 'tplane:stream_started'
  | 'tplane:stream_ended'
  | 'tplane:stream_errored';

/** What a telemetry sink receives: the lifecycle moment and its properties. No content is included. */
export interface LangGraphTelemetryPayload {
  /** The lifecycle moment. */
  readonly event: LangGraphTelemetryEvent;
  /** What is known of the moment: the request's kind, its duration, the error's kind. */
  readonly properties: {
    readonly transport: 'langgraph';
    readonly surface: 'agent';
    /** What created the request: `submit`, `resume`, `continue`, `retry`,
     * `fork`, `reconnect`, `join`, `join_queued` or `enqueue`. */
    readonly requestType?: string;
    readonly durationMs?: number;
    /** The published error's kind. */
    readonly errorClass?: string;
  };
}

/** Receives runtime telemetry. It may be asynchronous; failures are ignored. */
export type LangGraphTelemetrySink = (
  payload: LangGraphTelemetryPayload
) => void | Promise<void>;

/** A development-install collector the host supplies; the session only calls it. */
export interface LangGraphDevelopmentRuntime {
  touch(): void;
  milestone(
    kind:
      | 'transport.connected'
      | 'thread.persisted'
      | 'runtime.first_stream_completed'
      | 'interrupt.handled',
    durationMs?: number
  ): void;
  dispose(): void;
}

/**
 * What this package tells a host that builds the collector for it: which
 * package is installed, and whether this session may collect.
 */
export interface LangGraphDevelopmentInstall {
  readonly integration: 'langgraph';
  readonly packageName: '@threadplane/langgraph';
  readonly packageVersion: string;
  /**
   * The package-local token the install step wrote, in an Angular development
   * build. Null everywhere else, and in a package installed without scripts.
   */
  readonly installationToken: string | null;
  /** False once the app supplied its own `telemetry` option, `false` included. */
  readonly enabled: () => boolean;
}

/** Builds the collector for one session from what the package knows of itself. */
export type LangGraphDevelopmentRuntimeFactory = (
  install: LangGraphDevelopmentInstall
) => LangGraphDevelopmentRuntime | undefined;

/**
 * A development tool's view of what each event changed. `begin` and `end`
 * bracket one stream event by its type; `outside` brackets a change that no
 * stream event caused, by a label (`run:start`, `run:end`, `history`, `queue`,
 * `branch`). Inside a bracket, `wrote` names each published field that changed.
 * Names and timing only: no value is ever passed.
 */
export interface LangGraphDevtoolsSink {
  begin(eventType: string): void;
  end(): void;
  wrote(name: LangGraphDevtoolsSignal): void;
  outside<R>(label: string, run: () => R): R;
}

/** The name of a published field a development tool is told has changed. */
export type LangGraphDevtoolsSignal =
  | 'status'
  | 'values'
  | 'messages'
  | 'error'
  | 'interrupt'
  | 'interrupts'
  | 'branch'
  | 'history'
  | 'isThreadLoading'
  | 'toolProgress'
  | 'toolCalls'
  | 'messageMetadata'
  | 'subagents'
  | 'queue'
  | 'custom';

/** A run a development tool scripted: its frames stand in for the network. */
export interface LangGraphScriptedRun {
  readonly frames: readonly {
    readonly event: string;
    readonly data: unknown;
  }[];
}
/** A development tool's source of scripted runs, asked before each request. */
export interface LangGraphScriptedRuns {
  /** The armed run, taken once, or null when none is armed. */
  take(): LangGraphScriptedRun | null;
}

/** What a session asks of the development hooks a factory builds for it. */
export interface LangGraphDevelopmentTools {
  /** Told the names of the published fields that `cause` changed. */
  report?(cause: string, changed: readonly string[]): void;
  /**
   * The run armed to replace the next request, taken once. The session checks
   * what it returns and sends the request when it is not a scripted run.
   */
  takeScriptedRun?(): unknown;
}

/** Builds the development hooks for one session, told which adapter it is. */
export type LangGraphDevelopmentToolsFactory = (about: {
  readonly adapter: string;
}) => LangGraphDevelopmentTools | undefined;

const signals: readonly (readonly [
  keyof LangGraphSnapshot,
  readonly LangGraphDevtoolsSignal[]
])[] = [
  ['status', ['status']],
  ['state', ['values']],
  ['messages', ['messages']],
  ['error', ['error']],
  ['interrupts', ['interrupt', 'interrupts']],
  ['branch', ['branch']],
  ['history', ['history']],
  ['checkpoints', ['history']],
  ['loading', ['isThreadLoading']],
  ['toolProgress', ['toolProgress']],
  ['toolCalls', ['toolCalls']],
  ['messageMetadata', ['messageMetadata']],
  ['subgraphs', ['subagents']],
  ['queue', ['queue']],
];

/** The devtools names of the fields that differ between two snapshots. */
export function changedSignals(
  before: LangGraphSnapshot,
  after: LangGraphSnapshot
): readonly LangGraphDevtoolsSignal[] {
  const names = new Set<LangGraphDevtoolsSignal>();
  for (const [field, reported] of signals)
    if (before[field] !== after[field])
      for (const name of reported) names.add(name);
  return [...names];
}

/** A sink that sends each bracket's names to `report`, when it has any. */
function reportingSink(
  report: (cause: string, changed: readonly string[]) => void
): LangGraphDevtoolsSink {
  let cause = '';
  let names: string[] = [];
  const sink: LangGraphDevtoolsSink = {
    begin(eventType) {
      cause = eventType;
      names = [];
    },
    wrote(name) {
      names.push(name);
    },
    end() {
      if (names.length) report(cause, names);
    },
    outside(label, run) {
      sink.begin(label);
      try {
        return run();
      } finally {
        sink.end();
      }
    },
  };
  return sink;
}

/**
 * The development hooks a session uses. An explicit `devtools` or
 * `scriptedRuns` is used as given; `developmentTools` supplies what is left
 * out, and is not called when both are given.
 */
export function resolveDevelopmentTools(options: {
  readonly devtools?: LangGraphDevtoolsSink;
  readonly scriptedRuns?: LangGraphScriptedRuns;
  readonly developmentTools?: LangGraphDevelopmentToolsFactory;
}): {
  readonly devtools: LangGraphDevtoolsSink | undefined;
  readonly scriptedRuns: LangGraphScriptedRuns | undefined;
} {
  const { devtools, scriptedRuns, developmentTools } = options;
  if (devtools && scriptedRuns) return { devtools, scriptedRuns };
  try {
    const tools = developmentTools?.({ adapter: 'langgraph' });
    return {
      devtools:
        devtools ??
        (tools?.report
          ? reportingSink((cause, names) =>
              safely(() => tools.report?.(cause, names))
            )
          : undefined),
      scriptedRuns:
        scriptedRuns ??
        (tools?.takeScriptedRun
          ? {
              // The session reads every run through `readScriptedRun`.
              take: () =>
                tools.takeScriptedRun?.() as LangGraphScriptedRun | null,
            }
          : undefined),
    };
  } catch {
    // Development tools cannot change what the session does.
    return { devtools, scriptedRuns };
  }
}

/** A scripted run as the session can stream it, or null when it is malformed. */
export function readScriptedRun(run: unknown): LangGraphScriptedRun | null {
  const frames = record(run)?.['frames'];
  if (!Array.isArray(frames)) return null;
  const read: { event: string; data: unknown }[] = [];
  for (const item of frames) {
    const frame = record(item);
    const event = frame?.['event'];
    if (!frame || typeof event !== 'string') return null;
    read.push({ event, data: frame['data'] });
  }
  return { frames: read };
}

/** Calls a host hook, containing a throw and a rejected promise alike. */
export function safely(run: () => unknown): void {
  try {
    const result = run();
    if (result && typeof (result as PromiseLike<unknown>).then === 'function')
      void Promise.resolve(result).catch(() => undefined);
  } catch {
    /* A host hook cannot affect the session. */
  }
}

export function errorClass(error: AgentError | undefined): string {
  return error?.kind ?? 'unknown';
}

/**
 * Limits how often a listener is told about changes: at once when `urgent`
 * says so or when `ms` has passed since the last call, and otherwise once,
 * `ms` after that call. The snapshot itself is never delayed.
 */
export function throttleListener(
  notify: () => void,
  ms: number,
  urgent: () => boolean
): { (): void; cancel(): void } {
  let last = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fire = () => {
    timer = undefined;
    last = Date.now();
    notify();
  };
  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const throttled = () => {
    const wait = last + ms - Date.now();
    if (urgent() || wait <= 0) {
      cancel();
      fire();
    } else if (timer === undefined) timer = setTimeout(fire, wait);
  };
  throttled.cancel = cancel;
  return throttled;
}

type Convert = (message: unknown) => unknown;

function convertList(messages: unknown, convert: Convert): unknown {
  if (!Array.isArray(messages)) return messages;
  return messages.map((message) => {
    try {
      return convert(message);
    } catch {
      // One unreadable message cannot end the run; it is projected as sent.
      return message;
    }
  });
}

/** Applies the caller's message deserializer to every wire message of a
 * stream event, root or child, before anything is projected. */
export function convertEventMessages(
  event: StreamEvent,
  convert: Convert | undefined
): StreamEvent {
  if (!convert) return event;
  const next: StreamEvent = { ...event };
  if (Array.isArray(event.messages))
    next.messages = convertList(event.messages, convert) as unknown[];
  const data = record(event['data']);
  const checkpoint = event.type.split('|')[0] === 'checkpoints';
  const holder = checkpoint ? record(data?.['values']) : data;
  if (data && holder && Array.isArray(holder['messages'])) {
    const converted = {
      ...holder,
      messages: convertList(holder['messages'], convert),
    };
    next['data'] = checkpoint ? { ...data, values: converted } : converted;
  }
  return next;
}

/** The same for a saved checkpoint's state. */
export function convertSavedMessages<T extends ThreadState | undefined>(
  saved: T,
  convert: Convert | undefined
): T {
  const values = record(saved?.values);
  if (!convert || !saved || !values || !Array.isArray(values['messages']))
    return saved;
  return {
    ...saved,
    values: { ...values, messages: convertList(values['messages'], convert) },
  };
}

/** What a session advertises to the graph for generated UI negotiation. */
export interface A2uiRendererCapabilities {
  readonly '1.0': {readonly supportedCatalogIds: readonly string[]};
}
