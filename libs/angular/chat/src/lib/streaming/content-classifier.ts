import { signal, untracked, type Signal } from '@angular/core';
import type { Spec } from '@json-render/core';
import { createPartialJsonParser } from '@cacheplane/partial-json';
import { a2uiMarker, classifyMessageContent, renderableSpec } from '@threadplane/content/messages';
import { createParseTreeStore, type ElementAccumulationState, type ParseTreeStore } from './parse-tree-store';
import { isTraceEnabled, trace } from './trace';

/** The detected format of accumulated assistant content, or pending while its prefix is incomplete. */
export type ContentType = 'pending' | 'markdown' | 'json-render' | 'a2ui';

/**
 * Accumulates assistant content and exposes its markdown, json-render, or A2UI
 * representation as signals. A2UI is recognized but not parsed: `a2uiSource`
 * is the content after the `---a2ui_JSON---` marker, for the chat's A2UI
 * renderer.
 */
export interface ContentClassifier {
  /**
   * Classifies the accumulated content. `phase` is the delivery phase of the
   * message and defaults to `'streaming'`. A change of phase classifies again
   * even when the content is the same: at `'complete'` nothing stays pending,
   * and JSON that cannot render as a spec becomes markdown.
   */
  update(content: string, phase?: 'streaming' | 'complete'): void;
  readonly type: Signal<ContentType>;
  readonly markdown: Signal<string>;
  /**
   * The tree materialized so far while `type` is `'json-render'`. It may not
   * be renderable yet; the chat shows it only once its root element has a type.
   */
  readonly spec: Signal<Spec | null>;
  readonly elementStates: Signal<Map<string, ElementAccumulationState>>;
  /** The content after the `---a2ui_JSON---` marker; empty unless `type` is `'a2ui'`. */
  readonly a2uiSource: Signal<string>;
  readonly streaming: Signal<boolean>;
  readonly errors: Signal<string[]>;
  dispose(): void;
}

/**
 * A classifier for a message the assistant did not write. Its content is
 * Markdown in every phase, whatever it starts with, so it is never parsed as a
 * spec and never read as an A2UI stream.
 *
 * @internal
 */
export function createPlainContentClassifier(): ContentClassifier {
  const markdown = signal('');
  const idle = <T>(value: T) => signal(value).asReadonly();
  return {
    update: content => untracked(() => markdown.set(content)),
    type: idle<ContentType>('markdown'),
    markdown: markdown.asReadonly(),
    spec: idle<Spec | null>(null),
    elementStates: idle(new Map<string, ElementAccumulationState>()),
    a2uiSource: idle(''),
    streaming: idle(false),
    errors: idle<string[]>([]),
    dispose: () => undefined,
  };
}

/**
 * Create a {@link ContentClassifier} — the streaming accumulator that inspects
 * an assistant message's content as it arrives and classifies it (markdown vs a
 * generative-UI/A2UI spec), exposing the parsed result and per-element state as
 * signals so the renderer can switch modes mid-stream.
 *
 * The decision is `classifyMessageContent` from `@threadplane/content/messages`,
 * the one React chat uses too.
 *
 * @returns A fresh {@link ContentClassifier}; call `dispose()` when done.
 * @example
 * ```ts
 * const cc = createContentClassifier();
 * effect(() => console.log(cc.type())); // 'pending' | 'markdown' | 'json-render' | 'a2ui'
 * cc.update(message.content, message.delivery.phase);
 * ```
 */
export function createContentClassifier(): ContentClassifier {
  const typeSignal = signal<ContentType>('pending');
  const markdownSignal = signal<string>('');
  const specSignal = signal<Spec | null>(null);
  const elementStatesSignal = signal<Map<string, ElementAccumulationState>>(new Map());
  const streamingSignal = signal<boolean>(false);
  const errorsSignal = signal<string[]>([]);
  const a2uiSourceSignal = signal('');

  let previousContent = '';
  let previousPhase: 'streaming' | 'complete' | undefined;
  let store: ParseTreeStore | null = null;
  /** How much of the content the JSON store has consumed. */
  let parsedLength = 0;

  /** Decide the content type from the shared classification. */
  function detectType(content: string, phase: 'streaming' | 'complete'): ContentType {
    const found = classifyMessageContent(content, phase);
    if (found.kind !== 'json-render') return found.kind;
    parseJson(content);
    // A completed candidate is a spec only if the tree parsed so far can
    // render. That keeps a truncated spec and turns other JSON into markdown.
    return phase === 'complete' && !renderableSpec(store?.spec()) ? 'markdown' : 'json-render';
  }

  /** Feed the JSON store what it has not seen. Content only grows between resets. */
  function parseJson(content: string): void {
    try {
      if (!store) {
        store = createParseTreeStore(createPartialJsonParser());
        // The parser starts at the brace, after any JSON whitespace.
        parsedLength = content.search(/[^ \t\n\r]/);
      }
      const delta = content.slice(parsedLength);
      parsedLength = content.length;
      if (delta) store.push(delta);
    } catch (err) {
      errorsSignal.update(prev => [...prev, err instanceof Error ? err.message : String(err)]);
    }
  }

  function syncJsonSignals(): void {
    if (!store) return;
    specSignal.set(store.spec());
    elementStatesSignal.set(store.elementStates());

    const spec = store.spec();
    if (spec) {
      streamingSignal.set(isStillStreaming());
    } else {
      streamingSignal.set(true);
    }
  }

  function isStillStreaming(): boolean {
    if (!store) return false;
    const states = store.elementStates();
    for (const state of states.values()) {
      if (state.streaming) return true;
    }
    const spec = store.spec();
    if (!spec || !spec.root || !spec.elements) return true;
    return false;
  }

  function clearJson(): void {
    store = null;
    parsedLength = 0;
    if (specSignal() !== null) specSignal.set(null);
    if (elementStatesSignal().size) elementStatesSignal.set(new Map());
  }

  function resetState(): void {
    typeSignal.set('pending');
    markdownSignal.set('');
    clearJson();
    streamingSignal.set(false);
    errorsSignal.set([]);
    a2uiSourceSignal.set('');
    previousPhase = undefined;
  }

  function update(content: string, phase: 'streaming' | 'complete' = 'streaming'): void {
    // Wrap in untracked() because this is called during template rendering
    // (via classifyMessage in ChatComponent's AI message template). Angular's
    // NG0600 forbids writing signals during change detection; untracked()
    // opts out of the reactive graph for this imperative push-based update.
    untracked(() => {
      // A same-id replacement can be longer than its streamed introduction
      // (e.g. the render tool replaces prose with an A2UI payload). Only
      // append-only content can reuse the existing classification and parser.
      if (!content.startsWith(previousContent)) {
        resetState();
      } else if (content === previousContent && phase === previousPhase) {
        return;
      }
      previousContent = content;
      previousPhase = phase;

      const type = detectType(content, phase);
      if (type !== 'json-render') clearJson();
      typeSignal.set(type);
      markdownSignal.set(type === 'markdown' ? content : '');
      a2uiSourceSignal.set(
        type === 'a2ui' ? content.slice(content.indexOf(a2uiMarker()) + a2uiMarker().length) : '',
      );
      if (type === 'json-render') syncJsonSignals();
      else streamingSignal.set(type === 'a2ui');

      if (isTraceEnabled()) {
        trace('classifier.update', { contentLength: content.length, type });
      }
    });
  }

  function dispose(): void {
    store = null;
  }

  return {
    update,
    type: typeSignal.asReadonly(),
    markdown: markdownSignal.asReadonly(),
    spec: specSignal.asReadonly(),
    elementStates: elementStatesSignal.asReadonly(),
    a2uiSource: a2uiSourceSignal.asReadonly(),
    streaming: streamingSignal.asReadonly(),
    errors: errorsSignal.asReadonly(),
    dispose,
  };
}
