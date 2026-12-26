import type { Message } from '@threadplane/core';

/**
 * The key the canonical graph writes into `additional_kwargs` of an assistant
 * message it produced in Answer UI mode, and of the question. Mirrors
 * `GENERATIVE_UI_FORMAT_KEY` in `examples/chat/python/src/generative_ui.py`.
 */
export const GENERATIVE_UI_FORMAT_KEY = 'generative_ui_format';

/** The `gen_ui_mode` value that asks the graph for interactive blocks. */
export const ANSWER_UI_MODE = 'answer-ui';
/** What threads saved before 0.5.0 call the same mode. */
const FORMER_MODE = 'intelligent-ui';

/**
 * Which assistant messages may host Answer UI blocks, decided by where a
 * message came from and never by what its text says.
 *
 * A message is accepted on one of three grounds:
 *
 * 1. **This shell asked for it.** `turnSubmitted` is called when the shell
 *    sends a turn to its own agent: a submitted message, or a regenerated or
 *    edited one, whose prompt the shell leaves out of `transcript`. While that run is in flight, an assistant
 *    message that was not in the transcript before the submit, and that
 *    follows the prompt the submit added, was produced by that turn. It is
 *    accepted when the turn was sent in Answer UI mode, and remembered
 *    until the agent's next session. History that loads late lands before
 *    the prompt, so it is never mistaken for the turn's answer.
 * 2. **The graph says it asked for it.** A restored transcript holds nothing
 *    of the above, so the graph marks the assistant messages it produced in
 *    Answer UI mode ({@link GENERATIVE_UI_FORMAT_KEY}). The mark is in
 *    message metadata that only graph code writes; model text, tool results
 *    and what a person types cannot set it.
 * 3. **The graph says it was asked for it.** An answer stopped while the
 *    model wrote it was never marked: the run saved nothing of it, and the
 *    session saved the text it showed. The graph marks the question before
 *    the model starts, and that mark speaks for the answers up to the next
 *    question.
 *
 * Limits. The mark is as trustworthy as the thread store: anyone who may write
 * a thread's state through the LangGraph API can forge it, and this demo
 * deployment has no per-user authorization. A run this shell did not start
 * with a message (a resumed approval, a client-tool continuation) has no
 * open turn, so its blocks become interactive when the page has read one of
 * the marks, which can be the run's final state, not while tokens stream.
 * Either way the blocks only ever run inside the engine's sandbox.
 */
export interface AnswerUiProvenance {
  /** The agent started a session (first load or a thread switch): forget every turn. */
  sessionStarted(): void;
  /**
   * The shell is sending a turn in `mode`. `transcript` is the ids of the
   * messages already shown. Returns the call that ends the turn; calling it
   * after a newer turn started does nothing.
   */
  turnSubmitted(mode: string | null | undefined, transcript: Iterable<string>): () => void;
  /**
   * Whether `message` may host interactive blocks. `transcript` reads the
   * messages on screen, in order; it is called only for a message that
   * nothing else authorizes.
   */
  accepts(message: Message, transcript: () => readonly Message[]): boolean;
}

interface Turn {
  readonly answerUi: boolean;
  readonly before: ReadonlySet<string>;
}

function record(value: unknown): Readonly<Record<string, unknown>> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : undefined;
}

/** Whether the graph marked `message`: an answer it asked for in Answer UI mode, or the question. */
export function markedByGraph(message: Message): boolean {
  const kwargs = record(message.extra?.['additional_kwargs']);
  return kwargs !== undefined && Object.hasOwn(kwargs, GENERATIVE_UI_FORMAT_KEY)
    && [ANSWER_UI_MODE, FORMER_MODE].includes(kwargs[GENERATIVE_UI_FORMAT_KEY] as never);
}

/** Whether `message` answers a question the graph marked. */
function answersMarked(message: Message, transcript: readonly Message[]): boolean {
  const at = transcript.findIndex((other) => other.id === message.id);
  const question = transcript.slice(0, Math.max(at, 0)).reverse().find((other) => other.role === 'user');
  return question !== undefined && markedByGraph(question);
}

/**
 * Creates the ledger. `refused` withdraws every authorization while it
 * returns true; it can never grant one.
 */
export function createAnswerUiProvenance(
  options: { readonly refused?: () => boolean } = {},
): AnswerUiProvenance {
  let open: Turn | undefined;
  // Ids of messages this shell saw being produced by its own Answer UI turns.
  let produced = new Set<string>();

  return {
    sessionStarted() {
      open = undefined;
      produced = new Set();
    },
    turnSubmitted(mode, transcript) {
      const turn: Turn = { answerUi: mode === ANSWER_UI_MODE, before: new Set(transcript) };
      open = turn;
      return () => {
        if (open === turn) open = undefined;
      };
    },
    accepts(message, transcript) {
      if (options.refused?.()) return false;
      if (message.role !== 'assistant') return false;
      if (markedByGraph(message) || produced.has(message.id)) return true;
      const messages = transcript();
      if (answersMarked(message, messages)) return true;
      const turn = open;
      if (!turn?.answerUi || turn.before.has(message.id)) return false;
      // The answer of the turn in flight comes after the prompt that turn
      // added: the last user message that was not on screen at the submit.
      let prompt = -1;
      messages.forEach((other, index) => {
        if (other.role === 'user' && !turn.before.has(other.id)) prompt = index;
      });
      if (prompt < 0 || messages.findIndex((other) => other.id === message.id) <= prompt) return false;
      produced.add(message.id);
      return true;
    },
  };
}
