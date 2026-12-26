import { signal } from '@angular/core';
import { createPartialMarkdownParser, type MarkdownNode } from '@cacheplane/partial-markdown';
import {
  classifyMessageContent, interactiveEligible, interactiveLimits, loadMessageParts,
} from '@threadplane/content/messages';
// An entry point of its own, so the import below is a module loaded on demand.
import type { ɵIntelligentUiRow, ɵOwnedIntelligentUi } from '@threadplane/angular/chat/intelligent-ui';
import type { Message } from '@threadplane/core';

type Runtime = () => ɵIntelligentUiRow;

// undefined: not asked for yet, or still loading. null: loading failed.
let runtime: Runtime | null | undefined;
let loading: Promise<void> | undefined;
const settled = signal(false);

/**
 * Loads what `<chat [intelligentUi]>` needs to show interactive blocks: the
 * parts tracker, the fence scanner and the block host. Chat calls this in
 * a browser, the first time a message that names the block language is one
 * the application accepts, so an application whose answers are Markdown and
 * ordinary code never downloads any of it. Every call returns the same
 * promise, which never rejects: after a failed load a fence stays an
 * ordinary code block.
 */
export function loadIntelligentUi(): Promise<void> {
  // Both at once: the block host and row logic, and the parts tracker.
  return (loading ??= Promise.all([import('@threadplane/angular/chat/intelligent-ui'), loadMessageParts()])
    .then(
      ([module, createParts]) => {
        // That entry point imports Angular alone, so it is handed the rest.
        const parts = {
          createParser: createPartialMarkdownParser, createParts,
          language: interactiveLimits().language, eligible: interactiveEligible, classify: classifyMessageContent,
          opens: opensInteractiveFence, arriving: arrivingFence,
        };
        runtime = () => module.ɵintelligentUiRow(parts);
      },
      () => { runtime = null; },
    )
    .then(() => settled.set(true)));
}

/**
 * Makes one row's view of its message, once the code has loaded. Read in a
 * reactive context: undefined until it has, which re-runs the reader when it
 * settles, and null when loading failed. Reading it loads nothing.
 */
export function intelligentUiRuntime(): Runtime | null | undefined {
  if (runtime === undefined) settled();
  return runtime;
}

interface Fence {
  variant?: string; language?: string | null; meta?: string | null; text?: string; status?: string;
}

/** The text after the last line ending, which may be a CR alone. */
function lastLine(content: string): string {
  return content.slice(Math.max(content.lastIndexOf('\n'), content.lastIndexOf('\r')) + 1);
}

/**
 * Whether streaming content ends in an opening fence that may still become a
 * block: its last line is three fence marks followed by nothing yet, or by a
 * prefix of the block language. The rule `@threadplane/content/messages`
 * applies for React chat.
 */
function opensInteractiveFence(content: string, language: string): boolean {
  const line = lastLine(content);
  const marks = line.slice(0, 3);
  // The parser allows spaces and tabs between the marks and the language.
  return (marks === '```' || marks === '~~~') && language.startsWith(line.slice(3).replace(/^[ \t]+/, ''));
}

/**
 * Whether the last fence of an authorized message stays out of the Markdown:
 * it is streaming and still empty, and it may be about to become a block.
 * Either its info string is a prefix of the block language, or it has none
 * yet and the content ends in the fence marks.
 */
function arrivingFence(node: MarkdownNode, content: string, language: string): boolean {
  const fence = node as Fence;
  if (fence.variant !== 'fenced' || fence.status !== 'streaming' || fence.text || fence.meta) return false;
  return fence.language
    ? language.startsWith(fence.language)
    : /^(?:```|~~~)[ \t]*$/.test(lastLine(content));
}

/**
 * Whether a message may host interactive blocks, decided without the code
 * that finds them: it is an assistant message, its content names the block
 * language (`'named'`) or, while it streams, ends in a fence that may still
 * name it (`'arriving'`), and the application accepts it. Undefined
 * otherwise, and such a message withholds nothing: its fences are code.
 */
export function hostsIntelligentUi(
  message: Message, content: string, renderer: { readonly accepts: (message: Message) => boolean },
): 'named' | 'arriving' | undefined {
  const { language } = interactiveLimits();
  const found = content.includes(language) ? 'named'
    : message.delivery.phase === 'streaming' && opensInteractiveFence(content, language) ? 'arriving' : undefined;
  return found && interactiveEligible(message) && renderer.accepts(message) === true ? found : undefined;
}

/**
 * What a row that hosts blocks shows while the code that finds them is not
 * there: its Markdown without the root fences that name the block language,
 * and without a last fence that may still name it, so program source is
 * never shown as code. Every other code block is shown. The raw content is
 * what Copy copies.
 */
export function pendingIntelligentUi(content: string): ɵOwnedIntelligentUi {
  const { language } = interactiveLimits();
  return {
    copyText: content,
    place: (children: readonly MarkdownNode[]) => {
      const last = children.length - 1;
      return children.map((child, index) => {
        if (child.type !== 'code-block') return child;
        const fence = child as Fence;
        return (fence.variant === 'fenced' && fence.language === language && !fence.meta) ||
          (index === last && arrivingFence(child, content, language)) ? null : child;
      });
    },
  };
}
