'use client';

import {
  createElement,
  lazy,
  Suspense,
  type ReactNode,
} from 'react';
import type { AnswerBindingOptions } from './binding.js';
import type { InteractivePart } from './part-feed.js';
import type { AnswerComponents } from './view/react.js';
import type { AnswerLabels } from './view/labels.js';
import { chatOptions, createPreload } from './preload.js';
import type { AnswerSettings } from './settings.js';

export type { AnswerBindingOptions, WorkerPolicy } from './binding.js';
export type { InteractivePart } from './part-feed.js';
export type { AnswerComponents } from './view/react.js';
export type { RangeControl } from './view/range.js';
export type { AnswerLabels } from './view/labels.js';
export {
  createAnswerSettings,
  type AnswerBlockSettings,
  type AnswerControl,
  type AnswerSettings,
} from './settings.js';

// The renderer, the feed and everything behind them load with the first
// authorized block. A transcript without one never asks for this module.
const Block = lazy(() =>
  import('./view/react.js').then((m) => ({ default: m.IntelligentAnswer }))
);

/** The strings chat hands a block renderer. */
export interface IntelligentUiLabels {
  readonly incomplete: string;
  readonly unavailable: string;
  readonly retry: string;
}
/** What the chat passes for one interactive block. */
export interface IntelligentUiPartProps<M> {
  readonly part: InteractivePart;
  readonly message: M;
  readonly labels: IntelligentUiLabels;
}
export interface IntelligentUiOptions<M, P = never> {
  /**
   * The authorization. Return true only for a message the application trusts
   * by provenance, never because of what its text says.
   */
  readonly accepts: (message: M) => boolean;
  /** Replace selected controls of the default renderer. */
  readonly components?: AnswerComponents;
  /** Replaces the chat's strings for these blocks. */
  readonly labels?: Partial<AnswerLabels>;
  /**
   * Worker policy and runtime loader for every block. Keep it stable.
   * `workers` chooses how blocks hold their workers. Left out, chat blocks
   * are `'managed'`: a block keeps a dedicated worker while it is on screen,
   * and off screen its state is saved in memory and restored on return.
   * `'always'` keeps every worker for as long as its block is mounted, and
   * `'pooled'` shares two workers among all blocks. See `WorkerPolicy`.
   *
   * @example
   * ```tsx
   * const slot = intelligentUi({ accepts, options: { workers: 'always' } });
   * ```
   */
  readonly options?: AnswerBindingOptions;
  /**
   * Remembers where people leave the controls of these blocks, for the next
   * message. Left out, nothing is remembered. See `createAnswerSettings`.
   */
  readonly settings?: AnswerSettings;
  /**
   * `createMessageParts` from `@threadplane/content/message-parts`, handed
   * to chat unchanged as the slot's `parts`. Leave it out and chat loads the
   * block tracker the first time an authorized message names the block
   * language, so the first render of such a message is its prose with the
   * fence withheld. Set it when the first render has to hold the blocks: a
   * server render, a static export, or rows that are projected once. The
   * tracker is then part of the first download. The renderer, the compiler
   * and the worker still load with the first block. `Chat`'s default
   * projector reads it once for each session; a `Chat` with its own
   * `content` projector ignores it, so give that projector `parts` instead.
   *
   * @example
   * ```tsx
   * import { createMessageParts } from '@threadplane/content/message-parts';
   *
   * const slot = intelligentUi({ accepts, parts: createMessageParts });
   * ```
   */
  readonly parts?: () => P;
}
/** The value of `generativeUi.intelligentUi` in `@threadplane/react/chat`. */
export interface IntelligentUiSlot<M, P = never> {
  readonly accepts: (message: M) => boolean;
  /** Present only when the registration was given `parts`. */
  readonly parts?: () => P;
  readonly render: (props: IntelligentUiPartProps<M>) => ReactNode;
  readonly labels?: Partial<IntelligentUiLabels>;
}

/**
 * Register Intelligent UI with stock React chat:
 * `generativeUi={{ intelligentUi: intelligentUi({ accepts }) }}`. Calling
 * this loads nothing. The renderer, the compiler, the runtime and the guest
 * engine start loading together when chat hands over the first authorized
 * block, which is when its fence opens. A transcript without such a block
 * loads none of them.
 */
export function intelligentUi<M extends { readonly id: string }, P = never>(
  options: IntelligentUiOptions<M, P>
): IntelligentUiSlot<M, P> {
  const { accepts, components, labels, parts, settings } = options;
  const binding = chatOptions(options.options);
  const preload = createPreload(binding);
  function render(props: IntelligentUiPartProps<M>): ReactNode {
    // A block that did not finish has nothing to compile or run.
    if (props.part.phase !== 'incomplete') preload();
    const merged: Partial<AnswerLabels> = labels
      ? { ...props.labels, ...labels }
      : props.labels;
    return createElement(
      Suspense,
      {
        fallback: createElement(
          'div',
          { className: 'tp-answer', 'aria-busy': true },
          createElement('div', {
            className: 'tp-answer__skeleton',
            role: 'status',
            'aria-label': merged.loading ?? 'Loading interactive block',
          })
        ),
      },
      createElement(Block, {
        part: props.part,
        // A block key is unique only within its message.
        rowId: props.message.id,
        components,
        labels: merged,
        options: binding,
        settings,
      })
    );
  }
  return {
    accepts,
    render,
    ...(parts ? { parts } : {}),
    ...(labels
      ? {
          labels: Object.fromEntries(
            (['incomplete', 'unavailable', 'retry'] as const).flatMap((key) =>
              labels[key] === undefined ? [] : [[key, labels[key]]]
            )
          ),
        }
      : {}),
  };
}
