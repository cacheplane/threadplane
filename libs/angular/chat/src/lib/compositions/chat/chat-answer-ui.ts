import type { Type } from '@angular/core';
import type { AnswerUiPart } from '@threadplane/content/messages';
import type { Message } from '../../agent';

/**
 * What `<chat [answerUi]>` takes to replace its built-in renderer: the
 * component that renders one interactive block of an assistant message, and,
 * when the application wants to decide itself, which messages may host one.
 *
 * A block is a root-level fenced code block whose language is
 * `answerUiLimits().language` from `@threadplane/content/messages`. The
 * fence only locates a block. `answerUi()` of the Answer UI package makes the
 * same value with the built-in renderer and settings of your own.
 *
 * @experimental
 * @example
 * ```ts
 * protected readonly answers: ChatAnswerUiRenderer = {
 *   component: AnswerBlockComponent,
 *   accepts: (message) => this.trusted().has(message.id),
 * };
 * // <chat [agent]="agent" [answerUi]="answers" />
 * ```
 */
export interface ChatAnswerUiRenderer {
  /** A standalone component that takes the {@link ChatAnswerUiInputs} inputs. */
  readonly component: Type<unknown>;
  /**
   * Whether this assistant message may host interactive blocks. The answer is
   * the authorization: the blocks of an accepted message run at once, and
   * those of any other stay ordinary code. Return true only for a message the
   * application trusts by provenance, never because of what its text says.
   * Read in a reactive context and asked again when the message object
   * changes. When the answer can change without a new message, read a signal
   * inside it.
   *
   * Leave it out for chat's own rule: a block runs by itself in a reply this
   * page saw arrive, and waits for a click in any other message.
   */
  readonly accepts?: (message: Message) => boolean;
  /** Passed unchanged to the component's `options` input. */
  readonly options?: unknown;
  /** Replaces chat's English strings. `<chat [answerUiLabels]>` goes before it. */
  readonly labels?: Partial<ChatAnswerUiInputs['labels']>;
}

/**
 * The inputs `<chat>` sets on a {@link ChatAnswerUiRenderer} component,
 * once for each interactive block. The component is created for a block's
 * `part.key` and kept while that key lasts, so a growing source arrives as a
 * new `part` on the same instance and a replaced source as a new instance.
 * It is not created while `part.phase` is `'incomplete'`; the chat shows
 * `labels.incomplete` instead. A finished block keeps its instance when its
 * run is stopped or fails.
 *
 * @experimental
 */
export interface ChatAnswerUiInputs {
  /** The block: its key, source, phase and position. The source is untrusted. */
  readonly part: AnswerUiPart;
  /** The assistant message that contains the block. */
  readonly message: Message;
  /** The renderer's own `options`. */
  readonly options: unknown;
  /** Fallback strings, in English unless `<chat [answerUiLabels]>` or the renderer's `labels` set them. */
  readonly labels: {
    /** Shown in place of a block that did not finish. */
    readonly incomplete: string;
    /** Shown in place of a block that could not be rendered. */
    readonly unavailable: string;
    /** The name of the control that renders a block again. */
    readonly retry: string;
    /**
     * Shown in place of a block that waits for a click, since its message was
     * there before this page saw it. Chat's own text is "This interactive
     * block has not run yet."
     */
    readonly waiting?: string;
    /** The name of the control that runs such a block. Chat's own text is "Run". */
    readonly run?: string;
    /**
     * Shown while the built-in renderer loads. Chat's own text is "Loading
     * interactive block". This one and the two below are read from
     * `<chat [answerUiLabels]>`.
     */
    readonly loading?: string;
    /**
     * Shown in place of a block when a file it needs did not load. Chat's own
     * text is "Part of this page did not load. Reload the page to use this
     * interactive block."
     */
    readonly unloaded?: string;
    /** The name of the control that reloads the page. Chat's own text is "Reload page". */
    readonly reload?: string;
  };
}
