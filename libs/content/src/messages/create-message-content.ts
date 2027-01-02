import type {
  AgentSnapshot,
  Message,
  ToolCall,
  ToolContract,
} from '@threadplane/core';
import { createMarkdown } from '../markdown/create-markdown.js';
import type { MessageParts } from './create-message-parts.js';
import {
  answerUiEligible,
  namesAnswerUi,
  opensAnswerUiFence,
  withholdAnswerUi,
} from './answer-ui-policy.js';
import { loadMessageParts } from './load-message-parts.js';
import {
  presentMessage,
  type MessagePresentation,
} from './present-message.js';
import type {
  Markdown,
  MarkdownDocument,
  MarkdownSnapshot,
} from '../markdown/types.js';

/**
 * The reasoning of one agent turn. A turn that reasons, calls a tool and
 * reasons again produces several assistant messages; this joins their
 * reasoning so a transcript can show it once.
 */
export interface ReasoningRun {
  /** The steps' reasoning in order, separated by blank lines. */
  readonly snapshot: MarkdownSnapshot;
  /** How many assistant messages contributed reasoning. */
  readonly steps: number;
  /** The measured durations added up; absent when no step reported one. */
  readonly durationMs?: number;
}

/** One transcript row. Unchanged rows keep their identity across projections. */
export interface MessageRow<
  TTools extends { [K in keyof TTools]: ToolContract } = Record<
    string,
    ToolContract
  >
> {
  readonly id: string;
  readonly role: Message['role'];
  readonly message: Message;
  readonly markdown: MarkdownSnapshot;
  /**
   * How the message is shown: format, placement, ordered parts and Copy text.
   * Always set. `markdown` stays the whole-document snapshot.
   *
   * @experimental
   */
  readonly presentation: MessagePresentation;
  /** Independently owned backend reasoning; absent for omitted or empty text. */
  readonly reasoning?: MarkdownSnapshot;
  /**
   * Present on the first reasoning row of a turn only. Later reasoning rows of
   * the same turn, separated from it by nothing but tool messages, are counted
   * here and carry no run of their own. Text ends a run: a later step after it
   * starts another.
   */
  readonly reasoningRun?: ReasoningRun;
  readonly toolCalls: readonly ToolCall<TTools>[];
}

/** Owns per-message Markdown parsers and projects agent snapshots into reusable transcript rows. */
export interface MessageContent<
  TTools extends { [K in keyof TTools]: ToolContract } = Record<
    string,
    ToolContract
  >
> {
  /**
   * Pure and idempotent: identical messages and tool calls return the same
   * array, as long as the `answerUi` option answers the same for each.
   */
  project(snapshot: AgentSnapshot<TTools>): readonly MessageRow<TTools>[];
  /**
   * Calls `listener` when projecting the same snapshot again would return
   * different rows. Without `parts`, the first authorized block starts
   * loading the tracker. The listener runs when the tracker arrives,
   * fails or takes 30 seconds to load, whichever comes first. After a
   * timeout the fences appear as code. Keep listening for a second call
   * if the tracker later arrives and the blocks become interactive.
   * Pass `parts` for a single, synchronous projection. Returns a function
   * that removes the listener.
   * Absent on a projector that never changes its answer by itself.
   *
   * @experimental
   */
  readonly subscribe?: (listener: () => void) => () => void;
  /** Releases every Markdown owner. Returned rows stay readable. */
  dispose(): void;
}

/** Options for a transcript projection. */
export interface MessageContentOptions {
  /**
   * Opt in by trusted provenance. Never infer permission from model text.
   * Called on every projection, for each message that passes
   * `answerUiEligible` and whose content names the interactive language
   * or, while it streams, ends in a line of fence marks that may become it
   * (which the closing line of an ordinary code block is too). A selected message's
   * designated fences become interactive parts of `row.presentation`. The
   * answer may change for an unchanged message: one selected later gains its
   * parts, and one no longer selected renders as plain Markdown.
   *
   * Without `parts`, the code that tracks the parts is loaded the first time
   * a selected message names the language. Until it arrives, the row's
   * presentation is one Markdown part with the designated fences left out,
   * so the block is neither code nor a part. After 30 seconds the fences
   * appear as code until the tracker arrives. `subscribe` reports both
   * changes. That first projection is the same in every process,
   * whatever was loaded before. A caller that projects once, such as a
   * server render or an export, passes `parts`.
   *
   * @experimental
   */
  readonly answerUi?: (message: Message) => boolean;
  /**
   * Makes the tracker of one message: `createMessageParts` from
   * `@threadplane/content/message-parts`, or the function
   * `loadMessageParts()` resolves to. With it every projection is complete
   * and synchronous: a selected message has its interactive parts from the
   * first call, nothing is loaded and `subscribe` never calls back. Importing
   * `createMessageParts` puts the tracker in the application's first
   * download, which is what leaving this out avoids.
   *
   * @experimental
   * @example
   * ```ts
   * import { createMessageParts } from '@threadplane/content/message-parts';
   *
   * const content = createMessageContent({
   *   answerUi: (message) => trusted.has(message.id),
   *   parts: createMessageParts,
   * });
   * const rows = content.project(snapshot); // blocks included
   * ```
   */
  readonly parts?: () => MessageParts;
  /** @internal Test seam. */
  readonly markdownFactory?: typeof createMarkdown;
}

/** Thinking is over once the step writes text or calls a tool, not when its answer ends. */
const thinkingPhase = (step: Message): MarkdownDocument['phase'] =>
  step.content.trim() || step.toolCallIds?.length
    ? 'complete'
    : step.delivery.phase;

let told = false;
/** Once for the page, not for each projector: they all share one import. */
function reportTracker(error: unknown): void {
  if (told) return;
  told = true;
  console.error(
    '@threadplane/content: the module that finds interactive blocks did not load, so their programs are shown as code.',
    error
  );
}

/** Creates a transcript projector that preserves unchanged row identities and releases parsers for removed messages. */
export function createMessageContent<
  TTools extends { [K in keyof TTools]: ToolContract } = Record<
    string,
    ToolContract
  >
>(options: MessageContentOptions = {}): MessageContent<TTools> {
  const factory = options.markdownFactory ?? createMarkdown;
  const owners = new Map<string, Markdown>();
  const reasoningOwners = new Map<string, Markdown>();
  const runOwners = new Map<string, Markdown>();
  const all = [owners, reasoningOwners, runOwners];
  const trackers = new Map<string, MessageParts>();
  // How each message the application selected is presented: by its tracker,
  // or, until the tracker has loaded, as Markdown with its fences withheld.
  type Mode = 'tracked' | 'withheld';
  let selected = new Map<string, Mode>();
  const listeners = new Set<() => void>();
  let watching = false;
  let wait: ReturnType<typeof setTimeout> | undefined;
  // This projector's own tracker factory: handed in, or loaded on first use.
  // undefined: not here yet. null: late or failed. Never read from module
  // state, so a projection is the same in a process that loaded it before.
  let create: (() => MessageParts) | null | undefined = options.parts;
  const arrived = (): void => {
    if (!disposed) for (const listener of [...listeners]) listener();
  };
  const select = (message: Message): Mode | undefined => {
    if (!options.answerUi || !answerUiEligible(message)) return undefined;
    const tagged = namesAnswerUi(message.content);
    // A last line that is an opening fence may still name the language.
    // Asking now keeps that fence out of the Markdown before it does.
    if (
      !tagged &&
      !(
        message.delivery.phase === 'streaming' &&
        opensAnswerUiFence(message.content)
      )
    )
      return undefined;
    if (options.answerUi(message) !== true) return undefined;
    if (create) return 'tracked';
    // Without the tracker a designated fence stays ordinary code.
    if (create === null) return undefined;
    if (tagged && !watching) {
      watching = true;
      // Even an answer consisting of just one fence must become readable.
      // Leave the shared import in flight so a late arrival still upgrades it.
      wait = setTimeout(() => {
        create = null;
        arrived();
      }, 30_000);
      loadMessageParts().then(
        (loaded) => {
          clearTimeout(wait);
          create = loaded;
          arrived();
        },
        (error) => {
          clearTimeout(wait);
          reportTracker(error);
          if (create === null) return;
          create = null;
          arrived();
        }
      );
    }
    return 'withheld';
  };
  const projectMarkdown = (
    collection: Map<string, Markdown>,
    id: string,
    document: MarkdownDocument
  ): MarkdownSnapshot => {
    let owner = collection.get(id);
    if (!owner) {
      owner = factory(document, { violationPolicy: 'rebuild' });
      collection.set(id, owner);
    } else {
      const accepted = owner.getSnapshot().document;
      if (
        accepted.generation !== document.generation ||
        accepted.phase !== document.phase ||
        accepted.content !== document.content
      )
        owner.update(document);
    }
    return owner.getSnapshot();
  };
  let rows: readonly MessageRow<TTools>[] = Object.freeze([]);
  let messages: readonly Message[] | undefined;
  let toolCalls: readonly ToolCall<TTools>[] | undefined;
  let disposed = false;
  return {
    project(snapshot) {
      const next = snapshot as {
        readonly messages: readonly Message[];
        readonly toolCalls: readonly ToolCall<TTools>[];
      };
      const projectedCalls = next.toolCalls;
      if (disposed) return rows;
      const answers = new Map<string, Mode>();
      for (const message of next.messages) {
        const answer = select(message);
        if (answer !== undefined) answers.set(message.id, answer);
      }
      const earlier = selected;
      selected = answers;
      if (
        next.messages === messages &&
        next.toolCalls === toolCalls &&
        earlier.size === answers.size &&
        [...answers].every(([id, answer]) => earlier.get(id) === answer)
      )
        return rows;
      const present = new Set(next.messages.map((message) => message.id));
      for (const collection of all) {
        for (const [id, owner] of collection) {
          if (present.has(id)) continue;
          owner.dispose();
          collection.delete(id);
        }
      }
      for (const id of trackers.keys())
        if (!present.has(id)) trackers.delete(id);
      const previous = new Map(rows.map((row) => [row.id, row]));
      // A run starts at a reasoning step that does not continue an earlier one
      // and takes every later reasoning step reached through tool messages only.
      // Text ends it: a later step thinks after that text, and shows there.
      const runs = new Map<string, Message[]>();
      let open: Message[] | undefined;
      for (const message of next.messages) {
        if (message.role === 'tool') continue;
        if (message.role === 'assistant' && message.reasoning) {
          if (open) open.push(message);
          else runs.set(message.id, (open = [message]));
          if (message.content.trim()) open = undefined;
        } else open = undefined;
      }
      for (const [id, owner] of runOwners) {
        if ((runs.get(id)?.length ?? 0) > 1) continue;
        owner.dispose();
        runOwners.delete(id);
      }
      const projected = next.messages.map((message): MessageRow<TTools> => {
        const document = {
          generation: message.delivery.generation,
          phase: message.delivery.phase,
          content: message.content,
        };
        const markdown = projectMarkdown(owners, message.id, document);
        let reasoning: MarkdownSnapshot | undefined;
        if (message.reasoning !== undefined && message.reasoning.length > 0) {
          reasoning = projectMarkdown(reasoningOwners, message.id, {
            generation: `${message.delivery.generation}:reasoning`,
            phase: thinkingPhase(message),
            content: message.reasoning,
          });
        } else {
          reasoningOwners.get(message.id)?.dispose();
          reasoningOwners.delete(message.id);
        }
        const steps = runs.get(message.id);
        let reasoningRun: ReasoningRun | undefined;
        if (steps && reasoning) {
          const last = steps[steps.length - 1];
          const measured = steps
            .map((step) => step.reasoningDurationMs)
            .filter(
              (duration): duration is number =>
                typeof duration === 'number' && Number.isFinite(duration)
            );
          const durationMs = measured.length
            ? measured.reduce((total, duration) => total + duration, 0)
            : undefined;
          const snapshot =
            steps.length === 1
              ? reasoning
              : projectMarkdown(runOwners, message.id, {
                  // The first step names the document, so steps joining later
                  // extend it instead of replacing it, the second one too.
                  generation: reasoning.document.generation,
                  phase: thinkingPhase(last),
                  content: steps.map((step) => step.reasoning).join('\n\n'),
                });
          const before = previous.get(message.id)?.reasoningRun;
          reasoningRun =
            before?.snapshot === snapshot &&
            before.steps === steps.length &&
            before.durationMs === durationMs
              ? before
              : Object.freeze({
                  snapshot,
                  steps: steps.length,
                  ...(durationMs === undefined ? {} : { durationMs }),
                });
        }
        const calls = projectedCalls.filter(
          (call) =>
            message.toolCallIds?.includes(call.id) ||
            message.toolCallId === call.id
        );
        const old = previous.get(message.id);
        const answer = answers.get(message.id);
        const answered = answer === earlier.get(message.id);
        if (
          answered &&
          old?.message === message &&
          old.markdown === markdown &&
          old.reasoning === reasoning &&
          old.reasoningRun === reasoningRun &&
          old.toolCalls.length === calls.length &&
          calls.every((call, index) => call === old.toolCalls[index])
        )
          return old;
        let presentation = old?.presentation;
        if (
          !presentation ||
          !answered ||
          old?.message !== message ||
          old.markdown !== markdown
        ) {
          let tracker = trackers.get(message.id);
          const make = answer === 'tracked' ? create : undefined;
          if (make && !tracker) trackers.set(message.id, (tracker = make()));
          // A tracker that is not asked sees its blocks go away.
          if (!make) tracker?.update(markdown, message, false);
          const next = presentMessage(
            message,
            answer === 'withheld' ? withholdAnswerUi(markdown) : markdown,
            make ? tracker : undefined
          );
          // A tracker returns the same array while no part changed.
          presentation =
            presentation &&
            presentation.parts === next.parts &&
            presentation.format === next.format &&
            presentation.placement === next.placement &&
            presentation.surface === next.surface &&
            presentation.copyText === next.copyText
              ? presentation
              : next;
        }
        return Object.freeze({
          id: message.id,
          role: message.role,
          message,
          markdown,
          presentation,
          ...(reasoning === undefined ? {} : { reasoning }),
          ...(reasoningRun === undefined ? {} : { reasoningRun }),
          toolCalls: Object.freeze(calls),
        });
      });
      if (
        projected.length !== rows.length ||
        projected.some((row, index) => row !== rows[index])
      )
        rows = Object.freeze(projected);
      messages = next.messages;
      toolCalls = next.toolCalls;
      return rows;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(wait);
      listeners.clear();
      for (const collection of all) {
        for (const owner of collection.values()) owner.dispose();
        collection.clear();
      }
      trackers.clear();
    },
  };
}
