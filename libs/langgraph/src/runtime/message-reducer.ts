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
      canonical: Object.freeze(
        state.canonical.filter(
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
    let changed = false;
    const messages = state.messages.map((message) => {
      if (
        message.delivery.generation !== event.generation ||
        message.delivery.phase === 'complete'
      )
        return message;
      changed = true;
      return ownMessage({
        ...message,
        delivery: completeDelivery(event.generation, event.outcome),
      });
    });
    return changed
      ? Object.freeze({
          ...state,
          messages: uniqueTranscripts.has(state.messages)
            ? freezeUniqueMessages(messages)
            : Object.freeze(messages),
        })
      : state;
  }

  const batch = createMessageBatch(state, 1);
  batch.apply(event);
  return batch.finish();
}

type TextEvent = Extract<MessageEvent, { type: 'message' }>;

// Only history hydration and keyed reducer writes guarantee unique IDs.
// Other inputs must retain first-occurrence lookup, even on a positional hit.
const uniqueTranscripts = new WeakSet<readonly Message[]>();

export function isUniqueTranscript(messages: readonly Message[]): boolean {
  return uniqueTranscripts.has(messages);
}

export function freezeUniqueMessages(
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
  let tailOnly = true;
  let canonical: Lock[] | undefined;
  let unique = !state.messages.length || uniqueTranscripts.has(state.messages);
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
    const rows = messages ?? state.messages;
    if (unique && hint !== undefined && rows[hint]?.id === id) return hint;
    if (size <= 1) {
      // A chunk usually targets the active assistant. A tail hit is only
      // conclusive when an earlier occurrence of the same ID is impossible.
      if (unique && rows.at(-1)?.id === id) return rows.length - 1;
      return rows.findIndex((message) => message.id === id);
    }
    if (!positions) {
      const index = new Map<string, number>();
      rows.forEach(({ id }, i) => {
        if (!index.has(id)) index.set(id, i);
      });
      positions = index;
    }
    return positions.get(id) ?? -1;
  }

  function finish(): MessageState {
    if (messages || canonical) {
      state = Object.freeze({
        ...state,
        messages: messages
          ? unique
            ? freezeUniqueMessages(
                messages,
                tailOnly ? state.messages : undefined
              )
            : Object.freeze(messages)
          : state.messages,
        canonical: canonical
          ? freezeLocks(canonical, state.canonical)
          : state.canonical,
      });
      messages = undefined;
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
        state.messages !== before.messages ||
        state.canonical !== before.canonical
      ) {
        unique =
          !state.messages.length || uniqueTranscripts.has(state.messages);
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
    const previous = (messages ?? state.messages)[index];
    const known = generations?.get(id);
    const locked = generations
      ? typeof known === 'string'
        ? known === generation
        : known?.has(generation) ?? false
      : hasLock(canonical ?? state.canonical, id, generation);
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
      if (index < 0 || index !== state.messages.length - 1) tailOnly = false;
      messages ??= [...state.messages];
      if (index < 0) {
        positions?.set(id, messages.length);
        messages.push(next);
      } else messages[index] = next;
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

  return {
    get: (id: string, hint?: number): Message | undefined =>
      (messages ?? state.messages)[position(id, hint)],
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

/** Matching a unique live prefix proves each candidate needs exactly one new
 * lock. A changed row still goes through the normal canonical merge at EOF. */
export function replayCanonical(
  state: MessageState,
  candidates: readonly Message[]
): MessageState {
  if (!candidates.length) return state;
  if (
    !state.canonical.length &&
    !state.aliases.length &&
    uniqueTranscripts.has(state.messages) &&
    candidates.every((m, i) => state.messages[i]?.id === m.id)
  ) {
    let messages: Message[] | undefined;
    const canonical = candidates.map((message, i) => {
      const previous = state.messages[i];
      const id = message.id;
      if (message !== previous) {
        const next = mergeMessage(
          { type: 'message', mode: 'canonical', message },
          id,
          previous,
          false
        );
        if (next !== previous) (messages ??= [...state.messages])[i] = next;
      }
      return Object.freeze({ id, generation: message.delivery.generation });
    });
    return Object.freeze({
      ...state,
      messages: messages ? freezeUniqueMessages(messages) : state.messages,
      canonical: freezeLocks(canonical, state.canonical),
    });
  }
  const batch = createMessageBatch(state, candidates.length);
  for (const [i, message] of candidates.entries())
    batch.apply({ type: 'message', mode: 'canonical', message }, i);
  return batch.finish();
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
