import {
  agentDecisionsFromState,
  ɵsnapshotGetter,
  type AnswerUiReceiver,
  agentPlanFromState,
  completeDelivery,
  projectErrorDiagnostic,
  readState,
  STOPPED_TOOL_RESULT,
  type InferState,
  type StateDeclaration,
  type AgentClientTools,
  type AgentError,
  type AgentErrorDiagnostic,
  type AgentInputBlock,
  type AgentInterruptResponse,
  type AgentMessageVersions,
  type AgentSession,
  type AgentSessionCustomEvent,
  type ClientToolResult,
  type ClientToolSpec,
  type CompleteOutcome,
  type ContentBlock,
  type PlainValue,
  type ToolCall,
  type ToolContract,
} from '@threadplane/core';
import type {
  CheckedTools,
  ClientToolContinuationLimitEvent,
  ClientToolContinuationPolicy,
  FunctionToolDefinition,
  ToolContracts,
  ToolExecutionStore,
} from '@threadplane/core/tools';
import type { ThreadState } from '@langchain/langgraph-sdk';
import { ɵcreateAnswerUiControls } from '@threadplane/core/tools';
import {
  FetchStreamTransport,
  bindAnswerUiControls,
  takeAnswerUiControls,
  normalizeSdkEvent,
} from './fetch-stream.transport.js';
import {
  changedSignals,
  convertEventMessages,
  convertSavedMessages,
  errorClass,
  readScriptedRun,
  resolveDevelopmentTools,
  safely,
  throttleListener,
  type A2uiRendererCapabilities,
  type LangGraphDevelopmentRuntime,
  type LangGraphDevelopmentRuntimeFactory,
  type LangGraphDevelopmentToolsFactory,
  type LangGraphDevtoolsSink,
  type LangGraphScriptedRuns,
  type LangGraphTelemetryEvent,
  type LangGraphTelemetrySink,
} from './session-hooks.js';
export type {
  A2uiRendererCapabilities,
  LangGraphDevelopmentInstall,
  LangGraphDevelopmentRuntime,
  LangGraphDevelopmentRuntimeFactory,
  LangGraphDevelopmentTools,
  LangGraphDevelopmentToolsFactory,
  LangGraphDevtoolsSignal,
  LangGraphDevtoolsSink,
  LangGraphScriptedRun,
  LangGraphScriptedRuns,
  LangGraphTelemetryEvent,
  LangGraphTelemetryPayload,
  LangGraphTelemetrySink,
} from './session-hooks.js';
import {
  initialMessageState,
  messageBaseline,
  reduceMessages,
  type MessageState,
} from './message-reducer.js';
import { rowsOf, withRows } from './shared-transcript.js';
import { createReasoningTimer } from './reasoning-timing.js';
import {
  observeHistoryWireMessages,
  observeMessageMetadata,
  observeToolProgress,
  observeUsage,
  observeWireMessages,
  projectUsage,
  projectWireMessages,
  type UsageObservation,
  type WireMessages,
} from './raw-data.js';
export {
  getToolCalls,
  langGraphToolCalls,
  type LangGraphToolCallWithResult,
} from './raw-data.js';
import {
  createLifecycleRecorder,
  type LangGraphLifecycleSource,
} from './lifecycle.js';
import { createPublication } from './publication.js';
import {
  observeHistoryInvocations,
  projectHistory,
} from './history-projection.js';
import { projectCheckpointHistory } from './checkpoint-history.js';
import {
  projectBranchTree,
  projectCheckpoints,
  projectMessageCheckpoints,
  selectBranch as selectBranchCheckpoints,
  type LangGraphBranchTree,
  type LangGraphCheckpoint,
} from './checkpoint-tree.js';
import {
  branchOf,
  projectMessageVersions,
  publishedBranch,
  resolveBranch,
  versionPath,
} from './message-versions.js';
export {
  selectBranch,
  type LangGraphBranchFork,
  type LangGraphBranchNode,
  type LangGraphBranchTree,
  type LangGraphCheckpoint,
} from './checkpoint-tree.js';
import type {
  LangGraphMessageMetadata,
  LangGraphPublication,
  LangGraphToolProgress,
  LangGraphWireInterrupt,
  LangGraphSnapshot,
  LangGraphState,
  LangGraphSubgraph,
} from './langgraph-snapshot.js';
import { projectHistoryValues, projectValues } from './values-projection.js';
import {
  identifyInterrupts,
  projectHistoryInterrupts,
  projectInterrupts,
  resumeValue,
} from './interrupt-projection.js';
import { ownMessage, ownSubgraphs, ownValue, sameError } from './ownership.js';
import {
  initialStreamingToolCalls,
  observeStreamingToolCalls,
  projectStreamingToolCalls,
} from './streaming-tool-calls.js';
import { captureInputBlocks } from './content-blocks.js';
import {
  captureDelegationBinding,
  DEFAULT_SUBAGENT_TOOL_NAMES,
  delegationCallIds,
  mapChildExecutions,
  relateSubgraphs,
  restoredDelegation,
  type ChildExecution,
} from './delegation-projection.js';
import {
  captureStreamEvent,
  initialSubgraphs,
  projectSubgraphs,
  rebaseSubgraphs,
  settleSubgraphs,
  type SubgraphObservation,
} from './subgraph-projection.js';
import {
  captureInputState,
  captureSubmitInput,
  createContinuationPayload,
  createSubmitPayload,
  type LangGraphInputState,
  type LangGraphSubmitInput,
  type LangGraphSubmitState,
  type WireContent,
} from './submit-input.js';
export type {
  LangGraphInputState,
  LangGraphSubmitInput,
  LangGraphSubmitState,
} from './submit-input.js';
import {
  captureRunOptions,
  type CapturedRunOptions,
  type LangGraphRunOptions,
} from './run-options.js';
export type {
  LangGraphRunOptions,
  LangGraphRunSettings,
} from './run-options.js';
export {
  createLangGraphThreadDirectory,
  type LangGraphThreadDirectory,
  type LangGraphThreadDirectoryOptions,
  type LangGraphThreadsClient,
} from './thread-directory.js';
export { createLangGraphProjectStore } from './project-store.js';
export type { ProjectStore } from './project-store.js';
export type {
  LangGraphLifecycle,
  LangGraphLifecycleSource,
} from './lifecycle.js';
import {
  advanceCursor,
  captureRun,
  rebaseRun,
  type RunEvidence,
} from './run-recovery.js';
import type { LangGraphSubmitOptions } from './transport.types.js';
import {
  createSafeRequestError,
  isUnansweredRunCreation,
  type RuntimeOperationFailureReporter,
} from './operation-errors.js';
import { buildDevelopmentRuntime } from './development-install.js';
import { createToolPersistence } from './tool-persistence.js';
import { hasInvocationConflict } from './tool-invocations.js';
import { observeInvocation } from './tool-invocations.js';
import {
  assertResumeCheckpoint,
  captureCheckpoint,
  captureCheckpointEvent,
  captureCheckpointState,
  captureCompletedCheckpoint,
  confirmCheckpoint,
  type CheckpointCandidate,
  type CheckpointReference,
  type OwnedCheckpointPosition,
} from './checkpoint-authority.js';
import {
  beginCheckpointEffect,
  readyCheckpoint,
  uncertainCheckpoint,
  type CheckpointOwner,
} from './checkpoint-state.js';
import { assertCheckpointToolEvidence } from './checkpoint-tool-evidence.js';
import {
  failureProjection,
  finalizeProjection,
  interruptionError,
  unansweredError,
  notSentError,
  isTranscriptEvent,
  projectStream,
  record,
  type StreamProjection,
} from './stream-projection.js';
import { roleOf } from './wire-message.js';
import type {
  AgentTransport,
  LangGraphClientOptions,
  StreamEvent,
} from './transport.types.js';
import {
  cancelledResult,
  captureTools,
  createToolBuffer,
  executeTool,
  resultCall,
} from './function-tools.js';

/** What `createSession` takes: the assistant, the thread and how to reach the backend. */
export interface SessionOptions {
  /** Only for an app-owned, verified receiver in front of the native API. */
  readonly answerUiControls?: AnswerUiReceiver;
  /** The assistant, or graph name, each run is created for. */
  readonly assistantId: string;
  /** The thread this session belongs to. Omit it, or pass null, to start an
   * empty session that creates its thread on the first submit. That requires
   * `transport.createThread`, which the owned SDK transport provides. */
  readonly threadId?: string | null;
  /** Called once with the id of the thread this session created. Never called
   * when `threadId` is given. A throwing callback does not affect the run. */
  readonly onThreadId?: (threadId: string) => void;
  /** A transport to use in place of the SDK transport the session would own. */
  readonly transport?: AgentTransport;
  /** The LangGraph API base the owned SDK transport calls. A supplied transport ignores it. */
  readonly apiUrl?: string;
  /** The owned SDK transport defaults maxRetries to 0: an ambiguous failed
   * run-creation POST must not silently create another run. A supplied numeric
   * maxRetries explicitly opts into SDK request retries. Custom transports own
   * their retry policy; joining a known run is separate from replaying submit. */
  readonly clientOptions?: LangGraphClientOptions | undefined;
  /** Where client-tool executions are recorded, for a session created with tools. */
  readonly executionStore?: ToolExecutionStore;
  /**
   * How many consecutive client-tool groups one submit runs automatically
   * (default 10; 0 removes the limit). A blocked group's calls settle with a
   * limit error and the run ends without another request.
   */
  readonly continuationPolicy?: ClientToolContinuationPolicy;
  /**
   * The graph state's type: `type<T>()` to declare it, or a Standard Schema,
   * such as a Zod object, to also check each state the backend reports. A state
   * the schema rejects is withheld and described in `snapshot.stateIssues`.
   */
  readonly stateType?: StateDeclaration;
  /**
   * Node names whose streamed message chunks enter the transcript. Omit it to
   * accept every root node. Use it when a graph has side-effect model nodes,
   * such as title generation, whose output is not chat content. Messages a
   * node writes to the graph state still arrive with that state, and child
   * graphs are never affected: their messages belong to `subgraphs`.
   */
  readonly transcriptNodeNames?: readonly string[];
  /**
   * Names of the root tools that start a child agent; `['task']` when omitted.
   * A child graph started by such a call, whose arguments carry a
   * `subagent_type`, is related to it: see `LangGraphSubgraph.delegation`.
   * Pass an empty list to relate nothing.
   */
  readonly subagentToolNames?: readonly string[];
  /**
   * Keep each loaded checkpoint's state. `snapshot.checkpoints`,
   * `snapshot.messageCheckpoints` and `snapshot.branchTree` are then published
   * from every history page, and the page is read again after each run that
   * ends in success or a pause. `snapshot.checkpoints` is an empty list until
   * the first page is read. Omitted, the states are not kept: a page's states
   * can be large, and a session otherwise keeps only checkpoint metadata in
   * `snapshot.history`.
   */
  readonly historyState?: boolean;
  /**
   * How many checkpoints a history page holds when `historyState` is true:
   * the page `load` and the read after each run ask for, so the window
   * `snapshot.versions` can count versions in. A turn whose fork lies outside
   * it shows no versions. `regenerate` and `edit` read further pages of this
   * size when the checkpoint they need is older. A positive integer; 50 when
   * omitted.
   */
  readonly versionWindow?: number;
  /**
   * A branch to show after the first `load`, as `snapshot.branch` named it:
   * the session shows it as `selectVersion` would, and the next submission
   * continues from its last checkpoint. When the loaded page does not hold
   * that branch, the session shows the thread head and publishes no `branch`.
   * Read only with `historyState: true` on a session that offers
   * `regenerate`, which needs exact checkpoint and run support from the
   * transport; ignored otherwise.
   */
  readonly branch?: string;
  /**
   * The state `snapshot.state` holds until the backend reports one. It is
   * published as given, without the `stateType` check, and never sent.
   */
  readonly initialValues?: Readonly<Record<string, PlainValue>>;
  /**
   * Converts each wire message, from a stream event or a saved checkpoint, of
   * the root graph or a child, before the session reads it. Return the plain
   * wire shape the session projects (`type` or `role`, `id`, `content`,
   * `tool_calls`, `tool_call_id`). A message the function throws on is read
   * as it was sent.
   */
  readonly toMessage?: (message: unknown) => unknown;
  /**
   * The least time, in milliseconds, between two calls to a `subscribe`
   * listener while a run streams. The snapshot is never delayed, the last
   * change is always delivered, and a change that ends the run is delivered
   * at once. Off when omitted, `false` or `0`.
   */
  readonly throttle?: number | false;
  /**
   * Generated UI capabilities to advertise to the graph. They are sent with
   * every run that has input, under the `a2ui_renderer_capabilities` state key.
   */
  readonly a2uiRendererCapabilities?: A2uiRendererCapabilities;
  /** Receives the session's runtime telemetry events. `false` is the same as omitting it. */
  readonly telemetry?: LangGraphTelemetrySink | false;
  /**
   * Told when a request of the owned SDK transport was refused as
   * unauthorized or blocked by the network. Supplying it also makes the owned
   * transport report generic errors only. A supplied transport ignores it.
   * It has the name a framework binding's session context uses, so spreading
   * that context into the options passes the host's reporter on.
   * @internal Host plumbing: a framework binding passes it through its session context. Not part of the consumer API reference.
   */
  readonly reportOperationFailure?: RuntimeOperationFailureReporter;
  /**
   * @deprecated Use `reportOperationFailure`. Read only when
   * `reportOperationFailure` is not a function.
   * @internal Host plumbing: a framework binding passes it through its session context. Not part of the consumer API reference.
   */
  readonly onOperationFailure?: RuntimeOperationFailureReporter;
  /**
   * Read the thread's history as soon as the session is created, when it has a
   * `threadId` and the transport can read history. `snapshot.loading` is then
   * published while any history read is in flight, and a failed automatic
   * read is published as an error. Omitted, creating a session makes no
   * request.
   */
  readonly autoLoad?: boolean;
  /**
   * Rebuild the tool-started child agents from the saved thread when history
   * is loaded: their relation and status from the root's history, and their
   * transcripts through `transport.getChildState`. Omitted, a history load
   * publishes no child, as no child event replays.
   */
  readonly restoreSubagents?: boolean;
  /**
   * Keep each message as LangGraph sent it. `snapshot.langGraphMessages` and
   * `snapshot.messageMetadata` are then published. Omitted, they are not
   * kept: the records are large and most views need only the transcript.
   */
  readonly rawMessages?: boolean;
  /**
   * A development-install collector to keep informed, or a factory that builds
   * one from what this package knows of its own installation. The host owns
   * the collector; the session only calls it.
   */
  readonly developmentRuntime?:
    | LangGraphDevelopmentRuntime
    | LangGraphDevelopmentRuntimeFactory;
  /** A development tool told which published fields each event changed. */
  readonly devtools?: LangGraphDevtoolsSink;
  /** Development only: a source of scripted runs that stand in for the network. */
  readonly scriptedRuns?: LangGraphScriptedRuns;
  /**
   * A factory a framework binding passes through its session context. It is
   * called once, with `{ adapter: 'langgraph' }`, and serves whichever of
   * `devtools` and `scriptedRuns` is not given.
   */
  readonly developmentTools?: LangGraphDevelopmentToolsFactory | undefined;
}

/**
 * Options for `resume`: the run options, and what the core contract lets a
 * caller send in the same request as the answers. `state` is merged before the
 * paused graph continues, and `message` or `blocks` appends a user message.
 * They travel in the resume command's `update`, beside `run.command.update`.
 */
export type LangGraphResumeOptions<TState = unknown> = LangGraphRunOptions & {
  readonly message?: string;
  readonly blocks?: readonly ContentBlock[];
  readonly state?: LangGraphSubmitState<TState>;
};

/** Backend-private capability; core sessions and borrowed observers stay minimal. */
export type LangGraphSession<
  TTools extends { [K in keyof TTools]: ToolContract } = Record<
    string,
    ToolContract
  >,
  TState = unknown
> = Omit<
  AgentSession<TTools, TState>,
  | 'getSnapshot'
  | 'submit'
  | 'resume'
  | 'runWithoutMessage'
  | 'regenerate'
  | 'edit'
  | 'selectVersion'
> & {
  getSnapshot(): LangGraphSnapshot<TTools, TState>;
  /**
   * The core contract's optional regenerate command: answers the prompt before
   * an assistant message again, from the checkpoint saved before that prompt.
   * It takes the same run options as `submit`, so `options.run`, `config`,
   * `context` and `metadata` are sent with the regenerated run. The run always
   * starts from that checkpoint: `run.checkpoint` and `run.checkpointId` are
   * not used. Absent when the transport cannot read an exact checkpoint or an
   * exact run's status.
   */
  regenerate?(
    messageId: string,
    options?: LangGraphRunOptions
  ): Promise<CompleteOutcome>;
  /**
   * The core contract's optional edit command: replaces a user message with
   * `content` and runs the agent from the checkpoint saved before that
   * message, the same checkpoint `regenerate` uses for it. The earlier
   * message and what followed it stay on the thread's old branch. Takes the
   * same run options as `submit`; `run.checkpoint` and `run.checkpointId` are
   * not used. Offered exactly when `regenerate` is.
   */
  edit?(
    messageId: string,
    content: string,
    options?: LangGraphRunOptions
  ): Promise<CompleteOutcome>;
  /**
   * The core contract's optional version selection: shows version `index` of
   * the turn that starts at the user message `messageId`, as
   * `snapshot.versions` lists it. The transcript becomes that version's, with
   * the newest continuation below it, read from the loaded page; no request is
   * made and no run starts. `snapshot.branch` names the selection, and the
   * next submission continues from the selection's last checkpoint. Present
   * exactly when `snapshot.versions` can be: on a session created with
   * `historyState: true` that offers `regenerate`.
   */
  selectVersion?(messageId: string, index: number): Promise<void>;
  /**
   * The core contract's command for a run that adds no user message: the
   * graph continues from the thread's saved state, after merging `state` when
   * given. Staged client tool results travel with it. `submit(null)` is the
   * same run without a state.
   */
  runWithoutMessage(
    input?: { readonly state?: LangGraphSubmitState<TState> },
    options?: LangGraphRunOptions
  ): Promise<CompleteOutcome>;
  /** The session's thread: the given `threadId`, or the thread it created on
   * the first submit. Undefined until that thread exists. */
  readonly threadId: string | undefined;
  /**
   * Starts a run. With `null` or `undefined` the run has no input: the graph
   * continues from the thread's saved state, and no user message is added.
   * With `run.multitaskStrategy: 'enqueue'` during a run, the run is queued
   * instead and the promise resolves with its outcome once it has been joined.
   */
  submit(
    input: LangGraphSubmitInput<TState> | null | undefined,
    options?: LangGraphRunOptions
  ): Promise<CompleteOutcome>;
  /**
   * Removes one queued run and asks the backend to cancel it. Resolves `true`
   * when the backend confirmed; `false` when the run is not queued, the
   * transport cannot cancel, or the request failed.
   */
  cancelQueued(runId: string): Promise<boolean>;
  /**
   * Whether a host may run development-install collection for this session:
   * true unless the session was created with a `telemetry` option, `false`
   * included. The session itself collects nothing.
   */
  isDevelopmentRuntimeEnabled(): boolean;
  /** Removes every queued run and asks the backend to cancel each. */
  clearQueue(): Promise<void>;
  fork(
    checkpoint: CheckpointReference,
    input: LangGraphSubmitInput<TState>,
    options?: LangGraphRunOptions
  ): Promise<CompleteOutcome>;
  reconnect(options?: {
    readonly signal?: AbortSignal;
  }): Promise<CompleteOutcome>;
  /**
   * Joins a run of this thread by id and projects its stream: one started
   * elsewhere, or before a reload. `lastEventId` continues after that event;
   * without it the run is joined from its first event, which the backend
   * serves only for a resumable stream. It replaces an active run the way a
   * submit does, adds no user message, and resolves with the joined run's
   * outcome, or `'aborted'` when the session has no thread yet. `reconnect`
   * remains the way to continue the session's own retained run.
   */
  joinStream(
    runId: string,
    lastEventId?: string,
    options?: { readonly signal?: AbortSignal }
  ): Promise<CompleteOutcome>;
  /**
   * Answers pending interrupts and continues the paused graph. One pending
   * interrupt receives its response's value as the resume value. Several are
   * answered by backend id, each with a value. LangGraph has no cancelled
   * response: a refusal is a value the graph reads.
   */
  resume(
    responses: readonly AgentInterruptResponse[],
    options?: LangGraphResumeOptions<TState>
  ): Promise<CompleteOutcome>;
  load?(options?: { readonly signal?: AbortSignal }): Promise<void>;
  /**
   * Selects the branch a view shows and publishes it as `snapshot.branch`. The
   * value is the fork choices joined with `>`, as `selectBranch` reads it; an
   * empty string selects the default branch. It is a view selection only: no
   * request is made and the transcript does not change.
   */
  setBranch(branch: string): Promise<void>;
  /** Always present here: `custom` stream frames as application events. */
  onCustomEvent(listener: (event: AgentSessionCustomEvent) => void): () => void;
  /** When this session first saw each milestone; see `LangGraphLifecycle`. */
  readonly lifecycle: LangGraphLifecycleSource;
};

interface HistoryRead {
  readonly controller: AbortController;
  readonly result: Promise<void>;
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
  unlink?: () => void;
}

interface Preparation extends Omit<HistoryRead, 'result' | 'resolve'> {
  readonly result: Promise<CompleteOutcome>;
  readonly resolve: (outcome: CompleteOutcome) => void;
  readonly checkpoint: OwnedCheckpointPosition;
  readonly adopt: (saved: ThreadState) => () => Attempt;
}

/** A user message a command adds: what the transcript shows and what is sent. */
interface AuthoredMessage {
  readonly wire: { type: 'human'; id: string; content: WireContent };
  readonly text: string;
  readonly blocks?: readonly ContentBlock[];
}

type AttemptInput =
  | {
      readonly kind: 'submit';
      readonly messages: { type: 'human'; id: string; content: WireContent }[];
      /** The submitted message as the transcript shows it. */
      readonly text: string;
      readonly blocks?: readonly ContentBlock[];
      readonly state?: LangGraphInputState;
    }
  | {
      readonly kind: 'resume';
      readonly value: PlainValue | undefined;
      /** The pending interrupts this decision answers, for history reconciliation. */
      readonly interrupts: readonly LangGraphWireInterrupt[];
      /** A run with no input at all, from `submit(null)`: nothing is answered. */
      readonly bare?: boolean;
      /**
       * A partial state: sent as the input of a bare run, and in the command's
       * `update` of a resume.
       */
      readonly state?: LangGraphInputState;
      /** A user message a resume sends in its command's `update`. */
      readonly message?: AuthoredMessage;
    };

function authoredMessage(captured: {
  readonly message: string;
  readonly blocks?: readonly ContentBlock[];
  readonly content?: WireContent;
}): AuthoredMessage {
  return {
    wire: {
      type: 'human',
      id: crypto.randomUUID(),
      content: captured.content ?? captured.message,
    },
    text: captured.message,
    ...(captured.blocks ? { blocks: captured.blocks } : {}),
  };
}

/** A submission's attempt input from its captured message and state. */
function submission(captured: {
  readonly message: string;
  readonly blocks?: readonly ContentBlock[];
  readonly content?: WireContent;
  readonly state?: LangGraphInputState;
}): AttemptInput & { readonly kind: 'submit' } {
  const authored = authoredMessage(captured);
  return {
    kind: 'submit',
    state: captured.state,
    messages: [authored.wire],
    text: authored.text,
    ...(authored.blocks ? { blocks: authored.blocks } : {}),
  };
}

function plainRecord(value: unknown): value is Record<string, PlainValue> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Owns a client tool catalog: each spec a name, a description and a schema. */
function captureCatalog(specs: unknown): readonly ClientToolSpec[] {
  if (!Array.isArray(specs))
    throw new TypeError('A client tool catalog is a list of tool specs.');
  const names = new Set<string>();
  const catalog: ClientToolSpec[] = [];
  const length = specs.length;
  for (let index = 0; index < length; index += 1) {
    const spec = specs[index] as Partial<ClientToolSpec> | null | undefined;
    const name = spec?.name;
    const description = spec?.description;
    const parameters = spec?.parameters;
    if (typeof name !== 'string' || !name)
      throw new TypeError('A client tool needs a name.');
    if (names.has(name))
      throw new TypeError(`The client tool "${name}" is declared twice.`);
    names.add(name);
    catalog.push({
      name,
      description: typeof description === 'string' ? description : '',
      parameters: (plainRecord(parameters)
        ? ownValue(parameters)
        : {}) as ClientToolSpec['parameters'],
    });
  }
  return ownValue(
    catalog as unknown as PlainValue
  ) as unknown as readonly ClientToolSpec[];
}

/** Checkpoints per history page when the session keeps history state, and
 * when `regenerate` or `edit` looks for the checkpoint before a prompt. */
const DEFAULT_VERSION_WINDOW = 50;
/** History pages `regenerate` and `edit` read before giving up. */
const EDIT_SEARCH_PAGES = 5;
const noCatalog: readonly ClientToolSpec[] = Object.freeze([]);
const noTools: readonly ToolCall[] = Object.freeze([]);

/**
 * How long a stop waits between reads of a cancelled run's status. A cancel
 * takes effect at the run's next step, so the backend may report the run as
 * going for a moment; after about three seconds the answer is not written.
 */
const STOP_SETTLE_DELAYS_MS = [50, 100, 200, 400, 800, 1500] as const;

/**
 * Results for the tool calls a stopped run left unanswered on the thread.
 * Nothing says how far a cancelled tool got, and a tool that had finished
 * saves no result either, so every unanswered call is told the same. The
 * message id comes from the call's, so writing it twice leaves one result.
 * A browser tool is answered by the session that ran it and is skipped.
 * Only the newest answer is looked at: a result has to follow its call, and
 * the write can only add to the end of the thread.
 */
function stoppedResults(
  held: readonly unknown[],
  ownTool: (name: string) => boolean
) {
  const answered = new Set<unknown>();
  const calls = new Map<string, string>();
  const typeOf = (raw: unknown) => (raw as { type?: unknown } | null)?.type;
  let newest = held.length - 1;
  while (newest >= 0 && typeOf(held[newest]) === 'tool') newest -= 1;
  if (newest < 0 || typeOf(held[newest]) !== 'ai') return [];
  for (const raw of held.slice(newest)) {
    const message = raw as {
      type?: unknown;
      tool_call_id?: unknown;
      tool_calls?: unknown;
    } | null;
    if (message?.type === 'tool') answered.add(message.tool_call_id);
    if (message?.type !== 'ai' || !Array.isArray(message.tool_calls)) continue;
    for (const call of message.tool_calls as {
      id?: unknown;
      name?: unknown;
    }[])
      if (typeof call?.id === 'string' && typeof call.name === 'string')
        calls.set(call.id, call.name);
  }
  return [...calls]
    .filter(([id, name]) => !answered.has(id) && !ownTool(name))
    .map(([id, name]) => ({
      type: 'tool',
      id: `stopped-${id}`,
      tool_call_id: id,
      name,
      content: STOPPED_TOOL_RESULT,
      status: 'error',
    }));
}

/** The text of an assistant message a stopped run left unsaved. */
interface StoppedAnswer {
  readonly id: string;
  readonly content: string;
}

interface QueuedRun {
  readonly id: string;
  readonly message?: string;
  readonly createdAt: number;
  readonly input: AttemptInput;
  readonly runOptions: CapturedRunOptions | undefined;
  readonly result: Promise<CompleteOutcome>;
  readonly resolve: (outcome: CompleteOutcome) => void;
}

interface PhysicalRun {
  readonly batch: ReturnType<ReturnType<typeof createToolBuffer>['snapshot']>;
  evidence: RunEvidence;
  captureOpen: boolean;
  received: boolean;
  confirmed: boolean;
  /** The transport was asked to report this run's creation and has not yet. */
  creating?: boolean;
  checkpoint?: CheckpointCandidate;
  positionConfirmed?: boolean;
}

interface Attempt {
  readonly controller: AbortController;
  readonly generation: string;
  readonly result: Promise<CompleteOutcome>;
  readonly resolve: (outcome: CompleteOutcome) => void;
  readonly input: AttemptInput;
  /** The transcript and values before this command added anything; retry restores them. */
  readonly baseline: {
    readonly state: MessageState;
    readonly values: LangGraphState | undefined;
  };
  readonly runOptions: CapturedRunOptions | undefined;
  readonly branch?: CheckpointOwner;
  projection: StreamProjection;
  subgraphs: SubgraphObservation;
  readonly calls: Map<string, ToolCall>;
  groups: number;
  physical?: PhysicalRun;
  joinCursor?: string;
  /** Join the known run from its first event, with no cursor. */
  joinStart?: boolean;
  /** The run started from a checkpoint the session could not rewind to. */
  travel?: boolean;
  /** A development tool scripted this run; the backend never saw it. */
  scripted?: boolean;
  /** This command's creation request got no response from anything. */
  unanswered?: boolean;
  /** A retry of an unanswered command: the thread is read for this turn's
   * message before anything is sent again. */
  verifyUnsent?: boolean;
  /** A status check found the thread without this turn's message. Its retry
   * sends again only after a fresh read still shows no trace of it. */
  checkedAbsent?: boolean;
  /** A retry of a command a status check found absent: an unreadable thread
   * sends nothing, since the message may have arrived since the check. */
  confirmUnsent?: boolean;
  /** For telemetry: when the command began. */
  startedAt?: number;
  /** For the development collector: what created the request. */
  requestType?: string;
  /** Queued submissions waiting for this command's run to exist on the backend. */
  created?: (() => void)[];
  handoffIds: readonly string[];
  iterator?: AsyncIterator<StreamEvent>;
  unlink?: () => void;
  closed?: boolean;
}

/** Two pending batches describe the same pause when every interrupt matches
 * by id and payload. Ids alone are not enough: a node that pauses again can
 * reuse its deterministic id with a different question. */
function sameInterrupts(
  current: readonly LangGraphWireInterrupt[],
  answered: readonly LangGraphWireInterrupt[]
): boolean {
  if (current.length !== answered.length) return false;
  const key = (interrupt: LangGraphWireInterrupt) =>
    JSON.stringify([interrupt.id ?? null, interrupt.value ?? null]);
  const keys = answered.map(key);
  return current.every((interrupt) => keys.includes(key(interrupt)));
}

/** A `custom` stream frame from any namespace as an application event, read the
 * way the Angular adapter reads it: `{ name, data }` payloads unwrap, any other
 * payload is the data with an empty name. The middleware's subagent binding is
 * protocol, not application data. Payloads that are not plain data are dropped. */
/** The id of the last user message a checkpoint holds, when it has one. */
function lastPromptId(checkpoint: LangGraphCheckpoint): string | undefined {
  const messages = checkpoint.values['messages'];
  if (!Array.isArray(messages)) return undefined;
  for (let at = messages.length - 1; at >= 0; at--) {
    const message = record(messages[at]);
    if (!message || roleOf(message) !== 'user') continue;
    const id = message['id'];
    return typeof id === 'string' && id ? id : undefined;
  }
  return undefined;
}

function captureCustomEvent(
  event: StreamEvent
): AgentSessionCustomEvent | undefined {
  if (event.type.split('|')[0] !== 'custom' || !Object.hasOwn(event, 'data'))
    return undefined;
  try {
    const payload = ownValue(event['data'] as PlainValue);
    const record =
      payload !== null && typeof payload === 'object' && !Array.isArray(payload)
        ? (payload as { readonly [key: string]: PlainValue })
        : undefined;
    if (record?.['type'] === 'threadplane.subagent_binding') return undefined;
    return Object.freeze({
      name: typeof record?.['name'] === 'string' ? record['name'] : '',
      data: record?.['data'] ?? payload,
    });
  } catch {
    return undefined;
  }
}

/** Private development composition. Construction/observation perform no I/O.
 * stop settles local ownership, not remote side effects. dispose is permanent:
 * submits resolve aborted, subscriptions are inert, reads retain the final
 * snapshot, stop/dispose are idempotent. checkStatus rejects after disposal or
 * during a run; it only reads history and never creates another logical run. */
export function createSession<
  T extends Record<string, FunctionToolDefinition>,
  D extends StateDeclaration | undefined = undefined
>(
  options: Omit<SessionOptions, 'stateType'> & {
    readonly tools: T & CheckedTools<T>;
    readonly stateType?: D;
  }
): LangGraphSession<ToolContracts<T>, InferState<D>>;
export function createSession<
  D extends StateDeclaration | undefined = undefined
>(
  options: Omit<SessionOptions, 'stateType'> & {
    readonly tools?: undefined;
    readonly stateType?: D;
  }
): LangGraphSession<Record<string, ToolContract>, InferState<D>>;
export function createSession(
  options: SessionOptions & {
    readonly tools?: Record<string, FunctionToolDefinition>;
  }
): LangGraphSession {
  const { assistantId, onThreadId } = options;
  let threadId: string | undefined = options.threadId ?? undefined;
  if (onThreadId !== undefined && typeof onThreadId !== 'function')
    throw new TypeError('onThreadId must be a function.');
  const { definitions, catalog } = captureTools(options.tools);
  const continuation = captureContinuationPolicy(options.continuationPolicy);
  const versionWindow = options.versionWindow ?? DEFAULT_VERSION_WINDOW;
  if (!Number.isInteger(versionWindow) || versionWindow < 1)
    throw new TypeError('versionWindow must be a positive integer.');
  /** The branch `options.branch` names, until the first load has shown it. */
  let restoring =
    options.historyState === true &&
    typeof options.branch === 'string' &&
    options.branch
      ? options.branch
      : undefined;
  const typedTools = options.tools !== undefined;
  const suppliedStore = options.executionStore;
  const acquire = suppliedStore?.acquire;
  const settleExecution = suppliedStore?.settle;
  if (
    suppliedStore &&
    (typeof acquire !== 'function' || typeof settleExecution !== 'function')
  ) {
    throw new TypeError('executionStore requires acquire and settle methods.');
  }
  const store =
    suppliedStore && acquire && settleExecution
      ? {
          acquire: acquire.bind(suppliedStore),
          settle: settleExecution.bind(suppliedStore),
        }
      : undefined;
  const buffer = createToolBuffer();
  const resolvedTools = new Set<string>();
  // Provisional guarded claims and unavailable results survive command stop.
  // Only conclusive execution or explicit graph evidence releases admission.
  const unsettledTools = new Set<string>();
  // Execution dedupe survives transcript replacement. Authored result provenance
  // belongs only to the current transcript; a wire string cannot restore it.
  const authoredTools = new Set<string>();
  const suppliedTransport = options.transport;
  const ownedClientOptions = suppliedTransport
    ? undefined
    : { ...options.clientOptions };
  const ownedRetries = ownedClientOptions?.maxRetries ?? 0;
  const controls = !suppliedTransport && ownedRetries === 0
    ? ɵcreateAnswerUiControls(options.answerUiControls) : undefined;
  const transport =
    suppliedTransport ??
    new FetchStreamTransport(
      options.apiUrl ?? '',
      undefined,
      {
        ...ownedClientOptions,
        maxRetries: ownedRetries,
      },
      // The current name wins; the deprecated one is read only without it.
      typeof options.reportOperationFailure === 'function'
        ? options.reportOperationFailure
        : typeof options.onOperationFailure === 'function'
        ? options.onOperationFailure
        : undefined
    );
  const toMessage =
    typeof options.toMessage === 'function' ? options.toMessage : undefined;
  const telemetry =
    typeof options.telemetry === 'function' ? options.telemetry : undefined;
  // The legacy rule: collection is on unless the app chose a destination of
  // its own, and `telemetry: false` is such a choice.
  const developmentEnabled = () => options.telemetry === undefined;
  const developmentRuntime: LangGraphDevelopmentRuntime | undefined =
    typeof options.developmentRuntime === 'function'
      ? buildDevelopmentRuntime(options.developmentRuntime, developmentEnabled)
      : options.developmentRuntime;
  const { devtools, scriptedRuns } = resolveDevelopmentTools(options);
  const a2uiRendererCapabilities = options.a2uiRendererCapabilities
    ? ownValue({
        '1.0': {supportedCatalogIds: options.a2uiRendererCapabilities['1.0'].supportedCatalogIds},
      })
    : undefined;
  const throttleMs =
    typeof options.throttle === 'number' && options.throttle > 0
      ? options.throttle
      : 0;
  function report(
    event: LangGraphTelemetryEvent,
    properties: {
      requestType?: string;
      durationMs?: number;
      errorClass?: string;
    } = {}
  ) {
    if (!telemetry) return;
    safely(() =>
      telemetry({
        event,
        properties: { transport: 'langgraph', surface: 'agent', ...properties },
      })
    );
  }
  /** Reports one command to telemetry and the development collector. */
  function reportRequest(attempt: Attempt, requestType: string) {
    attempt.startedAt = Date.now();
    attempt.requestType = requestType;
    if (developmentRuntime) safely(() => developmentRuntime.touch());
    report('tplane:runtime_request_created', { requestType });
    report('tplane:stream_started');
  }
  /** The run payload for a submission: its messages, state and what the
   * session itself advertises. */
  function runPayload(
    messages: readonly unknown[],
    state?: LangGraphInputState
  ): Record<string, unknown> {
    const payload = createSubmitPayload(messages, activeCatalog(), state);
    if (a2uiRendererCapabilities)
      payload['a2ui_renderer_capabilities'] = a2uiRendererCapabilities;
    return payload;
  }
  /** The payload of a run that adds no user message; null when it has
   * neither staged tool results nor a state to carry. */
  function continuationPayload(
    messages: readonly unknown[],
    state?: LangGraphInputState
  ): Record<string, unknown> | null {
    const payload = createContinuationPayload(messages, activeCatalog(), state);
    if (payload && a2uiRendererCapabilities)
      payload['a2ui_renderer_capabilities'] = a2uiRendererCapabilities;
    return payload;
  }
  /** Tools declared after creation, through `clientTools.setCatalog`. A
   * session created with a fixed handler map sends that map's catalog. */
  let declaredTools = noCatalog;
  /** Set by the first `setCatalog`; `pendingClientTools` is published from then on. */
  let catalogDeclared = false;
  const activeCatalog = (): readonly unknown[] =>
    typedTools ? catalog : declaredTools;
  function takeScript() {
    if (!scriptedRuns) return null;
    try {
      return readScriptedRun(scriptedRuns.take());
    } catch {
      return null;
    }
  }
  /** A scripted run's frames, normalized as the owned transport normalizes
   * the SDK's and delivered one per turn, as a stream would. */
  async function* streamScript(
    frames: readonly { readonly event: string; readonly data: unknown }[],
    signal: AbortSignal
  ): AsyncIterable<StreamEvent> {
    for (const frame of frames) {
      await Promise.resolve();
      if (signal.aborted) {
        const error = new Error('Scripted run aborted.');
        error.name = 'AbortError';
        throw error;
      }
      yield normalizeSdkEvent(frame.event as StreamEvent['type'], frame.data);
    }
  }
  const protectedTransport =
    transport instanceof FetchStreamTransport &&
    transport.protectsOperationErrors;
  const createThread = transport.createThread?.bind(transport);
  if (threadId === undefined && !createThread)
    throw new TypeError(
      'A session without a threadId requires transport.createThread().'
    );
  /** The one pending thread creation every waiting command shares. */
  let creation:
    | { readonly controller: AbortController; readonly id: Promise<string> }
    | undefined;
  /** The session thread. Commands that reach here only run once it exists. */
  function thread(): string {
    if (threadId === undefined)
      throw new Error('The session thread does not exist yet.');
    return threadId;
  }
  /** Creates the session thread once. Stop leaves the request running, so a
   * thread that is created is never lost; dispose aborts it. A failure clears
   * the creation so the next command makes a new request. */
  function ensureThread(): Promise<string> {
    if (threadId !== undefined) return Promise.resolve(threadId);
    if (creation) return creation.id;
    const create = createThread;
    if (!create) return Promise.reject(createSafeRequestError());
    const current = { controller: new AbortController() } as {
      readonly controller: AbortController;
      id: Promise<string>;
    };
    creation = current;
    current.id = (async () => {
      try {
        const id = await create(current.controller.signal);
        if (typeof id !== 'string' || !id)
          throw new Error('Invalid thread id.');
        if (creation !== current || disposed) throw createSafeRequestError();
        creation = undefined;
        threadId = id;
        lifecycle.mark('threadCreatedAt');
        lifecycle.flush();
        try {
          onThreadId?.(id);
        } catch {
          /* Application callbacks cannot affect the run. */
        }
        return id;
      } catch (error) {
        if (creation === current) creation = undefined;
        throw error;
      }
    })();
    return current.id;
  }
  const persistence = createToolPersistence<CheckpointOwner>(
    buffer,
    async (messages, signal, branch) => {
      // A queued flush can start after history/stream observation found a conflict.
      // Durable claim/record ownership may finish, but its results stay quarantined.
      assertInvocationIdentity();
      if (!transport.updateState)
        throw new Error(
          'Persisting terminal tool results requires transport.updateState().'
        );
      const confirmed = branch && readyCheckpoint(branch.state);
      if (branch) branch.state = beginCheckpointEffect(branch.state, 'write');
      try {
        const result = await transport.updateState(
          thread(),
          { messages },
          signal,
          confirmed ? { checkpoint: confirmed.position } : undefined
        );
        if (branch && confirmed) {
          const position = captureCheckpoint(result, thread());
          branch.state = {
            kind: 'ready',
            confirmed: { ...confirmed, position },
          };
        }
      } catch (error) {
        if (branch) branch.state = uncertainCheckpoint(branch.state);
        throw error;
      }
    }
  );
  const readHistoryPage =
    typeof transport.getHistory === 'function'
      ? transport.getHistory.bind(transport)
      : undefined;
  const getHistory: typeof readHistoryPage =
    readHistoryPage && toMessage
      ? async (id, signal, page) =>
          (await readHistoryPage(id, signal, page)).map((saved) =>
            convertSavedMessages(saved, toMessage)
          )
      : readHistoryPage;
  const canCheck = !!getHistory;
  const joinStream = transport.joinStream?.bind(transport);
  const getChildState = transport.getChildState?.bind(transport);
  const autoLoad = options.autoLoad === true;
  const restoreSubagents = options.restoreSubagents === true;
  const rawMessages = options.rawMessages === true;
  let wire: WireMessages = new Map();
  /** The write of a stopped answer that has not finished. Never rejects. */
  let keeping: Promise<void> | undefined;
  let messageMetadata: Readonly<Record<string, LangGraphMessageMetadata>> = {};
  let hasMessageMetadata = false;
  let toolProgress: ReadonlyMap<string, LangGraphToolProgress> = new Map();
  let usageObserved: UsageObservation = new Map();
  let usage: ReturnType<typeof projectUsage>;
  let childRestore: AbortController | undefined;
  const createQueuedRun = transport.createQueuedRun?.bind(transport);
  const cancelRun = transport.cancelRun?.bind(transport);
  const queue: QueuedRun[] = [];
  const getRunStatus = transport.getRunStatus?.bind(transport);
  type RunStatus = Awaited<ReturnType<NonNullable<typeof getRunStatus>>>;
  const readSavedState = transport.getState?.bind(transport);
  const getState: typeof readSavedState =
    readSavedState && toMessage
      ? async (id, checkpoint, signal) =>
          convertSavedMessages(
            await readSavedState(id, checkpoint, signal),
            toMessage
          )
      : readSavedState;
  const canReconnect = !!joinStream && !!getRunStatus;
  const initialValues = options.initialValues
    ? (record(ownValue(options.initialValues)) as LangGraphState | undefined)
    : undefined;
  const publication = createPublication({
    status: 'idle',
    messages: [],
    toolCalls: [],
    state: initialValues,
    interrupts: [],
    subgraphs: [],
    history: undefined,
    ...(options.historyState === true ? { checkpoints: [] } : {}),
  });
  let historyPage: LangGraphSnapshot['history'];
  const historyState = options.historyState === true;
  // A fork needs exact checkpoints and runs; a version selection enters the
  // same branch mode, so it is offered exactly where `regenerate` is.
  const canRegenerate =
    !!getHistory &&
    !!getState &&
    !!getRunStatus &&
    !!joinStream &&
    (!!suppliedTransport || ownedRetries === 0);
  /** `snapshot.versions` and `selectVersion` come together. */
  const versioned = historyState && canRegenerate;
  /** The history page options of every read that feeds the checkpoint views. */
  const viewPage = historyState ? [{ limit: versionWindow }] : [];
  /**
   * What `snapshot.checkpoints` holds before a page is read: the session keeps
   * checkpoint state, and has none yet. A view tells that apart from a session
   * that keeps none, where the field is absent.
   */
  const noCheckpoints = publication.getSnapshot().checkpoints;
  let checkpointPage:
    | {
        /** The page as the backend sent it, newest first. */
        readonly page: readonly LangGraphCheckpoint[];
        /** The same entries oldest first, as the core contract lists them. */
        readonly checkpoints: readonly LangGraphCheckpoint[];
        readonly messageCheckpoints: Readonly<Record<string, string>>;
        readonly branchTree: LangGraphBranchTree;
      }
    | undefined;
  /** Derives the published checkpoint views once for each distinct page. */
  function checkpointViews(
    history: readonly ThreadState[]
  ): typeof checkpointPage {
    const page = projectCheckpoints(checkpointPage?.page, history);
    return page === checkpointPage?.page
      ? checkpointPage
      : {
          page,
          checkpoints: Object.freeze([...page].reverse()),
          messageCheckpoints: projectMessageCheckpoints(page),
          branchTree: projectBranchTree(page),
        };
  }
  let branchName = '';
  let versionsView:
    | {
        readonly tree: LangGraphBranchTree;
        readonly branch: string;
        readonly versions: Readonly<Record<string, AgentMessageVersions>>;
      }
    | undefined;
  /** The turns with versions on the branch `snapshot.branch` names, read
   * from the loaded page; undefined when there are none. */
  function currentVersions() {
    if (!versioned || !checkpointPage) return undefined;
    const tree = checkpointPage.branchTree;
    if (versionsView?.tree !== tree || versionsView.branch !== branchName)
      versionsView = {
        tree,
        branch: branchName,
        versions: projectMessageVersions(tree, branchName),
      };
    return Object.keys(versionsView.versions).length
      ? versionsView.versions
      : undefined;
  }
  /** Names the branch that ends at a checkpoint as `snapshot.branch`; the
   * default branch when the loaded page does not hold the checkpoint. */
  function followBranch(checkpointId: string) {
    if (!versioned || !checkpointPage) return;
    branchName = branchOf(checkpointPage.branchTree, checkpointId) ?? '';
  }
  /** `snapshot.branch`: what a new session needs to show the branch again. */
  function publishedBranchField(): { branch?: string } {
    if (!checkpointPage) return branchName ? { branch: branchName } : {};
    const published = publishedBranch(
      checkpointPage.branchTree,
      branchName,
      checkpointPage.page[0]?.id
    );
    return published === undefined ? {} : { branch: published };
  }
  let pageRefresh: AbortController | undefined;
  let subgraphs = initialSubgraphs(publication.getSnapshot().subgraphs);
  let state = initialMessageState();
  const reasoningTimer = createReasoningTimer();
  // One clock per child graph: namespaces repeat message identifiers.
  const subgraphTimers = new Map<
    string,
    ReturnType<typeof createReasoningTimer>
  >();
  function timedSubgraphs(
    observed: readonly LangGraphSubgraph[]
  ): readonly LangGraphSubgraph[] {
    const present = new Set<string>();
    let changed = false;
    const timed = observed.map((subgraph) => {
      const key = JSON.stringify(subgraph.namespace);
      present.add(key);
      let timer = subgraphTimers.get(key);
      if (!timer) subgraphTimers.set(key, (timer = createReasoningTimer()));
      const messages = timer.observe(subgraph.messages);
      if (messages === subgraph.messages) return subgraph;
      changed = true;
      return { ...subgraph, messages };
    });
    // A new turn starts with no child graphs; their timings go with them.
    for (const key of subgraphTimers.keys())
      if (!present.has(key)) subgraphTimers.delete(key);
    return changed ? timed : observed;
  }
  const subagentToolNames: ReadonlySet<string> = new Set(
    (options.subagentToolNames ?? DEFAULT_SUBAGENT_TOOL_NAMES).filter(
      (name) => typeof name === 'string'
    )
  );
  /** `tools:<task id>` namespace segment to the tool call that started it. */
  const delegationBindings = new Map<string, string>();
  const lifecycle = createLifecycleRecorder();
  let values: LangGraphState | undefined = initialValues;
  let interrupts: readonly LangGraphWireInterrupt[] =
    publication.getSnapshot().interrupts;
  let owner: Attempt | undefined;
  let recoveryAttempt: Attempt | undefined;
  /** A command whose exact run the backend reported failed, valid only while
   * the transcript it left is still the current one. */
  let replayable: { attempt: Attempt; state: MessageState } | undefined;
  let retained: { attempt: Attempt; run: PhysicalRun } | undefined;
  let disposed = false;
  let revision = 0;
  let checkController: AbortController | undefined;
  let loading: HistoryRead | undefined;
  let pendingToolSettlements = 0;
  let branch: CheckpointOwner | undefined;
  let preparing: Preparation | undefined;
  // Owned streams need saved root values after auxiliary model callbacks.
  const checkpointStreamModes = [
    'values',
    'messages-tuple',
    'updates',
    'custom',
    'checkpoints',
  ] as const;

  function invocationConflictError(): AgentError {
    return {
      kind: 'interrupted',
      message:
        'A tool invocation identity conflict prevents further execution in this session.',
      retryable: false,
      recovery: 'none',
    };
  }
  function assertInvocationIdentity() {
    if (hasInvocationConflict(state.invocations))
      throw new Error(invocationConflictError().message);
  }

  /** The exact run ended without success: nothing is pending and nothing can
   * be checked again. A run the backend reports as `error` or `timeout` has a
   * settled outcome, so a plain command whose only run that was can be sent
   * again; an `interrupted` run may have lost a pause, so it offers nothing. */
  function runFailureError(
    status: 'error' | 'timeout' | 'interrupted',
    attempt: Attempt
  ): AgentError {
    const retry =
      status !== 'interrupted' && !attempt.branch && attempt.groups === 0;
    return {
      kind: status === 'interrupted' ? 'interrupted' : 'server',
      message: 'The LangGraph run did not complete successfully.',
      retryable: retry,
      recovery: retry ? 'retry' : 'none',
    };
  }

  /** Thread creation failed before any run started, so the command can be
   * sent again. Only the status of an unprotected SDK error is read, never its
   * message or body. */
  function threadCreationError(raw: unknown): AgentError {
    let status: number | undefined;
    if (!protectedTransport) {
      try {
        const value = record(raw)?.['status'];
        if (typeof value === 'number') status = value;
      } catch {
        /* An unreadable failure is reported without a status. */
      }
    }
    if (status === 401 || status === 403)
      return {
        kind: 'auth',
        message: 'Authentication failed. Check your credentials.',
        status,
        retryable: false,
        recovery: 'none',
      };
    const retry = !!getRunStatus;
    return {
      kind: 'server',
      message: 'The LangGraph request failed.',
      ...(status !== undefined ? { status } : {}),
      retryable: retry,
      recovery: retry ? 'retry' : 'none',
    };
  }

  function unsettledToolError(): AgentError {
    return {
      kind: 'interrupted',
      message:
        'Tool execution is unresolved. Reconcile the result externally, then load history before submitting again.' +
        (buffer.snapshot().messages.length
          ? ' Completed tool results remain staged.'
          : ''),
      retryable: false,
      recovery: 'none',
    };
  }
  function admitSubmission() {
    assertInvocationIdentity();
    if (branch || preparing) admitBranchCommand();
    if (unsettledTools.size)
      throw new Error('Submission cannot replace unsettled tool execution.');
    if (persistence.pending)
      throw new Error('Submission cannot replace pending tool persistence.');
  }

  function admitBranchCommand() {
    assertInvocationIdentity();
    if (
      owner ||
      loading ||
      checkController ||
      preparing ||
      recoveryAttempt ||
      retained ||
      pendingToolSettlements ||
      persistence.pending ||
      unsettledTools.size ||
      buffer.snapshot().messages.length
    )
      throw new Error(
        'Checkpoint commands cannot replace active or unsettled work.'
      );
    if (branch) readyCheckpoint(branch.state);
  }

  const owns = (attempt: Attempt) => owner === attempt && !disposed;
  const transcriptNodeNames = options.transcriptNodeNames
    ? Object.freeze(
        [...options.transcriptNodeNames].filter(
          (name) => typeof name === 'string'
        )
      )
    : undefined;
  const stateType = options.stateType;
  let published: {
    readonly source: LangGraphState | undefined;
    readonly state: LangGraphState | undefined;
    readonly issues?: readonly string[];
  } = { source: initialValues, state: initialValues };
  /** The state to publish for the current values, checked once per reported state. */
  function readPublishedState(): typeof published {
    if (values === published.source) return published;
    if (values === undefined || stateType === undefined)
      return (published = { source: values, state: values });
    const reading = readState(stateType, values);
    // Compared with `false` so the reading narrows without strict null checks.
    if (reading.valid === false)
      return (published = {
        source: values,
        state: published.state,
        issues: reading.issues,
      });
    // A schema may hand back the reported record itself or a new value.
    let state: LangGraphState | undefined;
    try {
      state = record(ownValue(reading.value as PlainValue)) as
        | LangGraphState
        | undefined;
    } catch {
      state = undefined;
    }
    return (published = state
      ? { source: values, state }
      : {
          source: values,
          state: published.state,
          issues: ['The state schema must produce a plain data record.'],
        });
  }
  /** The description of what the published error was classified from. */
  let diagnosed:
    | { readonly error: AgentError; readonly diagnostic: AgentErrorDiagnostic }
    | undefined;
  /** Tool calls still being written in the current run, by namespace. */
  let streamingCalls = initialStreamingToolCalls();
  const streamingSubgraphs = new WeakMap<
    LangGraphSubgraph,
    {
      readonly calls: NonNullable<LangGraphSubgraph['streamingToolCalls']>;
      readonly subgraph: LangGraphSubgraph;
    }
  >();
  /** Each child graph with the calls its model is still writing, if any. */
  function withStreamingCalls(
    observed: readonly LangGraphSubgraph[]
  ): readonly LangGraphSubgraph[] {
    if (streamingCalls.size === 0) return observed;
    let changed = false;
    const result = observed.map((subgraph) => {
      const calls = projectStreamingToolCalls(
        streamingCalls,
        subgraph.namespace,
        subgraph.toolCalls.map((call) => call.id)
      );
      if (!calls.length) return subgraph;
      const known = streamingSubgraphs.get(subgraph);
      if (known?.calls === calls) {
        changed = true;
        return known.subgraph;
      }
      const next = Object.freeze({ ...subgraph, streamingToolCalls: calls });
      streamingSubgraphs.set(subgraph, { calls, subgraph: next });
      changed = true;
      return next;
    });
    return changed ? result : observed;
  }
  /** Why `submit` would be refused right now, in the session's own words. */
  function submissionBlock(): AgentInputBlock | undefined {
    if (hasInvocationConflict(state.invocations))
      return {
        reason: 'tool-conflict',
        message: invocationConflictError().message,
      };
    if (branch || preparing) {
      let ready = !preparing;
      if (branch && ready) {
        try {
          readyCheckpoint(branch.state);
        } catch {
          ready = false;
        }
      }
      if (
        !ready ||
        owner ||
        loading ||
        checkController ||
        recoveryAttempt ||
        retained ||
        pendingToolSettlements ||
        persistence.pending ||
        unsettledTools.size ||
        buffer.snapshot().messages.length
      )
        return {
          reason: 'checkpoint',
          message:
            'A checkpoint branch accepts a new message once its current work has settled.',
        };
    }
    if (unsettledTools.size)
      return {
        reason: 'unsettled-tools',
        message:
          'A tool is still running or its result is unresolved. Wait for it, or load the conversation again.',
      };
    if (persistence.pending)
      return {
        reason: 'persisting-tools',
        message: 'Tool results are still being saved.',
      };
    return undefined;
  }
  /** Calls to declared client tools that wait for a result from the caller.
   * Actionable only between runs: a run that ends without a result for one
   * leaves it to the caller. */
  function pendingClientCalls(running: boolean): readonly ToolCall[] {
    if (running || !declaredTools.length) return noTools;
    const names = new Set(declaredTools.map((spec) => spec.name));
    const pending = state.toolCalls.filter(
      (call) => call.status === 'pending' && names.has(call.name)
    );
    return pending.length ? pending : noTools;
  }
  function publish(
    status: 'idle' | 'running' | 'error',
    error?: AgentError,
    cause?: unknown
  ) {
    if (hasInvocationConflict(state.invocations)) {
      status = 'error';
      error = invocationConflictError();
      cause = undefined;
    }
    // A diagnostic describes one published error and goes when it does. A
    // protected transport keeps failures generic, so it describes nothing.
    if (!error) diagnosed = undefined;
    else if (cause !== undefined && !protectedTransport) {
      try {
        diagnosed = { error, diagnostic: projectErrorDiagnostic(cause) };
      } catch {
        diagnosed = undefined;
      }
    } else if (!diagnosed || !sameError(diagnosed.error, error))
      diagnosed = undefined;
    const inputBlocked = submissionBlock();
    const versions = currentVersions();
    const plan = agentPlanFromState(values);
    const decisions = agentDecisionsFromState(values);
    lifecycle.observe({
      error,
      interrupts,
      toolCalls: state.toolCalls,
    });
    const reading = readPublishedState();
    const reportWrites = takeWriteReport();
    const streamingToolCalls = projectStreamingToolCalls(
      streamingCalls,
      [],
      streamingCalls.size ? state.toolCalls.map((call) => call.id) : []
    );
    const transcript = reasoningTimer.observeRows(rowsOf(state));
    const fields: Omit<LangGraphPublication, 'messages'> = {
      status,
      history: historyPage,
      ...(checkpointPage
        ? {
            checkpoints: checkpointPage.checkpoints,
            messageCheckpoints: checkpointPage.messageCheckpoints,
            branchTree: checkpointPage.branchTree,
          }
        : noCheckpoints
        ? { checkpoints: noCheckpoints }
        : {}),
      ...(streamingToolCalls.length ? { streamingToolCalls } : {}),
      ...(catalogDeclared
        ? { pendingClientTools: pendingClientCalls(status === 'running') }
        : {}),
      ...(inputBlocked ? { inputBlocked } : {}),
      ...(diagnosed ? { errorDiagnostic: diagnosed.diagnostic } : {}),
      ...publishedBranchField(),
      ...(versions ? { versions } : {}),
      ...(autoLoad && loading ? { loading: true as const } : {}),
      ...(toolProgress.size
        ? { toolProgress: [...toolProgress.values()] }
        : {}),
      ...(rawMessages
        ? {
            langGraphMessages: projectWireMessages(state.messages, wire),
            ...(hasMessageMetadata ? { messageMetadata } : {}),
          }
        : {}),
      ...(usage ? { usage } : {}),
      ...(queue.length
        ? {
            queue: queue.map(({ id, message, createdAt }) => ({
              id,
              ...(message !== undefined ? { message } : {}),
              createdAt,
            })),
          }
        : {}),
      state: reading.state,
      ...(reading.issues ? { stateIssues: reading.issues } : {}),
      ...(plan ? { plan } : {}),
      ...(decisions ? { decisions } : {}),
      interrupts: identifyInterrupts(interrupts),
      subgraphs: withStreamingCalls(
        relateSubgraphs(
          timedSubgraphs(subgraphs.subgraphs),
          state.toolCalls,
          subagentToolNames,
          delegationBindings
        )
      ),
      ...(retained?.run.evidence.runId
        ? { retainedRun: { runId: retained.run.evidence.runId } }
        : {}),
      toolCalls: typedTools
        ? state.toolCalls.filter(
            (call) =>
              definitions.has(call.name) &&
              (authoredTools.has(call.id) ||
                !state.messages.some(
                  (message) =>
                    message.role === 'tool' && message.toolCallId === call.id
                ))
          )
        : state.toolCalls,
      ...(error ? { error } : {}),
    };
    publication.publish(withRows(fields, transcript), reportWrites);
    // Last, so a lifecycle listener runs where a snapshot listener would.
    lifecycle.flush();
  }
  /** What the next publication is attributed to in a development tool. That
   * publication takes it, so one a listener causes never reads or clears it. */
  let writeLabel: { readonly event?: string; readonly label?: string } = {};
  let customWrite = false;
  function takeWriteReport() {
    const sink = devtools;
    if (!sink) return undefined;
    const { event, label = 'run:end' } = writeLabel;
    const custom = customWrite;
    writeLabel = {};
    customWrite = false;
    return (before: LangGraphSnapshot, after: LangGraphSnapshot) => {
      const names = [
        ...changedSignals(before, after),
        ...(custom ? (['custom'] as const) : []),
      ];
      const write = () => {
        for (const name of names) sink.wrote(name);
      };
      safely(() => {
        if (event === undefined) return sink.outside(label, write);
        sink.begin(event);
        try {
          write();
        } finally {
          sink.end();
        }
      });
    };
  }
  function invalidateCheck() {
    revision += 1;
    const previous = checkController;
    checkController = undefined;
    return previous;
  }
  const ownsLoad = (read: HistoryRead) => loading === read && !disposed;
  function detachLoad() {
    const previous = loading;
    loading = undefined;
    previous?.resolve();
    return previous;
  }
  function closeLoad(read: HistoryRead | undefined, abort = true) {
    if (!read) return;
    const unlink = read.unlink;
    read.unlink = undefined;
    // Ownership must already be committed: abort/remove-listener hooks may
    // synchronously start another command. Cleanup never owns its replacement.
    if (abort) read.controller.abort();
    unlink?.();
  }
  function detachPreparation() {
    const previous = preparing;
    preparing = undefined;
    previous?.resolve('aborted');
    return previous;
  }
  function closePreparation(preparation: Preparation | undefined) {
    if (!preparation) return;
    preparation.controller.abort();
    preparation.unlink?.();
  }
  function close(attempt: Attempt, abort = false, final = true) {
    const unlink = final ? attempt.unlink : undefined;
    if (final) attempt.unlink = undefined;
    const iterator = attempt.closed ? undefined : attempt.iterator;
    if (iterator) attempt.closed = true;
    // Cleanup can synchronously call session commands. Callers must commit all
    // ownership/state changes before invoking it, and never overwrite afterward.
    if (abort) attempt.controller.abort();
    unlink?.();
    if (!iterator) return;
    // return() may wait for a noncooperative next(); local settlement never does.
    try {
      void Promise.resolve(iterator.return?.()).catch(() => undefined);
    } catch {
      /* Cleanup cannot revive a settled attempt. */
    }
  }
  function settle(
    attempt: Attempt,
    outcome: CompleteOutcome,
    error?: AgentError,
    retainRun = false,
    cause?: unknown
  ) {
    if (!owns(attempt)) return;
    retainRun ||= !!attempt.branch;
    if (hasInvocationConflict(state.invocations)) {
      outcome = 'interrupted';
      error = invocationConflictError();
      retainRun = false;
    }
    const run = attempt.physical;
    const candidate =
      retainRun &&
      canReconnect &&
      run &&
      !(attempt.branch ? run.positionConfirmed : run.confirmed) &&
      !run.evidence.unsafe &&
      run.evidence.runId &&
      run.evidence.cursor
        ? { attempt, run }
        : undefined;
    detach(outcome);
    retained = candidate;
    if (attempt.branch)
      attempt.branch.state = uncertainCheckpoint(attempt.branch.state);
    recoveryAttempt = error?.recovery === 'check' ? attempt : undefined;
    replayable = error?.recovery === 'retry' ? { attempt, state } : undefined;
    // Usage belongs to a settled run; a stopped one reports none.
    usage = outcome === 'aborted' ? undefined : projectUsage(usageObserved);
    publish(error ? 'error' : 'idle', error, cause);
    if (outcome !== 'aborted') {
      const durationMs = Date.now() - (attempt.startedAt ?? Date.now());
      if (error)
        report('tplane:stream_errored', {
          durationMs,
          errorClass: errorClass(error),
        });
      else report('tplane:stream_ended', { durationMs });
      // A run the backend completed, with nothing left to answer. A scripted
      // run never reached a backend, so it proves nothing.
      if (
        developmentRuntime &&
        outcome === 'success' &&
        !error &&
        !attempt.scripted
      )
        safely(() => {
          developmentRuntime.milestone(
            'runtime.first_stream_completed',
            durationMs
          );
          if (attempt.requestType === 'resume')
            developmentRuntime.milestone('interrupt.handled');
        });
    }
    if (
      historyState &&
      !error &&
      (outcome === 'success' || outcome === 'paused')
    )
      void refreshHistoryPage();
    // A run from a checkpoint the session could not rewind to leaves the saved
    // branch as the only account of the transcript.
    if (attempt.travel && !error && getHistory)
      void load().catch(() => undefined);
    else if (queue.length && (!error || (error.recovery ?? 'none') === 'none'))
      drainQueue();
    // An error can end local consumption before the HTTP body closes. SDK
    // iterator return releases its reader; abort also cancels our request.
    close(
      attempt,
      outcome === 'error' || hasInvocationConflict(state.invocations)
    );
  }
  /** Reads the history page again after a run, for the checkpoint views only.
   * The transcript is the stream's; a failed or superseded read changes nothing.
   * On a checkpoint branch only the views change: the branch keeps its own
   * transcript, history and position. */
  async function refreshHistoryPage() {
    if (!getHistory || threadId === undefined || disposed) return;
    pageRefresh?.abort();
    const controller = new AbortController();
    pageRefresh = controller;
    const capturedBranch = branch;
    const current = () =>
      pageRefresh === controller &&
      !disposed &&
      !owner &&
      !loading &&
      !preparing &&
      branch === capturedBranch;
    try {
      const history = await getHistory(
        thread(),
        controller.signal,
        ...viewPage
      );
      await publication.command(() => {
        if (!current()) return;
        const page = capturedBranch
          ? historyPage
          : projectCheckpointHistory(historyPage, history);
        const views = checkpointViews(history);
        if (!current()) return;
        pageRefresh = undefined;
        historyPage = page;
        checkpointPage = views;
        writeLabel = { label: 'history' };
        republish();
      });
    } catch {
      /* The page stays as it was last read. */
    } finally {
      if (pageRefresh === controller) pageRefresh = undefined;
    }
  }
  function cancelPageRefresh() {
    const previous = pageRefresh;
    pageRefresh = undefined;
    previous?.abort();
  }
  /** Publishes changed backend fields under the status already published. */
  function republish() {
    const { status, error } = publication.getSnapshot();
    publish(status, error);
  }
  function detach(outcome: CompleteOutcome): Attempt | undefined {
    const attempt = owner;
    if (!attempt) return undefined;
    owner = undefined;
    recoveryAttempt = undefined;
    replayable = undefined;
    retained = undefined;
    // Argument fragments belong to a live stream; a settled run has none.
    streamingCalls = initialStreamingToolCalls();
    if (attempt.physical) attempt.physical.creating = false;
    for (const release of attempt.created?.splice(0) ?? []) release();
    for (const call of attempt.calls.values()) {
      const current = state.toolCalls.find((entry) => entry.id === call.id);
      if (current?.status !== 'running') continue;
      if (unsettledTools.has(call.id)) {
        state = reduceMessages(state, { type: 'tool-unsettled', id: call.id });
        continue;
      }
      resolvedTools.add(call.id);
      authoredTools.add(call.id);
      state = reduceMessages(state, {
        type: 'tool',
        toolCall: resultCall(call, cancelledResult(call.id)),
      });
    }
    state = reduceMessages(state, {
      type: 'complete',
      generation: attempt.generation,
      outcome,
    });
    subgraphs = settleSubgraphs(subgraphs, outcome);
    attempt.subgraphs = subgraphs;
    attempt.resolve(outcome);
    return attempt;
  }

  /** The backend has this run: its creation was reported or it streamed. */
  function announceCreated(attempt: Attempt, run: PhysicalRun) {
    if (!run.creating) return;
    run.creating = false;
    if (attempt.physical !== run) return;
    for (const release of attempt.created?.splice(0) ?? []) release();
  }
  /** Resolves once the active command's run exists on the backend, or the
   * command has ended. LangGraph orders queued runs by their creation, so a
   * run queued behind the active one must be created after it. */
  function activeRunCreated(): Promise<void> {
    const active = owner;
    if (!active?.physical?.creating) return Promise.resolve();
    return new Promise<void>((resolve) => {
      (active.created ??= []).push(resolve);
    });
  }

  async function executeTools(attempt: Attempt, groups: number) {
    assertInvocationIdentity();
    const calls = state.toolCalls.filter(
      (call) =>
        call.status === 'pending' &&
        definitions.has(call.name) &&
        attempt.projection.toolCallIds?.includes(call.id) &&
        !resolvedTools.has(call.id)
    );
    if (!calls.length) return 'complete';
    const limited = continuation.blocks(groups);
    // Capture all calls before publication: observers may synchronously stop.
    for (const call of calls) {
      state = reduceMessages(state, { type: 'tool-admitted', toolCall: call });
      attempt.calls.set(call.id, call);
      if (store && !definitions.get(call.name)?.idempotent)
        unsettledTools.add(call.id);
      state = reduceMessages(state, {
        type: 'tool',
        toolCall: { ...call, status: 'running' },
      });
    }
    pendingToolSettlements += calls.length;
    publish('running');
    await Promise.all(
      calls.map(async (call) => {
        try {
          const definition = definitions.get(call.name);
          if (!definition) return;
          const outcome = await executeTool(
            definition,
            call,
            attempt.controller.signal,
            { threadId: threadId ?? '', toolCallId: call.id },
            store,
            limited
          );
          if (outcome.type === 'conflict') {
            // This durable fact belongs to the admitted invocation, even after
            // command handoff. Commit it before abort hooks or publication.
            state = reduceMessages(state, {
              type: 'tool-conflict',
              id: call.id,
            });
            if (!disposed) {
              if (owner)
                settle(owner, 'interrupted', invocationConflictError());
              else publish('error', invocationConflictError());
            }
            return;
          }
          if (outcome.type !== 'settled') {
            if (outcome.type === 'not-started') unsettledTools.delete(call.id);
            if (owns(attempt)) {
              state = reduceMessages(state, {
                type: 'tool-unsettled',
                id: call.id,
              });
              publish('running');
            }
            return;
          }
          const result = outcome.result;
          attempt.branch?.settledToolIds.add(call.id);
          resolvedTools.add(call.id);
          authoredTools.add(call.id);
          buffer.stage(call.id, result);
          unsettledTools.delete(call.id);
          if (owns(attempt)) {
            state = reduceMessages(state, {
              type: 'tool',
              toolCall: resultCall(call, result),
            });
            publish('running');
          }
          if (!owns(attempt)) {
            // Required durable cleanup may finish after stop/dispose. It can only
            // persist results; it has no route back to publication or run creation.
            try {
              await persistence.flush(
                new AbortController().signal,
                attempt.branch
              );
            } catch {
              /* The staged result remains available for explicit handoff. */
            }
          }
        } finally {
          pendingToolSettlements -= 1;
        }
      })
    );
    // App code runs after the blocked calls have settled.
    if (limited)
      continuation.report({
        maxTurns: continuation.maxTurns,
        attemptedTurn: groups + 1,
        toolCallIds: calls.map((call) => call.id),
        toolNames: calls.map((call) => call.name),
      });
    if (unsettledTools.size) return 'blocked';
    return !limited &&
      calls.some((call) => definitions.get(call.name)?.followUp)
      ? 'follow-up'
      : 'complete';
  }
  function stopExecution() {
    cancelPageRefresh();
    const dropped = queue.splice(0);
    const preparation = detachPreparation();
    const hadRetained = !!retained;
    const previousRetained = retained;
    const previousOwner = owner;
    const run = previousOwner?.physical;
    // A run on a checkpoint branch leaves the branch's position unknown. With
    // history the branch is read again once the backend has stopped the run;
    // without it the session keeps the run for `reconnect`, which goes on.
    const retainBranch =
      !getHistory &&
      previousOwner?.branch &&
      run &&
      !run.positionConfirmed &&
      !run.evidence.unsafe &&
      run.evidence.runId &&
      run.evidence.cursor &&
      canReconnect
        ? { attempt: previousOwner, run }
        : undefined;
    retained = undefined;
    // Any other run it was following is the one the caller asked to stop, so
    // the backend is told. Without that a resumable run outlives its closed
    // connection.
    const stopped =
      run && !retainBranch && !run.confirmed && !run.evidence.unsafe
        ? run.evidence.runId
        : undefined;
    const reading = detachLoad();
    const checking = invalidateCheck();
    const attempt = detach('aborted');
    const stoppedFork = attempt?.branch;
    // The backend drops what a cancelled run had not saved. The answer text
    // the session showed is written to the thread, so a reload still has it.
    const answers = stopped && attempt ? unsavedAnswers(attempt) : [];
    const cutShort = stopped && attempt ? unansweredCalls(attempt) : false;
    if (stoppedFork)
      stoppedFork.state = uncertainCheckpoint(stoppedFork.state);
    retained = retainBranch ?? (branch ? previousRetained : undefined);
    if (attempt || hadRetained) publish('idle');
    else if (dropped.length || (autoLoad && reading)) republish();
    for (const entry of dropped) entry.resolve('aborted');
    if (dropped.length) void cancelRuns(dropped);
    const cancelling = stopped ? cancelStopped(stopped) : undefined;
    if (stopped && cancelling && (answers.length || cutShort))
      keepStoppedAnswers(
        stopped,
        cancelling,
        answers,
        attempt?.projection.userId
      );
    // A run whose identity is unknown may still be saving checkpoints, so its
    // branch stays uncertain.
    if (
      stoppedFork &&
      getHistory &&
      (!run || (run.evidence.runId && !run.evidence.unsafe))
    )
      void settleStoppedFork(stoppedFork, cancelling ?? Promise.resolve());
    checking?.abort();
    if (attempt) close(attempt, true);
    closeLoad(reading);
    closePreparation(preparation);
  }

  /**
   * Shows the branch again after a run on it was stopped. The stopped run may
   * have saved checkpoints, so where a new message continues from is read from
   * the thread once the backend has stopped the run: the session leaves the
   * branch and reads the history page, which shows the branch by its name, as
   * a session created with that `branch` would. Anything the session started
   * in the meantime wins, and no read is made.
   */
  async function settleStoppedFork(
    stoppedBranch: CheckpointOwner,
    cancelling: Promise<unknown>
  ): Promise<void> {
    await cancelling.catch(() => undefined);
    // The read below shows what the thread holds, so the answer the stop
    // interrupted is written first.
    await keeping;
    let read = false;
    await publication.command(() => {
      if (
        disposed ||
        branch !== stoppedBranch ||
        stoppedBranch.state.kind === 'ready' ||
        owner ||
        loading ||
        preparing ||
        retained ||
        checkController
      )
        return;
      restoring = branchName;
      branch = undefined;
      read = true;
    });
    if (read) await load().catch(() => undefined);
  }

  /**
   * Asks the backend to cancel the run a stop left behind, when it is still
   * going. The backend may have finished a run whose stream this session was
   * still reading; it answers a cancel for such a run with an error the
   * browser reports, so the run's status is read first. Resolves `true` when
   * the backend accepted the cancel.
   */
  async function cancelStopped(runId: string): Promise<boolean> {
    if (!cancelRun || !getRunStatus || threadId === undefined) return false;
    try {
      const status = await getRunStatus(
        threadId,
        runId,
        new AbortController().signal
      );
      if (status !== 'pending' && status !== 'running') return false;
    } catch {
      return false;
    }
    return cancelRuns([{ id: runId }]);
  }

  /** The assistant text of a stopped attempt, by the ids the session shows. */
  function unsavedAnswers(attempt: Attempt): readonly StoppedAnswer[] {
    const before = attempt.projection.baselineIds;
    return state.messages
      .filter(
        (message) =>
          message.role === 'assistant' &&
          !before.has(message.id) &&
          message.content.trim() !== ''
      )
      .map((message) => ({ id: message.id, content: message.content }));
  }

  /** Whether the stopped attempt shows a tool call the backend was running. */
  function unansweredCalls(attempt: Attempt): boolean {
    return state.toolCalls.some(
      (call) =>
        call.status === 'pending' &&
        !definitions.has(call.name) &&
        !!attempt.projection.toolCallIds?.includes(call.id)
    );
  }

  /**
   * Writes the text of a stopped answer to the thread once the backend has
   * stopped the run. A cancelled run saves nothing of the step it was in, so
   * without the write a reload shows the question with no answer and the next
   * run does not know what was said. A message the thread already holds is
   * left alone, and so is a run that ended any other way than by the cancel.
   * A stop during a tool leaves the thread on an answer whose tool call has
   * no result, and a model rejects that history on the next run. Each such
   * call gets a result saying the run was stopped; see `stoppedResults`.
   * The write goes on top of the newest checkpoint, which is the stopped
   * run's own, also on a branch; it is skipped when that checkpoint does not
   * hold the turn's prompt.
   * The write is best effort; the next run waits for it, see `execute`.
   */
  function keepStoppedAnswers(
    runId: string,
    cancelling: Promise<boolean>,
    answers: readonly StoppedAnswer[],
    promptId: string | undefined
  ) {
    const updateState = transport.updateState?.bind(transport);
    if (
      !updateState ||
      !readHistoryPage ||
      !getRunStatus ||
      threadId === undefined
    )
      return;
    const id = threadId;
    const previous = keeping;
    const current: Promise<void> = (async () => {
      await previous;
      if (!(await cancelling)) return;
      const signal = new AbortController().signal;
      let status = await getRunStatus(id, runId, signal);
      for (const delay of STOP_SETTLE_DELAYS_MS) {
        if (status !== 'pending' && status !== 'running') break;
        await new Promise((resolve) => setTimeout(resolve, delay));
        status = await getRunStatus(id, runId, signal);
      }
      if (status !== 'interrupted') return;
      const [latest] = await readHistoryPage(id, signal, { limit: 1 });
      const held = (latest?.values as { messages?: unknown } | undefined)
        ?.messages;
      if (!Array.isArray(held)) return;
      const ids = new Set(
        held.map((message: { id?: unknown } | null) => message?.id)
      );
      if (promptId !== undefined && !ids.has(promptId)) return;
      const messages = answers
        .filter((answer) => !ids.has(answer.id))
        .map((answer) => ({
          type: 'ai',
          id: answer.id,
          content: answer.content,
        }));
      // A result follows its call, so the results come before any new text.
      const results = stoppedResults(held, (name) => definitions.has(name));
      if (results.length || messages.length)
        await updateState(id, { messages: [...results, ...messages] }, signal);
    })()
      .catch(() => undefined)
      .finally(() => {
        if (keeping === current) keeping = undefined;
      });
    keeping = current;
  }

  /** Asks the backend to cancel runs the session no longer waits for. */
  async function cancelRuns(
    entries: readonly Pick<QueuedRun, 'id'>[]
  ): Promise<boolean> {
    if (!cancelRun || threadId === undefined) return false;
    const id = threadId;
    const results = await Promise.all(
      entries.map(async (entry) => {
        try {
          await cancelRun(id, entry.id, new AbortController().signal);
          return true;
        } catch {
          return false;
        }
      })
    );
    return results.every(Boolean);
  }

  /** The run-creation settings for one physical run of an attempt. The
   * session's own needs come first; a caller's settings add to them. */
  function requestOptions(
    attempt: Pick<Attempt, 'runOptions' | 'input'>,
    choices: {
      readonly from?: OwnedCheckpointPosition;
      readonly capture?: (run: { run_id: string; thread_id?: string }) => void;
      readonly resuming?: boolean;
      readonly first: boolean;
      readonly notify?: () => boolean;
    }
  ): LangGraphSubmitOptions | undefined {
    const { from, capture, first } = choices;
    const answer =
      choices.resuming &&
      attempt.input.kind === 'resume' &&
      attempt.input.value !== undefined
        ? { resume: attempt.input.value }
        : undefined;
    // What a resume sends beside its answer: a state and a user message, in
    // the command's update.
    const accompanying =
      choices.resuming &&
      first &&
      attempt.input.kind === 'resume' &&
      !attempt.input.bare &&
      (attempt.input.state || attempt.input.message)
        ? {
            ...attempt.input.state,
            ...(attempt.input.message
              ? { messages: [attempt.input.message.wire] }
              : {}),
          }
        : undefined;
    if (
      suppliedTransport &&
      !attempt.runOptions &&
      !capture &&
      !answer &&
      !accompanying
    )
      return undefined;
    const { run: settings, ...base } = attempt.runOptions ?? {};
    const {
      command,
      checkpoint,
      checkpointId,
      streamMode,
      onRunCreated,
      ...passed
    } = settings ?? {};
    const required = !suppliedTransport || from;
    const modes =
      required || streamMode
        ? [
            ...new Set([
              ...(required ? checkpointStreamModes : []),
              ...(streamMode ?? []),
            ]),
          ]
        : undefined;
    let update = command?.update;
    if (accompanying) {
      // `resume` admitted only a record here, so the two updates merge.
      const given = (record(update) ?? {}) as Record<string, unknown>;
      const earlier = given['messages'];
      update = {
        ...given,
        ...accompanying,
        ...(accompanying.messages && Array.isArray(earlier)
          ? { messages: [...earlier, ...accompanying.messages] }
          : {}),
      };
    }
    const sent =
      first && (command || answer || accompanying)
        ? {
            ...command,
            ...(update !== undefined ? { update } : {}),
            ...answer,
          }
        : undefined;
    const created =
      capture || onRunCreated
        ? (run: { run_id: string; thread_id?: string }) => {
            capture?.(run);
            if (!onRunCreated || choices.notify?.() === false) return;
            try {
              onRunCreated(run);
            } catch {
              /* Application callbacks cannot affect the run. */
            }
          }
        : undefined;
    return {
      ...base,
      ...(capture
        ? { streamResumable: true, onDisconnect: 'continue' as const }
        : {}),
      ...passed,
      ...(from
        ? { checkpoint: from }
        : first && checkpoint !== undefined
        ? { checkpoint }
        : first && checkpointId !== undefined
        ? { checkpointId }
        : {}),
      ...(modes ? { streamMode: modes } : {}),
      ...(created ? { onRunCreated: created } : {}),
      ...(sent ? { command: sent } : {}),
    };
  }

  /** Whether any saved checkpoint in the page holds this turn's own user
   * message: proof the backend received the request that carried it. */
  /** A plain submission no run was ever reported for: no stream answered it
   * and no run id or unsafe evidence was seen, so sending the same command
   * again cannot duplicate a run the session knows of. */
  function resendable(attempt: Attempt) {
    return (
      !!getRunStatus &&
      attempt.input.kind === 'submit' &&
      attempt.groups === 0 &&
      !attempt.branch &&
      attempt.projection.userId !== undefined &&
      !attempt.physical?.received &&
      !attempt.physical?.evidence.runId &&
      !attempt.physical?.evidence.unsafe
    );
  }

  function holdsTurn(attempt: Attempt, history: ThreadState[]) {
    const userId = attempt.projection.userId;
    if (userId === undefined) return false;
    return history.some((saved) => {
      const messages = record(saved?.values)?.['messages'];
      return (
        Array.isArray(messages) &&
        messages.some((message) => record(message)?.['id'] === userId)
      );
    });
  }

  function reconcile(attempt: Attempt, history: ThreadState[]) {
    const previousState = state;
    const previousValues = values;
    const previousInterrupts = interrupts;
    const previousProjection = attempt.projection;
    const latest = history[0];
    if (!latest) return undefined;
    const checkpointValues = record(latest.values);
    const messages = Array.isArray(checkpointValues?.['messages'])
      ? checkpointValues['messages']
      : [];
    const invocations = observeHistoryInvocations(
      previousState.invocations,
      messages
    );
    if (hasInvocationConflict(invocations)) {
      // Keep the attempt transcript while committing the independently observed
      // identity facts only after the caller's ownership/revision check.
      return {
        state: Object.freeze({ ...previousState, invocations }),
        projection: previousProjection,
        values: projectHistoryValues(previousValues, history),
        interrupts: projectHistoryInterrupts(previousInterrupts, history),
        outcome: 'interrupted' as const,
      };
    }
    // Inert construction gives us no server baseline. Only our unique submitted
    // user ID can correlate this checkpoint to this request, including when the
    // persisted assistant retains the ID of its earlier streamed partial. A
    // resume anchors on the turn's existing user message instead.
    const anchor = messages.findIndex(
      (value) => record(value)?.['id'] === previousProjection.userId
    );
    if (anchor < 0) return undefined;
    const after = messages.slice(anchor + 1);
    const nextUser = after.findIndex((value) => {
      const message = record(value);
      return message?.['type'] === 'human' || message?.['role'] === 'user';
    });
    const turn = nextUser < 0 ? after : after.slice(0, nextUser);
    // A continuation cannot be recovered from the earlier tool-producing step.
    // Its exact handoff must be present, with conclusive activity after it.
    const handoffs = attempt.handoffIds.map((id) =>
      turn.findIndex((value) => record(value)?.['id'] === id)
    );
    if (handoffs.some((index) => index < 0)) return undefined;
    const evidence = handoffs.length
      ? turn.slice(Math.max(...handoffs) + 1)
      : turn;
    const projectedInterrupts = projectHistoryInterrupts(
      previousInterrupts,
      history
    );
    let paused: boolean;
    let committed: boolean;
    if (attempt.input.kind === 'resume') {
      // A decision leaves no new user message. Its evidence is activity the
      // turn did not have when the decision was sent, or a pause the thread
      // did not have. The same pause with nothing new is inconclusive: the
      // decision may never have landed, or may still be executing before its
      // first checkpoint, and either way it must not be replayed from here.
      const known = previousProjection.resume?.turnIds ?? [];
      const activity = turn.some((value) => {
        const message = record(value);
        return (
          !!message &&
          typeof message['id'] === 'string' &&
          !known.includes(message['id']) &&
          (message['type'] === 'ai' ||
            message['type'] === 'tool' ||
            message['role'] === 'assistant')
        );
      });
      paused =
        nextUser < 0 &&
        projectedInterrupts.length > 0 &&
        (activity ||
          !sameInterrupts(projectedInterrupts, attempt.input.interrupts));
      committed =
        nextUser >= 0 ||
        (projectedInterrupts.length === 0 &&
          activity &&
          latest.next.length === 0);
    } else {
      paused = nextUser < 0 && projectedInterrupts.length > 0;
      committed =
        (nextUser >= 0 || latest.next.length === 0) &&
        evidence.some((value) => {
          const message = record(value);
          return (
            message &&
            (message['type'] === 'ai' ||
              (attempt.handoffIds.length === 0 && message['type'] === 'tool') ||
              message['role'] === 'assistant') &&
            typeof message['id'] === 'string'
          );
        });
    }
    if (!paused && !committed) return undefined;
    const projected = projectStream(previousState, previousProjection, {
      type: 'values',
      data: { messages: [messages[anchor], ...turn] },
    });
    const projectedValues = projectHistoryValues(previousValues, history);
    // Stream projection owns its own read of history data. A getter may have
    // changed since the identity scan, so final completion follows its facts.
    const conflicted = hasInvocationConflict(projected.state.invocations);
    return {
      state: conflicted
        ? projected.state
        : finalizeProjection(projected.state, projected.projection),
      projection: { ...projected.projection, paused: !conflicted && paused },
      values: projectedValues,
      interrupts: projectedInterrupts,
      outcome: conflicted
        ? ('interrupted' as const)
        : paused
        ? ('paused' as const)
        : ('success' as const),
    };
  }

  async function execute(attempt: Attempt): Promise<void> {
    if (!owns(attempt)) return;
    // A stop may still be writing the answer it interrupted. The thread takes
    // no state write while a run is going, so the run waits its turn.
    if (keeping) {
      await keeping;
      if (!owns(attempt)) return;
    }
    // A captured run id does not bar the read-only history check: the check
    // correlates by this turn's own user message, not by run identity, and it
    // is the only portable recovery the core contract can surface. Exact-run
    // status, when available, decides whether history is conclusive yet.
    const attemptCanCheck = () =>
      !attempt.branch &&
      (attempt.input.kind === 'submit' ||
        (attempt.input.kind === 'resume' && attempt.groups === 0)) &&
      canCheck &&
      !attempt.scripted &&
      !attempt.physical?.evidence.unsafe;
    // Development only: an armed scripted run stands in for the network, so
    // it creates no thread either.
    let script =
      attempt.joinStart || attempt.joinCursor !== undefined
        ? null
        : takeScript();
    if (script) {
      attempt.scripted = true;
      // The initial stream is local. Never let a later HTTP tool continuation
      // on this attempt's signal consume the skipped request's admission.
      takeAnswerUiControls(attempt.controller.signal);
    }
    if (threadId === undefined && !script) {
      // The first submit of a session without a thread creates it before the
      // run. A replacing submit waits for the same request.
      try {
        await ensureThread();
      } catch (raw) {
        if (owns(attempt)) settle(attempt, 'error', threadCreationError(raw));
        return;
      }
      if (!owns(attempt)) return;
    }
    if (attempt.verifyUnsent) {
      // A retry of a command whose creation request got no response. `fetch`
      // rejects the same way when a response is lost on its way back, so the
      // thread is asked first: a turn it already holds is adopted or left to
      // a status check, and only a turn it does not hold is sent again.
      attempt.verifyUnsent = false;
      const confirm = attempt.confirmUnsent;
      attempt.confirmUnsent = false;
      let history: ThreadState[] | undefined;
      if (getHistory && !script) {
        try {
          history = await getHistory(thread(), attempt.controller.signal);
        } catch {
          /* The thread cannot be read; the unanswered request is all that is known. */
        }
        if (!owns(attempt)) return;
        if (history) {
          let recovered: ReturnType<typeof reconcile>;
          let held: boolean;
          try {
            recovered = reconcile(attempt, history);
            held = holdsTurn(attempt, history);
          } catch {
            held = true;
          }
          if (!owns(attempt)) return;
          if (recovered) {
            state = recovered.state;
            values = recovered.values;
            interrupts = recovered.interrupts;
            settle(attempt, recovered.outcome);
            return;
          }
          if (held) {
            settle(attempt, 'interrupted', interruptionError(attemptCanCheck()));
            return;
          }
        }
      }
      if (confirm && !history) {
        // Fail closed: the message may have arrived since the status check,
        // and an unreadable thread cannot show that it did not.
        settle(attempt, 'interrupted', interruptionError(attemptCanCheck()));
        return;
      }
    }
    try {
      let groups = attempt.groups;
      let input = attempt.input.kind === 'submit' ? attempt.input.messages : [];
      while (owns(attempt)) {
        assertInvocationIdentity();
        const joinCursor = attempt.joinCursor;
        const joining = joinCursor !== undefined || attempt.joinStart === true;
        const run: PhysicalRun =
          joining && attempt.physical
            ? attempt.physical
            : {
                batch: buffer.snapshot(),
                evidence: {},
                captureOpen: true,
                received: false,
                confirmed: false,
              };
        attempt.physical = run;
        const batch = run.batch;
        attempt.handoffIds =
          groups > 0 ? batch.messages.map((message) => message.id) : [];
        const resuming = groups === 0 && attempt.input.kind === 'resume';
        // A run that answers a pause sends its command alone. One that adds
        // no message still hands back staged tool results, and a state.
        const payload = resuming
          ? attempt.input.kind === 'resume' && attempt.input.bare && !joining
            ? continuationPayload(batch.messages, attempt.input.state)
            : null
          : runPayload(
              [...batch.messages, ...input],
              !joining && groups === 0 && attempt.input.kind === 'submit'
                ? attempt.input.state
                : undefined
            );
        const scripted = joining
          ? null
          : script ?? (groups > 0 ? takeScript() : null);
        script = null;
        if (scripted) attempt.scripted = true;
        const from =
          attempt.branch && !joining
            ? readyCheckpoint(attempt.branch.state).position
            : undefined;
        if (attempt.branch && !joining)
          attempt.branch.state = beginCheckpointEffect(
            attempt.branch.state,
            'run'
          );
        // Ownership is captured before the first effect. The signal always belongs
        // to us, even when the caller also supplied an external AbortSignal.
        const capture = (metadata: { run_id: string; thread_id?: string }) => {
          if (!owns(attempt) || attempt.physical !== run || !run.captureOpen)
            return;
          const previous = run.evidence;
          let evidence: RunEvidence;
          try {
            evidence = run.received
              ? { unsafe: true }
              : captureRun(previous, metadata, thread());
          } catch {
            evidence = { unsafe: true };
          }
          if (owns(attempt) && attempt.physical === run && run.captureOpen)
            run.evidence =
              run.evidence === previous ? evidence : { unsafe: true };
          announceCreated(attempt, run);
        };
        const events =
          joining && joinStream && run.evidence.runId
            ? joinStream(
                thread(),
                run.evidence.runId,
                joinCursor,
                attempt.controller.signal,
                ...(!suppliedTransport || attempt.branch
                  ? [{ streamMode: [...checkpointStreamModes] }]
                  : [])
              )
            : scripted
            ? streamScript(scripted.frames, attempt.controller.signal)
            : transport.stream(
                assistantId,
                thread(),
                payload,
                attempt.controller.signal,
                requestOptions(attempt, {
                  from,
                  ...(canReconnect ? { capture } : {}),
                  resuming,
                  first: groups === 0,
                  notify: () => owns(attempt),
                })
              );
        // With a creation report requested, a queued submission waits for it:
        // a run queued before this one exists would run ahead of it.
        run.creating =
          canReconnect && !joining && !scripted && !run.evidence.runId;
        attempt.iterator = events[Symbol.asyncIterator]();
        if (!owns(attempt)) {
          close(attempt);
          return;
        }
        while (owns(attempt)) {
          const next = await attempt.iterator.next();
          if (!owns(attempt)) return;
          if (next.done) break;
          // Run creation precedes stream frames. A later callback cannot safely
          // attach an identity to already consumed data, including reentrant getters.
          const firstEvent = !run.received;
          run.received = true;
          if (firstEvent) announceCreated(attempt, run);
          const event = convertEventMessages(
            captureStreamEvent(next.value),
            toMessage
          );
          if (!owns(attempt)) return;
          if (developmentRuntime && firstEvent)
            safely(() => developmentRuntime.milestone('transport.connected'));
          const custom = captureCustomEvent(event);
          const binding = captureDelegationBinding(event);
          const previousState = state;
          const previousValues = values;
          const previousInterrupts = interrupts;
          const previousProjection = attempt.projection;
          if (event.type === 'error' && !event.namespace?.length) {
            const error = failureProjection(
              event['data'] ?? event,
              protectedTransport,
              true,
              attemptCanCheck()
            );
            settle(attempt, 'error', error, false, event['data'] ?? event);
            return;
          }
          const previousEvidence = run.evidence;
          const checkpoint = attempt.branch
            ? captureCheckpointEvent(event, thread())
            : undefined;
          const cursor = advanceCursor(previousEvidence, event, joinCursor);
          if (!owns(attempt)) return;
          if (cursor.replay) {
            run.evidence = cursor.evidence;
            throw new Error('The joined stream repeated its requested cursor.');
          }
          const projected = isTranscriptEvent(event, transcriptNodeNames)
            ? projectStream(previousState, previousProjection, event)
            : { state: previousState, projection: previousProjection };
          const projectedValues = projectValues(previousValues, event);
          const projectedInterrupts = projectInterrupts(
            previousInterrupts,
            event
          );
          const projectedSubgraphs = projectSubgraphs(
            subgraphs,
            event,
            groups === 0
              ? attempt.generation
              : `${attempt.generation}-step-${groups}`,
            attempt.projection.messageIdPrefix,
            rawMessages
          );
          // All projections may invoke transport-owned getters. Commit no
          // candidate if projection failed or a getter changed the owner.
          if (!owns(attempt)) return;
          run.evidence =
            run.evidence === previousEvidence
              ? cursor.evidence
              : { unsafe: true };
          if (checkpoint) run.checkpoint = checkpoint;
          toolProgress = observeToolProgress(
            toolProgress,
            event,
            protectedTransport
          );
          usageObserved = observeUsage(
            usageObserved,
            event,
            attempt.projection.baselineIds,
            attempt.projection.baselineOrder,
            'usagePrefix' in projected ? projected.usagePrefix : undefined
          );
          streamingCalls = observeStreamingToolCalls(streamingCalls, event);
          if (rawMessages) {
            wire = observeWireMessages(wire, event);
            const metadata = observeMessageMetadata(messageMetadata, event);
            if (metadata !== messageMetadata) hasMessageMetadata = true;
            messageMetadata = metadata;
          }
          // The backend's statement outranks inference but never rewrites it.
          if (binding && !delegationBindings.has(binding.segment))
            delegationBindings.set(binding.segment, binding.toolCallId);
          state = projected.state;
          values = projectedValues;
          interrupts = projectedInterrupts;
          subgraphs = projectedSubgraphs;
          attempt.subgraphs = subgraphs;
          attempt.projection = {
            ...projected.projection,
            paused: projectedInterrupts.length > 0,
          };
          if (hasInvocationConflict(state.invocations)) {
            settle(attempt, 'interrupted', invocationConflictError());
            return;
          }
          lifecycle.mark('streamStartedAt');
          writeLabel = { event: event.type };
          customWrite = !!custom;
          publish('running');
          // publish drains observer commands before returning. Never dispatch or
          // read on behalf of an attempt a listener just stopped/superseded.
          if (!owns(attempt)) return;
          if (custom) {
            publication.emitCustomEvent(custom);
            if (!owns(attempt)) return;
          }
        }
        if (!owns(attempt)) return;
        run.captureOpen = false;
        let outcome: CompleteOutcome = attempt.projection.paused
          ? 'paused'
          : attempt.projection.terminal
          ? 'success'
          : 'interrupted';
        let status: RunStatus | undefined;
        let historyChecked = false;
        if (run.evidence.runId && !run.evidence.unsafe && getRunStatus) {
          try {
            status = await getRunStatus(
              thread(),
              run.evidence.runId,
              attempt.controller.signal
            );
          } catch {
            /* Exact-run inspection failed; history cannot replace it. */
          }
          if (!owns(attempt)) return;
          if (attempt.branch) {
            if (status !== 'success' || !run.checkpoint || !getState) {
              outcome = 'interrupted';
            } else {
              run.confirmed = true;
              const saved = await getState(
                thread(),
                run.checkpoint.position,
                attempt.controller.signal
              );
              if (!owns(attempt)) return;
              const confirmed = confirmCheckpoint(
                run.checkpoint,
                saved,
                run.evidence.runId
              );
              assertCheckpointToolEvidence(
                confirmed.state,
                state,
                attempt.projection,
                resolvedTools,
                attempt.branch.settledToolIds
              );
              const projectedInterrupts = projectHistoryInterrupts(interrupts, [
                confirmed.state,
              ]);
              if (!owns(attempt)) return;
              attempt.branch.state = { kind: 'ready', confirmed };
              run.positionConfirmed = true;
              interrupts = projectedInterrupts;
              attempt.projection = {
                ...attempt.projection,
                paused: confirmed.paused,
              };
              outcome = confirmed.paused ? 'paused' : 'success';
            }
          } else if (
            (status === 'success' || status === 'interrupted') &&
            attempt.projection.paused
          ) {
            outcome = 'paused';
            run.confirmed = true;
          } else if (status === 'success' && attempt.projection.terminal) {
            outcome = 'success';
            run.confirmed = true;
          } else if (
            status === 'error' ||
            status === 'timeout' ||
            status === 'interrupted'
          ) {
            run.confirmed = true;
            // 'interrupted' is ambiguous: the pause event may have been lost
            // when the stream dropped, or a newer run cancelled this one.
            // Only this turn's saved checkpoint tells the two apart.
            let recovered: ReturnType<typeof reconcile>;
            if (status === 'interrupted' && attemptCanCheck() && getHistory) {
              historyChecked = true;
              try {
                const history = await getHistory(
                  thread(),
                  attempt.controller.signal
                );
                if (!owns(attempt)) return;
                recovered = reconcile(attempt, history);
                if (!owns(attempt)) return;
              } catch {
                if (!owns(attempt)) return;
              }
            }
            if (!recovered) {
              settle(
                attempt,
                status === 'interrupted' ? 'interrupted' : 'error',
                runFailureError(status, attempt)
              );
              return;
            }
            state = recovered.state;
            values = recovered.values;
            interrupts = recovered.interrupts;
            attempt.projection = recovered.projection;
            outcome = recovered.outcome;
          } else outcome = 'interrupted';
        } else if (run.evidence.unsafe || attempt.branch)
          outcome = 'interrupted';
        // While the exact run is known to be in flight, its saved state is
        // not conclusive yet; the check stays available for later instead.
        if (
          outcome === 'interrupted' &&
          !historyChecked &&
          status !== 'pending' &&
          status !== 'running' &&
          attemptCanCheck() &&
          getHistory
        ) {
          try {
            const history = await getHistory(
              thread(),
              attempt.controller.signal
            );
            if (!owns(attempt)) return;
            const recovered = reconcile(attempt, history);
            if (!owns(attempt)) return;
            if (recovered) {
              state = recovered.state;
              values = recovered.values;
              interrupts = recovered.interrupts;
              attempt.projection = recovered.projection;
              outcome = recovered.outcome;
            }
          } catch {
            if (!owns(attempt)) return;
          }
        }
        if (!owns(attempt)) return;
        if (hasInvocationConflict(state.invocations)) {
          settle(attempt, 'interrupted', invocationConflictError());
          return;
        }
        if (outcome === 'success' || outcome === 'paused') {
          state = finalizeProjection(
            state,
            attempt.projection,
            outcome === 'success' ? attempt.generation : undefined
          );
          subgraphs = settleSubgraphs(subgraphs, outcome, true);
          attempt.subgraphs = subgraphs;
          // The exact saved pause confirms the submitted handoff just as a
          // completed run does. Keeping that batch would block its own resume.
          if (outcome === 'paused' && attempt.branch && run.positionConfirmed)
            persistence.acknowledge(batch);
        }
        if (outcome === 'success') {
          persistence.acknowledge(batch);
          const followUp = await executeTools(attempt, groups);
          if (!owns(attempt)) return;
          if (followUp === 'blocked') {
            // Persist legitimate mixed-group results without continuing past
            // an unavailable call. Failed writes keep the exact staged buffer.
            try {
              await persistence.flush(
                attempt.controller.signal,
                attempt.branch
              );
            } catch {
              /* retained */
            }
            if (owns(attempt))
              settle(attempt, 'interrupted', unsettledToolError());
            return;
          }
          if (followUp === 'follow-up') {
            groups += 1;
            attempt.groups = groups;
            attempt.joinCursor = undefined;
            attempt.joinStart = false;
            attempt.physical = undefined;
            subgraphs = initialSubgraphs(subgraphs.subgraphs);
            attempt.subgraphs = subgraphs;
            streamingCalls = initialStreamingToolCalls();
            close(attempt, false, false);
            if (!owns(attempt)) return;
            attempt.closed = false;
            attempt.iterator = undefined;
            attempt.projection = {
              generation: attempt.generation,
              messageIdPrefix: `${attempt.generation}-step-${groups}`,
              userId: attempt.projection.userId,
              ...messageBaseline(state, attempt.generation),
              sawAssistant: false,
              terminal: false,
              paused: false,
              canonical: [],
              ...(attempt.branch
                ? { baselineCallIds: attempt.branch.baselineCallIds }
                : {}),
              ...(attempt.input.kind === 'resume'
                ? {
                    resume: {
                      ...attempt.projection.resume,
                      turnIds: turnIds(attempt.projection.userId),
                    },
                  }
                : {}),
              ...(rawMessages ? { extras: true } : {}),
            };
            input = [];
            continue;
          }
          try {
            await persistence.flush(attempt.controller.signal, attempt.branch);
          } catch {
            if (owns(attempt))
              settle(attempt, 'error', {
                kind: 'server',
                message:
                  'Tool results could not be persisted. They remain staged for the next submission.',
                retryable: false,
                recovery: 'none',
              });
            return;
          }
          if (!owns(attempt)) return;
        }
        settle(
          attempt,
          outcome,
          outcome === 'interrupted'
            ? interruptionError(attemptCanCheck())
            : undefined,
          outcome === 'interrupted'
        );
        return;
      }
    } catch (raw) {
      if (!owns(attempt)) return;
      if (attempt.physical) attempt.physical.captureOpen = false;
      // The default transport's fetch seam saw this plain submission's
      // creation request rejected with no response from anything. Nothing
      // answered, so there is no run to ask about, and `retry()` can send the
      // same command again once the thread shows no trace of it.
      let unanswered = resendable(attempt) && isUnansweredRunCreation(raw);
      let error = unanswered
        ? unansweredError()
        : failureProjection(raw, protectedTransport, false, attemptCanCheck());
      // A thrown stream gets the same single read-only reconciliation a closed
      // one gets, unless the exact run is known to be still in flight. A
      // conclusive answer settles the attempt itself; nothing is retried.
      if (
        (unanswered ||
          (error.kind === 'interrupted' && error.recovery === 'check')) &&
        getHistory
      ) {
        const run = attempt.physical;
        let status: RunStatus | undefined;
        if (run?.evidence.runId && !run.evidence.unsafe && getRunStatus) {
          try {
            status = await getRunStatus(
              thread(),
              run.evidence.runId,
              attempt.controller.signal
            );
          } catch {
            /* Unknown exact status; history may still be conclusive. */
          }
          if (!owns(attempt)) return;
        }
        if (status !== 'pending' && status !== 'running') {
          try {
            const history = await getHistory(
              thread(),
              attempt.controller.signal
            );
            if (!owns(attempt)) return;
            const recovered = reconcile(attempt, history);
            if (!owns(attempt)) return;
            if (recovered) {
              // Settlement stamps deliveries and subgraphs with this outcome.
              state = recovered.state;
              values = recovered.values;
              interrupts = recovered.interrupts;
              settle(attempt, recovered.outcome);
              return;
            }
            // The thread holds this turn's message after all: the request
            // did arrive, so its outcome is checked and it is not sent again.
            if (unanswered && holdsTurn(attempt, history)) {
              unanswered = false;
              error = interruptionError(attemptCanCheck());
            }
          } catch {
            if (!owns(attempt)) return;
          }
        }
      }
      attempt.unanswered = unanswered;
      settle(
        attempt,
        error.kind === 'interrupted' ? 'interrupted' : 'error',
        error,
        true
        // What was thrown is never described: an SDK error's message and
        // fields hold the response body. Only a failure the backend sent as a
        // stream event (above) gets a diagnostic.
      );
    }
  }

  function turnIds(userId: string | undefined) {
    const anchor = state.messages.findIndex((message) => message.id === userId);
    const after = state.messages.slice(anchor + 1);
    const nextUser = after.findIndex((message) => message.role === 'user');
    return (nextUser < 0 ? after : after.slice(0, nextUser)).map(
      (message) => message.id
    );
  }

  function beginAttempt(
    input: AttemptInput,
    external?: AbortSignal,
    runOptions?: CapturedRunOptions,
    requestType = input.kind === 'submit'
      ? 'submit'
      : input.bare
      ? 'continue'
      : 'resume',
    target?: string,
    knownPrefix = true
  ): Attempt {
    cancelPageRefresh();
    const reading = detachLoad();
    const checking = invalidateCheck();
    const previous = detach('interrupted');
    subgraphs = initialSubgraphs(
      input.kind === 'submit' ? undefined : subgraphs.subgraphs
    );
    const generation = crypto.randomUUID();
    // A resume normally belongs to the turn it continues. One that sends a
    // user message starts the transcript's next turn at that message.
    const resumed =
      input.kind === 'resume'
        ? state.messages.filter((message) => message.role === 'user').at(-1)?.id
        : undefined;
    const authored =
      input.kind === 'submit'
        ? {
            id: input.messages[0].id,
            text: input.text,
            blocks: input.blocks,
          }
        : input.message
        ? {
            id: input.message.wire.id,
            text: input.message.text,
            blocks: input.message.blocks,
          }
        : undefined;
    const userId = authored?.id ?? resumed;
    let resolve!: Attempt['resolve'];
    const result = new Promise<CompleteOutcome>((done) => {
      resolve = done;
    });
    const created: Attempt = {
      controller: new AbortController(),
      generation,
      result,
      resolve,
      calls: new Map(),
      groups: 0,
      handoffIds: [],
      input,
      baseline: { state, values },
      runOptions,
      branch,
      subgraphs,
      projection: {
        generation,
        userId,
        ...messageBaseline(state, generation),
        sawAssistant: false,
        terminal: false,
        paused: false,
        canonical: [],
        ...(branch ? { baselineCallIds: branch.baselineCallIds } : {}),
        ...(input.kind === 'resume'
          ? { resume: { turnIds: turnIds(resumed) } }
          : {}),
        ...(rawMessages ? { extras: true } : {}),
      },
    };
    owner = created;
    if (controls && knownPrefix && requestType === 'submit' && input.kind === 'submit' &&
        !runOptions?.run?.command && !runOptions?.run?.webhook && authored) {
      const requested = record(runOptions?.metadata)?.['gen_ui_mode'] ?? record(input.state)?.['gen_ui_mode'];
      const admission = controls.admit(state.messages, authored.id, target,
        requested === undefined ? undefined : typeof requested === 'string' ? requested : 'markdown');
      if (admission) bindAnswerUiControls(created.controller.signal, admission);
    }
    recoveryAttempt = undefined;
    replayable = undefined;
    retained = undefined;
    toolProgress = new Map();
    usageObserved = new Map();
    usage = undefined;

    if (authored)
      state = reduceMessages(state, {
        type: 'message',
        mode: 'snapshot',
        message: {
          id: authored.id,
          role: 'user',
          content: authored.text,
          ...(authored.blocks ? { blocks: authored.blocks } : {}),
          delivery: completeDelivery(generation, 'success'),
        },
      });
    interrupts = projectHistoryInterrupts(interrupts, []);
    if (external) {
      const abort = () => {
        void publication.command(() => {
          if (owns(created)) {
            stopExecution();
          }
        });
      };
      created.unlink = () => external.removeEventListener('abort', abort);
      external.addEventListener('abort', abort, { once: true });
      if (external.aborted) abort();
    }
    if (owns(created)) {
      if (input.kind === 'resume' && !input.bare)
        lifecycle.mark('interruptResolvedAt');
      reportRequest(created, requestType);
      writeLabel = { label: 'run:start' };
      publish('running');
    }
    checking?.abort();
    if (previous) close(previous, true);
    closeLoad(reading);
    return created;
  }

  function dispatch(
    beginning: Promise<void>,
    readAttempt: () => Attempt | undefined
  ): Promise<CompleteOutcome> {
    // Observer commands finish draining before this continuation can issue I/O.
    return beginning.then(() => {
      const attempt = readAttempt();
      if (!attempt) return 'aborted';
      void execute(attempt);
      return attempt.result;
    });
  }

  function prepare(
    checkpoint: OwnedCheckpointPosition,
    external: AbortSignal | undefined,
    adopt: Preparation['adopt']
  ) {
    let resolve!: Preparation['resolve'];
    let reject!: Preparation['reject'];
    const result = new Promise<CompleteOutcome>((done, failed) => {
      resolve = done;
      reject = failed;
    });
    const created: Preparation = {
      controller: new AbortController(),
      result,
      resolve,
      reject,
      checkpoint,
      adopt,
    };
    preparing = created;
    if (external) {
      const abort = () => {
        void publication.command(() => {
          if (preparing === created) stopExecution();
        });
      };
      created.unlink = () => external.removeEventListener('abort', abort);
      external.addEventListener('abort', abort, { once: true });
      if (external.aborted) abort();
    }
    return created;
  }

  async function runPreparation(preparation: Preparation) {
    if (preparing !== preparation || disposed || !getState) return;
    try {
      const saved = await getState(
        thread(),
        preparation.checkpoint,
        preparation.controller.signal
      );
      let attempt: Attempt | undefined;
      await publication.command(() => {
        if (preparing !== preparation || disposed) return;
        const commit = preparation.adopt(saved);
        if (preparing !== preparation || disposed) return;
        preparing = undefined;
        attempt = commit();
        preparation.unlink?.();
        void attempt.result.then(preparation.resolve);
      });
      if (attempt) void execute(attempt);
    } catch {
      await publication.command(() => {
        if (preparing !== preparation || disposed) return;
        preparing = undefined;
        preparation.reject(createSafeRequestError());
        closePreparation(preparation);
      });
    }
  }

  /** Checks a saved checkpoint as a branch's starting point and projects its
   * transcript. The returned commit shows that transcript and makes the
   * checkpoint the branch the session's next run starts from. A fork commits
   * it just before its run; a completed checkpoint can be entered with no run. */
  function branchAt(
    raw: unknown,
    position: OwnedCheckpointPosition,
    pendingInput: boolean,
    stoppedWork = false
  ): () => void {
    const source = captureCompletedCheckpoint(
      raw,
      position,
      pendingInput,
      stoppedWork
    );
    let projected = projectHistory(state, [source.state], {
      interrupts: [],
      ...(typedTools ? { registeredTools: new Set(definitions.keys()) } : {}),
      ...(rawMessages ? { extras: true } : {}),
    });
    let invocations = projected.invocations;
    for (const call of source.calls)
      invocations = observeInvocation(invocations, call, true);
    projected = Object.freeze({ ...projected, invocations });
    if (hasInvocationConflict(invocations))
      throw new Error(invocationConflictError().message);
    const projectedValues = projectHistoryValues(values, [source.state]);
    return () => {
      state = projected;
      values = projectedValues;
      authoredTools.clear();
      for (const call of source.calls) resolvedTools.add(call.id);
      branch = {
        state: {
          kind: 'ready',
          confirmed: { position, state: source.state, paused: false },
        },
        baselineCallIds: source.calls.map((call) => call.id),
        settledToolIds: new Set(),
      };
      followBranch(position.checkpoint_id);
    };
  }

  /**
   * Shows a completed checkpoint of the loaded page, with no run, and makes
   * it the branch the next submission continues from. A checkpoint a stopped
   * run left counts as completed. Call inside a command, with no pending
   * decision; it throws before changing anything when the checkpoint cannot
   * be continued from. Returns the child executions whose transcripts the
   * caller restores once it has published.
   */
  function enterBranch(leaf: LangGraphCheckpoint) {
    const saved = leaf.saved as unknown as ThreadState;
    const enter = branchAt(
      saved,
      captureCheckpoint(saved.checkpoint, thread()),
      false,
      true
    );
    enter();
    toolProgress = new Map();
    if (rawMessages) wire = observeHistoryWireMessages([saved]);
    const children = restoreChildren(state.toolCalls, [saved]);
    subgraphs = initialSubgraphs(children.subgraphs);
    for (const [segment, toolCallId] of children.bindings)
      if (!delegationBindings.has(segment))
        delegationBindings.set(segment, toolCallId);
    return children.executions;
  }

  /**
   * Enters the newest checkpoint of a version that can be continued from. A
   * run stopped while a tool call waited leaves a last checkpoint that
   * cannot: the ones before it that hold the same last prompt are tried, so
   * the version shows its prompt and what was saved up to there. A version
   * that waits on a decision is not entered that way. Throws what the last
   * checkpoint threw when none can be entered.
   */
  function enterVersion(checkpoints: readonly LangGraphCheckpoint[]) {
    const leaf = checkpoints[checkpoints.length - 1];
    const prompt = lastPromptId(leaf);
    const paused =
      projectHistoryInterrupts([], [leaf.saved as unknown as ThreadState])
        .length > 0;
    let failure: unknown;
    for (let at = checkpoints.length - 1; at >= 0; at--) {
      const candidate = checkpoints[at];
      if (
        failure !== undefined &&
        (paused || prompt === undefined || lastPromptId(candidate) !== prompt)
      )
        break;
      try {
        return enterBranch(candidate);
      } catch (error) {
        failure ??= error;
      }
    }
    throw failure;
  }

  /** Shows another version of a turn: see `LangGraphSession.selectVersion`. */
  function selectVersion(messageId: string, index: number): Promise<void> {
    let executions: ReturnType<typeof enterBranch> | undefined;
    let refreshing = false;
    return publication
      .command(() => {
        if (disposed) throw new Error('The session is disposed.');
        const snapshot = publication.getSnapshot();
        if (snapshot.status === 'running')
          throw new Error(
            'Cannot select a version while a response is running.'
          );
        if (snapshot.interrupts.length > 0)
          throw new Error(
            'Cannot select a version while a decision is waiting.'
          );
        const known =
          typeof messageId === 'string' &&
          snapshot.versions &&
          Object.hasOwn(snapshot.versions, messageId)
            ? snapshot.versions[messageId]
            : undefined;
        const tree = checkpointPage?.branchTree;
        if (!known || !tree)
          throw new Error('No versions are known for that message.');
        if (!Number.isInteger(index) || index < 0 || index >= known.count)
          throw new RangeError('That version does not exist.');
        const path = versionPath(tree, branchName, messageId, index);
        const checkpoints =
          path === undefined ? [] : selectBranchCheckpoints(tree, path);
        if (!checkpoints.length)
          throw new Error('No versions are known for that message.');
        admitBranchCommand();
        // A read of the page after a run belongs to the branch it started
        // on, and is dropped once this one is entered: read it again.
        refreshing = pageRefresh !== undefined;
        executions = enterVersion(checkpoints);
        writeLabel = { label: 'branch' };
        publish('idle');
      })
      .then(() => {
        if (refreshing) void refreshHistoryPage();
        if (executions) void restoreChildTranscripts(executions);
      });
  }

  function fork(
    checkpoint: CheckpointReference,
    input: LangGraphSubmitInput,
    options?: LangGraphRunOptions
  ): Promise<CompleteOutcome> {
    return forkFrom(checkpoint, input, options, false);
  }

  /** `fork`, optionally from the checkpoint a run saved when it accepted its
   * input. Only `regenerate` and `edit` ask for that: the new input replaces
   * the one still waiting there. */
  function forkFrom(
    checkpoint: CheckpointReference,
    input: LangGraphSubmitInput,
    options: LangGraphRunOptions | undefined,
    pendingInput: boolean,
    target?: string
  ): Promise<CompleteOutcome> {
    let preparation: Preparation | undefined;
    const beginning = publication.command(() => {
      if (disposed) return;
      admitBranchCommand();
      if (!getState || !getRunStatus || !joinStream)
        throw new Error(
          'Fork requires exact checkpoint and physical-run transport capabilities.'
        );
      if (!suppliedTransport && ownedRetries > 0)
        throw new Error(
          'Fork requires an SDK transport with maxRetries set to zero.'
        );
      if (threadId === undefined)
        throw new Error('Fork requires the session thread to exist.');
      const capturedRevision = revision;
      const external = options?.signal;
      const current = () =>
        !disposed && !external?.aborted && capturedRevision === revision;
      if (!current()) return;
      const position = captureCheckpoint(checkpoint, thread());
      if (!current()) return;
      const captured = captureSubmitInput(input);
      if (!current()) return;
      const runOptions = captureRunOptions(options);
      if (!current()) return;
      admitBranchCommand();
      preparation = prepare(position, external, (raw) => {
        const enter = branchAt(raw, position, pendingInput);
        return () => {
          enter();
          return beginAttempt(submission(captured), external, runOptions, 'submit', target);
        };
      });
    });
    return beginning.then(() => {
      if (!preparation) return 'aborted';
      void runPreparation(preparation);
      return preparation.result;
    });
  }

  function submit(
    input: LangGraphSubmitInput | null | undefined,
    options?: LangGraphRunOptions
  ): Promise<CompleteOutcome> {
    return startRun(input, options);
  }

  /** The core contract's run without a message: `submit(null)`, after merging
   * a partial state when one is given. */
  function runWithoutMessage(
    input?: { readonly state?: LangGraphInputState },
    options?: LangGraphRunOptions
  ): Promise<CompleteOutcome> {
    return startRun(null, options, input ?? {});
  }

  function startRun(
    input: LangGraphSubmitInput | null | undefined,
    options?: LangGraphRunOptions,
    continuation?: { readonly state?: LangGraphInputState }
  ): Promise<CompleteOutcome> {
    let attempt: Attempt | undefined;
    let queued: Parameters<typeof enqueueRun>[0] | undefined;
    const beginning = publication.command(() => {
      if (disposed) return;
      admitSubmission();
      const capturedRevision = revision;
      const capturedLoad = loading;
      const external = options?.signal;
      // Even the signal getter can synchronously stop or replace this command.
      if (
        disposed ||
        external?.aborted ||
        capturedRevision !== revision ||
        capturedLoad !== loading
      )
        return;
      const captured =
        input === null || input === undefined
          ? undefined
          : captureSubmitInput(input);
      // State getters are caller effects too; read the field once.
      const given = continuation?.state;
      const bareState =
        given === undefined ? undefined : captureInputState(given);
      if (
        disposed ||
        external?.aborted ||
        capturedRevision !== revision ||
        capturedLoad !== loading
      )
        return;
      const runOptions = captureRunOptions(options);
      if (
        disposed ||
        external?.aborted ||
        capturedRevision !== revision ||
        capturedLoad !== loading
      )
        return;
      admitSubmission();
      const settings = runOptions?.run;
      const from =
        settings?.checkpointId ?? settings?.checkpoint?.checkpoint_id;
      if (from !== undefined && branch)
        throw new Error(
          'A checkpoint branch starts its runs from its own checkpoint.'
        );
      const attemptInput: AttemptInput = captured
        ? submission(captured)
        : {
            kind: 'resume',
            value: undefined,
            interrupts,
            bare: true,
            ...(bareState ? { state: bareState } : {}),
          };
      if (settings?.multitaskStrategy === 'enqueue' && owner) {
        if (threadId === undefined)
          throw new Error('A run cannot be queued before its thread exists.');
        if (!createQueuedRun || !joinStream)
          throw new Error(
            'Queueing requires transport.createQueuedRun() and transport.joinStream().'
          );
        queued = { input: attemptInput, runOptions, external };
        return;
      }
      // The local transcript goes back to the checkpoint when its state is
      // known, so the run's stream continues from what the checkpoint held.
      const source =
        from === undefined
          ? undefined
          : checkpointPage?.checkpoints.find(
              (checkpoint) => checkpoint.id === from
            );
      if (source) {
        const saved = [source.saved as unknown as ThreadState];
        const projected = projectHistory(state, saved, {
          interrupts: [],
          ...(typedTools
            ? { registeredTools: new Set(definitions.keys()) }
            : {}),
          ...(rawMessages ? { extras: true } : {}),
        });
        if (hasInvocationConflict(projected.invocations))
          throw new Error(invocationConflictError().message);
        state = projected;
        values = projectHistoryValues(values, saved);
        authoredTools.clear();
      }
      attempt = beginAttempt(attemptInput, external, runOptions, undefined, undefined, from === undefined || !!source);
      if (from !== undefined && !source) attempt.travel = true;
    });
    return beginning.then(() => {
      if (queued) return enqueueRun(queued);
      if (!attempt) return 'aborted';
      void execute(attempt);
      return attempt.result;
    });
  }

  /** Creates a queued run on the backend and waits for its turn. */
  async function enqueueRun(request: {
    readonly input: AttemptInput;
    readonly runOptions: CapturedRunOptions | undefined;
    readonly external: AbortSignal | undefined;
  }): Promise<CompleteOutcome> {
    const create = createQueuedRun;
    if (!create || threadId === undefined) throw createSafeRequestError();
    if (developmentRuntime) safely(() => developmentRuntime.touch());
    report('tplane:runtime_request_created', { requestType: 'enqueue' });
    const { input } = request;
    let run: RunEvidence;
    let created: { run_id: string; thread_id?: string };
    // The run ahead of this one may be waiting for a stop to write the answer
    // it interrupted. It waits first, so it is created first.
    while (keeping) await keeping;
    await activeRunCreated();
    if (disposed) return 'aborted';
    try {
      const entry = await create(
        assistantId,
        threadId,
        input.kind === 'submit'
          ? runPayload(input.messages, input.state)
          : continuationPayload([], input.state),
        request.external ?? new AbortController().signal,
        {
          ...requestOptions(request, {
            first: true,
            // The queue calls back once the run is recorded.
            notify: () => false,
          }),
          ...(canReconnect
            ? { streamResumable: true, onDisconnect: 'continue' as const }
            : {}),
          multitaskStrategy: 'enqueue',
          onRunCreated: undefined,
        }
      );
      created = { run_id: entry.id, thread_id: entry.threadId };
      run = captureRun({}, created, threadId);
    } catch {
      throw createSafeRequestError();
    }
    if (run.unsafe || !run.runId) throw createSafeRequestError();
    const id = run.runId;
    return publication.command(() => {
      // The backend still runs it, but a disposed session observes nothing.
      if (disposed) return 'aborted' as const;
      let resolve!: QueuedRun['resolve'];
      const result = new Promise<CompleteOutcome>((done) => {
        resolve = done;
      });
      queue.push({
        id,
        ...(input.kind === 'submit' ? { message: input.text } : {}),
        createdAt: Date.now(),
        input,
        runOptions: request.runOptions,
        result,
        resolve,
      });
      try {
        request.runOptions?.run?.onRunCreated?.(created);
      } catch {
        /* Application callbacks cannot affect the run. */
      }
      writeLabel = { label: 'queue' };
      if (owner) republish();
      // The active run can end while the queued one is being created.
      else drainQueue();
      return result;
    });
  }

  /** Joins the oldest queued run once nothing else owns the session. */
  function drainQueue() {
    let attempt: Attempt | undefined;
    void publication
      .command(() => {
        if (
          disposed ||
          owner ||
          loading ||
          preparing ||
          branch ||
          !joinStream ||
          !queue.length
        )
          return;
        const entry = queue.shift() as QueuedRun;
        attempt = beginAttempt(
          entry.input,
          undefined,
          entry.runOptions,
          'join_queued'
        );
        attempt.physical = {
          batch: buffer.snapshot(),
          evidence: { runId: entry.id },
          captureOpen: false,
          received: false,
          confirmed: false,
        };
        attempt.joinStart = true;
        void attempt.result.then(entry.resolve);
      })
      .then(() => {
        if (attempt) void execute(attempt);
      });
  }

  function joinRun(
    runId: string,
    lastEventId?: string,
    options?: { readonly signal?: AbortSignal }
  ): Promise<CompleteOutcome> {
    let attempt: Attempt | undefined;
    const beginning = publication.command(() => {
      if (disposed) return;
      if (!joinStream)
        throw new Error('Joining a run requires transport.joinStream().');
      if (lastEventId !== undefined && typeof lastEventId !== 'string')
        throw new TypeError('lastEventId must be a string.');
      admitSubmission();
      const capturedRevision = revision;
      const external = options?.signal;
      if (
        disposed ||
        external?.aborted ||
        capturedRevision !== revision ||
        threadId === undefined
      )
        return;
      const evidence = captureRun({}, { run_id: runId }, threadId);
      if (evidence.unsafe || !evidence.runId)
        throw new TypeError('joinStream requires a valid run id.');
      attempt = beginAttempt(
        { kind: 'resume', value: undefined, interrupts, bare: true },
        external,
        undefined,
        'join'
      );
      attempt.physical = {
        batch: buffer.snapshot(),
        evidence,
        captureOpen: false,
        received: false,
        confirmed: false,
      };
      if (lastEventId) attempt.joinCursor = lastEventId;
      else attempt.joinStart = true;
    });
    return dispatch(beginning, () => attempt);
  }

  function cancelQueued(runId: string): Promise<boolean> {
    return publication
      .command(() => {
        const index = queue.findIndex((entry) => entry.id === runId);
        if (disposed || index < 0) return undefined;
        const [entry] = queue.splice(index, 1);
        republish();
        entry.resolve('aborted');
        return entry;
      })
      .then((entry) => (entry ? cancelRuns([entry]) : false));
  }

  function clearQueue(): Promise<void> {
    return publication
      .command(() => {
        if (disposed || !queue.length) return [];
        const entries = queue.splice(0);
        republish();
        for (const entry of entries) entry.resolve('aborted');
        return entries;
      })
      .then(async (entries) => {
        if (entries.length) await cancelRuns(entries);
      });
  }

  function resume(
    responses: readonly AgentInterruptResponse[],
    options?: LangGraphResumeOptions
  ): Promise<CompleteOutcome> {
    let attempt: Attempt | undefined;
    let preparation: Preparation | undefined;
    const beginning = publication.command(() => {
      const capturedRevision = revision;
      const capturedLoad = loading;
      const external = options?.signal;
      if (
        disposed ||
        external?.aborted ||
        capturedRevision !== revision ||
        capturedLoad !== loading
      )
        return;
      const admit = () => {
        assertInvocationIdentity();
        if (branch || preparing) admitBranchCommand();
        // A check owned by an earlier resume is withdrawn by re-sending the
        // decision; one owned by an uncertain submit still blocks it.
        if (
          owner ||
          loading ||
          (recoveryAttempt && recoveryAttempt.input.kind !== 'resume') ||
          retained ||
          pendingToolSettlements ||
          persistence.pending ||
          unsettledTools.size ||
          buffer.snapshot().messages.length
        )
          throw new Error(
            'Resume cannot replace an active request, history load, recovery, or unsettled tool results.'
          );
        if (!interrupts.length)
          throw new Error('Resume requires an observed interrupt.');
      };
      admit();
      const value = resumeValue(responses, interrupts);
      if (branch && value === undefined)
        throw new Error('Branch resume requires a defined response value.');
      const captured = ownValue(value);
      if (
        disposed ||
        external?.aborted ||
        capturedRevision !== revision ||
        capturedLoad !== loading
      )
        return;
      const runOptions = captureRunOptions(options);
      // What the core contract lets a resume carry beside its answers. Each
      // option getter is a caller effect and is read once.
      const sentMessage = options?.message;
      const sentBlocks = options?.blocks;
      const sentState = options?.state;
      if (sentMessage !== undefined && typeof sentMessage !== 'string')
        throw new TypeError('A resume message must be text.');
      const blocks =
        sentBlocks === undefined ? undefined : captureInputBlocks(sentBlocks);
      const accompanyingState =
        sentState === undefined
          ? undefined
          : captureInputState(
              sentState as Readonly<Record<string, PlainValue>>
            );
      const accompanyingMessage =
        sentMessage !== undefined || blocks
          ? authoredMessage({
              message:
                sentMessage ??
                (blocks?.blocks ?? [])
                  .map((block) => (block.type === 'text' ? block.text : ''))
                  .join(''),
              ...(blocks
                ? { blocks: blocks.blocks, content: blocks.content }
                : {}),
            })
          : undefined;
      if (accompanyingState || accompanyingMessage) {
        const update = runOptions?.run?.command?.update;
        if (update !== undefined && update !== null && !plainRecord(update))
          throw new TypeError(
            'A resume with a message or a state needs run.command.update to be a record.'
          );
      }
      // Response getters are caller effects, not a lock-protected projection.
      if (
        disposed ||
        external?.aborted ||
        capturedRevision !== revision ||
        capturedLoad !== loading
      )
        return;
      admit();
      const decision: AttemptInput = {
        kind: 'resume',
        value: captured,
        interrupts,
        ...(accompanyingState ? { state: accompanyingState } : {}),
        ...(accompanyingMessage ? { message: accompanyingMessage } : {}),
      };
      if (branch) {
        if (!getState)
          throw new Error('Branch resume requires an exact checkpoint read.');
        const confirmed = readyCheckpoint(branch.state);
        preparation = prepare(confirmed.position, external, (saved) => {
          assertResumeCheckpoint(confirmed, saved);
          return () => beginAttempt(decision, external, runOptions);
        });
        return;
      }
      attempt = beginAttempt(decision, external, runOptions);
    });
    return beginning.then(() => {
      if (preparation) {
        void runPreparation(preparation);
        return preparation.result;
      }
      if (!attempt) return 'aborted';
      void execute(attempt);
      return attempt.result;
    });
  }

  function reconnect(options?: {
    readonly signal?: AbortSignal;
  }): Promise<CompleteOutcome> {
    let attempt: Attempt | undefined;
    const beginning = publication.command(() => {
      const capturedRevision = revision;
      const external = options?.signal;
      if (disposed || external?.aborted) return;
      assertInvocationIdentity();
      const candidate = retained;
      if (
        owner ||
        loading ||
        preparing ||
        checkController ||
        pendingToolSettlements ||
        persistence.pending ||
        unsettledTools.size ||
        !candidate ||
        !canReconnect
      )
        throw new Error(
          'Reconnect requires an idle retained run with no unsettled work.'
        );
      if (
        buffer
          .snapshot()
          .messages.some(
            (message) => !candidate.run.batch.messages.includes(message)
          )
      )
        throw new Error('Reconnect cannot hand off unrelated staged results.');
      const generation = crypto.randomUUID();
      const projected = rebaseRun(
        state,
        candidate.attempt.projection,
        generation
      );
      const projectedSubgraphs = rebaseSubgraphs(
        candidate.attempt.subgraphs,
        generation
      );
      if (
        disposed ||
        external?.aborted ||
        revision !== capturedRevision ||
        retained !== candidate
      )
        return;
      const checking = invalidateCheck();
      let resolve!: Attempt['resolve'];
      const result = new Promise<CompleteOutcome>((done) => {
        resolve = done;
      });
      const created: Attempt = {
        controller: new AbortController(),
        generation,
        result,
        resolve,
        input: candidate.attempt.input,
        baseline: candidate.attempt.baseline,
        runOptions: candidate.attempt.runOptions,
        branch: candidate.attempt.branch,
        calls: new Map(),
        groups: candidate.attempt.groups,
        handoffIds: candidate.attempt.handoffIds,
        projection: projected.projection,
        subgraphs: projectedSubgraphs,
        physical: { ...candidate.run, captureOpen: false },
        joinCursor: candidate.run.evidence.cursor,
      };
      attempt = created;
      retained = undefined;
      recoveryAttempt = undefined;
      state = projected.state;
      subgraphs = projectedSubgraphs;
      owner = created;
      if (external) {
        const abort = () => {
          void publication.command(() => {
            if (owns(created)) stopExecution();
          });
        };
        created.unlink = () => external.removeEventListener('abort', abort);
        external.addEventListener('abort', abort, { once: true });
        if (external.aborted) abort();
      }
      if (owns(created)) {
        reportRequest(created, 'reconnect');
        writeLabel = { label: 'run:start' };
        publish('running');
      }
      checking?.abort();
    });
    return dispatch(beginning, () => attempt);
  }

  async function readHistory(read: HistoryRead) {
    if (!ownsLoad(read)) return;
    try {
      const capturedBranch = branch;
      const confirmed = capturedBranch && readyCheckpoint(capturedBranch.state);
      const history =
        confirmed && getState
          ? [
              captureCheckpointState(
                await getState(
                  thread(),
                  confirmed.position,
                  read.controller.signal
                ),
                confirmed.position
              ),
            ]
          : await getHistory!(thread(), read.controller.signal, ...viewPage);
      await publication.command(() => {
        if (!ownsLoad(read)) return;
        const previousState = state;
        const previousValues = values;
        const previousInterrupts = interrupts;
        const projectedInterrupts = projectHistoryInterrupts(
          previousInterrupts,
          history
        );
        const projected = projectHistory(previousState, history, {
          interrupts: projectedInterrupts,
          ...(typedTools
            ? { registeredTools: new Set(definitions.keys()) }
            : {}),
          ...(rawMessages ? { extras: true } : {}),
        });
        const projectedValues = projectHistoryValues(previousValues, history);
        const projectedHistory = projectCheckpointHistory(historyPage, history);
        const restoredChildren = restoreChildren(projected.toolCalls, history);
        const projectedWire = rawMessages
          ? observeHistoryWireMessages(history)
          : wire;
        const projectedCheckpoints =
          historyState && !capturedBranch
            ? checkpointViews(history)
            : undefined;
        // Even a plain projection can invoke getters supplied by a transport.
        // Such a getter can submit/stop/dispose; never commit its stale result.
        if (!ownsLoad(read)) return;
        // Use the owned latest transcript only. An empty read or an older
        // checkpoint cannot clear authority; wire text is not a typed result.
        for (const message of projected.messages) {
          if (
            message.role === 'tool' &&
            message.toolCallId &&
            unsettledTools.delete(message.toolCallId)
          )
            resolvedTools.add(message.toolCallId);
        }
        state = projected;
        values = projectedValues;
        interrupts = projectedInterrupts;
        if (rawMessages) wire = projectedWire;
        toolProgress = new Map();
        if (!capturedBranch) historyPage = projectedHistory;
        if (projectedCheckpoints) checkpointPage = projectedCheckpoints;
        subgraphs = initialSubgraphs(restoredChildren.subgraphs);
        for (const [segment, toolCallId] of restoredChildren.bindings)
          if (!delegationBindings.has(segment))
            delegationBindings.set(segment, toolCallId);
        authoredTools.clear();
        loading = undefined;
        let executions = restoredChildren.executions;
        // The first page read shows the branch the session was created with,
        // when the page holds it and it could be selected now.
        const named = restoring;
        restoring = undefined;
        const restored =
          named !== undefined &&
          projectedCheckpoints &&
          versioned &&
          !interrupts.length &&
          !unsettledTools.size
            ? resolveBranch(projectedCheckpoints.branchTree, named)
            : undefined;
        let entered = false;
        if (restored) {
          try {
            // As `selectVersion` enters it: a version whose stop left a tool
            // call with no result shows the checkpoints before that one.
            const tree = projectedCheckpoints?.branchTree;
            const path =
              tree && named !== undefined
                ? selectBranchCheckpoints(tree, named)
                : [];
            executions = enterVersion(
              path.at(-1) === restored.leaf ? path : [restored.leaf]
            );
            entered = true;
          } catch {
            /* The thread head stays on screen. */
          }
        }
        // The head on screen can sit on an older version of a turn; name its
        // branch, so `versions` and the next selection follow what is shown.
        const head = history[0]?.checkpoint?.checkpoint_id;
        if (!entered && projectedCheckpoints && typeof head === 'string')
          followBranch(head);
        read.resolve();
        if (history.length > 0) lifecycle.mark('threadPersistedAt');
        if (developmentRuntime && projected.messages.length > 0)
          safely(() => developmentRuntime.milestone('thread.persisted'));
        writeLabel = { label: 'history' };
        publish(
          unsettledTools.size ? 'error' : 'idle',
          unsettledTools.size ? unsettledToolError() : undefined
        );
        closeLoad(read, false);
        void restoreChildTranscripts(executions);
      });
    } catch {
      await publication.command(() => {
        if (!ownsLoad(read)) return;
        loading = undefined;
        read.reject(createSafeRequestError());
        // The caller's promise rejects, and a view that only reads the
        // snapshot learns of the failure too. The transcript is untouched,
        // and the failure itself stays out of the snapshot.
        writeLabel = { label: 'history' };
        publish('error', loadError());
        closeLoad(read);
      });
    }
  }

  function loadError(): AgentError {
    return {
      kind: 'server',
      message: 'The conversation could not be loaded.',
      retryable: false,
      recovery: 'none',
    };
  }

  /**
   * The child agents a saved thread records: one for each delegation call
   * that history links to the task that ran it, and one for each such call
   * that already has a result. A call still pending with no recorded task is
   * left out, as it is while a run streams and no child has reported yet.
   */
  function restoreChildren(
    toolCalls: readonly ToolCall[],
    history: readonly ThreadState[]
  ) {
    const ids = restoreSubagents
      ? delegationCallIds(toolCalls, subagentToolNames)
      : new Set<string>();
    const executions = mapChildExecutions(history, ids);
    const bindings = new Map<string, string>();
    const restored: LangGraphSubgraph[] = [];
    for (const id of ids) {
      const execution = executions.get(id);
      const delegation = restoredDelegation(
        toolCalls,
        subagentToolNames,
        id,
        execution
      );
      if (!delegation || (!execution && !delegation.status)) continue;
      // Without a recorded task the call id stands in for the task id.
      const segment = execution?.checkpointNs ?? `tools:${id}`;
      if (segment.startsWith('tools:')) bindings.set(segment, id);
      restored.push({
        namespace: [segment],
        messages: [],
        toolCalls: [],
        state: undefined,
        interrupts: [],
        delegation,
      });
    }
    return {
      subgraphs: ownSubgraphs(restored),
      bindings,
      executions: [...executions.values()],
    };
  }

  /** Fills restored children with the transcripts their own checkpoints
   * hold. A child that has streamed since, or is gone, is left alone, and a
   * failed read leaves the child with its status and no messages. */
  async function restoreChildTranscripts(
    executions: readonly ChildExecution[]
  ) {
    childRestore?.abort();
    childRestore = undefined;
    if (!getChildState || !executions.length || threadId === undefined) return;
    const controller = new AbortController();
    childRestore = controller;
    const id = threadId;
    await Promise.all(
      executions.map(async (execution) => {
        try {
          const saved = convertSavedMessages(
            await getChildState(id, execution.checkpointNs, controller.signal),
            toMessage
          );
          if (!saved || controller.signal.aborted) return;
          // Only a checkpoint from the requested namespace is the child's.
          const namespace = saved.checkpoint?.checkpoint_ns;
          if (
            typeof namespace !== 'string' ||
            (namespace !== execution.checkpointNs &&
              !namespace.startsWith(`${execution.checkpointNs}|`))
          )
            return;
          const child = record(saved.values);
          if (!child || !Array.isArray(child['messages'])) return;
          const projected = projectHistory(initialMessageState(), [saved], {
            interrupts: [],
            ...(rawMessages ? { extras: true } : {}),
          });
          const state = projectHistoryValues(undefined, [saved]);
          await publication.command(() => {
            if (disposed || childRestore !== controller) return;
            const key = JSON.stringify([execution.checkpointNs]);
            const index = subgraphs.subgraphs.findIndex(
              (entry) => JSON.stringify(entry.namespace) === key
            );
            const entry = subgraphs.subgraphs[index];
            if (
              !entry ||
              entry.messages.length ||
              subgraphs.active.has(key) ||
              !projected.messages.length
            )
              return;
            const entries = [...subgraphs.subgraphs];
            entries[index] = {
              ...entry,
              messages: projected.messages,
              toolCalls: projected.toolCalls,
              state,
            };
            subgraphs = {
              subgraphs: ownSubgraphs(entries, subgraphs.subgraphs),
              active: subgraphs.active,
            };
            writeLabel = { label: 'history' };
            republish();
          });
        } catch {
          /* The transcript is supplementary to a usable thread. */
        }
      })
    );
    if (childRestore === controller) childRestore = undefined;
  }

  function load(options?: { readonly signal?: AbortSignal }): Promise<void> {
    let read: HistoryRead | undefined;
    const beginning = publication.command(() => {
      if (disposed || options?.signal?.aborted) return;
      if (!branch && !getHistory)
        throw new Error(
          'Loading before checkpoint activation requires transport.getHistory().'
        );
      if (branch || preparing) admitBranchCommand();
      if (
        owner ||
        (recoveryAttempt && recoveryAttempt.input.kind !== 'resume') ||
        retained ||
        pendingToolSettlements ||
        persistence.pending ||
        (buffer.snapshot().messages.length &&
          !unsettledTools.size &&
          !hasInvocationConflict(state.invocations))
      )
        throw new Error(
          'History cannot replace an active request, recovery, or unsettled tool results.'
        );
      // Before the first submit creates the thread there is no history.
      if (threadId === undefined) return;
      // A check owned by an earlier resume yields to a fresh read: the pause it
      // answered is restored from history, so the decision can be sent again.
      let withdrawn: AbortController | undefined;
      if (recoveryAttempt?.input.kind === 'resume') {
        recoveryAttempt = undefined;
        withdrawn = invalidateCheck();
      }
      cancelPageRefresh();
      const previous = detachLoad();
      let resolve!: HistoryRead['resolve'];
      let reject!: HistoryRead['reject'];
      const result = new Promise<void>((done, failed) => {
        resolve = done;
        reject = failed;
      });
      const created: HistoryRead = {
        controller: new AbortController(),
        result,
        resolve,
        reject,
      };
      read = created;
      loading = created;
      childRestore?.abort();
      childRestore = undefined;
      if (autoLoad) {
        writeLabel = { label: 'history' };
        republish();
      }
      const external = options?.signal;
      if (external) {
        const abort = () => {
          void publication.command(() => {
            if (!ownsLoad(created)) return;
            const reading = detachLoad();
            if (autoLoad) republish();
            closeLoad(reading);
          });
        };
        created.unlink = () => external.removeEventListener('abort', abort);
        external.addEventListener('abort', abort, { once: true });
        if (external.aborted) abort();
      }
      closeLoad(previous);
      withdrawn?.abort();
    });
    return beginning.then(() => {
      if (!read) return undefined;
      void readHistory(read);
      return read.result;
    });
  }

  /** Sends the command whose exact run the backend reported failed again, from
   * the transcript and values it started with. The submission keeps its user
   * message id, so the snapshot gains no second copy and an `add_messages`
   * thread replaces rather than appends it; a resume sends the same response.
   * Resolves with the re-run's outcome, or `aborted` when nothing ran. It
   * never replays an uncertain outcome. A command whose creation request got
   * no response is sent again only after the thread shows no trace of it. */
  function retry(): Promise<CompleteOutcome> {
    let attempt: Attempt | undefined;
    const beginning = publication.command(() => {
      if (disposed || owner || preparing || loading) return;
      const failed = replayable;
      if (!failed || failed.state !== state) {
        if (publication.getSnapshot().status === 'error')
          throw new Error(
            'This failure cannot be retried: the backend has not reported that the run failed.'
          );
        return;
      }
      admitSubmission();
      const previous = failed.attempt;
      state = previous.baseline.state;
      values = previous.baseline.values;
      attempt = beginAttempt(
        previous.input,
        undefined,
        previous.runOptions,
        'retry'
      );
      if (previous.unanswered) attempt.verifyUnsent = true;
      if (previous.checkedAbsent) attempt.confirmUnsent = true;
    });
    // No attempt means nothing ran: `aborted`, as for an ignored submit.
    return dispatch(beginning, () => attempt);
  }

  async function checkStatus() {
    let checking:
      | { revision: number; attempt: Attempt; controller: AbortController }
      | undefined;
    await publication.command(() => {
      if (disposed) throw new Error('Agent has been disposed');
      if (branch || preparing) {
        if (
          owner ||
          loading ||
          checkController ||
          preparing ||
          pendingToolSettlements ||
          persistence.pending
        )
          throw new Error(
            'Checkpoint status cannot be checked during an active operation.'
          );
        if (!branch) throw new Error('Checkpoint preparation is active.');
        readyCheckpoint(branch.state);
        return;
      }
      if (owner)
        throw new Error('Stop the active request before checking status');
      if (!recoveryAttempt) return;
      const previous = invalidateCheck();
      checkController = new AbortController();
      checking = {
        revision,
        attempt: recoveryAttempt,
        controller: checkController,
      };
      previous?.abort();
    });
    if (!checking || disposed || checking.revision !== revision) return;
    const captured = checking;
    try {
      // The exact run answers first. In flight means history is not
      // conclusive yet; a failed run is reported as such and needs no read.
      const run = captured.attempt.physical;
      let status: RunStatus | undefined;
      if (run?.evidence.runId && !run.evidence.unsafe && getRunStatus) {
        try {
          status = await getRunStatus(
            thread(),
            run.evidence.runId,
            captured.controller.signal
          );
        } catch {
          /* Unknown exact status; history may still be conclusive. */
        }
        if (status === 'pending' || status === 'running') return;
        if (status === 'error' || status === 'timeout') {
          const failed = status;
          await publication.command(() => {
            if (disposed || captured.revision !== revision) return;
            run.confirmed = true;
            recoveryAttempt = undefined;
            checkController = undefined;
            retained = undefined;
            const error = runFailureError(failed, captured.attempt);
            replayable =
              error.recovery === 'retry'
                ? { attempt: captured.attempt, state }
                : undefined;
            publish('error', error);
          });
          return;
        }
      }
      const history = await transport.getHistory?.(
        thread(),
        captured.controller.signal
      );
      await publication.command(() => {
        if (disposed || captured.revision !== revision || !history) return;
        const recovered = reconcile(captured.attempt, history);
        if (!recovered) {
          // No run was ever reported for this plain submission and the thread
          // holds no trace of it: there is nothing left to wait for. Offer the
          // same command again; `retry()` reads the thread once more first.
          if (
            !resendable(captured.attempt) ||
            holdsTurn(captured.attempt, history)
          )
            return;
          recoveryAttempt = undefined;
          checkController = undefined;
          retained = undefined;
          captured.attempt.unanswered = true;
          captured.attempt.checkedAbsent = true;
          replayable = { attempt: captured.attempt, state };
          publish('error', notSentError());
          return;
        }
        // Interrupted deliveries are already complete: recovered canonical
        // history carries the conclusive success stamp in this aggregate.
        const recoveredState = {
          ...recovered.state,
          messages: recovered.state.messages.map((message) =>
            message.delivery.generation === captured.attempt.generation
              ? ownMessage({
                  ...message,
                  delivery: completeDelivery(
                    captured.attempt.generation,
                    recovered.outcome
                  ),
                })
              : message
          ),
        };
        const recoveredSubgraphs = settleSubgraphs(
          captured.attempt.subgraphs,
          recovered.outcome,
          true,
          true
        );
        // Projection and delivery ownership must finish before clearing this
        // check: a raw getter can synchronously start a replacement operation.
        if (disposed || captured.revision !== revision) return;
        recoveryAttempt = undefined;
        checkController = undefined;
        retained = undefined;
        state = recoveredState;
        values = recovered.values;
        interrupts = recovered.interrupts;
        subgraphs = recoveredSubgraphs;
        captured.attempt.subgraphs = subgraphs;
        captured.attempt.projection = recovered.projection;
        publish('idle');
      });
    } finally {
      if (checkController === captured.controller) checkController = undefined;
    }
  }

  /**
   * The newest saved checkpoint that does not yet hold the prompt `promptId`:
   * the point `regenerate` and `edit` fork from. Only the checkpoints behind
   * the transcript on screen count: from the thread head, or the branch's own
   * checkpoint, back through each one's parent; a checkpoint with no recorded
   * parent is followed by the next older one. Reads the thread's history
   * newest first, one page at a time, each page older than the last, for at
   * most `EDIT_SEARCH_PAGES` pages.
   */
  async function findPromptCheckpoint(
    promptId: string,
    signal: AbortSignal
  ): Promise<CheckpointReference> {
    const holds = (saved: ThreadState) => {
      const values = saved.values as { messages?: unknown } | null | undefined;
      return (
        Array.isArray(values?.messages) &&
        values.messages.some(
          (message) =>
            typeof message === 'object' &&
            message !== null &&
            (message as { id?: unknown }).id === promptId
        )
      );
    };
    // Checkpoints of other branches sit between these in the history. A
    // branch whose position is not known has no transcript to search behind.
    let expected = branch
      ? readyCheckpoint(branch.state).position.checkpoint_id
      : undefined;
    let before: CheckpointReference | undefined;
    for (let page = 0; page < EDIT_SEARCH_PAGES; page++) {
      const history = await getHistory!(thread(), signal, {
        limit: versionWindow,
        ...(before ? { before } : {}),
      });
      for (const saved of history) {
        const id = saved.checkpoint?.checkpoint_id;
        if (!id || (expected !== undefined && id !== expected)) continue;
        if (!holds(saved)) return saved.checkpoint as CheckpointReference;
        expected = saved.parent_checkpoint?.checkpoint_id ?? undefined;
      }
      // A short page is the end of the thread.
      if (history.length < versionWindow) break;
      const oldest = history[history.length - 1].checkpoint as
        | CheckpointReference
        | undefined;
      // A transport that ignores paging returns the same page again.
      if (
        !oldest?.checkpoint_id ||
        oldest.checkpoint_id === before?.checkpoint_id
      )
        break;
      before = oldest;
    }
    throw new Error(
      'The checkpoint before that prompt is not in the loaded history.'
    );
  }

  /**
   * Answers the prompt behind one assistant message again: forks from the
   * newest saved checkpoint that does not yet hold that prompt, and submits the
   * prompt's text there. The thread keeps the earlier answer on its old branch.
   * History is searched `EDIT_SEARCH_PAGES` pages back, so a prompt older than
   * that cannot be regenerated. Only the prompt's text is resent.
   */
  async function regenerate(
    messageId: string,
    options?: LangGraphRunOptions
  ): Promise<CompleteOutcome> {
    const select = () => {
      const { status, messages, interrupts } = publication.getSnapshot();
      if (disposed) throw new Error('The session is disposed.');
      if (status === 'running')
        throw new Error('Cannot regenerate while a response is running.');
      if (interrupts.length > 0)
        throw new Error('Cannot regenerate while a decision is waiting.');
      const at = messages.findIndex((message) => message.id === messageId);
      if (at < 0 || messages[at].role !== 'assistant')
        throw new Error('Regenerate needs the id of an assistant message.');
      for (let index = at - 1; index >= 0; index--)
        if (messages[index].role === 'user') return messages[index];
      throw new Error('No prompt precedes that message.');
    };
    const prompt = select();
    if (threadId === undefined)
      throw new Error('Regenerate requires the session thread to exist.');
    const checkpoint = await findPromptCheckpoint(
      prompt.id,
      options?.signal ?? new AbortController().signal
    );
    // The transcript may have moved on while history was read.
    if (select().id !== prompt.id)
      throw new Error(
        'The conversation changed before it could be regenerated.'
      );
    // On a real backend that checkpoint is the one the prompt's own run saved
    // when it accepted its input: its only remaining work is that input.
    return forkFrom(checkpoint, prompt.content, options, true, prompt.id);
  }

  /**
   * Replaces one user message with new text: forks from the same checkpoint
   * `regenerate` would for that prompt, and submits `content` there. The
   * thread keeps the earlier prompt and what followed it on the old branch.
   */
  async function edit(
    messageId: string,
    content: string,
    options?: LangGraphRunOptions
  ): Promise<CompleteOutcome> {
    const select = () => {
      const { status, messages, interrupts } = publication.getSnapshot();
      if (disposed) throw new Error('The session is disposed.');
      if (status === 'running')
        throw new Error('Cannot edit while a response is running.');
      if (interrupts.length > 0)
        throw new Error('Cannot edit while a decision is waiting.');
      const prompt = messages.find((message) => message.id === messageId);
      if (!prompt || prompt.role !== 'user')
        throw new Error('Edit needs the id of a user message.');
      return prompt;
    };
    const prompt = select();
    if (typeof content !== 'string' || content.trim() === '')
      throw new Error('Edit needs text that is not empty.');
    if (threadId === undefined)
      throw new Error('Edit requires the session thread to exist.');
    const checkpoint = await findPromptCheckpoint(
      prompt.id,
      options?.signal ?? new AbortController().signal
    );
    // The transcript may have moved on while history was read.
    select();
    return forkFrom(checkpoint, content, options, true, prompt.id);
  }
  /** Records one client tool result: the call shows it at once, and its
   * tool message is staged for the next run or an explicit flush. */
  function settleClientTool(toolCallId: string, result: ClientToolResult) {
    if (disposed) throw new Error('The session is disposed.');
    const pending = () =>
      pendingClientCalls(!!owner).find((call) => call.id === toolCallId);
    if (!pending())
      throw new Error(
        `No pending client tool call has the id "${String(toolCallId)}".`
      );
    // Result getters are caller effects; capture the outcome once, owned.
    const ok = result?.ok === true;
    const captured = ok
      ? { ok: true as const, value: ownValue(result.value) }
      : {
          ok: false as const,
          error: String((result as { error?: unknown } | undefined)?.error),
        };
    void publication.command(() => {
      const call = pending();
      if (disposed || !call) return;
      resolvedTools.add(call.id);
      authoredTools.add(call.id);
      buffer.stage(call.id, captured);
      state = reduceMessages(state, {
        type: 'tool',
        toolCall: resultCall(call, captured),
      });
      republish();
    });
  }
  /** The core capability for tools the caller declares after creation and
   * runs itself. A session with a fixed handler map runs its own tools. */
  const clientTools: AgentClientTools | undefined = typedTools
    ? undefined
    : {
        setCatalog(specs) {
          const captured = captureCatalog(specs);
          void publication.command(() => {
            if (disposed) return;
            declaredTools = captured;
            catalogDeclared = true;
            republish();
          });
        },
        settle: settleClientTool,
        flush() {
          if (disposed) return Promise.resolve();
          const written = persistence.flush(
            new AbortController().signal,
            branch
          );
          const announce = () =>
            void publication.command(() => {
              if (!disposed) republish();
            });
          announce();
          return written.finally(announce);
        },
        resolve(toolCallId, result) {
          settleClientTool(toolCallId, result);
          // The continuation hands the staged results back. A refused or
          // failed run leaves them staged for the next one.
          void startRun(null).catch(() => undefined);
        },
      };
  const throttles = new Set<{ cancel(): void }>();
  if (developmentRuntime) safely(() => developmentRuntime.touch());
  report('tplane:runtime_instance_created');
  if (autoLoad && threadId !== undefined && getHistory)
    void Promise.resolve().then(() => {
      // Anything the application did first, or a dispose, takes precedence.
      if (disposed || owner || loading || preparing) return;
      load().catch(() =>
        publication.command(() => {
          if (
            disposed ||
            owner ||
            loading ||
            preparing ||
            publication.getSnapshot().status !== 'idle'
          )
            return;
          writeLabel = { label: 'history' };
          publish('error', loadError());
        })
      );
    });

  return {
    getSnapshot: ɵsnapshotGetter(publication.getSnapshot),
    ...(controls && { answerUiControls: controls.hook }),
    get threadId() {
      return threadId;
    },
    subscribe: (notify) => {
      if (disposed) return () => undefined;
      if (!throttleMs) return publication.subscribe(notify);
      const throttled = throttleListener(
        notify,
        throttleMs,
        () => publication.getSnapshot().status !== 'running'
      );
      throttles.add(throttled);
      const release = publication.subscribe(throttled);
      return () => {
        throttles.delete(throttled);
        throttled.cancel();
        release();
      };
    },
    onCustomEvent: (listener) =>
      disposed ? () => undefined : publication.onCustomEvent(listener),
    lifecycle: {
      getSnapshot: lifecycle.source.getSnapshot,
      subscribe: (notify) =>
        disposed ? () => undefined : lifecycle.source.subscribe(notify),
    },
    submit,
    runWithoutMessage,
    ...(clientTools ? { clientTools } : {}),
    cancelQueued,
    clearQueue,
    fork,
    setBranch: (selected) =>
      publication.command(() => {
        if (typeof selected !== 'string')
          throw new TypeError('A branch is a string.');
        if (disposed || selected === branchName) return;
        branchName = selected;
        writeLabel = { label: 'branch' };
        republish();
      }),
    ...(canRegenerate ? { regenerate, edit } : {}),
    ...(versioned ? { selectVersion } : {}),
    resume,
    reconnect,
    joinStream: joinRun,
    stop: () =>
      publication.command(() => {
        if (disposed) return;
        stopExecution();
      }),
    ...(canCheck || getState ? { checkStatus, load } : {}),
    // Only the exact run's status can settle a failure, so without it nothing
    // could ever be retried and the command is left out.
    ...(getRunStatus ? { retry } : {}),
    isDevelopmentRuntimeEnabled: developmentEnabled,
    dispose: () =>
      publication.command(() => {
        if (disposed) return;
        disposed = true;
        controls?.dispose();
        cancelPageRefresh();
        const pendingThread = creation;
        creation = undefined;
        const preparation = detachPreparation();
        retained = undefined;
        const reading = detachLoad();
        const checking = invalidateCheck();
        const attempt = detach('aborted');
        recoveryAttempt = undefined;
        const dropped = queue.splice(0);
        publish('idle');
        for (const entry of dropped) entry.resolve('aborted');
        childRestore?.abort();
        childRestore = undefined;
        for (const throttled of throttles) throttled.cancel();
        throttles.clear();
        if (developmentRuntime) safely(() => developmentRuntime.dispose());
        publication.clearListeners();
        lifecycle.clearListeners();
        checking?.abort();
        if (attempt) close(attempt, true);
        closeLoad(reading);
        closePreparation(preparation);
        pendingThread?.controller.abort();
      }),
  };
}

/** Reads a continuation policy once; maxTurns 0 removes the limit. */
function captureContinuationPolicy(
  policy: ClientToolContinuationPolicy | undefined
) {
  const maxTurns = policy?.maxTurns ?? 10;
  if (!Number.isInteger(maxTurns) || maxTurns < 0)
    throw new TypeError('continuationPolicy.maxTurns must be a non-negative integer.');
  const onLimit = policy?.onLimit;
  if (onLimit !== undefined && typeof onLimit !== 'function')
    throw new TypeError('continuationPolicy.onLimit must be a function.');
  return {
    maxTurns,
    /** Whether the group after `groups` completed ones is blocked. */
    blocks: (groups: number) => maxTurns !== 0 && groups >= maxTurns,
    report(event: ClientToolContinuationLimitEvent) {
      try {
        onLimit?.(
          Object.freeze({
            ...event,
            toolCallIds: Object.freeze([...event.toolCallIds]),
            toolNames: Object.freeze([...event.toolNames]),
          })
        );
      } catch {
        // An app callback cannot change how the run ends.
      }
    },
  };
}
