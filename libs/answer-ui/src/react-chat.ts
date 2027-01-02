'use client';

import {
  createElement,
  Fragment,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefCallback,
} from 'react';
import type { AnswerUiBindingOptions } from './binding.js';
import type { AnswerUiPart } from './part-feed.js';
import type { AnswerUiComponents, AnswerUiBlockProps } from './view/react.js';
import type { AnswerUiLabels } from './view/labels.js';
import {
  chatLabels,
  chatOptions,
  createPreload,
  RELOAD,
  reloadHost,
  reportRenderer,
  UNLOADED,
  waitForRenderer,
} from './preload.js';
import { chatSettings, type AnswerUiSettings, type SyncControls } from './settings.js';

export type { AnswerUiSources, TraceField } from './api.js';
export type { AnswerUiBindingOptions, AnswerUiEvent, WorkerPolicy } from './binding.js';
export type { AnswerUiPart } from './part-feed.js';
export type { AnswerUiComponents } from './view/react.js';
export type { RangeControl } from './view/range.js';
export type { AnswerUiLabels } from './view/labels.js';
export {
  createAnswerUiSettings,
  type AnswerUiBlockSettings,
  type AnswerUiControl,
  type AnswerUiControlKind,
  type AnswerUiRendered,
  type AnswerUiSettings,
  type AnswerUiTurn,
  type SyncControls,
} from './settings.js';

// The renderer, the feed and everything behind them load with the first
// authorized block. A transcript without one never asks for this module.
const Block = lazy(() =>
  import('./view/react.js').then(
    (m) => ({ default: m.AnswerUiBlock }),
    (error) => {
      reportRenderer(error);
      return { default: Unloaded };
    }
  )
);

function failure(status: string, button: string, onClick: () => void, ref?: RefCallback<HTMLButtonElement>) {
  return createElement(
    'div',
    { className: 'tp-answer-ui' },
    createElement(
      'p',
      { className: 'tp-answer-ui__status', role: 'status' },
      status
    ),
    createElement(
      'button',
      {
        type: 'button',
        className: 'tp-answer-ui__retry',
        style: { minHeight: 44 },
        ref,
        onClick,
      },
      button
    )
  );
}

// Neither the browser nor `lazy` asks for a failed import twice.
function Unloaded({ labels, options }: AnswerUiBlockProps) {
  return failure(
    labels?.unloaded ?? UNLOADED,
    labels?.reload ?? RELOAD,
    () => reloadHost(options)
  );
}

// Suspense keeps listening to the original import through each wait. Its
// settlement replaces this fallback and cancels any outstanding timer.
function Pending({ labels, retry }: {
  labels: Partial<AnswerUiLabels>;
  retry: RefCallback<HTMLButtonElement>;
}) {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(
    () => timedOut ? undefined : waitForRenderer(() => setTimedOut(true)),
    [timedOut]
  );
  if (timedOut) return failure(
    labels.unavailable ?? 'This interactive block is unavailable.',
    labels.retry ?? 'Retry',
    () => setTimedOut(false),
    retry
  );
  // The style sheet comes with the renderer, so this keeps its own room.
  // It is no status: the renderer's placeholder announces the wait.
  return createElement(
    'div',
    { className: 'tp-answer-ui', 'aria-busy': true, style: { minHeight: 96 } },
    createElement(
      'div',
      { className: 'tp-answer-ui__skeleton' },
      labels.loading ?? 'Loading interactive block'
    )
  );
}

function Deferred(props: AnswerUiBlockProps) {
  // Keep a place before the controls across both Retry and late settlement.
  const start = useRef<HTMLSpanElement>(null);
  const retry = useCallback((button: HTMLButtonElement | null) => () => {
    if (button && button.ownerDocument.activeElement === button)
      start.current?.focus({ preventScroll: true });
  }, []);
  return createElement(
    Fragment,
    null,
    createElement('span', { tabIndex: -1, ref: start }),
    createElement(
      Suspense,
      { fallback: createElement(Pending, { labels: props.labels ?? {}, retry }) },
      createElement(Block, props)
    )
  );
}

/** The strings chat hands a block renderer. */
export interface AnswerUiSlotLabels {
  readonly incomplete: string;
  readonly unavailable: string;
  readonly retry: string;
  /** Beside a block of an earlier message, which has not run. Chat shows it. */
  readonly waiting?: string;
  /** The control that runs such a block. Chat shows it. */
  readonly run?: string;
}
/** What the chat passes for one interactive block. */
export interface AnswerUiSlotProps<M> {
  readonly part: AnswerUiPart;
  readonly message: M;
  readonly labels: AnswerUiSlotLabels;
  /** @internal Supplied by Chat, never by a message. */
  readonly answerUiControls?: unknown;
}

/** Options for `answerUi()` that control which blocks React chat runs and how it renders them. */
export interface AnswerUiOptions<M, P = never> {
  /**
   * The authorization. Return true only for a message the application trusts
   * by provenance, never because of what its text says. Its answer decides
   * alone: an accepted block runs at once, and any other stays code.
   *
   * Leave it out for the chat's own rule: a block runs by itself in a reply
   * this page saw arrive, and waits for a click in any other message.
   */
  readonly accepts?: (message: M) => boolean;
  /** Replace selected controls of the default renderer. */
  readonly components?: Omit<AnswerUiComponents, 'sources'>;
  /** Return only evidence this particular message and block may show. */
  readonly sources?: (messageId: string, block: number) => import('./api.js').AnswerUiSources | undefined;
  /** Replaces the chat's strings for these blocks. */
  readonly labels?: Partial<AnswerUiLabels>;
  /**
   * False says nothing beside a control whose change the answer undid, for
   * an application that tells people itself.
   */
  readonly notices?: boolean;
  /**
   * Worker policy and runtime loader for every block. Keep it stable.
   * `workers` chooses how blocks hold their workers. Left out, chat blocks
   * are `'managed'`: a block keeps a dedicated worker while it is on screen,
   * and off screen its state is saved in memory and restored on return.
   * `'visible'` waits to start each worker until the block enters view.
   * `'always'` keeps every worker for as long as its block is mounted, and
   * `'pooled'` shares two workers among all blocks. See `WorkerPolicy`.
   *
   * @example
   * ```tsx
   * const slot = answerUi({ options: { workers: 'always' } });
   * ```
   */
  readonly options?: AnswerUiBindingOptions;
  /**
   * An app-owned store remains manual unless you explicitly opt into sync.
   * Remove the app's submit-time read when transferring ownership to Chat.
   */
  readonly settings?: AnswerUiSettings;
  /** Sync public controls on explicit turns with a verified receiver. Defaults
   * to true without a manual store. False keeps rendering local. */
  readonly syncControls?: SyncControls;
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
   * const slot = answerUi({ parts: createMessageParts });
   * ```
   */
  readonly parts?: () => P;
}
/** The value of `generativeUi.answerUi` in `@threadplane/react/chat`. */
export interface AnswerUiSlot<M, P = never> {
  /** Present only when the registration was given `accepts`. */
  readonly accepts?: (message: M) => boolean;
  /** Present only when the registration was given `parts`. */
  readonly parts?: () => P;
  readonly render: (props: AnswerUiSlotProps<M>) => ReactNode;
  readonly labels?: Partial<AnswerUiSlotLabels>;
}

/**
 * Register Answer UI with stock React chat:
 * `generativeUi={{ answerUi: answerUi() }}`. Calling
 * this loads nothing. The renderer, the compiler, the runtime and the guest
 * engine start loading together when chat hands over the first authorized
 * block, which is when its fence opens. A transcript without such a block
 * loads none of them.
 */
export function answerUi<M extends { readonly id: string }, P = never>(
  options: AnswerUiOptions<M, P> & { readonly accepts: (message: M) => boolean }
): AnswerUiSlot<M, P> & { readonly accepts: (message: M) => boolean };
export function answerUi<M extends { readonly id: string }, P = never>(
  options?: AnswerUiOptions<M, P>
): AnswerUiSlot<M, P>;
export function answerUi<M extends { readonly id: string }, P = never>(
  options: AnswerUiOptions<M, P> = {}
): AnswerUiSlot<M, P> {
  const { accepts, components, labels, notices, parts } = options;
  const binding = chatOptions(options.options);
  const preload = createPreload(binding);
  function render(props: AnswerUiSlotProps<M>): ReactNode {
    // A block that did not finish has nothing to compile or run.
    if (props.part.phase !== 'incomplete') preload();
    const merged: Partial<AnswerUiLabels> = labels
      ? { ...props.labels, ...labels }
      : props.labels;
    return createElement(Deferred, {
      part: props.part,
      // A block key is unique only within its message.
      rowId: props.message.id,
      components: options.sources || (components && 'sources' in components)
        ? { ...components, sources: options.sources?.(props.message.id, props.part.index) }
        : components,
      labels: merged,
      notices,
      options: binding,
      ...chatSettings(options, props.answerUiControls, props.message, props.part),
    });
  }
  return {
    ...(accepts ? { accepts } : {}),
    render,
    ...(parts ? { parts } : {}),
    ...chatLabels(labels),
  };
}
