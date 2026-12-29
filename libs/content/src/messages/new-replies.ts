import { ɵonlyTailChanged, type ɵMessageReader } from '@threadplane/core';

/**
 * Which messages of one session this page saw arrive. Chat runs the
 * interactive blocks of those by itself and asks before it runs any other.
 *
 * @internal
 */
export interface NewReplies {
  /**
   * Compares a transcript with the one seen before it. Call it with every
   * snapshot that is shown, in order. The same snapshot again changes nothing.
   */
  see(messages: ɵMessageReader, running: boolean): void;
  /** Whether the message is a new reply. Once true, it stays true. */
  has(id: string): boolean;
}

/**
 * Starts with nothing seen. Make one for each session and keep it as long as
 * the session: two sessions may use the same message ids.
 *
 * A message is new when it was not in the transcript before, no user message
 * follows it, and it either is being written now, or came while a run was
 * going whose question was already there. Its text and metadata never count, so
 * stored history cannot claim to be new.
 *
 * @internal
 */
export function createNewReplies(): NewReplies {
  const seen = new Set<string>();
  const fresh = new Set<string>();
  let shown = new Set<string>();
  let questions = false;
  let ran = false;
  let previous: WeakRef<ɵMessageReader> | undefined;
  return {
    see(messages, running) {
      const prior = previous?.deref();
      previous = new WeakRef(messages);
      // Only a certified assistant tail can skip the stored-history check.
      // If the previous version was collected, reconcile from the ID sets.
      if (prior && ɵonlyTailChanged(prior, messages)) {
        if (messages.length > prior.length) {
          const tail = messages.at(-1);
          if (tail && !shown.has(tail.id)) {
            if (
              (ran && questions && !seen.has(tail.id)) ||
              tail.delivery.phase === 'streaming'
            )
              fresh.add(tail.id);
            seen.add(tail.id);
            shown.add(tail.id);
          }
        }
        ran = running;
        return;
      }
      // Whether the question of this turn was there before. Undefined without
      // one, unless a stored thread has taken the place of the question.
      let asked: boolean | undefined = questions ? false : undefined;
      questions = false;
      let arrived: string[] = [];
      const current = new Set<string>();
      for (let i = 0; i < messages.length; i++) {
        const message = messages.at(i);
        if (!message) continue;
        const { id, role, delivery } = message;
        current.add(id);
        if (role === 'user') {
          questions = true;
          asked = shown.has(id);
          // Only the last turn can be arriving. A run can bring a whole stored
          // thread, and can report all of it as being written.
          arrived = [];
        } else if (
          !shown.has(id) &&
          // A known message that returns whole is an old answer put back.
          ((ran && asked && !seen.has(id)) ||
            // Nor can it be a turn whose question came during the run.
            (delivery.phase === 'streaming' && !(ran && asked === false)))
        )
          arrived.push(id);
        seen.add(id);
      }
      for (const id of arrived) fresh.add(id);
      shown = current;
      ran = running;
    },
    has: (id) => fresh.has(id),
  };
}
