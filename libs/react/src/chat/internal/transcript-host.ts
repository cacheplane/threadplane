import { createContext } from 'react';
import type { AnswerUiControls } from '@threadplane/core';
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
  /** Owned by the current session, independently of provenance policy. */
  readonly answerUiControls?: AnswerUiControls;
  /** Even identical source and message IDs in a new session need a fresh guest. */
  readonly answerUiSession?: number;
}

export const TranscriptHostContext = createContext<TranscriptHost | null>(null);
