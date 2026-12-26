// Type aliases, not interfaces: only an alias is assignable to the plain JSON
// types a session takes for state and metadata.
/** One control as the person left it, by the name on screen. */
export type AnswerUiControl = {
  readonly label: string;
  /**
   * A number for a range, true or false for a switch, the chosen text for a
   * list, and the person's own words, on one line, for a text field.
   */
  readonly value: number | boolean | string;
  /**
   * How many messages the person sent after it last changed, without the one
   * being sent. A value stated in one of those is newer than the control, and
   * at 0 the control is newer than everything said before. Present when `read`
   * was given the turn and the control changed when or after the person used
   * the block, by them or by the block itself.
   */
  readonly saidSince?: number;
};
/** What one interactive block shows now. Plain data, ready to send. */
export type AnswerUiBlockSettings = {
  /** The id of the message that holds the block. */
  readonly message: string;
  /** Which block of that message, counted from zero. */
  readonly block: number;
  readonly controls: readonly AnswerUiControl[];
  /** The text the block shows now, such as a total. */
  readonly shows: readonly string[];
};
/** The conversation as it is when a message is sent. */
export interface AnswerUiTurn {
  /** The messages on screen, without the one being sent. */
  readonly messages: readonly { readonly id: string; readonly role: string }[];
  /** The message given to regenerate or edit. Left out for a new message. */
  readonly target?: string;
}
/**
 * Where people left the controls of the blocks on this page. See
 * `createAnswerUiSettings`.
 */
export interface AnswerUiSettings {
  /**
   * The blocks a person has used and that are still on the page, the one
   * used last at the end, at most eight. A block nobody touched is left out:
   * the model already knows how it starts. Labels and text come from the
   * model and values from the person, so a server treats all of it as
   * untrusted input.
   *
   * Give it the turn once for each message sent, regenerated or edited, and
   * each control that changed says how many messages were `saidSince`. Without
   * the turn nothing is said about that, and nothing is remembered.
   */
  read(turn?: AnswerUiTurn): AnswerUiBlockSettings[];
  /**
   * Called by a block when it is used. Returns the call that forgets it. The
   * block is given what turns a `sent()` it kept into messages said since.
   *
   * @internal
   */
  track(
    block: (since?: SaidSince) => AnswerUiBlockSettings | undefined
  ): () => void;
  /**
   * How many messages were sent from this page.
   *
   * @internal
   */
  sent(): number;
}

type SaidSince = (sent: number) => number;

/** How many messages of the person come before the one being sent. */
function earlier({ messages, target }: AnswerUiTurn) {
  const at = messages.findIndex((message) => message.id === target);
  const said = (at < 0 ? messages : messages.slice(0, at)).filter(
    (message) => message.role === 'user'
  ).length;
  // An answer is made again for the message before it.
  return at < 0 || messages[at].role === 'user' ? said : Math.max(0, said - 1);
}

/** The most blocks one `read()` returns. */
const BLOCKS = 8;

/**
 * Remember where people leave the controls, so the next message can say so.
 * Give one to the chat registration and call `read()` when a message is
 * sent. Nothing is sent or stored when a control moves.
 *
 * @example
 * ```ts
 * const settings = createAnswerUiSettings();
 * const answers = answerUi({ accepts, settings });
 * // When the person sends a message:
 * const { messages } = session.getSnapshot();
 * session.submit({
 *   message,
 *   state: { answer_ui_settings: settings.read({ messages }) },
 * });
 * ```
 */
export function createAnswerUiSettings(): AnswerUiSettings {
  const used = new Set<(since?: SaidSince) => AnswerUiBlockSettings | undefined>();
  let sends = 0;
  // How many were sent once the person's nth message was. A place left from
  // another conversation is older than any use of a block of this one, and one
  // from before the page was loaded is empty.
  const sentAt: number[] = [];
  return {
    read(turn) {
      let since: SaidSince | undefined;
      if (turn) {
        const place = earlier(turn);
        const before = sentAt.slice(0, place);
        since = (sent) => {
          let said = 0;
          while (before[place - 1 - said] > sent) said++;
          return said;
        };
        sentAt[place] = ++sends;
      }
      const blocks: AnswerUiBlockSettings[] = [];
      for (const block of used) {
        const settings = block(since);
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
    sent: () => sends,
  };
}
