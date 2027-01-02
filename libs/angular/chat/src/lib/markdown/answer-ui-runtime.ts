import { signal, type Signal } from '@angular/core';
import { createPartialMarkdownParser, type MarkdownCodeBlockNode, type MarkdownNode } from '@cacheplane/partial-markdown';
import {
  classifyMessageContent, answerUiEligible, answerUiLimits, loadMessageParts, namesAnswerUi,
} from '@threadplane/content/messages';
// An entry point of its own, so the import below is a module loaded on demand.
import type { ɵAnswerUiParts, ɵAnswerUiRow, ɵOwnedAnswerUi } from '@threadplane/angular/chat/answer-ui';
import type { Message } from '@threadplane/core';

type Runtime = () => ɵAnswerUiRow;

// undefined: not asked for yet, or still loading. null: late or failed.
const runtime = signal<Runtime | null | undefined>(undefined);
let loading: Promise<void> | undefined;

// Holds only a registration: the engine loads with the first block that runs.
let registration: ReturnType<ɵAnswerUiParts['load']> | undefined;
const load = () => (registration ??= import('@threadplane/answer-ui/angular/chat').then((module) => module.answerUi()));

/**
 * Loads what `<chat>` needs to show interactive blocks: the parts tracker,
 * the fence scanner and the block host. Chat calls this in a browser, the
 * first time a message that names the block language is one the application
 * accepts, so an application whose answers are Markdown and ordinary code
 * never downloads any of it. With `runs`, a block is about to use the built-in
 * renderer, which then loads at the same time; the block host asks for it
 * whenever it is not there. Every call returns the same promise, which never
 * rejects: after a failed load a fence stays an ordinary code block.
 */
export function loadAnswerUi(runs?: boolean): Promise<void> {
  if (loading) return loading;
  // The host must be able to offer Retry or Reload while the registration
  // loads. Start it alongside the host and let the host observe its result.
  if (runs) void load().catch(() => undefined);
  // A stalled tracker or host leaves the original code readable. A late
  // arrival still replaces it, even if no new message has arrived.
  const wait = setTimeout(() => runtime.set(null), 30_000);
  return (loading = Promise.all([
    import('@threadplane/angular/chat/answer-ui'), loadMessageParts(),
  ])
    .then(
      ([module, createParts]) => {
        // That entry point imports Angular alone, so it is handed the rest.
        const parts = {
          createParser: createPartialMarkdownParser, createParts,
          hosts: hostsAnswerUi, classify: classifyMessageContent, arriving: arrivingFence, load,
        };
        runtime.set(() => module.ɵanswerUiRow(parts));
      },
      (error) => {
        runtime.set(null);
        // Once: every call shares this promise. The error names the file, and
        // this file is part of every chat's first load, so the text is short.
        console.error('Interactive blocks did not load', error);
      },
    )
    .finally(() => clearTimeout(wait)));
}

/**
 * Makes one row's view of its message, once the code has loaded. Read in a
 * reactive context: undefined during the initial wait, null when the load
 * is late or failed, then a factory on success. Reading it loads nothing.
 */
export const answerUiRuntime: Signal<Runtime | null | undefined> = runtime;

const language = answerUiLimits().language;

/** Indented code and fences with metadata always remain ordinary Markdown. */
function isFence(node: MarkdownNode): node is MarkdownCodeBlockNode {
  return node.type === 'code-block' && node.variant === 'fenced' && !node.meta;
}

/**
 * Whether streaming content ends in an opening fence that may still become a
 * block: its last line is three fence marks followed by nothing yet, or by a
 * prefix of the block language. The rule `@threadplane/content/messages`
 * applies for React chat. With no language, nothing may follow the marks.
 */
function opensAnswerUiFence(content: string, prefix: string = language): boolean {
  // The text after the last line ending, which may be a CR alone.
  const line = content.slice(Math.max(content.lastIndexOf('\n'), content.lastIndexOf('\r')) + 1);
  // The parser allows spaces and tabs between the marks and the language.
  const marks = /^(?:```|~~~)[ \t]*/.exec(line);
  return !!marks && prefix.startsWith(line.slice(marks[0].length));
}

/**
 * Whether the last fence of an authorized message stays out of the Markdown:
 * it is streaming and still empty, and it may be about to become a block.
 * Either its info string is a prefix of the block language, or it has none
 * yet and the content ends in the fence marks.
 */
function arrivingFence(node: MarkdownNode, content: string): boolean {
  if (!isFence(node) || node.status !== 'streaming' || node.text) return false;
  return node.language
    ? language.startsWith(node.language)
    : opensAnswerUiFence(content, '');
}

/**
 * Whether a message may host interactive blocks, decided without the code
 * that finds them: it is an assistant message, its content names the block
 * language (`'named'`) or, while it streams, ends in a fence that may still
 * name it (`'arriving'`), and the application accepts it. Undefined
 * otherwise, and such a message withholds nothing: its fences are code.
 */
export function hostsAnswerUi(
  message: Message, content: string, renderer: { readonly accepts?: (message: Message) => boolean } | undefined,
): 'named' | 'arriving' | undefined {
  const found = namesAnswerUi(content) ? 'named'
    : message.delivery.phase === 'streaming' && opensAnswerUiFence(content) ? 'arriving' : undefined;
  return found && answerUiEligible(message) && (!renderer?.accepts || renderer.accepts(message) === true) ? found : undefined;
}

/**
 * What a row that hosts blocks shows while the code that finds them is not
 * there: its Markdown without the root fences that name the block language,
 * and without a last fence that may still name it, so program source is
 * never shown as code. Every other code block is shown. The raw content is
 * what Copy copies.
 */
export function pendingAnswerUi(content: string): ɵOwnedAnswerUi {
  return {
    copyText: content,
    place: children => children.map((child, index) =>
      (isFence(child) && namesAnswerUi(child.language, true)) ||
      (index === children.length - 1 && arrivingFence(child, content)) ? null : child),
  };
}
