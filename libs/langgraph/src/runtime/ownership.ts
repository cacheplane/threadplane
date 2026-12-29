import {
  appendedTo,
  isShared,
  asArray,
  replaceAssistant,
  rowAt,
  rowsOf,
  samePrefix,
  withRows,
  type Transcript,
} from './shared-transcript.js';
import {
  completeDelivery,
  projectAgentError,
  streamingDelivery,
  ɵrecordMessageHistory,
  type AgentError,
  type AgentSnapshot,
  type Message,
  type PlainValue,
  type ToolCall,
} from '@threadplane/core';
import type {
  LangGraphDelegation,
  LangGraphInterrupt,
  LangGraphPublication,
  LangGraphWireInterrupt,
  LangGraphSnapshot,
  LangGraphSubgraph,
  LangGraphState,
} from './langgraph-snapshot.js';
import { projectSubagents } from './subagent-projection.js';

// Only objects projected here are trusted. Object.isFrozen on external input is
// insufficient: its children may still be mutable. The weak set retains no data.
const owned = new WeakSet<object>();

function freeze<T extends object>(value: T): T {
  owned.add(value);
  return Object.freeze(value);
}

// The deepest arguments recorded in this repository have a few levels. What
// reads them recurses, and overflows the stack at about 2,000.
export const maxArgumentDepth = 128;
/** Stands in for a call's arguments, wherever they are shown or compared. The
 * call itself goes on, but no client tool is run with it. */
export const deepArguments = 'Arguments nested too deeply';
const tooDeep = new RangeError(deepArguments);
/** Marks an unsettled call whose arguments were replaced: a model may also
 * write the same text as an argument. Copying a call keeps the mark. */
const deepCall = Symbol('deep arguments');

/** Whether a call's own arguments were left out because they nest too deeply. */
export function hasDeepArguments(call: ToolCall): boolean {
  return deepCall in call;
}

export function ownValue(
  value: PlainValue,
  ancestors = new Set<object>(),
  maxDepth = Infinity
): PlainValue {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  )
    return value;
  if (typeof value !== 'object')
    throw new TypeError('Tool snapshots require plain data.');
  if (owned.has(value)) return value;
  // This is an ownership boundary, not argument/schema validation. Unsupported
  // SDK instances and cycles must be projected by the effect adapter explicitly.
  if (
    ancestors.has(value) ||
    (!Array.isArray(value) &&
      Object.getPrototypeOf(value) !== Object.prototype &&
      Object.getPrototypeOf(value) !== null)
  ) {
    throw new TypeError('Tool snapshots require acyclic plain data.');
  }
  if (ancestors.size >= maxDepth) throw tooDeep;
  ancestors.add(value);
  const result = Array.isArray(value)
    ? freeze(value.map((item) => ownValue(item, ancestors, maxDepth)))
    : freeze(
        Object.fromEntries(
          Object.entries(value).map(([key, item]) => [
            key,
            ownValue(item, ancestors, maxDepth),
          ])
        )
      );
  ancestors.delete(value);
  return result;
}

/** Owns a call's arguments, which are read once; undefined if they nest too
 * deeply. */
function ownArguments(args: PlainValue): { args: PlainValue } | undefined {
  try {
    return { args: ownValue(args, new Set(), maxArgumentDepth) };
  } catch (error) {
    if (error === tooDeep) return undefined;
    throw error;
  }
}

/** Full-state ingress can reuse equal owned branches while replacing changed
 * data. Both inputs pass the same ownership boundary before any reuse. */
export function ownValueWithSharing(
  value: PlainValue,
  previous?: PlainValue
): PlainValue {
  return shareOwnedValue(ownValue(value), ownValue(previous));
}

/**
 * `ownValueWithSharing` for a field whose declared type is an interface. An
 * interface has no index signature, so it is not written as `PlainValue`, and
 * without strict null checks it cannot be asserted to be one either. The value
 * passes the same ownership boundary, which rejects anything but plain data.
 */
function ownDeclaredWithSharing<T>(value: T, previous: T | undefined): T {
  const next: unknown = value;
  const prior: unknown = previous;
  const owned: unknown = ownValueWithSharing(
    next as PlainValue,
    prior as PlainValue
  );
  return owned as T;
}

function shareOwnedValue(next: PlainValue, previous: PlainValue): PlainValue {
  if (Object.is(next, previous)) return previous;
  if (
    next === null ||
    previous === null ||
    typeof next !== 'object' ||
    typeof previous !== 'object' ||
    Array.isArray(next) !== Array.isArray(previous)
  )
    return next;
  const prior = previous as Record<string, PlainValue>;
  let equal =
    Object.keys(next).length === Object.keys(previous).length &&
    (!Array.isArray(next) ||
      next.length === (previous as readonly PlainValue[]).length);
  let shared = false;
  const child = (value: PlainValue, key: string) => {
    const exists = Object.hasOwn(previous, key);
    const projected = exists ? shareOwnedValue(value, prior[key]) : value;
    if (!exists || !Object.is(projected, prior[key])) equal = false;
    if (!Object.is(projected, value)) shared = true;
    return projected;
  };
  const result = Array.isArray(next)
    ? next.map((value, index) => child(value, String(index)))
    : Object.fromEntries(
        Object.entries(next).map(([key, value]) => [key, child(value, key)])
      );
  return equal ? previous : shared ? freeze(result) : next;
}

export function sameOwnedValue(a: PlainValue, b: PlainValue): boolean {
  if (Object.is(a, b)) return true;
  if (
    a === null ||
    b === null ||
    typeof a !== 'object' ||
    typeof b !== 'object'
  )
    return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  // Trailing holes affect array shape without adding enumerable keys.
  if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length)
    return false;
  const left = Object.keys(a);
  const right = Object.keys(b);
  return (
    left.length === right.length &&
    left.every(
      (key) =>
        Object.hasOwn(b, key) &&
        sameOwnedValue(
          (a as Record<string, PlainValue>)[key],
          (b as Record<string, PlainValue>)[key]
        )
    )
  );
}

/** Invocation identity excludes execution status and result projection. */
export function sameToolInvocation(
  a: { readonly name: string; readonly args: PlainValue },
  b: { readonly name: string; readonly args: PlainValue }
): boolean {
  return a.name === b.name && sameOwnedValue(a.args, b.args);
}

export function sameError(
  a: AgentError | undefined,
  b: AgentError | undefined
): boolean {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.kind === b.kind &&
      a.message === b.message &&
      a.status === b.status &&
      a.retryable === b.retryable &&
      a.recovery === b.recovery &&
      a.detail === b.detail)
  );
}

function ownError(error: AgentError): AgentError {
  if (owned.has(error)) return error;
  const projected = projectAgentError(error);
  owned.add(projected);
  return projected;
}

export function sameMessage(a: Message, b: Message): boolean {
  return (
    a === b ||
    (a.id === b.id &&
      a.role === b.role &&
      a.content === b.content &&
      a.reasoning === b.reasoning &&
      a.reasoningDurationMs === b.reasoningDurationMs &&
      sameOwnedValue(
        a.citations as unknown as PlainValue,
        b.citations as unknown as PlainValue
      ) &&
      sameOwnedValue(
        a.blocks as unknown as PlainValue,
        b.blocks as unknown as PlainValue
      ) &&
      sameOwnedValue(a.extra, b.extra) &&
      a.name === b.name &&
      a.toolCallId === b.toolCallId &&
      sameOwnedValue(a.toolCallIds, b.toolCallIds) &&
      a.delivery.generation === b.delivery.generation &&
      a.delivery.phase === b.delivery.phase &&
      (a.delivery.phase !== 'complete' ||
        (b.delivery.phase === 'complete' &&
          a.delivery.outcome === b.delivery.outcome)))
  );
}

export function ownMessage(message: Message, previous?: Message): Message {
  // An owned echo has no new children to capture or share with itself.
  if ((!previous || previous === message) && owned.has(message)) return message;
  const citations = ownValueWithSharing(
    message.citations as unknown as PlainValue,
    previous?.citations as unknown as PlainValue
  ) as unknown as Message['citations'];
  const blocks = ownValueWithSharing(
    message.blocks as unknown as PlainValue,
    previous?.blocks as unknown as PlainValue
  ) as unknown as Message['blocks'];
  const extra = ownValueWithSharing(
    message.extra,
    previous?.extra
  ) as Message['extra'];
  if (
    owned.has(message) &&
    citations === message.citations &&
    blocks === message.blocks &&
    extra === message.extra
  )
    return message;
  return freeze({
    id: message.id,
    role: message.role,
    content: message.content,
    // Present only when the message held more than text.
    ...(blocks !== undefined ? { blocks } : {}),
    reasoning: message.reasoning,
    // Present only when measured, so unmeasured messages keep their shape.
    ...(typeof message.reasoningDurationMs === 'number' &&
    Number.isFinite(message.reasoningDurationMs) &&
    message.reasoningDurationMs >= 0
      ? { reasoningDurationMs: message.reasoningDurationMs }
      : {}),
    citations,
    delivery:
      message.delivery.phase === 'complete'
        ? completeDelivery(
            message.delivery.generation,
            message.delivery.outcome
          )
        : streamingDelivery(message.delivery.generation),
    name: message.name,
    toolCallId: message.toolCallId,
    toolCallIds:
      message.toolCallIds === undefined
        ? undefined
        : freeze([...message.toolCallIds]),
    ...(extra !== undefined ? { extra } : {}),
  });
}

export function sameToolCall(a: ToolCall, b: ToolCall): boolean {
  return (
    a === b ||
    (a.id === b.id &&
      a.name === b.name &&
      a.status === b.status &&
      hasDeepArguments(a) === hasDeepArguments(b) &&
      sameOwnedValue(a.args, b.args) &&
      (a.status !== 'complete' ||
        (b.status === 'complete' && sameOwnedValue(a.result, b.result))) &&
      (a.status !== 'error' || (b.status === 'error' && a.error === b.error)) &&
      sameOwnedValue(partsOf(a), partsOf(b)))
  );
}

/** The structured result parts of a settled call; absent while it runs. */
function partsOf(call: ToolCall): readonly PlainValue[] | undefined {
  return call.status === 'complete' || call.status === 'error'
    ? call.parts
    : undefined;
}

export function ownToolCall(call: ToolCall): ToolCall {
  if (owned.has(call)) return call;
  const read = ownArguments(call.args);
  const base = {
    id: call.id,
    name: call.name,
    args: read ? read.args : deepArguments,
  };
  const parts = partsOf(call);
  const structured =
    parts === undefined
      ? {}
      : { parts: ownValue(parts) as readonly PlainValue[] };
  if (call.status === 'complete')
    return freeze({
      ...base,
      status: call.status,
      result: ownValue(call.result),
      ...structured,
    });
  if (call.status === 'error')
    return freeze({
      ...base,
      status: call.status,
      error: call.error,
      ...structured,
    });
  return freeze({
    ...base,
    status: call.status,
    ...(!read || hasDeepArguments(call) ? { [deepCall]: true } : {}),
  });
}

// History and reducer writes already own individual calls. Share the frozen
// list through publication. Only a new list can change pending membership.
const pendingIds = new WeakMap<readonly ToolCall[], ReadonlySet<string>>();

export function freezeToolCalls(calls: ToolCall[], prior?: readonly ToolCall[]) {
  if (prior?.length && !owned.has(prior)) return Object.freeze(calls);
  return freeze(calls);
}

export function pendingToolCallIds(calls: readonly ToolCall[]) {
  if (!calls.length) return undefined;
  const known = pendingIds.get(calls);
  if (known) return known;
  const ids = new Set<string>();
  for (const call of calls) if (call.status === 'pending') ids.add(call.id);
  if (owned.has(calls)) pendingIds.set(calls, ids);
  return ids;
}

/** Only for reducer drafts made entirely of owned messages. Pass the prior
 * array only when the draft changed the last row alone. */
export function freezeOwnedMessages(
  messages: Message[],
  unchangedHistory?: readonly Message[]
): readonly Message[] {
  const result = freeze(messages);
  if (unchangedHistory) ɵrecordMessageHistory(result, unchangedHistory);
  return result;
}

function ownMessages(values: Transcript, previous?: Transcript): Transcript {
  if (values === previous) return values;
  // Shared versions are produced only from owned rows. Reuse proven prefixes
  // across skipped publications, without opening public snapshot getters.
  if (previous && appendedTo(values, previous)) return values;
  if (
    previous &&
    (owned.has(values) || isShared(values)) &&
    (owned.has(previous) || isShared(previous)) &&
    samePrefix(previous, values)
  ) {
    const index = values.length - 1;
    const incoming = rowAt(values, index),
      prior = rowAt(previous, index);
    const last = ownMessage(incoming, prior);
    if (sameMessage(last, prior)) return previous;
    if (last === incoming) return values;
    return replaceAssistant(values, last);
  }
  return ownArray(
    asArray(values),
    previous && asArray(previous),
    ownMessage,
    sameMessage,
    ɵrecordMessageHistory
  );
}

function ownArray<T>(
  values: readonly T[],
  previous: readonly T[] | undefined,
  project: (value: T, previous?: T) => T,
  equal: (a: T, b: T) => boolean,
  onLastChange?: (next: readonly T[], previous: readonly T[]) => void
): readonly T[] {
  if (values === previous) return values;
  const alreadyOwned = owned.has(values);
  if (alreadyOwned && previous === undefined) return values;
  let firstChange = values.length;
  let reuseInput = alreadyOwned;
  const next = values.map((value, index) => {
    // Ownership permits reuse, not a change notification. A distinct owned
    // array may still equal the current one (including queued publications).
    const projected =
      alreadyOwned && previous?.[index] === undefined
        ? value
        : project(value, previous?.[index]);
    const item = previous?.[index] !== undefined && equal(projected, previous[index])
      ? previous[index]
      : projected;
    if (item !== value) reuseInput = false;
    if (firstChange === values.length && item !== previous?.[index]) firstChange = index;
    return item;
  });
  const sameLength = previous && next.length === previous.length;
  if (sameLength && firstChange === next.length) return previous;
  const result = reuseInput ? values : freeze(next);
  // Reuse the ownership comparison. Never infer a stable prefix from IDs,
  // length, or a shallow freeze of data supplied by a caller.
  if (sameLength && firstChange === next.length - 1 && owned.has(previous))
    onLastChange?.(result, previous);
  return result;
}

export function ownSnapshot(
  input: AgentSnapshot,
  previous?: AgentSnapshot
): AgentSnapshot {
  if (input === previous) return input;
  const messages = ownMessages(rowsOf(input), previous && rowsOf(previous));
  const toolCalls = ownArray(
    input.toolCalls,
    previous?.toolCalls,
    ownToolCall,
    sameToolCall
  );
  const error = sameError(input.error, previous?.error)
    ? previous?.error
    : input.error && ownError(input.error);
  const plan = ownDeclaredWithSharing<AgentSnapshot['plan']>(
    input.plan,
    previous?.plan
  );
  const decisions = ownDeclaredWithSharing<AgentSnapshot['decisions']>(
    input.decisions,
    previous?.decisions
  );
  if (
    previous &&
    input.status === previous.status &&
    messages === rowsOf(previous) &&
    toolCalls === previous.toolCalls &&
    error === previous.error &&
    plan === previous.plan &&
    decisions === previous.decisions
  )
    return previous;
  return freeze(
    Object.assign(withRows({ status: input.status }, messages), {
      toolCalls,
      error,
      ...(plan ? { plan } : {}),
      ...(decisions ? { decisions } : {}),
    })
  );
}

/** Optional backend fields that are plain data and present only when set. */
const plainExtras = [
  'checkpoints',
  'messageCheckpoints',
  'branchTree',
  'versions',
  'branch',
  'queue',
  'loading',
  'toolProgress',
  'langGraphMessages',
  'messageMetadata',
  'usage',
  'errorDiagnostic',
  'streamingToolCalls',
  'pendingClientTools',
  'inputBlocked',
] as const satisfies readonly (keyof LangGraphSnapshot)[];

/** One backend aggregate, composing the core fields and owned application data. */
export function ownLangGraphSnapshot(
  input: LangGraphPublication,
  previous?: LangGraphSnapshot
): LangGraphSnapshot {
  const core = ownSnapshot(input, previous);
  const history = ownValueWithSharing(
    input.history as PlainValue,
    previous?.history as PlainValue
  ) as LangGraphSnapshot['history'];
  const subgraphs = ownSubgraphs(input.subgraphs, previous?.subgraphs);
  // Derived here, so the children always agree with the published child graphs.
  const subagents = projectSubagents(
    subgraphs,
    core.status,
    previous?.subagents
  );
  const state = ownValueWithSharing(input.state, previous?.state) as
    | LangGraphState
    | undefined;
  const interrupts = ownValueWithSharing(
    input.interrupts as unknown as PlainValue,
    previous?.interrupts as unknown as PlainValue
  ) as unknown as readonly LangGraphInterrupt[];
  const retainedRun = ownValueWithSharing(
    input.retainedRun,
    previous?.retainedRun
  ) as LangGraphSnapshot['retainedRun'];
  const stateIssues = ownValueWithSharing(
    input.stateIssues,
    previous?.stateIssues
  ) as LangGraphSnapshot['stateIssues'];
  const extras: Record<string, PlainValue> = {};
  let sameExtras = true;
  for (const key of plainExtras) {
    const value = ownValueWithSharing(
      input[key] as PlainValue,
      previous?.[key] as PlainValue
    );
    if (value !== previous?.[key]) sameExtras = false;
    if (value !== undefined) extras[key] = value;
  }
  if (
    core === previous &&
    sameExtras &&
    history === previous?.history &&
    state === previous?.state &&
    stateIssues === previous?.stateIssues &&
    interrupts === previous?.interrupts &&
    subgraphs === previous?.subgraphs &&
    subagents === previous?.subagents &&
    retainedRun === previous?.retainedRun
  )
    return previous;
  // core may be the previous backend aggregate when its core fields are equal.
  // Copy only core fields so removal cannot carry an old optional capability.
  return freeze(
    Object.assign(withRows({ status: core.status }, rowsOf(core)), {
      toolCalls: core.toolCalls,
      error: core.error,
      ...(core.plan ? { plan: core.plan } : {}),
      ...(core.decisions ? { decisions: core.decisions } : {}),
      history,
      state,
      ...(stateIssues ? { stateIssues } : {}),
      interrupts,
      subgraphs,
      subagents,
      ...(retainedRun ? { retainedRun } : {}),
      ...extras,
    })
  );
}

export function ownSubgraph(
  input: LangGraphSubgraph,
  previous?: LangGraphSubgraph
): LangGraphSubgraph {
  if (input === previous || (owned.has(input) && !previous)) return input;
  const namespace = ownValueWithSharing(
    input.namespace,
    previous?.namespace
  ) as readonly string[];
  const messages = ownArray(
    input.messages,
    previous?.messages,
    ownMessage,
    sameMessage
  );
  // A restored child graph may predate `toolCalls`.
  const toolCalls = ownArray(
    input.toolCalls ?? [],
    previous?.toolCalls,
    ownToolCall,
    sameToolCall
  );
  const state = ownValueWithSharing(input.state, previous?.state) as
    | LangGraphState
    | undefined;
  const interrupts = ownValueWithSharing(
    input.interrupts,
    previous?.interrupts
  ) as readonly LangGraphWireInterrupt[];
  const error = sameError(input.error, previous?.error)
    ? previous?.error
    : input.error && ownError(input.error);
  const delegation = ownDeclaredWithSharing<LangGraphDelegation | undefined>(
    input.delegation,
    previous?.delegation
  );
  const streamingToolCalls = input.streamingToolCalls?.length
    ? (ownValueWithSharing(
        input.streamingToolCalls as unknown as PlainValue,
        previous?.streamingToolCalls as unknown as PlainValue
      ) as unknown as LangGraphSubgraph['streamingToolCalls'])
    : undefined;
  if (
    previous &&
    delegation === previous.delegation &&
    streamingToolCalls === previous.streamingToolCalls &&
    namespace === previous.namespace &&
    messages === previous.messages &&
    toolCalls === previous.toolCalls &&
    state === previous.state &&
    interrupts === previous.interrupts &&
    error === previous.error
  )
    return previous;
  return freeze({
    namespace,
    messages,
    toolCalls,
    state,
    interrupts,
    ...(error ? { error } : {}),
    ...(delegation ? { delegation } : {}),
    ...(streamingToolCalls ? { streamingToolCalls } : {}),
  });
}

export function ownSubgraphs(
  input: readonly LangGraphSubgraph[],
  previous?: readonly LangGraphSubgraph[]
): readonly LangGraphSubgraph[] {
  return ownArray(
    input,
    previous,
    ownSubgraph,
    (a, b) =>
      a === b ||
      (a.namespace === b.namespace &&
        a.messages === b.messages &&
        a.toolCalls === b.toolCalls &&
        a.state === b.state &&
        a.interrupts === b.interrupts &&
        a.delegation === b.delegation &&
        a.streamingToolCalls === b.streamingToolCalls &&
        sameError(a.error, b.error))
  );
}
