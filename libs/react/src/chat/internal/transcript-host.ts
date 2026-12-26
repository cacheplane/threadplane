import { createContext } from 'react';
import type { AnswerUiMemory } from './answer-ui-memory.js';

/**
 * What `Chat` tells the `MessageList` inside it that the list cannot see for
 * itself. Not part of the public entry; a standalone list works without it.
 * With it, the list lays its scroll control over the end of the transcript.
 */
export interface TranscriptHost {
  /** Moves focus to the composer, as when an open editor's message leaves. */
  readonly focusComposer: () => void;
  /** The session refuses ordinary submissions for now, so no edit can be sent. */
  readonly inputBlocked: boolean;
  /** Set when blocks run by chat's own rule: those of no new reply wait. */
  readonly answerUi?: AnswerUiMemory;
}

export const TranscriptHostContext = createContext<TranscriptHost | null>(null);
