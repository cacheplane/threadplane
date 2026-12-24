import type { Type } from '@angular/core';
import type { InteractivePart } from '@threadplane/content/messages';
import type { Message } from '../../agent';

/**
 * What `<chat [intelligentUi]>` takes: the component that renders one
 * interactive block of an assistant message, and the application's decision
 * about which messages may host one.
 *
 * A block is a root-level fenced code block whose language is
 * `interactiveLimits().language` from `@threadplane/content/messages`. The
 * fence only locates a block. `accepts` is the authorization: return true only
 * for a message the application trusts by provenance, never because of what
 * its text says. Without a renderer, or for a message `accepts` refuses, the
 * fence stays an ordinary code block.
 *
 * The chat UI imports nothing from the engine that runs a block. Build the
 * renderer with the engine's own registration function.
 *
 * @experimental
 * @example
 * ```ts
 * protected readonly answers: ChatIntelligentUiRenderer = {
 *   component: AnswerBlockComponent,
 *   accepts: (message) => this.trusted().has(message.id),
 * };
 * // <chat [agent]="agent" [intelligentUi]="answers" />
 * ```
 */
export interface ChatIntelligentUiRenderer {
  /** A standalone component that takes the {@link ChatIntelligentUiInputs} inputs. */
  readonly component: Type<unknown>;
  /**
   * Whether this assistant message may host interactive blocks. Read in a
   * reactive context and asked again when the message object changes. When the
   * answer can change without a new message, read a signal inside it.
   */
  readonly accepts: (message: Message) => boolean;
  /** Passed unchanged to the component's `options` input. */
  readonly options?: unknown;
}

/**
 * The inputs `<chat>` sets on a {@link ChatIntelligentUiRenderer} component,
 * once for each interactive block. The component is created for a block's
 * `part.key` and kept while that key lasts, so a growing source arrives as a
 * new `part` on the same instance and a replaced source as a new instance.
 * It is not created while `part.phase` is `'incomplete'`; the chat shows
 * `labels.incomplete` instead.
 *
 * @experimental
 */
export interface ChatIntelligentUiInputs {
  /** The block: its key, source, phase and position. The source is untrusted. */
  readonly part: InteractivePart;
  /** The assistant message that contains the block. */
  readonly message: Message;
  /** The renderer's own `options`. */
  readonly options: unknown;
  /** Fallback strings, in English unless `<chat [intelligentUiLabels]>` sets them. */
  readonly labels: {
    /** Shown in place of a block that did not finish. */
    readonly incomplete: string;
    /** Shown in place of a block that could not be rendered. */
    readonly unavailable: string;
    /** The name of the control that renders a block again. */
    readonly retry: string;
  };
}
