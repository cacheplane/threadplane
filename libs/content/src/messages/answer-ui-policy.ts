import type { Message } from '@threadplane/core';
import type { MarkdownSnapshot } from '../markdown/types.js';

// Everything a transcript needs before the first authorized block: the
// limits, the role rule and the two cheap fence checks. The line scanner,
// the block locator and the parts tracker live in modules that load on
// first use, so nothing here may import them.

const LIMITS = Object.freeze({
  language: 'answer-ui-v1',
  blocks: 4,
  messageUnits: 65536,
} as const);

/**
 * The fence language and the limits of interactive blocks: at most `blocks`
 * usable blocks in a message of at most `messageUnits` UTF-16 code units. The
 * one source for the compiler, the message feed and both chat libraries.
 *
 * @experimental
 */
export function answerUiLimits(): {
  readonly language: 'answer-ui-v1';
  readonly blocks: 4;
  readonly messageUnits: 65536;
} {
  return LIMITS;
}

/**
 * Whether a message may host interactive blocks at all: true for the
 * assistant role, whatever tools, blocks or delivery outcome it carries. This
 * is not authorization. The application's own predicate, evaluated after this
 * one, is.
 *
 * @experimental
 */
export function answerUiEligible(message: Message): boolean {
  return message.role === 'assistant';
}

// Saved replies may name the language as it was called before 0.5.0.
const NAMES = /(?:answer|threadplane)-ui-v1/;

/**
 * Whether the text names the block language. With `whole`, the text has to be
 * the name and nothing else, as the language of a fence is. Replies saved
 * under the language's former name, `threadplane-ui-v1`, count too.
 *
 * @experimental
 */
export function namesAnswerUi(
  text: string | null | undefined,
  whole?: boolean
): boolean {
  const name = text?.match(NAMES)?.[0];
  return !!name && (!whole || name === text);
}

/** The fields of a Markdown node the fence checks read. */
interface FenceNode {
  readonly type: string;
  readonly variant?: string;
  readonly language?: string | null;
  readonly meta?: string | null;
  readonly text?: string;
  readonly status: string;
}

/** The text after the last line ending, which may be a CR alone. */
const lastLine = (content: string): string =>
  content.slice(
    Math.max(content.lastIndexOf('\n'), content.lastIndexOf('\r')) + 1
  );

// The marks of an opening fence in column one, with no info string yet.
const BARE = /^(?:```|~~~)[ \t]*$/;

/**
 * Whether the content ends in an opening fence that may still become an
 * interactive block: its last line is three fence marks followed by nothing
 * yet, or by a prefix of the interactive language.
 *
 * @internal
 */
export function opensAnswerUiFence(content: string): boolean {
  const line = lastLine(content);
  const marks = line.slice(0, 3);
  if (marks !== '```' && marks !== '~~~') return false;
  // The parser allows spaces and tabs between the marks and the language.
  return LIMITS.language.startsWith(line.slice(3).replace(/^[ \t]+/, ''));
}

/**
 * Whether the last root child of a streaming document is a fence that may
 * still become an interactive block: empty, with no metadata, and either a
 * language that is a prefix of the interactive one or, with no language yet,
 * a last content line that is nothing but the fence marks.
 *
 * @internal
 */
export function arrivingFence(node: FenceNode, content: string): boolean {
  if (
    node.type !== 'code-block' ||
    node.variant !== 'fenced' ||
    node.status !== 'streaming' ||
    node.text ||
    node.meta
  )
    return false;
  return node.language
    ? LIMITS.language.startsWith(node.language)
    : BARE.test(lastLine(content));
}

/**
 * The Markdown of an authorized message while the parts tracker is not
 * loaded yet: every root fence that names the interactive language, and a
 * last fence that may still name it, is left out, so program source is never
 * shown as code. The tracker decides what is a block once it arrives.
 *
 * @internal
 */
export function withholdAnswerUi(markdown: MarkdownSnapshot): MarkdownSnapshot {
  const { root, document } = markdown;
  if (!root) return markdown;
  const last = root.children.length - 1;
  const kept = root.children.filter((child, index) => {
    const node = child as FenceNode;
    return !(
      (node.type === 'code-block' &&
        node.variant === 'fenced' &&
        namesAnswerUi(node.language, true) &&
        !node.meta) ||
      (index === last && arrivingFence(node, document.content))
    );
  });
  return kept.length === root.children.length
    ? markdown
    : Object.freeze({
        document,
        root: Object.freeze({ ...root, children: Object.freeze(kept) }),
      });
}
