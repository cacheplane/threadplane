import type { AnswerUiPart } from './language.js';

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
/** The manual reader's local snapshot of one block, including displayed text. */
export type AnswerUiBlockSettings = {
  /** The id of the message that holds the block. */
  readonly message: string;
  /** Which block of that message, counted from zero. */
  readonly block: number;
  readonly controls: readonly AnswerUiControl[];
  /** The text the block shows now, such as a total. */
  readonly shows: readonly string[];
};
/** Enabled interactions, without the names or contents of the controls. */
export type AnswerUiControlKind =
  | 'number'
  | 'toggle'
  | 'choice'
  | 'text'
  | 'action'
  | 'drag'
  | 'scrub';
/** A hint for choosing instructions for the next reply. */
export type AnswerUiRendered = {
  /** The preceding assistant message that still has a live block. */
  readonly message: string;
  /** Each kind appears once, even when several blocks provide it. */
  readonly controls: readonly AnswerUiControlKind[];
  /** A control or the result of using it changed after the last user message. */
  readonly changed: boolean;
};
/** Optional groups of component instructions beyond the core catalog. */
export type AnswerUiCapability =
  | 'encoding'
  | 'kinematics'
  | 'execution'
  | 'records'
  | 'revision'
  | 'quantities'
  | 'color'
  | 'geometry'
  | 'direction';

/** A preference already available from an agent step for this answer call. */
export type AnswerUiProposal = {
  readonly version: 1;
  readonly turnId: string;
  readonly invocationId: string;
  readonly format: 'prose' | 'prose+block' | 'block';
  readonly capabilities?: readonly AnswerUiCapability[];
};

/** A server step's observations about what the person needs on this turn. */
export type AnswerUiSemanticIntent = {
  /** One to three distinct goals. */
  readonly goals: readonly (
    | 'understand' | 'compare' | 'explore' | 'calculate' | 'lookup' | 'debug' | 'create' | 'revise' | 'decide'
  )[];
  /** Up to three distinct subjects. The host maps these to component groups. */
  readonly subjects: readonly (
    | 'code' | 'text-encoding' | 'motion' | 'data' | 'language' | 'images'
    | 'quantities' | 'time' | 'color' | 'space' | 'navigation' | 'general'
  )[];
  readonly interaction: 'adjust' | 'step' | 'choose' | 'inspect' | 'read' | 'unspecified';
  /** Up to three distinct constraints, checked against the latest request. */
  readonly constraints: readonly ('brief' | 'exact' | 'copyable' | 'no-commentary')[];
};

/** Current observations that leave presentation to the answering model. */
export type AnswerUiSemanticProposal = AnswerUiSemanticIntent & {
  readonly version: 2;
  readonly turnId: string;
  readonly invocationId: string;
};

/** How this request relates to the preceding example, independent of the output format. */
export type AnswerUiFollowUp = 'explain' | 'inspect' | 'modify' | 'replace';

/** A current observation about one specific preceding Answer UI reply. */
export type AnswerUiFollowUpProposal = AnswerUiSemanticIntent & {
  readonly version: 3;
  readonly turnId: string;
  readonly invocationId: string;
  readonly previousMessage: string;
  readonly followUp: AnswerUiFollowUp;
};

/** Server options for the rule-free agent route. */
export interface AnswerUiAgentContext {
  /** Active user turn. Both IDs are nonblank strings of at most 256 UTF-16 units. */
  readonly turnId?: string;
  /** Use a fresh host ID on every branch, retry and invocation after tools. */
  readonly invocationId?: string;
  /** A format (v1), semantic (v2) or follow-up (v3) proposal. Omit in ordinary chat. */
  readonly proposal?: unknown;
  /** The host found a complete block in the immediately preceding reply. */
  readonly previousBlock?: boolean;
  /** That reply's ID from the active branch. Never derive it from the proposal or settings. */
  readonly previousMessage?: string;
  /** Optional untrusted evidence from settings.rendered() for that reply. */
  readonly rendered?: AnswerUiRendered;
  /**
   * Groups available to the model. A semantic proposal narrows these by subject.
   * Pass [] for core only. If omitted, a proposal can supply known groups.
   */
  readonly capabilities?: readonly AnswerUiCapability[];
}

/** Guidance for one answer call. The host separately controls execution. */
export interface AnswerUiInstructionPlan {
  readonly decision: 'defer' | AnswerUiProposal['format'];
  readonly source: 'model' | 'agent';
  readonly reason: 'no-proposal' | 'accepted' | 'invalid-proposal' | 'stale-proposal' | 'unavailable-capability';
  /** Present only for accepted observations. The decision remains 'defer'. */
  readonly semantic?: AnswerUiSemanticIntent & { readonly followUp?: AnswerUiFollowUp };
  /** Only for accepted follow-ups with a matching inventory. Contains no IDs or values. */
  readonly rendered?: Pick<AnswerUiRendered, 'controls' | 'changed'>;
  readonly capabilities: readonly AnswerUiCapability[];
  readonly instructions: string;
}

/** Server selection policy and optional evidence about the preceding reply. */
export interface AnswerUiSelection extends AnswerUiAgentContext {
  /** 'agent' uses host or proposal groups. 'model' keeps the legacy hybrid. */
  readonly intent?: 'rules' | 'model' | 'agent';
  /** With 'agent', optionally apply local presentation guidance when no format was proposed. Defaults to 'model'. */
  readonly presentation?: 'model' | 'rules';
}
/** The conversation as it is when a message is sent. */
export interface AnswerUiTurn {
  /** The messages on screen, without the one being sent. */
  readonly messages: readonly { readonly id: string; readonly role: string }[];
  /** The message given to regenerate or edit. Left out for a new message. */
  readonly target?: string;
}

/** A session with a verified receiver also checks its own mode and policy. */
export type SyncControls = boolean | ((turn: { readonly mode: string }) => boolean);

/** @internal A literal label and, for a choice, all its literal options. */
export type AuthoredControls = Map<string, {
  kind: 'number' | 'toggle' | 'choice';
  options?: readonly string[];
}>;

// Structural, so neither the compiler nor a standalone renderer needs core.
interface SourceMessage {
  readonly id: string;
  readonly role: string;
  readonly content?: unknown;
  readonly blocks?: readonly { readonly type: string; readonly text?: string }[];
  readonly delivery?: {
    readonly generation: string;
    readonly phase: string;
    readonly outcome?: string;
  };
}
/** @internal The session has already resolved the exact prefix for a fork. */
export interface ControlTurn {
  readonly messages: readonly SourceMessage[];
  readonly mode: string;
  readonly turnId: string;
}
/** @internal */
export interface ControlSource {
  enabled(turn: ControlTurn): boolean;
  advance(turn: ControlTurn): void;
  capture(turn: ControlTurn): {
    readonly rendered?: AnswerUiRendered;
    readonly settings: readonly Omit<AnswerUiBlockSettings, 'shows'>[];
  } | undefined;
}
/** @internal */
export interface ControlBinding {
  readonly hook: { register(source: ControlSource): () => void };
  readonly policy: SyncControls;
  readonly message: string;
  readonly generation: string;
  readonly content: string;
  readonly part: Pick<AnswerUiPart, 'key' | 'index' | 'position' | 'source'>;
}

/** @internal Only stock Chat supplies the mounted session's hook. */
export function chatSettings(
  { settings, syncControls }: { settings?: AnswerUiSettings; syncControls?: SyncControls },
  hook: unknown,
  source: unknown,
  part: AnswerUiPart | null
): { settings?: AnswerUiSettings; controlBinding?: ControlBinding } {
  const receiver = hook as (ControlBinding['hook'] & { version?: number }) | undefined;
  const message = source as SourceMessage | undefined;
  if (
    receiver?.version !== 1 || typeof receiver.register !== 'function' ||
    (settings && syncControls === undefined) ||
    message?.role !== 'assistant' || typeof message.content !== 'string' ||
    typeof message.id !== 'string' || !message.id.trim() || message.id.length > 256 ||
    (message.blocks && (message.blocks.length !== 1 ||
      message.blocks[0].type !== 'text' || message.blocks[0].text !== message.content)) ||
    message.delivery?.phase !== 'complete' || message.delivery.outcome !== 'success' ||
    !message.delivery.generation || part?.phase !== 'complete' ||
    !Number.isSafeInteger(part.index) || part.index < 0
  ) return { settings: syncControls ? undefined : settings };
  return {
    ...(syncControls === false && { settings }),
    controlBinding: {
      hook: receiver, policy: syncControls ?? true,
      message: message.id, generation: message.delivery.generation,
      content: message.content, part,
    },
  };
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
   * each control that changed says how many messages were `saidSince`. An edit
   * or regeneration takes settings only from replies before that question.
   * Without the turn nothing is said about order, and nothing is remembered.
   */
  read(turn?: AnswerUiTurn): AnswerUiBlockSettings[];
  /**
   * The enabled controls of the preceding reply, including untouched blocks.
   * Contains no labels, values or text. This does not count as sending a turn.
   */
  rendered?(turn: AnswerUiTurn): AnswerUiRendered | undefined;
  /**
   * Called on mount and again on use. Returns the call that forgets the block.
   * The block can turn a `sent()` it kept into messages said since.
   *
   * @internal
   */
  track(
    block: (since?: SaidSince) => AnswerUiBlockSettings | undefined,
    rendered?: (message: string, since: SaidSince) => AnswerUiRendered | undefined
  ): () => void;
  /**
   * How many messages were sent from this page.
   *
   * @internal
   */
  sent(): number;
}

type SaidSince = (sent: number) => number;

/** Editing a question and regenerating its answer share the same history. */
function historyBefore({ messages, target }: AnswerUiTurn) {
  if (target === undefined) return messages;
  let end = messages.findIndex((message) => message.id === target);
  if (end < 0) return;
  while (end > 0 && messages[end].role !== 'user') end--;
  return messages.slice(0, end);
}

const questions = (messages: AnswerUiTurn['messages']) =>
  messages.filter((message) => message.role === 'user').length;

/** The most blocks one `read()` returns. */
const BLOCKS = 8;

/**
 * Keep a local, app-owned view of the controls. The manual reader can include
 * typed text and displayed results. Keep it out of graph inputs and metadata.
 * For automatic sharing use Chat's filtered `syncControls` path instead.
 *
 * @example
 * ```ts
 * const settings = createAnswerUiSettings();
 * const answers = answerUi({ accepts, settings });
 * // When the person sends a message:
 * const { messages } = session.getSnapshot();
 * const rendered = settings.rendered?.({ messages });
 * const localSettings = settings.read({ messages });
 * ```
 */
export function createAnswerUiSettings(): AnswerUiSettings {
  type Reporter = Parameters<AnswerUiSettings['track']>;
  const mounted = new Map<Reporter[0], Reporter[1]>();
  let sends = 0;
  // How many were sent once the person's nth message was. A place left from
  // another conversation is older than any use of a block of this one, and one
  // from before the page was loaded is empty.
  const sentAt: number[] = [];
  function since(place: number): SaidSince {
    const before = sentAt.slice(0, place);
    return (sent) => {
      let said = 0;
      while (before[place - 1 - said] > sent) said++;
      return said;
    };
  }
  return {
    read(turn) {
      let count: SaidSince | undefined;
      let replies: Set<string> | undefined;
      if (turn) {
        const history = historyBefore(turn);
        if (!history) return [];
        const place = questions(history);
        count = since(place);
        sentAt[place] = ++sends;
        // Later blocks may still be mounted. Keep them out of the limit.
        if (turn.target !== undefined)
          replies = new Set(history.filter((m) => m.role === 'assistant').map((m) => m.id));
      }
      const blocks: AnswerUiBlockSettings[] = [];
      for (const block of mounted.keys()) {
        const settings = block(count);
        if (settings && (!replies || replies.has(settings.message))) blocks.push(settings);
      }
      return blocks.slice(-BLOCKS);
    },
    rendered(turn) {
      const history = historyBefore(turn);
      if (!history) return;
      const reply = history.at(-1);
      if (reply?.role !== 'assistant' || !reply.id) return;
      const message = reply.id;
      const count = since(questions(history));
      const controls = new Set<AnswerUiControlKind>();
      let changed = false;
      for (const report of mounted.values()) {
        const live: AnswerUiRendered | undefined = report?.(message, count);
        if (live?.message !== message) continue;
        for (const kind of live.controls) controls.add(kind);
        changed ||= live.changed;
      }
      return controls.size ? { message, controls: [...controls], changed } : undefined;
    },
    track(block, report) {
      // The last one used moves to the end.
      mounted.delete(block);
      mounted.set(block, report);
      return () => {
        mounted.delete(block);
      };
    },
    sent: () => sends,
  };
}
