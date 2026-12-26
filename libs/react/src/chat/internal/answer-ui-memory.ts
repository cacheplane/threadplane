import type { AgentSnapshot } from '@threadplane/core';
import { createNewReplies } from '@threadplane/content/messages';
import { currentSession } from '../../current-session.js';

/** Which blocks of one session may run without being asked for. */
export interface AnswerUiMemory {
  /** Whether this page saw the message arrive. */
  readonly has: (messageId: string) => boolean;
  /** Blocks the person ran, by message and place, with their source then. */
  readonly ran: Map<string, string>;
  /** Every finished program that ran, by itself or not. */
  readonly finished: Set<string>;
}

// Kept with the session, so a chat that is mounted again does not ask again. A
// provider's object outlives a change of thread, and message ids are unique only
// within a thread, so there it is the session behind that object.
const memories = new WeakMap<
  object,
  AnswerUiMemory & ReturnType<typeof createNewReplies>
>();

/** The session's memory after `snapshot`. The same snapshot again changes nothing. */
export function answerUiMemory(
  session: object,
  { messages, status }: AgentSnapshot
): AnswerUiMemory {
  const key = currentSession(session);
  let memory = memories.get(key);
  if (!memory)
    memories.set(
      key,
      (memory = {
        ...createNewReplies(),
        ran: new Map(),
        finished: new Set(),
      })
    );
  memory.see(messages, status === 'running');
  return memory;
}
