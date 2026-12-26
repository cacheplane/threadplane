import type { Message } from '@threadplane/core';
import type { GenUiMode } from './preference';

/**
 * The key the canonical graph writes into `additional_kwargs` of an assistant
 * message it produced in Answer UI mode, and of the question. Mirrors
 * `GENERATIVE_UI_FORMAT_KEY` in `examples/chat/python/src/generative_ui.py`.
 */
export const GENERATIVE_UI_FORMAT_KEY = 'generative_ui_format';

const ANSWER_UI: GenUiMode = 'answer-ui';
/** What threads saved before 0.5.0 call the same mode. */
const FORMER_MODE = 'intelligent-ui';

/**
 * Which assistant messages may host Answer UI blocks. The decision rests
 * on where a message came from and never on what its text says: a
 * `answer-ui-v1` fence only says where a block is.
 *
 * A message is accepted on one of three grounds, the same three the Angular
 * shell uses:
 *
 * 1. **This shell asked for it.** `turnSubmitted` is called when the shell
 *    sends a turn to its own session: a submitted message, or a regenerated
 *    or edited one. While that run is in flight, an
 *    assistant message that was not in the transcript before the submit, and
 *    that is seen streaming, was produced by that turn. It is accepted when
 *    the turn was sent in Answer UI mode, and remembered until the next
 *    session.
 * 2. **The graph says it asked for it.** A reloaded transcript holds nothing
 *    of the above, so the graph marks the assistant messages it produced in
 *    Answer UI mode. The mark is message metadata that only graph code
 *    writes; model text, tool results and what a person types cannot set it.
 * 3. **The graph says it was asked for it.** An answer stopped while the
 *    model wrote it was never marked: the run saved nothing of it, and the
 *    session saved the text it showed. The graph marks the question before
 *    the model starts, and that mark speaks for the answers up to the next
 *    question.
 *
 * Nothing here reads the address bar, a storage key or the message text, so
 * an id a person supplies grants nothing.
 *
 * Limits. The mark is as trustworthy as the thread store: whoever may write a
 * thread's state through the LangGraph API can forge it. A run this shell did
 * not start with a message (`submit(null)`) has no open turn, so its blocks
 * become interactive when the page has read one of the marks, which can be
 * the run's final state, not while tokens stream. Either way a block only ever runs inside the
 * engine's sandbox.
 */
export interface Provenance {
  /** A session started (first load, or a new conversation): forget every turn. */
  sessionStarted(): void;
  /**
   * The shell is sending a turn in `mode`. `transcript` is the ids of the
   * messages already shown. Returns the call that ends the turn; calling it
   * after a newer turn started does nothing.
   */
  turnSubmitted(mode: string, transcript: Iterable<string>): () => void;
  /**
   * Whether `message` may host interactive blocks. `transcript` reads the
   * messages on screen, in order; it is called only for a message that
   * nothing else authorizes.
   */
  accepts(message: Message, transcript?: () => readonly Message[]): boolean;
}

function record(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : undefined;
}

/** Whether the graph marked `message`: an answer it asked for in Answer UI mode, or the question. */
export function markedByGraph(message: Message): boolean {
  const kwargs = record(message.extra?.['additional_kwargs']);
  return (
    kwargs !== undefined &&
    Object.hasOwn(kwargs, GENERATIVE_UI_FORMAT_KEY) &&
    [ANSWER_UI, FORMER_MODE].includes(kwargs[GENERATIVE_UI_FORMAT_KEY] as never)
  );
}

/** Whether `message` answers a question the graph marked. */
function answersMarked(
  message: Message,
  transcript: readonly Message[]
): boolean {
  const at = transcript.findIndex((other) => other.id === message.id);
  const question = transcript
    .slice(0, Math.max(at, 0))
    .reverse()
    .find((other) => other.role === 'user');
  return question !== undefined && markedByGraph(question);
}

export function createProvenance(): Provenance {
  let open:
    | { readonly answerUi: boolean; readonly before: ReadonlySet<string> }
    | undefined;
  // Ids of messages this shell saw its own Answer UI turns produce.
  let produced = new Set<string>();
  return {
    sessionStarted() {
      open = undefined;
      produced = new Set();
    },
    turnSubmitted(mode, transcript) {
      const turn = {
        answerUi: mode === ANSWER_UI,
        before: new Set(transcript),
      };
      open = turn;
      return () => {
        if (open === turn) open = undefined;
      };
    },
    accepts(message, transcript = () => []) {
      if (message.role !== 'assistant') return false;
      if (markedByGraph(message) || produced.has(message.id)) return true;
      if (
        open?.answerUi &&
        !open.before.has(message.id) &&
        message.delivery.phase === 'streaming'
      ) {
        produced.add(message.id);
        return true;
      }
      return answersMarked(message, transcript());
    },
  };
}
