import type { Type } from '@angular/core';
import type { MarkdownNode, PartialMarkdownParser } from '@cacheplane/partial-markdown';
import type { MarkdownSnapshot } from '@threadplane/content/markdown';
import type {
  ContentClassification,
  InteractivePart,
  MessageParts,
} from '@threadplane/content/messages';
import type { Message } from '@threadplane/core';
import {
  ChatIntelligentUiPartComponent,
  type IntelligentUiLabels,
  type IntelligentUiRenderer,
} from './part.component';

/**
 * An interactive block standing in for the code block at its position: the
 * component that hosts it, that component's inputs, and the key its view is
 * tracked by, so a renderer survives a streaming update and is replaced with
 * its epoch.
 */
export interface PlacedIntelligentUi {
  readonly host: Type<unknown>;
  readonly inputs: Readonly<Record<string, unknown>>;
  readonly key: string;
}

/**
 * One child of the Markdown root of an authorized message: the node, the
 * block that replaces it, or null for a fence that is left out because it
 * is, or may still become, an interactive block.
 */
export type IntelligentUiItem = MarkdownNode | PlacedIntelligentUi | null;

/** What a chat row hands its Markdown body for an authorized message. */
export interface OwnedIntelligentUi {
  /** The root's children with blocks placed and arriving fences left out. */
  readonly place: (children: readonly MarkdownNode[]) => readonly IntelligentUiItem[];
  /** The message's prose, without the blocks' source. */
  readonly copyText: string;
}

/**
 * Looks at one row's message. Undefined for a message that hosts no block:
 * it is not an assistant message that names the block language (or, while it
 * streams, ends in a fence that may still name it), or the application does
 * not accept it. Only a message that names the language pays for a second
 * Markdown document and a parts tracker.
 */
export type IntelligentUiRow = (
  renderer: IntelligentUiRenderer,
  message: Message,
  labels: Partial<IntelligentUiLabels> | undefined,
) => OwnedIntelligentUi | undefined;

const LABELS: IntelligentUiLabels = {
  incomplete: 'This interactive block did not finish.',
  unavailable: 'This interactive block is unavailable.',
  retry: 'Retry',
};

const NO_PARTS: ReadonlyMap<number, InteractivePart> = new Map();

/**
 * What chat hands this entry point, which imports none of it: the Markdown
 * parser chat already ships, the parts tracker that
 * `@threadplane/content/messages` loads on demand, and that entry point's
 * block language, role rule and classifier. A bundler writes this entry
 * point's chunk for every application that can reach chat, and moves
 * whatever the chunk imports into that application's first download, so the
 * chunk imports Angular and nothing else.
 */
export interface IntelligentUiParts {
  readonly createParser: () => PartialMarkdownParser;
  readonly createParts: () => MessageParts;
  /** `interactiveLimits().language`. */
  readonly language: string;
  /** `interactiveEligible`. */
  readonly eligible: (message: Message) => boolean;
  /** `classifyMessageContent`. */
  readonly classify: (content: string, phase: 'streaming' | 'complete') => ContentClassification;
  /**
   * Whether streaming content ends in an opening fence that may still name
   * the language. Chat asks the same before this entry point has loaded.
   */
  readonly opens: (content: string, language: string) => boolean;
  /**
   * Whether a last, still empty fence stays out of the Markdown because it
   * may be about to name the language.
   */
  readonly arriving: (node: MarkdownNode, content: string, language: string) => boolean;
}

/**
 * The Markdown tree the parts tracker reads for one message: the parser chat
 * already ships, fed the way a Markdown document is. Content that grows
 * within a generation is appended; anything else starts a new parser.
 */
function trackedMarkdown(
  createParser: () => PartialMarkdownParser,
): (document: MarkdownSnapshot['document']) => MarkdownSnapshot {
  let parser: PartialMarkdownParser | undefined;
  let prior: MarkdownSnapshot | undefined;
  return (document) => {
    const before = prior?.document;
    if (prior && before?.generation === document.generation && before.phase === document.phase &&
      before.content === document.content) return prior;
    let delta = document.content;
    if (parser && before?.generation === document.generation && before.phase === 'streaming' &&
      document.content.startsWith(before.content)) {
      delta = document.content.slice(before.content.length);
      // A trailing CR already supplied the newline for a split CRLF.
      if (before.content.endsWith('\r')) delta = delta.replace(/^\n/, '');
    } else {
      parser = createParser();
    }
    parser.push(delta.replace(/\r\n?/g, '\n'));
    if (document.phase === 'complete') parser.finish();
    // The tracker reads node fields only, so the parser's own tree will do.
    return (prior = { document, root: parser.root as unknown as MarkdownSnapshot['root'] });
  };
}

/** Makes the function that looks at one row's message, for as long as the row lasts. */
export function intelligentUiRow(
  { createParser, createParts, language, eligible, classify, opens, arriving }: IntelligentUiParts,
): IntelligentUiRow {
  let markdown: ReturnType<typeof trackedMarkdown> | undefined;
  let tracker: MessageParts | undefined;
  let overrides: Partial<IntelligentUiLabels> | undefined;
  let labels = LABELS;
  return (renderer, message, labelOverrides) => {
    const content: unknown = message.content;
    if (
      !eligible(message) || typeof content !== 'string' ||
      !(content.includes(language) ||
        (message.delivery.phase === 'streaming' && opens(content, language))) ||
      renderer.accepts(message) !== true
    ) {
      // A message authorized again starts over, as its renderers do.
      markdown = tracker = undefined;
      return undefined;
    }
    if (labelOverrides !== overrides) {
      overrides = labelOverrides;
      labels = { ...LABELS, ...labelOverrides };
    }
    let parts = NO_PARTS;
    let copyText = content;
    const { generation, phase } = message.delivery;
    // A JSON Render spec or an A2UI stream is one surface, with no blocks.
    if (content.includes(language) && classify(content, phase).kind === 'markdown') {
      markdown ??= trackedMarkdown(createParser);
      tracker ??= createParts();
      const blocks: InteractivePart[] = [];
      for (const part of tracker.update(markdown({ generation, phase, content }), message, true)) {
        if (part.type === 'interactive') blocks.push(part);
      }
      if (blocks.length) {
        parts = new Map(blocks.map(part => [part.position, part]));
        // The prose alone, once the answer is whole; the raw content when a
        // block cannot be removed from it.
        if (phase === 'complete') copyText = tracker.prose?.(content, blocks) ?? content;
      }
    } else {
      // Only a trailing fence that may still name the language: the Markdown
      // leaves it out, and nothing else is needed.
      markdown = tracker = undefined;
    }
    const rowLabels = labels;
    return {
      copyText,
      // Without a block the row is still authorized: a trailing fence whose
      // info string is arriving stays out of the Markdown.
      place: (children) => {
        const last = children.length - 1;
        return children.map((child, index): IntelligentUiItem => {
          if (child.type !== 'code-block') return child;
          const part = parts.get(index);
          if (part) {
            return {
              host: ChatIntelligentUiPartComponent,
              inputs: { part, message, renderer, labels: rowLabels },
              key: part.key,
            };
          }
          return index === last && arriving(child, content, language) ? null : child;
        });
      },
    };
  };
}
