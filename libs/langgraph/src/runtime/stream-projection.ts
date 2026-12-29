import {
  rowAt,
  rowsOf,
  samePrefix,
  type Transcript,
} from './shared-transcript.js';
import {
  completeDelivery,
  streamingDelivery,
  type AgentError,
  type AgentRecovery,
  type Message,
  type PlainValue,
} from '@threadplane/core';
import {
  createMessageBatch,
  expandCanonical,
  isUniqueTranscript,
  placeAdded,
  reduceMessages,
  replayCanonical,
  type CanonicalPrefix,
  type MessageState,
} from './message-reducer.js';
import type { StreamEvent } from './transport.types.js';
import {
  pendingToolCallIds,
  ownMessage,
  ownToolCall,
  sameMessage,
} from './ownership.js';
import { record, roleOf } from './wire-message.js';
import { projectCitations } from './citation-projection.js';
import { projectReasoning } from './reasoning-projection.js';
import { projectExtra, readContent } from './content-blocks.js';
import {
  readResponseFrame,
  responseChunkId,
  type ResponseIdentity,
} from './response-identity.js';

export { record } from './wire-message.js';

// A certificate binds the checked positions to both immutable arrays. A
// later delta, merged frame or canonical correction breaks that association.
const checkedPrefixes = new WeakMap<
  readonly Message[],
  { messages: Transcript; length: number }
>();

export interface StreamProjection {
  readonly responseIdentity?: ResponseIdentity;
  readonly generation: string;
  /** Anonymous wire identities belong to a physical run, while delivery
   * generations change when that same run is reconnected. */
  readonly messageIdPrefix?: string;
  readonly userId?: string;
  /** Captured latest-turn membership permits finalized paused calls while
   * excluding historical baselines even when the stream omits its user anchor. */
  readonly resume?: {
    readonly turnIds: readonly string[];
    readonly turnEnded?: boolean;
    readonly excludedIds?: readonly string[];
  };
  readonly baselineIds: ReadonlySet<string>;
  readonly baselineOrder?: readonly string[];
  /** Historical completed calls may echo, but cannot become a new invocation. */
  readonly baselineCallIds?: readonly string[];
  readonly currentAssistantId?: string;
  readonly sawAssistant: boolean;
  readonly terminal: boolean;
  readonly paused: boolean;
  /** A verified beginning of the terminal frame, shared with its snapshot. */
  readonly canonicalPrefix?: CanonicalPrefix;
  /** Remaining owned candidates in wire order, including repeated IDs. */
  readonly canonical: readonly Message[];
  readonly toolAssistantIds?: readonly string[];
  readonly toolCallIds?: readonly string[];
  /** Publish each full message's wire extras as `Message.extra`. */
  readonly extras?: boolean;
  /**
   * What tool messages said beyond their text, by tool call id: a failure
   * status, and the structured parts of the result. Kept for the run so a
   * result that arrives before its call still settles it correctly.
   */
  readonly toolEvidence?: Readonly<Record<string, ToolEvidence>>;
}

/** A tool message's failure status and structured result parts. */
export interface ToolEvidence {
  readonly error?: true;
  readonly parts?: readonly PlainValue[];
}

/** Reads what a wire tool message says beyond its text. */
export function toolEvidence(
  raw: Record<string, unknown>,
  parts: readonly PlainValue[] | undefined
): ToolEvidence | undefined {
  const failed = raw['status'] === 'error';
  if (!failed && !parts) return undefined;
  return {
    ...(failed ? { error: true as const } : {}),
    ...(parts ? { parts } : {}),
  };
}

/** A tool call settled by its tool message: an error when the tool failed. */
export function settledCall(
  call: {
    readonly id: string;
    readonly name: string;
    readonly args: PlainValue;
  },
  content: string,
  evidence: ToolEvidence | undefined
) {
  const base = { id: call.id, name: call.name, args: call.args };
  const parts = evidence?.parts ? { parts: evidence.parts } : {};
  return evidence?.error
    ? { ...base, status: 'error' as const, error: content, ...parts }
    : { ...base, status: 'complete' as const, result: content, ...parts };
}

// A negative search remains valid across assistant-only tail updates with
// the same owned call list. New calls and edits to tool results invalidate it.
const checkedResults = new WeakMap<Transcript, ReadonlySet<string>>();

// For a baseline echo, blocks, extras and delivery come from the held row.
// Any field that could change the projected message or tool ledger must go
// through the normal projection. Comparing only IDs would lose corrections.
function plainEcho(raw: Record<string, unknown>, previous: Message): boolean {
  return (
    previous.role !== 'tool' &&
    raw['type'] !== 'AIMessageChunk' &&
    previous.role === roleOf(raw) &&
    previous.content === raw['content'] &&
    previous.name === raw['name'] &&
    previous.toolCallId === undefined &&
    raw['tool_call_id'] === undefined &&
    previous.toolCallIds === undefined &&
    raw['tool_calls'] === undefined &&
    previous.reasoning === undefined &&
    raw['reasoning'] === undefined &&
    previous.reasoningDurationMs === undefined &&
    previous.citations === undefined &&
    raw['additional_kwargs'] === undefined
  );
}

/** Pure projection of text and finalized tool data from root stream events.
 * Values are interim while the stream is open. EOF or a distinct next assistant
 * confirms a terminal candidate. Same-ID chunks invalidate only that message's
 * candidate, while any new assistant activity invalidates overall completion. */
export function projectStream(
  state: MessageState,
  projection: StreamProjection,
  event: StreamEvent
) {
  if ((event.namespace?.length ?? 0) > 0 || event.type.includes('|'))
    return { state, projection };
  const type = event.type;
  const data = record(event['data']);
  const values = type === 'checkpoints' ? record(data?.['values']) : data;
  const messages = event.messages ?? values?.['messages'];
  const messageEvent = type === 'messages' || type.startsWith('messages/');
  const terminal =
    type === 'values' || type === 'messages/complete' || type === 'checkpoints';
  if (!terminal && !messageEvent) return { state, projection };
  const mode = messageEvent && event.messageMetadata ? 'delta' : 'snapshot';
  const messageIdPrefix = projection.messageIdPrefix ?? projection.generation;
  // The graph task a streamed message came from scopes response identity.
  const task = record(event.messageMetadata)?.['langgraph_checkpoint_ns'];
  const previousMessages = rowsOf(state);
  const baselineOrder = projection.baselineOrder;
  const checkEcho =
    terminal &&
    mode === 'snapshot' &&
    baselineOrder?.length &&
    !projection.extras &&
    !state.aliases.length &&
    !projection.canonicalPrefix &&
    !projection.canonical.length &&
    isUniqueTranscript(previousMessages)
      ? (raw: Record<string, unknown>, id: string, i: number) => {
          const previous = rowAt(previousMessages, i);
          return (
            previous?.id === id &&
            previous.delivery.generation !== projection.generation &&
            plainEcho(raw, previous)
          );
        }
      : undefined;
  const identity = readResponseFrame(
    projection.responseIdentity,
    Array.isArray(messages) ? messages : [],
    terminal,
    projection.baselineIds,
    messageEvent && typeof task === 'string' ? task : undefined,
    projection.userId,
    terminal ? baselineOrder : undefined,
    checkEcho
  );
  const { incoming, prefix } = identity;
  const canonicalId = (id: string) => responseChunkId(identity.evidence, id);
  const projectedId = (raw: Record<string, unknown>, id: string) =>
    raw['type'] === 'AIMessageChunk' &&
    record(raw['response_metadata'])?.['model_provider'] === 'openai'
      ? canonicalId(id)
      : id;
  // Membership lists were normalized on the first frame. Without aliases
  // or model-run openings, no ID can have acquired a different owner.
  const normalizeIds = (ids: readonly string[]) =>
    projection.responseIdentity &&
    !identity.evidence.aliases.length &&
    !identity.evidence.openings?.length
      ? ids
      : [...new Set(ids.map(canonicalId))];
  projection = {
    ...projection,
    responseIdentity: identity.evidence,
    ...(projection.currentAssistantId
      ? { currentAssistantId: canonicalId(projection.currentAssistantId) }
      : {}),
    canonicalPrefix: undefined,
    canonical: expandCanonical(
      projection.canonical,
      projection.canonicalPrefix
    ).filter(
      (candidate) =>
        !identity.merges.some(
          (binding) =>
            binding.from === candidate.id || binding.to === candidate.id
        )
    ),
    ...(projection.toolAssistantIds
      ? { toolAssistantIds: normalizeIds(projection.toolAssistantIds) }
      : {}),
    ...(projection.resume
      ? {
          resume: {
            ...projection.resume,
            turnIds: normalizeIds(projection.resume.turnIds),
            ...(projection.resume.excludedIds
              ? { excludedIds: normalizeIds(projection.resume.excludedIds) }
              : {}),
          },
        }
      : {}),
  };
  const candidates: Message[] = [];
  let unchanged = 0;
  const removedToolIds: string[] = [];
  // Input checkpoints can predate the submitted question.
  const beforeInput =
    identity.anchor < 0 &&
    projection.userId !== undefined &&
    type === 'checkpoints' &&
    record(data?.['metadata'])?.['source'] === 'input';
  const anchor = beforeInput ? prefix + incoming.length : identity.anchor;
  const nextUser = beforeInput ? -1 : identity.nextUser;
  const turnEnded = projection.resume?.turnEnded;
  if (projection.resume && nextUser >= 0) {
    // A partial frame can omit the resume anchor. Even verified rows after
    // a later user must remain excluded from the resumed turn.
    const excludedHistory: string[] = [];
    for (let i = nextUser + 1; i < prefix; i++) {
      const row = rowAt(previousMessages, i);
      if (row.role === 'assistant') excludedHistory.push(row.id);
    }
    const excludedIds = [
      ...new Set([
        ...(projection.resume.excludedIds ?? []),
        ...excludedHistory,
        ...incoming
          .slice(Math.max(0, nextUser + 1 - prefix))
          .flatMap((message) =>
            roleOf(message) === 'assistant'
              ? [
                  typeof message['id'] === 'string'
                    ? projectedId(message, message['id'])
                    : `${messageIdPrefix}-assistant`,
                ]
              : []
          ),
      ]),
    ];
    projection = {
      ...projection,
      resume: { ...projection.resume, turnEnded: true, excludedIds },
      toolAssistantIds: projection.toolAssistantIds?.filter(
        (id) => !excludedIds.includes(id)
      ),
    };
  }
  const batch = createMessageBatch(state, prefix + incoming.length);
  // A single terminal snapshot usually needs no lookup. Materialize the
  // first occurrence of each ID only for step transitions or prior candidates.
  let firstCandidate: Map<string, Message> | undefined;
  function candidateIndex() {
    if (!firstCandidate) {
      firstCandidate = new Map();
      for (const m of candidates)
        if (!firstCandidate.has(m.id)) firstCandidate.set(m.id, m);
    }
    return firstCandidate;
  }
  // The thread before this run's question, and what of it was not on screen.
  const order: string[] = [];
  const added = new Set<string>();
  let indexedPrefix = false;
  function stepCandidate(id: string) {
    const index = candidateIndex();
    // A resumed step can repeat an earlier ID. The unique prefix precedes
    // every suffix candidate and wins ties. Index it at most once.
    if (prefix && !indexedPrefix && projection.baselineIds.has(id)) {
      for (let i = 0; i < prefix; i++) {
        const row = rowAt(previousMessages, i);
        index.set(row.id, row);
      }
      indexedPrefix = true;
    }
    return index.get(id);
  }
  for (const [offset, raw] of incoming.entries()) {
    const position = prefix + offset;
    const role = roleOf(raw);
    if (!role) continue;
    const wireId =
      typeof raw['id'] === 'string' ? raw['id'] : `${messageIdPrefix}-${role}`;
    // Only proven provider evidence can replace a wire ID: a matching set of
    // output items, or a model run's placeholder id bound to the response
    // that run opened. Equal text, node names and adjacency never do.
    const id = projectedId(raw, wireId);
    const previous = batch.get(id, position);
    if (position < anchor) order.push(id);
    // From before this run's question, and not on screen until now.
    // Messages without an id share one row with the reply, so they are not.
    const stored = !previous && position < anchor && raw['id'] === wireId;
    const baseline =
      projection.baselineOrder?.[position] === id ||
      projection.baselineIds.has(id);
    const calls = Array.isArray(raw['tool_calls'])
      ? raw['tool_calls']
          .map(record)
          .filter((c): c is Record<string, unknown> => !!c)
      : [];
    const finalizedCalls =
      terminal &&
      role === 'assistant' &&
      raw['type'] !== 'AIMessageChunk' &&
      Array.isArray(raw['tool_calls']);
    const reading = readContent(raw['content'], role === 'tool');
    const content = reading.text;
    // Chunks carry fragments; only a full message states its whole content.
    const full = mode !== 'delta' && raw['type'] !== 'AIMessageChunk';
    const blocks = full ? reading.blocks : undefined;
    const extra = full && projection.extras ? projectExtra(raw) : undefined;
    if (role === 'tool' && typeof raw['tool_call_id'] === 'string') {
      const evidence = toolEvidence(raw, reading.parts);
      if (evidence)
        projection = {
          ...projection,
          toolEvidence: {
            ...projection.toolEvidence,
            [raw['tool_call_id']]: evidence,
          },
        };
    }
    const executionCandidate =
      (!baseline || projection.resume?.turnIds.includes(id)) &&
      !projection.resume?.excludedIds?.includes(id) &&
      (!turnEnded ||
        anchor >= 0 ||
        projection.resume?.turnIds.includes(id) ||
        projection.toolAssistantIds?.includes(id)) &&
      (anchor < 0 || position > anchor) &&
      (nextUser < 0 || position < nextUser);
    if (
      finalizedCalls &&
      (executionCandidate ||
        (baseline && content !== previous?.content) ||
        (anchor >= 0 &&
          position > anchor &&
          (nextUser < 0 || position < nextUser)))
    )
      for (const call of calls)
        if (
          typeof call['id'] === 'string' &&
          projection.baselineCallIds?.includes(call['id'])
        )
          batch.apply({
            type: 'tool-conflict',
            id: call['id'],
          });
    const callIds = calls.flatMap((call) =>
      typeof call['id'] === 'string' ? [call['id']] : []
    );
    if (finalizedCalls)
      removedToolIds.push(
        ...(previous?.toolCallIds ?? []).filter(
          (callId) => !callIds.includes(callId)
        )
      );
    const current =
      !baseline ||
      (!!projection.resume &&
        role === 'assistant' &&
        (mode === 'delta' ||
          content !== previous?.content ||
          previous?.delivery.generation === projection.generation));
    const projected: Message = {
      id,
      role,
      content,
      // An echo of a message from an earlier turn is inert: it keeps what
      // the transcript already holds, as its delivery does.
      blocks: !current && previous ? previous.blocks : blocks,
      extra: !current && previous ? previous.extra : extra,
      citations: projectCitations(raw),
      reasoning: projectReasoning(raw),
      delivery:
        !current && previous
          ? previous.delivery
          : role === 'assistant' && !stored
          ? streamingDelivery(projection.generation)
          : completeDelivery(projection.generation, 'success'),
      name: typeof raw['name'] === 'string' ? raw['name'] : undefined,
      toolCallId:
        typeof raw['tool_call_id'] === 'string'
          ? raw['tool_call_id']
          : undefined,
      toolCallIds: finalizedCalls ? callIds : undefined,
    };
    // Compare the complete projection before interim snapshot rules can
    // conceal a shorter correction or an omitted canonical field.
    const message =
      terminal &&
      !current &&
      previous &&
      mode === 'snapshot' &&
      sameMessage(previous, projected)
        ? previous
        : projected;
    if (
      role === 'assistant' &&
      current &&
      (!previous || id === projection.currentAssistantId || !!projection.resume)
    ) {
      if (
        projection.currentAssistantId &&
        projection.currentAssistantId !== id
      ) {
        // A terminal batch can introduce several steps at once. Its already
        // projected candidates take precedence over candidates from prior events.
        const completedStep =
          (terminal
            ? stepCandidate(projection.currentAssistantId)
            : undefined) ??
          projection.canonical.find(
            (candidate) => candidate.id === projection.currentAssistantId
          );
        if (completedStep)
          batch.apply({
            type: 'message',
            mode: 'canonical',
            message: {
              ...completedStep,
              delivery: completeDelivery(projection.generation, 'success'),
            },
          });
      }
      projection = {
        ...projection,
        currentAssistantId: id,
        sawAssistant: true,
        ...(!terminal
          ? {
              terminal: false,
              canonical: projection.canonical.filter(
                (candidate) => candidate.id !== id
              ),
            }
          : {}),
      };
    }
    const binding = identity.merges.find(
      (entry) => entry.to === id && batch.get(entry.from)
    );
    if (stored && !binding) added.add(id);
    if (binding) {
      batch.apply({
        type: 'reconcile-message',
        provisionalId: binding.from,
        message,
      });
    } else if (message !== previous || state.aliases.length > 0) {
      // An identical historical snapshot cannot change this batch. Keep its
      // canonical candidate below for the independent end-of-stream decision.
      batch.apply({ type: 'message', mode, message }, position);
    }
    if (terminal) {
      const candidate = ownMessage(message);
      if (unchanged === candidates.length && candidate === previous)
        unchanged++;
      candidates.push(candidate);
      if (firstCandidate && !firstCandidate.has(id))
        firstCandidate.set(id, candidate);
    }
    // Only full messages from terminal state carry finalized arguments here.
    // AIMessageChunk/tool_call_chunks remain private until that final state.
    if (finalizedCalls) {
      for (const call of calls) {
        if (typeof call['id'] !== 'string' || typeof call['name'] !== 'string')
          continue;
        // Final tool arguments belong to this call, independently of a later
        // text step. Execution belongs to successful command closure, never
        // projection; finalized primitive strings are already authored data.
        batch.apply({
          type: 'tool',
          toolCall: ownToolCall({
            id: call['id'],
            name: call['name'],
            args: call['args'] as PlainValue,
            status: 'pending',
          }),
        });
      }
      if (executionCandidate)
        projection = {
          ...projection,
          toolAssistantIds: [
            ...new Set([...(projection.toolAssistantIds ?? []), id]),
          ],
        };
    }
  }
  state = batch.finish();
  // They belong above the question, which the session showed first.
  if (added.size) {
    order.push(projection.userId as string);
    state = placeAdded(state, order, added);
  }
  // A ToolMessage is conclusive execution evidence, even when it precedes its
  // matching AI message in a batch. Its string content remains wire text.
  const pending = pendingToolCallIds(state.toolCalls);
  if (pending?.size) {
    const calls = state.toolCalls;
    const checked =
      checkedResults.get(previousMessages) === pending &&
      (rowsOf(state) === previousMessages ||
        samePrefix(previousMessages, rowsOf(state)));
    if (!checked) {
      for (const message of state.messages) {
        if (
          message.role !== 'tool' ||
          !message.toolCallId ||
          !pending.has(message.toolCallId)
        )
          continue;
        const call = state.toolCalls.find(
          (entry) => entry.id === message.toolCallId
        );
        if (call?.status === 'pending')
          state = reduceMessages(state, {
            type: 'tool',
            toolCall: settledCall(
              call,
              message.content,
              projection.toolEvidence?.[message.toolCallId]
            ),
          });
      }
    }
    if (calls === state.toolCalls && isUniqueTranscript(rowsOf(state)))
      checkedResults.set(rowsOf(state), pending);
  }
  // Settle wire evidence before pruning so ToolMessages later in this same
  // batch remain conclusive. Only obsolete pending calls lose their projection.
  state = reduceMessages(state, {
    type: 'remove-pending-tools',
    ids: removedToolIds,
  });
  if (projection.toolAssistantIds)
    projection = {
      ...projection,
      toolCallIds: [
        ...new Set(
          state.messages.flatMap((message) =>
            message.role === 'assistant' &&
            projection.toolAssistantIds?.includes(message.id)
              ? message.toolCallIds ?? []
              : []
          )
        ),
      ],
    };
  if (terminal) {
    const rows = rowsOf(state);
    // If the batch replaced the draft, the shared prefix still proves
    // every earlier row. Never include the new tail in that proof.
    const checked =
      previousMessages === rows
        ? unchanged
        : samePrefix(previousMessages, rows)
        ? Math.min(unchanged, rows.length - 1)
        : 0;
    if (!prefix && checked > 0 && !projection.canonical.length) {
      checkedPrefixes.set(Object.freeze(candidates), {
        messages: rows,
        length: Math.min(checked, batch.matchedPrefix),
      });
    }
    const payload = event['data'] != null || (event.messages?.length ?? 0) > 0;
    projection = {
      ...projection,
      terminal: projection.sawAssistant || payload,
      ...(prefix
        ? {
            canonicalPrefix: {
              // A replacement draft still shares every earlier row. Only
              // rebind the proof when it excludes the changed tail.
              messages:
                prefix < rows.length && samePrefix(previousMessages, rows)
                  ? rows
                  : previousMessages,
              length: prefix,
            },
          }
        : {}),
      canonical: projection.canonical.length
        ? [
            ...projection.canonical.filter(
              (previous) => !candidateIndex().has(previous.id)
            ),
            ...candidates,
          ]
        : candidates,
    };
  }
  return {
    state,
    projection,
    ...(identity.baseline
      ? { usagePrefix: { messages, length: identity.baseline } }
      : {}),
  };
}

/**
 * Whether a root message event may enter the transcript. With no node names,
 * every event may. A streamed message chunk names its node in
 * `messageMetadata.langgraph_node`; one from a node outside the list is kept
 * out. Events that name no node, full-state events and child-graph events are
 * never filtered here.
 */
export function isTranscriptEvent(
  event: StreamEvent,
  nodeNames: readonly string[] | undefined
): boolean {
  if (!nodeNames?.length) return true;
  if ((event.namespace?.length ?? 0) > 0 || event.type.includes('|'))
    return true;
  if (event.type !== 'messages' && !event.type.startsWith('messages/'))
    return true;
  if (event.type !== 'messages/partial' && !event.messageMetadata) return true;
  const node = record(event.messageMetadata)?.['langgraph_node'];
  return typeof node !== 'string' || nodeNames.includes(node);
}

export function finalizeProjection(
  state: MessageState,
  projection: StreamProjection,
  successGeneration?: string
) {
  const proof = checkedPrefixes.get(projection.canonical);
  return replayCanonical(
    state,
    projection.canonical,
    successGeneration,
    proof?.messages === rowsOf(state) ? proof.length : 0,
    projection.canonicalPrefix
  );
}

/** The shared interruption vocabulary, keyed by recovery value. The neutral
 * runtime cannot import `@threadplane/angular/chat`, so this is a copy of that
 * package's `AGENT_RECOVERY_MESSAGES` / `AGENT_RECOVERY_DETAILS`; a parity
 * spec under the Angular test target fails when the two drift. An interruption
 * is never published with `retry`: a creation request that got no response at
 * all is a `connection` error instead, see `unansweredError`. */
export const RECOVERY_COPY = Object.freeze({
  messages: Object.freeze({
    retry: 'The response was interrupted before it started. Try again.',
    check:
      'The connection dropped. The request may still have completed on the server.',
    none: 'The connection dropped. We could not confirm whether the request completed.',
  }),
  details: Object.freeze({
    retry: 'Nothing reached the server, so nothing was duplicated.',
    check: 'Checking will tell you whether it did.',
    none: 'Trying again could repeat it.',
  }),
}) satisfies {
  readonly messages: Readonly<Record<AgentRecovery, string>>;
  readonly details: Readonly<Record<AgentRecovery, string>>;
};

export function interruptionError(canCheck: boolean): AgentError {
  const recovery: AgentRecovery = canCheck ? 'check' : 'none';
  return {
    kind: 'interrupted',
    retryable: false,
    recovery,
    message: RECOVERY_COPY.messages[recovery],
    detail: RECOVERY_COPY.details[recovery],
  };
}

/** Shown when the run-creation request got no response from anything. */
export const CONNECTION_COPY =
  "Can't reach the server. Check your connection and try again.";

/** The default transport's creation request was rejected by `fetch` before
 * any response: nothing answered, so no run id exists and the same command can
 * be sent again. `retry()` first reads the thread for this turn's message. */
export function unansweredError(): AgentError {
  return {
    kind: 'connection',
    message: CONNECTION_COPY,
    retryable: true,
    recovery: 'retry',
  };
}

/** Shown when a status check finds the thread holds no trace of the turn. */
export const NOT_SENT_COPY = 'Your message was not sent. Try again.';

/** A status check read the thread and found no trace of a plain submission
 * whose run was never reported: nothing to wait for, so `retry()` can send the
 * same command again, after reading the thread once more. */
export function notSentError(): AgentError {
  return {
    kind: 'connection',
    message: NOT_SENT_COPY,
    retryable: true,
    recovery: 'retry',
  };
}

/** Classifies a raw stream failure into the plain display projection.
 *
 * What a thrown value says about itself never makes a failure retryable. A
 * `TypeError: fetch failed` from a custom transport, or a stream that dropped
 * after its response began, is an `interrupted` error: a reset after the
 * server accepted the request looks identical to one that never left, so
 * dispatch cannot be ruled out and Retry could replay a run. Only the default
 * transport's own fetch seam can say that a creation request got no response,
 * and the session publishes that case with `unansweredError` instead of
 * calling this. Protected SDK errors (including raw SSE error payloads) stay
 * generic. */
export function failureProjection(
  raw: unknown,
  protectedTransport: boolean,
  explicit: boolean,
  canCheck: boolean
): AgentError {
  if (protectedTransport)
    return {
      kind: 'server',
      message: 'The LangGraph request failed.',
      retryable: false,
      recovery: canCheck ? 'check' : 'none',
    };
  const object = record(raw);
  const status =
    typeof object?.['status'] === 'number' ? object['status'] : undefined;
  if (status === 401 || status === 403)
    return {
      kind: 'auth',
      message: 'Authentication failed. Check your credentials.',
      status,
      retryable: false,
      recovery: 'none',
    };
  if (explicit || raw instanceof SyntaxError || status !== undefined) {
    return {
      kind: 'server',
      // Only a failure the backend sent as a stream event speaks for itself.
      // A thrown error's message is the SDK's, built from the response body
      // (or, for a SyntaxError, quoting it), so it is never shown.
      message:
        explicit && typeof object?.['message'] === 'string'
          ? object['message']
          : 'The LangGraph request failed.',
      status,
      retryable: false,
      recovery: canCheck ? 'check' : 'none',
    };
  }
  return interruptionError(canCheck);
}
