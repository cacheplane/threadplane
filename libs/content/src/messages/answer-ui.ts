import type { PartialMarkdownParser } from '@cacheplane/partial-markdown';
import { createParserText } from '../markdown/parser-text.js';
import type { MarkdownDocument } from '../markdown/types.js';
import { answerUiLimits, namesAnswerUi } from './answer-ui-policy.js';

/**
 * A root-level, versioned UI region as the block locator reports it, before a
 * {@link MessageParts} tracker gives it a key and an epoch. The source is
 * untrusted input to the compiler.
 *
 * @experimental
 */
export interface AnswerUiBlockPart {
  readonly type: 'answer-ui';
  /** Ordinal among interactive blocks in the message. */
  readonly index: number;
  /** The block's child index in the root of the Markdown document. */
  readonly position: number;
  readonly source: string;
  readonly phase: 'streaming' | 'closed' | 'complete' | 'incomplete';
  /** Present only when phase is 'incomplete'. */
  readonly reason?: 'unclosed' | 'limit';
}

/**
 * One fenced region as the raw lines of the content show it.
 *
 * @internal
 */
export interface Fence {
  /** Offset of the opening line. */
  readonly start: number;
  /** Offset after the closing line, or the content length when unclosed. */
  readonly end: number;
  readonly closed: boolean;
  /** The opening line starts at column 0 outside any enclosing fence. */
  readonly eligible: boolean;
  /** Set only when the info string is exactly the language: the source lines. */
  readonly body?: string;
}

// Read the entire run of marks. A backtick fence cannot have another backtick
// in its info string. A tilde fence can have anything, even a line separator.
const OPENING = /^( {0,3})(?:(`{3,})([^`]*)|(~{3,})([^]*))$/;

interface BlockNode {
  readonly type: string;
  readonly raw?: string;
  readonly text?: string;
  readonly children?: readonly BlockNode[];
}

// The raw scan can mistake literal text for the start or end of a fence.
function hidesFence(root: BlockNode): boolean {
  const nested = root.type === 'list' || root.type === 'blockquote';
  const pending = [root];
  for (const { type, raw, text, children } of pending) {
    if (type === 'html-block' || type === 'math-display') {
      const literal = type === 'html-block' ? raw : text;
      if (literal === undefined || /(?:^|\n)[^\S\n]*(?:```|~~~)/.test(literal)) return true;
    }
    if (!children) continue;
    // Inline HTML can fold away line breaks. In a list or quote, marks
    // between tags can also be split across adjacent text nodes.
    if (children.some((child) => child.type === 'html-inline')) {
      const literal = children.map((child) =>
        child.raw ?? (nested && child.type === 'text' ? child.text : '\n')
      ).join('');
      if (/```|~~~/.test(literal)) return true;
    }
    for (const child of children) pending.push(child);
  }
  return false;
}

function closes(line: string, opening: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < opening.length) return false;
  for (let i = 0; i < trimmed.length; i++)
    if (trimmed[i] !== opening[0]) return false;
  return true;
}

/**
 * Scans raw lines for fenced regions. It knows fences only, not the blocks
 * that can contain them, so a caller pairs it with the parser's tree.
 *
 * @internal
 */
export function scanFences(content: string): readonly Fence[] {
  const fences: Fence[] = [];
  // The parser opens only three-mark fences. Keep those in parser order,
  // including quoted examples, so even identical programs pair with the
  // right nodes. Independently track the full Markdown delimiter for eligibility.
  let outer: string | undefined;
  let open:
    | { marks: string; start: number; eligible: boolean; lines?: string[] }
    | undefined;
  for (let at = 0; at <= content.length; ) {
    const feed = content.indexOf('\n', at);
    const next = feed === -1 ? content.length + 1 : feed + 1;
    const line = content.slice(at, next - 1);
    const found = !open || !outer ? OPENING.exec(line) : null;
    const marks = found?.[2] ?? found?.[4];
    const quoted = !!outer;
    if (!outer) outer = marks;
    else if (closes(line, outer)) outer = undefined;
    if (!open) {
      if (found && marks?.length === 3)
        open = {
          marks,
          start: at,
          eligible: !quoted && !found[1],
          ...(namesAnswerUi((found[3] ?? found[5]).trim(), true) && {
            lines: [],
          }),
        };
    } else if (closes(line, open.marks)) {
      fences.push({
        start: open.start,
        end: Math.min(next, content.length),
        closed: true,
        eligible: open.eligible,
        ...(open.lines && { body: open.lines.join('\n') }),
      });
      open = undefined;
      // The parser joins lines with a line feed and drops leading empty ones.
    } else if (open.lines && (open.lines.length || line))
      open.lines.push(line);
    at = next;
  }
  if (open)
    fences.push({
      start: open.start,
      end: content.length,
      closed: false,
      eligible: open.eligible,
      ...(open.lines && { body: open.lines.join('\n') }),
    });
  return fences;
}

/**
 * The first fence at or after `from` that carries the language and holds
 * `source`, or -1. An unclosed fence matches a prefix, because the parser
 * withholds a last line that may still become the closing one.
 *
 * @internal
 */
export function matchFence(
  fences: readonly Fence[],
  from: number,
  source: string
): number {
  for (let at = from; at < fences.length; at++) {
    const { body, closed } = fences[at];
    if (body === undefined) continue;
    if (closed ? body === source : body.startsWith(source)) return at;
  }
  return -1;
}

/**
 * Makes a Markdown parser. This module loads on first use and must share no
 * module with code an application loads up front, so whoever loads it hands
 * the parser in: a bundler would otherwise move the parser into the initial
 * JavaScript of every application that can reach this module.
 *
 * @internal
 */
export type ParserFactory = () => Pick<
  PartialMarkdownParser,
  'push' | 'finish' | 'root'
>;

/**
 * Reads the content of a message that usually grows: only what was added since
 * the last call is read. It gives the text the Markdown tree was read from.
 *
 * @internal
 */
export function readGrowing(): (content: string) => string {
  let read = createParserText(),
    from = '',
    text = '';
  return (content) => {
    if (!content.startsWith(from)) {
      read = createParserText();
      from = text = '';
    }
    text += read(content.slice(from.length));
    from = content;
    return text;
  };
}

/**
 * The locator behind `answerUiBlocks`, which documents it.
 *
 * @internal
 */
export function locateBlocks(
  createParser: ParserFactory,
  document: MarkdownDocument,
  children: readonly (BlockNode & {
    readonly variant?: string;
    readonly language?: string | null;
    readonly meta?: string | null;
    readonly status: string;
  })[],
  read = readGrowing()
): ReadonlyMap<number, AnswerUiBlockPart> {
  const limits = answerUiLimits();
  const blocks = new Map<number, AnswerUiBlockPart>();
  if (!namesAnswerUi(document.content)) return blocks;
  const overlong = document.content.length > limits.messageUnits;
  // The size limit applies to the original message, including both code units
  // of each CRLF.
  const content = read(document.content);
  let index = 0;
  // A Markdown parser implicitly closes open fences at EOF. A UI must have an
  // explicit closing line, including when the last line has no trailing LF.
  // That holds for a reply that was cut off too: from the third mark on the
  // source is whole, whatever was still to come of a longer fence or its line.
  const check =
    document.phase === 'complete' ? createParser() : undefined;
  check?.push(content + '\n');
  const fences = scanFences(content);
  // The scan knows fences only and the parser knows blocks. When they count
  // the designated fences differently (one sits inside an HTML block, say),
  // a node cannot be paired with its lines, so no block is interactive.
  let scanned = 0;
  for (const fence of fences) if (fence.body !== undefined) scanned++;
  let parsed = 0;
  for (const node of children)
    if (
      node.type === 'code-block' &&
      node.variant === 'fenced' &&
      namesAnswerUi(node.language, true) &&
      !node.meta
    )
      parsed++;
  if (scanned !== parsed) return blocks;
  let cursor = 0;
  for (const [position, node] of children.entries()) {
    // Even with identical block counts a hidden delimiter can make a later
    // opening fence look like a close. Only earlier blocks are still certain.
    if (hidesFence(node)) break;
    if (
      node.type !== 'code-block' ||
      node.variant !== 'fenced' ||
      !namesAnswerUi(node.language, true) ||
      node.meta ||
      typeof node.text !== 'string' ||
      (node.status === 'streaming' && !node.text)
    )
      continue;
    const at = matchFence(fences, cursor, node.text);
    if (at === -1) continue;
    cursor = at + 1;
    if (!fences[at].eligible) continue;
    const explicit = check?.root?.children[position];
    let phase: AnswerUiBlockPart['phase'];
    let reason: AnswerUiBlockPart['reason'];
    if (overlong || index >= limits.blocks) {
      phase = 'incomplete';
      reason = 'limit';
    } else if (!check) {
      phase = node.status === 'complete' ? 'closed' : 'streaming';
    } else if (
      explicit?.type === 'code-block' &&
      explicit.status === 'complete' &&
      explicit.text === node.text
    ) {
      phase = 'complete';
    } else {
      phase = 'incomplete';
      reason = 'unclosed';
    }
    blocks.set(
      position,
      Object.freeze({
        type: 'answer-ui',
        index,
        position,
        source: node.text,
        phase,
        ...(reason && { reason }),
      })
    );
    index++;
  }
  return blocks;
}
