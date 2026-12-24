// Type aliases, not interfaces: only an alias is assignable to the plain JSON
// types a session takes for state and metadata.
/** One control as the person left it, by the name on screen. */
export type AnswerControl = {
  readonly label: string;
  /** A number for a range, true or false for a switch, the chosen text for a list. */
  readonly value: number | boolean | string;
};
/** What one interactive block shows now. Plain data, ready to send. */
export type AnswerBlockSettings = {
  /** The id of the message that holds the block. */
  readonly message: string;
  /** Which block of that message, counted from zero. */
  readonly block: number;
  readonly controls: readonly AnswerControl[];
  /** The text the block shows now, such as a total. */
  readonly shows: readonly string[];
};
/**
 * Where people left the controls of the blocks on this page. See
 * `createAnswerSettings`.
 */
export interface AnswerSettings {
  /**
   * The blocks a person has used and that are still on the page, the one
   * used last at the end, at most eight. A block nobody touched is left out:
   * the model already knows how it starts. Labels and text come from the
   * model and values from the person, so a server treats all of it as
   * untrusted input.
   */
  read(): AnswerBlockSettings[];
  /**
   * Called by a block when it is used. Returns the call that forgets it.
   *
   * @internal
   */
  track(block: () => AnswerBlockSettings | undefined): () => void;
}

/** The most blocks one `read()` returns. */
const BLOCKS = 8;

/**
 * Remember where people leave the controls, so the next message can say so.
 * Give one to the chat registration and call `read()` when a message is
 * sent. Nothing is sent, stored or computed when a control moves.
 *
 * @example
 * ```ts
 * const settings = createAnswerSettings();
 * const answers = intelligentUi({ accepts, settings });
 * // When the person sends a message:
 * session.submit({ message, state: { intelligent_ui_settings: settings.read() } });
 * ```
 */
export function createAnswerSettings(): AnswerSettings {
  const used = new Set<() => AnswerBlockSettings | undefined>();
  return {
    read() {
      const blocks: AnswerBlockSettings[] = [];
      for (const block of used) {
        const settings = block();
        if (settings) blocks.push(settings);
      }
      return blocks.slice(-BLOCKS);
    },
    track(block) {
      // The last one used moves to the end.
      used.delete(block);
      used.add(block);
      return () => {
        used.delete(block);
      };
    },
  };
}
