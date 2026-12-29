import {
  appendAssistant,
  replaceAssistant,
  copyRows,
  rowsOf,
  rowAt,
  withRows,
  asArray,
  type Transcript,
} from './shared-transcript.js';
import {
  completeDelivery,
  type CompleteOutcome,
  type Message,
  type ToolCall,
} from '@threadplane/core';
import {
  freezeOwnedMessages,
  freezeToolCalls,
  ownMessage,
  ownToolCall,
  sameMessage,
  sameToolCall,
} from './ownership.js';
import {
  conflictInvocation,
  observeInvocation,
  type ToolInvocation,
} from './tool-invocations.js';

export interface MessageState {
  readonly invocations: readonly ToolInvocation[];
  readonly messages: readonly Message[];
  readonly toolCalls: readonly ToolCall[];
  /** Static history locks have generation === id. Keep their owned ID set. */
  readonly canonicalHistory?: ReadonlySet<string>;
  readonly canonical: readonly {
    readonly id: string;
    readonly generation: string;
  }[];
  readonly aliases: readonly {
    readonly from: string;
    readonly to: string;
    readonly generation: string;
  }[];
}

/** snapshot is an interim cumulative value. canonical replaces text exactly,
 * including shorter/empty text, and bars later delta/snapshot text updates for
 * that message/generation. Snapshot metadata and delivery can still finalize.
 * Another explicitly ordered canonical event is an authoritative correction;
 * the effect owner must establish its ordering before dispatching it here. */
export type MessageEvent =
  | {
      readonly type: 'reconcile-message';
      readonly provisionalId: string;
      readonly message: Message;
    }
  | {
      readonly type: 'message';
      readonly mode: 'delta' | 'snapshot' | 'canonical';
      readonly message: Message;
      readonly existingId?: string;
    }
  | { readonly type: 'tool'; readonly toolCall: ToolCall }
  | { readonly type: 'tool-admitted'; readonly toolCall: ToolCall }
  | { readonly type: 'tool-conflict'; readonly id: string }
  | { readonly type: 'tool-unsettled'; readonly id: string }
  | { readonly type: 'remove-pending-tools'; readonly ids: readonly string[] }
  | {
      readonly type: 'complete';
      readonly generation: string;
      readonly outcome: CompleteOutcome;
    };

// Spreading the old state would read its lazy messages field.
function publishRows(
  state: MessageState,
  rows: Transcript,
  canonical = state.canonical,
  history = state.canonicalHistory
): MessageState {
  return Object.freeze(
    withRows(
      {
        invocations: state.invocations,
        aliases: state.aliases,
        toolCalls: state.toolCalls,
        canonical,
        ...(history ? { canonicalHistory: history } : {}),
      },
      rows
    )
  );
}
function shareTail(rows: Transcript, next: Message, append = false) {
  const result = append
    ? appendAssistant(rows, next)
    : replaceAssistant(rows, next);
  uniqueTranscripts.add(result);
  return result;
}

export function initialMessageState(): MessageState {
  return Object.freeze({
    invocations: Object.freeze([]),
    messages: Object.freeze([]),
    toolCalls: Object.freeze([]),
    canonical: Object.freeze([]),
    aliases: Object.freeze([]),
  });
}

/** Deterministic text/tool projection. The caller supplies IDs and generations;
 * no clock, SDK mutation or effect runs here. Cross-ID echoes require explicit
 * correlation: equal user text by itself is not evidence of a duplicate turn. */
export function reduceMessages(
  state: MessageState,
  event: MessageEvent
): MessageState {
  if (event.type === 'reconcile-message') {
    const from = state.messages.findIndex((m) => m.id === event.provisionalId);
    if (from < 0 || event.provisionalId === event.message.id) return state;
    const existing = state.messages.findIndex((m) => m.id === event.message.id);
    const messages = state.messages.flatMap((message, index) => {
      if (index === existing || (existing < 0 && index === from))
        return [ownMessage(event.message)];
      return index === from ? [] : [message];
    });
    // Identity does not establish turn completion. Install the exact interim
    // value, leaving finalization and late-delta locks to their existing owner.
    return Object.freeze({
      ...state,
      messages: Object.freeze(messages),
      canonicalHistory: undefined,
      canonical: Object.freeze(
        expandedLocks(state).filter(
          (entry) =>
            entry.id !== event.provisionalId &&
            !(
              entry.id === event.message.id &&
              entry.generation === event.message.delivery.generation
            )
        )
      ),
      aliases: Object.freeze(
        state.aliases.filter(
          (entry) =>
            entry.from !== event.provisionalId &&
            entry.to !== event.provisionalId
        )
      ),
    });
  }
  if (event.type === 'tool-conflict') {
    const invocations = conflictInvocation(state.invocations, event.id);
    return invocations === state.invocations
      ? state
      : Object.freeze({ ...state, invocations });
  }
  if (
    event.type === 'tool-admitted' ||
    (event.type === 'tool' && event.toolCall.status === 'pending')
  ) {
    const invocations = observeInvocation(
      state.invocations,
      event.toolCall,
      event.type === 'tool-admitted'
    );
    if (invocations !== state.invocations)
      state = Object.freeze({ ...state, invocations });
    if (event.type === 'tool-admitted') return state;
    // Contradictory finalized data cannot replace the execution-owned call.
    if (
      invocations.some(
        (entry) => entry.id === event.toolCall.id && entry.conflicted
      )
    )
      return state;
  }
  if (event.type === 'remove-pending-tools') {
    if (!event.ids.length) return state;
    // Authoritative assistant corrections can retract unexecuted calls. Keep
    // running/settled facts and any call still owned by a distinct assistant.
    const toolCalls = state.toolCalls.filter(
      (call) =>
        call.status !== 'pending' ||
        !event.ids.includes(call.id) ||
        state.messages.some(
          (message) =>
            message.role === 'assistant' &&
            message.toolCallIds?.includes(call.id)
        )
    );
    return toolCalls.length === state.toolCalls.length
      ? state
      : Object.freeze({
          ...state,
          toolCalls: freezeToolCalls(toolCalls, state.toolCalls),
        });
  }
  if (event.type === 'tool-unsettled') {
    // Only an execution owner can withdraw a local running projection. This
    // does not reopen settled facts or change replayed arguments.
    const index = state.toolCalls.findIndex((call) => call.id === event.id);
    const call = state.toolCalls[index];
    if (call?.status !== 'running') return state;
    const toolCalls = [...state.toolCalls];
    toolCalls[index] = ownToolCall({ ...call, status: 'pending' });
    return Object.freeze({
      ...state,
      toolCalls: freezeToolCalls(toolCalls, state.toolCalls),
    });
  }
  if (event.type === 'tool') {
    const index = state.toolCalls.findIndex(
      (call) => call.id === event.toolCall.id
    );
    // Replayed finalized arguments cannot reopen a locally settled/executing call.
    if (
      index >= 0 &&
      event.toolCall.status === 'pending' &&
      state.toolCalls[index].status !== 'pending'
    )
      return state;
    const incoming = ownToolCall(event.toolCall);
    if (index >= 0 && sameToolCall(state.toolCalls[index], incoming))
      return state;
    const toolCalls = [...state.toolCalls];
    if (index < 0) toolCalls.push(incoming);
    else toolCalls[index] = incoming;
    return Object.freeze({
      ...state,
      toolCalls: freezeToolCalls(toolCalls, state.toolCalls),
    });
  }
  if (event.type === 'complete') {
    const rows = rowsOf(state);
    if (completedGeneration.get(rows) === event.generation) return state;
    const scope = scopes.get(rows);
    const start = scope?.generation === event.generation ? scope.start : 0;
    let messages: Message[] | undefined;
    if (start) {
      for (let i = start; i < rows.length; i++) {
        const message = rowAt(rows, i);
        const next = finishMessage(message, event.generation, event.outcome);
        if (next !== message) {
          if (!messages && i === rows.length - 1 && next.role === 'assistant') {
            state = publishRows(state, shareTail(rows, next));
          } else (messages ??= copyRows(rows))[i] = next;
        }
      }
    } else {
      // Unproven history already needs a full pass. Build the output in it.
      let changed = false;
      const all = state.messages.map((message) => {
        const next = finishMessage(message, event.generation, event.outcome);
        if (next !== message) changed = true;
        return next;
      });
      if (changed) messages = all;
    }
    if (messages)
      state = publishRows(
        state,
        uniqueTranscripts.has(rows)
          ? freezeUniqueMessages(messages)
          : Object.freeze(messages)
      );
    const result = rowsOf(state);
    if (uniqueTranscripts.has(result))
      completedGeneration.set(result, event.generation);
    return state;
  }

  const batch = createMessageBatch(state, 1);
  batch.apply(event);
  return batch.finish();
}

type TextEvent = Extract<MessageEvent, { type: 'message' }>;

// Successful execution and detach can settle the same generation twice.
// An immutable array replacement invalidates this proof, even for a reused ID.
const completedGeneration = new WeakMap<Transcript, string>();

function finishMessage(
  message: Message,
  generation: string,
  outcome: CompleteOutcome
): Message {
  if (
    message.delivery.generation !== generation ||
    message.delivery.phase === 'complete'
  )
    return message;
  return ownMessage({
    ...message,
    delivery: completeDelivery(generation, outcome),
  });
}

// Only history hydration and keyed reducer writes guarantee unique IDs.
// Other inputs must retain first-occurrence lookup, even on a positional hit.
const uniqueTranscripts = new WeakSet<Transcript>();

export function isUniqueTranscript(messages: Transcript): boolean {
  return uniqueTranscripts.has(messages);
}

function freezeUniqueMessages(
  messages: Message[],
  unchangedHistory?: readonly Message[]
): readonly Message[] {
  uniqueTranscripts.add(messages);
  return freezeOwnedMessages(messages, unchangedHistory);
}

// Subsequent turns retain earlier generation locks. A single active stream
// repeatedly asks the same question of the same immutable lock array.
type Lock = MessageState['canonical'][number];
type Locks = MessageState['canonical'];

// An immutable version inherits this boundary only on writes to the suffix.
// A changed prefix, rebase, alias or unfamiliar transcript uses normal replay.
interface GenerationScope {
  readonly generation: string;
  readonly start: number;
  readonly history?: ReadonlySet<string>;
  readonly locks: Locks;
}
const scopes = new WeakMap<Transcript, GenerationScope>();

// Hydration assigns complete delivery with the message ID as generation.
// Only successful ordered replay can extend this proof to later turns.
const hydrated = new WeakSet<readonly Message[]>();
const fullyLocked = new WeakSet<MessageState>();

export function freezeHydratedMessages(messages: Message[]) {
  const result = freezeUniqueMessages(messages);
  hydrated.add(result);
  return result;
}

export function messageBaseline(state: MessageState, generation: string) {
  const { messages, canonical, canonicalHistory } = state;
  const baselineOrder = messages.map((m) => m.id);
  const baselineIds = new Set(baselineOrder);
  const fresh =
    hydrated.has(messages) && !canonicalHistory && !canonical.length;
  if (!state.aliases.length && (fresh || fullyLocked.has(state)))
    scopes.set(rowsOf(state), {
      generation,
      start: messages.length,
      history: fresh ? baselineIds : canonicalHistory,
      locks: canonical,
    });
  return { baselineIds, baselineOrder };
}

// Recovery and identity changes can remove individual locks. Expand on these
// exceptional paths so their existing per-generation filtering stays exact.
export function expandedLocks(state: MessageState): Locks {
  if (!state.canonicalHistory) return state.canonical;
  return [
    ...Array.from(state.canonicalHistory, (id) =>
      Object.freeze({ id, generation: id })
    ),
    ...state.canonical,
  ];
}

const lastLockMiss = new WeakMap<Locks, Lock | null>();

function freezeLocks(draft: Lock[], prior: Locks): Locks {
  // Cache only reducer-created records. A caller could freeze its array while
  // retaining mutable entries. Every new lock list starts without a miss.
  if (!prior.length || lastLockMiss.has(prior)) lastLockMiss.set(draft, null);
  return Object.freeze(draft);
}

function hasLock(locks: Locks, id: string, generation: string) {
  if (!locks.length) return false;
  const miss = lastLockMiss.get(locks);
  if (miss?.id === id && miss.generation === generation) return false;
  if (locks.some((entry) => entry.id === id && entry.generation === generation))
    return true;
  if (miss !== undefined) lastLockMiss.set(locks, { id, generation });
  return false;
}

/** A values frame and its canonical replay each own one short-lived draft.
 * Later entries see earlier changes, but only frozen arrays leave the batch.
 * Single deltas avoid building a transcript-sized index. */
export function createMessageBatch(state: MessageState, size: number) {
  let messages: Message[] | undefined;
  let split: Transcript | undefined;
  let tailOnly = true;
  let canonical: Lock[] | undefined;
  let unique = !rowsOf(state).length || uniqueTranscripts.has(rowsOf(state));
  let scope = scopes.get(rowsOf(state));
  let positions: Map<string, number> | undefined;
  // Most IDs have one locked generation. Only allocate a set on a collision.
  const generations =
    size > 1 ? new Map<string, string | Set<string>>() : undefined;

  function remember(id: string, generation: string) {
    if (!generations) return;
    const known = generations.get(id);
    if (known === undefined) generations.set(id, generation);
    else if (typeof known !== 'string') known.add(generation);
    else if (known !== generation)
      generations.set(id, new Set([known, generation]));
  }

  function indexState() {
    positions = undefined;
    if (!generations) return;
    generations.clear();
    for (const entry of state.canonical) remember(entry.id, entry.generation);
  }
  indexState();

  function position(id: string, hint?: number) {
    const rows = messages ?? split ?? rowsOf(state);
    if (unique && hint !== undefined && rowAt(rows, hint)?.id === id)
      return hint;
    if (size <= 1) {
      // A chunk usually targets the active assistant. A tail hit is only
      // conclusive when an earlier occurrence of the same ID is impossible.
      if (unique && rowAt(rows, rows.length - 1)?.id === id)
        return rows.length - 1;
      return asArray(rows).findIndex((message) => message.id === id);
    }
    if (!positions) {
      const index = new Map<string, number>();
      asArray(rows).forEach(({ id }, i) => {
        if (!index.has(id)) index.set(id, i);
      });
      positions = index;
    }
    return positions.get(id) ?? -1;
  }

  function finish(): MessageState {
    if (messages || split || canonical) {
      const previous = rowsOf(state);
      const result =
        split ??
        (messages
          ? unique
            ? freezeUniqueMessages(
                messages,
                tailOnly ? asArray(previous) : undefined
              )
            : Object.freeze(messages)
          : previous);
      state = publishRows(
        state,
        result,
        canonical ? freezeLocks(canonical, state.canonical) : state.canonical
      );
      if (scope && result !== previous) scopes.set(result, scope);
      messages = undefined;
      split = undefined;
      tailOnly = true;
      canonical = undefined;
    }
    return state;
  }

  function apply(event: MessageEvent, hint?: number) {
    if (event.type !== 'message') {
      // Tool events and identity reconciliation keep their existing ordering.
      // A reconciliation can remove a row and invalidate every later offset.
      const before = finish();
      state = reduceMessages(before, event);
      if (
        rowsOf(state) !== rowsOf(before) ||
        state.canonical !== before.canonical
      ) {
        unique = !rowsOf(state).length || uniqueTranscripts.has(rowsOf(state));
        scope = scopes.get(rowsOf(state));
        indexState();
      }
      return;
    }
    const incoming = event.message;
    const generation = incoming.delivery.generation;
    const alias = state.aliases.find(
      (entry) => entry.from === incoming.id && entry.generation === generation
    );
    const id = event.existingId ?? alias?.to ?? incoming.id;
    const index = position(id, hint);
    const previous = rowAt(messages ?? split ?? rowsOf(state), index);
    const known = generations?.get(id);
    const locked =
      (id === generation && !!state.canonicalHistory?.has(id)) ||
      (generations
        ? typeof known === 'string'
          ? known === generation
          : known?.has(generation) ?? false
        : hasLock(canonical ?? state.canonical, id, generation));
    if (
      event.mode === 'delta' &&
      previous?.delivery.generation === generation &&
      (locked || previous.delivery.phase === 'complete')
    )
      return;
    // Recheck against the live batch at EOF. An intervening update may have
    // replaced the row, and even an unchanged row still needs its canonical lock.
    const next =
      event.mode !== 'delta' && incoming === previous && incoming.id === id
        ? previous
        : mergeMessage(event, id, previous, locked);
    if (next !== previous) {
      if (scope && index >= 0 && index < scope.start) scope = undefined;
      const source = rowsOf(state);
      const append = index < 0;
      if (append || index !== source.length - 1) tailOnly = false;
      // The server may replace the draft with different final text. A
      // snapshot of that same assistant can reuse the prefix too. Further
      // writes in this batch fall back to a copy of the updated rows.
      const singleDelta = size === 1 && event.mode === 'delta';
      if (
        unique &&
        !messages &&
        !split &&
        !alias &&
        next.role === 'assistant' &&
        (append
          ? singleDelta
          : (singleDelta || event.mode === 'snapshot') &&
            index === source.length - 1 &&
            previous?.role === 'assistant' &&
            previous.id === next.id)
      ) {
        split = shareTail(source, next, append);
      } else {
        messages ??= copyRows(split ?? source);
        split = undefined;
        if (append) {
          positions?.set(id, messages.length);
          messages.push(next);
        } else messages[index] = next;
      }
    }
    if (incoming.id !== id && !alias && previous) {
      const binding = Object.freeze({ from: incoming.id, to: id, generation });
      state = Object.freeze({
        ...state,
        aliases: Object.freeze([...state.aliases, binding]),
      });
    }
    if (event.mode === 'canonical' && !locked) {
      canonical ??= [...state.canonical];
      canonical.push(Object.freeze({ id, generation }));
      remember(id, generation);
    }
  }

  let matched = 0;
  return {
    get(id: string, hint?: number): Message | undefined {
      const rows = messages ?? split ?? rowsOf(state);
      if (unique && hint !== undefined) {
        const row = rowAt(rows, hint);
        if (row?.id === id) {
          if (hint === matched) matched++;
          return row;
        }
      }
      return rowAt(rows, position(id));
    },
    get matchedPrefix() {
      return matched;
    },
    apply,
    finish,
  };
}

/**
 * A batch adds new messages at the end. Moves the `added` ones to where the
 * thread has them: each above the first message after it in `order` that was
 * there before. No other message moves. One pass, whatever the thread's length.
 */
export function placeAdded(
  state: MessageState,
  order: readonly string[],
  added: ReadonlySet<string>
): MessageState {
  const rows = new Map(state.messages.map((m) => [m.id, m]));
  const above = new Map<string, Message[]>();
  let next: Message[] = [];
  for (const id of order) {
    const row = rows.get(id);
    if (!row) continue;
    // The thread may name an id twice. Its first place counts.
    rows.delete(id);
    if (added.has(id)) next.push(row);
    else if (next.length) {
      above.set(id, next);
      next = [];
    }
  }
  if (!above.size) return state;
  const moved = new Set([...above.values()].flat());
  const messages = state.messages.flatMap((m) =>
    moved.has(m) ? [] : [...(above.get(m.id) ?? []), m]
  );
  return Object.freeze({
    ...state,
    messages: uniqueTranscripts.has(state.messages)
      ? freezeUniqueMessages(messages)
      : Object.freeze(messages),
  });
}

/** Validate positions, install generation locks and settle a successful run in
 * one pass. No draft escapes on a mismatch, including a late duplicate ID. */
function replayOrdered(
  state: MessageState,
  candidates: readonly Message[],
  successGeneration?: string,
  start = 0,
  candidateStart = 0,
  history?: ReadonlySet<string>,
  prefix?: CanonicalPrefix
): MessageState | undefined {
  const canonical: Lock[] = state.canonical.length ? [...state.canonical] : [];
  let allComplete = true;
  let messages: Message[] | undefined;
  const rows = rowsOf(state);
  let shared: Transcript | undefined;
  let tailOnly = true;
  // Full frames can skip the certified prefix. A suffix-only frame starts
  // at candidate zero. Legacy partial frames still lock just their prefix.
  const count = (prefix?.length ?? 0) + candidates.length;
  const length = successGeneration === undefined ? count : rows.length;
  for (let i = start; i < length; i++) {
    const previous = rowAt(rows, i);
    let next = previous;
    const index = i - start + candidateStart;
    if (index < count) {
      const message = candidateAt(candidates, prefix, index);
      const id = message.id;
      if (previous.id !== id) return undefined;
      if (message !== previous)
        next = mergeMessage(
          { type: 'message', mode: 'canonical', message },
          id,
          previous,
          false
        );
      canonical.push(
        Object.freeze({ id, generation: message.delivery.generation })
      );
    }
    if (successGeneration !== undefined)
      next = finishMessage(next, successGeneration, 'success');
    if (next.delivery.phase !== 'complete') allComplete = false;
    if (next !== previous) {
      if (i !== rows.length - 1) tailOnly = false;
      if (
        tailOnly &&
        next.role === 'assistant' &&
        previous.role === 'assistant' &&
        next.id === previous.id
      )
        shared = shareTail(rows, next);
      else (messages ??= copyRows(rows))[i] = next;
    }
  }
  const result =
    shared ??
    (messages
      ? freezeUniqueMessages(messages, tailOnly ? asArray(rows) : undefined)
      : rows);
  if (successGeneration !== undefined)
    completedGeneration.set(result, successGeneration);
  const settled = publishRows(
    state,
    result,
    freezeLocks(canonical, state.canonical),
    history
  );
  if (
    history &&
    allComplete &&
    history.size + canonical.length === result.length
  )
    fullyLocked.add(settled);
  return settled;
}

export interface CanonicalPrefix {
  readonly messages: Transcript;
  readonly length: number;
}

function candidateAt(
  candidates: readonly Message[],
  prefix: CanonicalPrefix | undefined,
  index: number
): Message {
  if (!prefix) return candidates[index];
  return index < prefix.length
    ? rowAt(prefix.messages, index)
    : candidates[index - prefix.length];
}

/** Recovery and later frames need the exact earlier wire order, even if
 * the current transcript has since changed. */
export function expandCanonical(
  candidates: readonly Message[],
  prefix?: CanonicalPrefix
): readonly Message[] {
  if (!prefix) return candidates;
  const result: Message[] = [];
  for (let i = 0; i < prefix.length; i++)
    result.push(rowAt(prefix.messages, i));
  for (const candidate of candidates) result.push(candidate);
  return result;
}

export function replayCanonical(
  state: MessageState,
  candidates: readonly Message[],
  successGeneration?: string,
  verifiedPrefix = 0,
  prefix?: CanonicalPrefix
): MessageState {
  const rows = rowsOf(state);
  const scope = scopes.get(rows);
  const count = (prefix?.length ?? 0) + candidates.length;
  if (
    scope &&
    scope.generation === successGeneration &&
    scope.start &&
    !state.aliases.length &&
    state.canonical === scope.locks &&
    (!state.canonicalHistory || state.canonicalHistory === scope.history)
  ) {
    const suffix = rows.length - scope.start;
    const full =
      count === rows.length &&
      (verifiedPrefix >= scope.start ||
        (prefix?.messages === rows && prefix.length >= scope.start));
    if (full || (count && count === suffix)) {
      const next = replayOrdered(
        state,
        candidates,
        successGeneration,
        scope.start,
        full ? scope.start : 0,
        full ? scope.history : state.canonicalHistory,
        prefix
      );
      if (next) return next;
    }
  }
  if (
    count &&
    !state.canonicalHistory &&
    count <= rows.length &&
    !state.canonical.length &&
    !state.aliases.length &&
    uniqueTranscripts.has(rows)
  ) {
    const ordered = replayOrdered(
      state,
      candidates,
      successGeneration,
      0,
      0,
      undefined,
      prefix
    );
    if (ordered) return ordered;
  }
  if (count) {
    const batch = createMessageBatch(state, count);
    for (let i = 0; i < count; i++) {
      const message = candidateAt(candidates, prefix, i);
      batch.apply({ type: 'message', mode: 'canonical', message }, i);
    }
    state = batch.finish();
  }
  return successGeneration === undefined
    ? state
    : reduceMessages(state, {
        type: 'complete',
        generation: successGeneration,
        outcome: 'success',
      });
}

function mergeMessage(
  event: TextEvent,
  id: string,
  previous: Message | undefined,
  canonical: boolean
): Message {
  const incoming = event.message;
  const generation = incoming.delivery.generation;
  const sameGeneration = previous?.delivery.generation === generation;
  let content = incoming.content;
  if (sameGeneration) {
    if (event.mode === 'delta') content = previous.content + incoming.content;
    else if (
      event.mode === 'snapshot' &&
      (canonical || previous.content.startsWith(incoming.content))
    )
      content = previous.content;
  }
  const candidate: Message = {
    ...incoming,
    id,
    content,
    reasoning:
      sameGeneration && event.mode !== 'canonical'
        ? canonical
          ? previous.reasoning
          : incoming.reasoning === undefined
          ? previous.reasoning
          : event.mode === 'delta'
          ? (previous.reasoning ?? '') + incoming.reasoning
          : incoming.reasoning
        : incoming.reasoning,
    citations:
      sameGeneration && event.mode !== 'canonical'
        ? canonical
          ? previous.citations
          : incoming.citations ?? previous.citations
        : incoming.citations,
    // Structured content and extras come only with full messages: interim
    // omissions keep what is held, and a canonical message replaces exactly.
    blocks:
      sameGeneration && event.mode !== 'canonical'
        ? canonical
          ? previous.blocks
          : incoming.blocks ?? previous.blocks
        : incoming.blocks,
    extra:
      sameGeneration && event.mode !== 'canonical'
        ? canonical
          ? previous.extra
          : incoming.extra ?? previous.extra
        : incoming.extra,
    // A late snapshot cannot reopen a finalized generation.
    delivery:
      sameGeneration && previous.delivery.phase === 'complete'
        ? previous.delivery
        : incoming.delivery,
    toolCallIds: incoming.toolCallIds ?? previous?.toolCallIds,
    toolCallId: incoming.toolCallId ?? previous?.toolCallId,
    name: incoming.name ?? previous?.name,
  };
  return previous && sameMessage(previous, candidate)
    ? previous
    : ownMessage(candidate, previous);
}
