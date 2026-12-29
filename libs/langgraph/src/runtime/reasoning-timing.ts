import {
  appendedTo,
  appendAssistant,
  replaceAssistant,
  asArray,
  rowAt,
  samePrefix,
  type Transcript,
} from './shared-transcript.js';
import { type Message } from '@threadplane/core';
import { isUniqueTranscript } from './message-reducer.js';
import { freezeOwnedMessages, ownMessage } from './ownership.js';

interface Timing {
  /** Where the message sat when last seen, to follow a replaced identifier. */
  index: number;
  /** Absent when the reasoning was never seen arriving, so it has no time. */
  startedAt?: number;
  durationMs?: number;
}

/** Reasoning is over once the step writes text, calls a tool or completes. */
const settled = (message: Message) =>
  message.content.length > 0 ||
  (message.toolCallIds?.length ?? 0) > 0 ||
  message.delivery.phase === 'complete';

/**
 * Times assistant reasoning as it arrives, one observation per publication.
 *
 * The backend sends reasoning text without a duration, so the time shown is
 * arrival time on this clock: from the first publication in which a step has
 * reasoning and nothing else, to the first in which it has text, a tool call
 * or a completed delivery. Reasoning that is first seen already settled (saved
 * history, or a step delivered whole) was never observed arriving and stays
 * unmeasured. Nothing here is stored or sent; a session created later knows no
 * durations.
 */
export function createReasoningTimer(now: () => number = () => Date.now()) {
  const timings = new Map<string, Timing>();
  let previous:
    | {
        source: Transcript;
        result: Transcript;
        stampedPrefix: boolean;
      }
    | undefined;

  function observeRows(source: Transcript): Transcript {
    const trusted = isUniqueTranscript(source);
    const prior = previous;
    if (prior?.source === source) return prior.result;
    previous = undefined;
    let at: number | undefined;
    const clock = () => (at ??= now());
    const replaced = new Map<number, Timing>();
    function stamp(message: Message, index: number): Message {
      if (message.role !== 'assistant') return message;
      let timing = timings.get(message.id);
      if (!timing) {
        const moved = replaced.get(index);
        if (moved) timings.set(message.id, (timing = moved));
      }
      if (!timing) {
        if (!message.reasoning) return message;
        timing = settled(message) ? { index } : { index, startedAt: clock() };
        timings.set(message.id, timing);
      }
      timing.index = index;
      if (
        timing.startedAt !== undefined &&
        timing.durationMs === undefined &&
        settled(message)
      )
        timing.durationMs = Math.max(0, clock() - timing.startedAt);
      // A correction that removes the reasoning removes its time with it.
      if (!message.reasoning || timing.durationMs === undefined) return message;
      const held = prior && rowAt(prior.result, index);
      if (
        held &&
        prior &&
        rowAt(prior.source, index) === message &&
        held.reasoningDurationMs === timing.durationMs
      )
        return held;
      const stamped = { ...message, reasoningDurationMs: timing.durationMs };
      return trusted ? ownMessage(stamped) : stamped;
    }

    // Only reducer-proven unique transcripts can skip ID reconciliation.
    // The stable prefix also preserves timings stamped on earlier steps.
    const appended = prior && appendedTo(source, prior.source);
    if (trusted && prior && (appended || samePrefix(prior.source, source))) {
      const index = source.length - 1;
      const message = rowAt(source, index);
      const last = stamp(message, index);
      const stampedPrefix = appended
        ? prior.result !== prior.source
        : prior.stampedPrefix;
      let result = source;
      if (stampedPrefix || last !== message) {
        result = appended
          ? appendAssistant(prior.result, last)
          : replaceAssistant(prior.result, last);
      }
      previous = { source, result, stampedPrefix };
      return result;
    }
    const messages = asArray(source);
    let result = messages;
    let stampedPrefix = false;
    if (
      timings.size ||
      messages.some((m) => m.role === 'assistant' && m.reasoning)
    ) {
      const present = new Set(messages.map((message) => message.id));
      // A replacement ID can inherit a provisional step's timing by position.
      for (const [id, timing] of timings) {
        if (present.has(id)) continue;
        timings.delete(id);
        replaced.set(timing.index, timing);
      }
      let changed = false;
      const stamped = messages.map((message, index) => {
        const next = stamp(message, index);
        if (next !== message) {
          changed = true;
          if (index !== messages.length - 1) stampedPrefix = true;
        }
        return next;
      });
      if (changed) result = trusted ? freezeOwnedMessages(stamped) : stamped;
    }
    if (trusted) previous = { source, result, stampedPrefix };
    return result;
  }
  return {
    observeRows,
    observe(messages: readonly Message[]): readonly Message[] {
      return asArray(observeRows(messages));
    },
  };
}
