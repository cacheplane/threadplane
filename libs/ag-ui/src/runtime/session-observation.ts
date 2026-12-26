import type {
  AGUIEvent,
  Message,
  RunFinishedEvent,
  RunErrorEvent,
  CustomEvent,
} from '@ag-ui/client';
import type {
  AgentDecision,
  AgentPlanStep,
  CompleteOutcome,
  DeepReadonly,
  PlainValue,
} from '@threadplane/core';
import { namedApart, ownTranscript, type Transcript } from './transcript.js';
import {
  applySubagent,
  restoredSubagents,
  type Subagents,
} from './subagents.js';
import { NO_STATE, ownState, applyState } from './state.js';
import { reconcileTranscript } from './reconcile-transcript.js';
import { applyTextMessage } from './text-messages.js';
import { applyToolMessage } from './tool-messages.js';
import { applyActivityMessage } from './activity-messages.js';
import { applyEncryptedValue } from './encrypted-messages.js';
import { copyData } from './copy-data.js';
import { assertAttribution } from './session-attribution.js';
import type { Decision } from './decision.js';
import {
  isLegacyInterruptTerminal,
  type InterruptMode,
} from './interrupt-mode.js';

/** A `CUSTOM on_interrupt` notice as the session keeps it: its fields, frozen. */
export type OwnedLegacyInterrupt = DeepReadonly<
  Pick<CustomEvent, 'type' | 'name' | 'value' | 'timestamp' | 'metadata'>
>;

/**
 * The event that ended a root run, as the session keeps it: the fields of a
 * `RUN_FINISHED`, a `RUN_ERROR` or an interrupt notice, frozen.
 */
export type OwnedRootTerminal = DeepReadonly<
  | Pick<
      RunFinishedEvent,
      | 'type'
      | 'threadId'
      | 'runId'
      | 'result'
      | 'outcome'
      | 'timestamp'
      | 'metadata'
      | 'usage'
    >
  | Pick<
      RunErrorEvent,
      'type' | 'message' | 'code' | 'timestamp' | 'metadata' | 'usage'
    >
  | Pick<CustomEvent, 'type' | 'name' | 'value' | 'timestamp' | 'metadata'>
>;
/**
 * The protocol evidence a session holds: the transcript, the state document,
 * the last run and its pause, as the backend's events gave them.
 */
export interface Observation {
  /** Whether a run is going, and whether the last one failed. */
  readonly status: 'idle' | 'running' | 'error';
  /** Every protocol message of the thread, in order. */
  readonly transcript: Transcript;
  /** The literal state document, as requests send it. */
  readonly state: PlainValue;
  /** Steps the agent declared in the state's `todos` list, `[{ content, status }]`. Absent when the state holds no such list. */
  readonly plan?: readonly AgentPlanStep[];
  /** Model decision records kept in the state's `decisions` list. Absent when the state holds no such list. */
  readonly decisions?: readonly AgentDecision[];
  /** Children observed in the current root invocation. */
  readonly subagents: Subagents;
  /** Children with terminal evidence from earlier invocations, and children supplied at restore. Absent when there are none. */
  readonly earlierSubagents?: Subagents;
  readonly decision?: Decision;
  /**
   * The names of the client tools declared through `session.clientTools`.
   * Present, and possibly empty, on a session with that capability. It is
   * what `pendingClientTools` is read against, and is not published itself.
   */
  readonly clientToolCatalog?: readonly string[];
  /**
   * Set while the owner cannot take a command for a reason of its own: the
   * saved thread is loading, a status check is running, or storage failed.
   */
  readonly hold?: 'hydrating' | 'checking' | 'storage';
  /**
   * Measured arrival time of root reasoning messages, in milliseconds, by
   * message ID. Present once a reasoning message has both started and ended in
   * this session; restored reasoning has none.
   */
  readonly reasoningDurations?: Readonly<Record<string, number>>;
  /**
   * How earlier replies ended, by message ID, where `run`, which holds the
   * latest run only, would say something else: each reply whose run was
   * stopped or failed, and, as `success`, the finished reply the latest run
   * continues after without a new user message. Absent when there are none. A
   * saved thread keeps it.
   */
  readonly replyOutcomes?: Readonly<Record<string, CompleteOutcome>>;
  readonly run?: {
    readonly id: string;
    readonly outcome?: CompleteOutcome;
    /**
     * The HTTP status of a response that was not OK, when that is why the run
     * failed. Absent for every other failure, including a backend `RUN_ERROR`
     * and a request that got no response.
     */
    readonly failure?: { readonly status: number };
    readonly terminal?: OwnedRootTerminal;
    readonly legacyInterrupt?: OwnedLegacyInterrupt;
  };
}
/**
 * The last run failed with the backend's own `RUN_ERROR` and left no decision
 * waiting. That is the only failure this session treats as settled: a stream
 * that ended without a terminal, a response that was not OK and a request that
 * got no response all leave open whether the backend did the work.
 */
export function failedWithRunError(snapshot: Observation): boolean {
  return (
    snapshot.status === 'error' &&
    snapshot.run?.terminal?.type === 'RUN_ERROR' &&
    !snapshot.decision
  );
}
/** Session policy, not an SDK guarantee: identifiers are global in history. */
export function assertTranscriptIdentity(transcript: Transcript): void {
  const messages = new Map<string, Transcript[number]['role'][]>();
  const calls = new Set<string>();
  for (const message of transcript) {
    const roles = messages.get(message.id);
    // An activity record and a tool result may share an identifier.
    if (roles?.some((role) => !namedApart(role, message.role)))
      throw new TypeError('Duplicate message ID');
    if (roles) roles.push(message.role);
    else messages.set(message.id, [message.role]);
    if (message.role !== 'assistant') continue;
    for (const call of message.toolCalls ?? []) {
      if (calls.has(call.id)) throw new TypeError('Duplicate tool call ID');
      calls.add(call.id);
    }
  }
}
export function initialObservation(
  messages: readonly Message[] | Transcript = [],
  state?: unknown,
  subagents?: unknown
): Observation {
  const transcript = ownTranscript(messages);
  assertTranscriptIdentity(transcript);
  const earlier = restoredSubagents(subagents, transcript.length);
  return Object.freeze({
    status: 'idle',
    transcript,
    state: state === undefined ? NO_STATE : ownState(state),
    subagents: Object.freeze([]),
    ...(earlier && { earlierSubagents: earlier }),
  });
}

/** Input is a stable SDK-normalized event; this is selection, not validation.
 * RAW, STEP, REASONING_START/END and other CUSTOM events have no retained
 * projection in this slice. The session owner times reasoning messages itself. Child state still updates the one shared document. */
export function applyObservation(
  previous: Observation,
  event: AGUIEvent,
  interruptMode: InterruptMode = 'native'
): Observation {
  assertAttribution(previous.transcript, event);
  let { transcript, state, subagents, run, replyOutcomes } = previous;
  switch (event.type) {
    case 'MESSAGES_SNAPSHOT':
      transcript = reconcileTranscript(transcript, event.messages);
      assertTranscriptIdentity(transcript);
      break;
    case 'TEXT_MESSAGE_START':
    case 'TEXT_MESSAGE_CONTENT':
    case 'TEXT_MESSAGE_END':
    case 'REASONING_MESSAGE_START':
    case 'REASONING_MESSAGE_CONTENT':
    case 'REASONING_MESSAGE_END':
      transcript = applyTextMessage(transcript, event);
      // The run that writes a reply again is the one that decides its outcome.
      // A messages snapshot is no such evidence: it is saved history, and can
      // hold more of a stopped reply than arrived here.
      if (
        event.type === 'TEXT_MESSAGE_START' &&
        replyOutcomes &&
        Object.hasOwn(replyOutcomes, event.messageId)
      ) {
        const { [event.messageId]: _replaced, ...others } = replyOutcomes;
        replyOutcomes = Object.freeze(others);
      }
      break;
    case 'TOOL_CALL_START':
    case 'TOOL_CALL_ARGS':
    case 'TOOL_CALL_END':
    case 'TOOL_CALL_RESULT':
      transcript = applyToolMessage(transcript, event);
      break;
    case 'ACTIVITY_SNAPSHOT':
    case 'ACTIVITY_DELTA':
      transcript = applyActivityMessage(transcript, event);
      break;
    case 'REASONING_ENCRYPTED_VALUE':
      transcript = applyEncryptedValue(transcript, event);
      break;
    case 'STATE_SNAPSHOT':
    case 'STATE_DELTA':
      state = applyState(state, event);
      break;
    case 'SUBAGENT_STARTED':
    case 'SUBAGENT_FINISHED':
    case 'SUBAGENT_ERROR':
      subagents = applySubagent(subagents, event);
      break;
    case 'RUN_FINISHED':
    case 'RUN_ERROR':
    case 'CUSTOM': {
      if (!run || isChildAttributed(event)) break;
      const { type } = event;
      const name = type === 'CUSTOM' ? event.name : undefined;
      if (type === 'CUSTOM' && name !== 'on_interrupt') break;
      const { timestamp, metadata } = event;
      const usage = type === 'CUSTOM' ? undefined : event.usage;
      const common = {
        ...(timestamp !== undefined && { timestamp }),
        ...(metadata !== undefined && { metadata }),
        ...(usage !== undefined && { usage }),
      };
      let selected: OwnedRootTerminal;
      if (type === 'RUN_FINISHED') {
        const { threadId, runId, result, outcome } = event;
        selected = {
          type,
          threadId,
          runId,
          ...common,
          ...(result !== undefined && { result }),
          ...(outcome !== undefined && { outcome }),
        };
      } else if (type === 'RUN_ERROR') {
        const { message, code } = event;
        selected = {
          type,
          message,
          ...common,
          ...(code !== undefined && { code }),
        };
      } else {
        const { value } = event;
        selected = { type, name: name as string, value, ...common };
      }
      const owned = copyData(selected, true) as OwnedRootTerminal;
      run = Object.freeze(
        type === 'CUSTOM'
          ? {
              ...run,
              legacyInterrupt: owned as OwnedLegacyInterrupt,
              ...(isLegacyInterruptTerminal(event, interruptMode) && {
                terminal: owned,
              }),
            }
          : { ...run, terminal: owned }
      );
      break;
    }
  }
  if (
    transcript === previous.transcript &&
    Object.is(state, previous.state) &&
    subagents === previous.subagents &&
    replyOutcomes === previous.replyOutcomes &&
    run === previous.run
  )
    return previous;
  return Object.freeze({
    ...previous,
    transcript,
    state,
    subagents,
    ...(replyOutcomes && { replyOutcomes }),
    ...(run && { run }),
  });
}

/**
 * Defensive: enforcement strips `subagentRunId` from RUN_* events before
 * delivery (see create-run), so a child-attributed RUN_FINISHED/RUN_ERROR should
 * not reach here. CUSTOM events are legitimately attributable.
 */
function isChildAttributed(event: AGUIEvent): boolean {
  if (!('subagentRunId' in event)) return false;
  return typeof event.subagentRunId === 'string';
}
