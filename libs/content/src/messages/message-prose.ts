import { createParserText } from '../markdown/parser-text.js';
import type { AnswerUiPart } from './create-message-parts.js';
import {
  locateBlocks,
  matchFence,
  scanFences,
  type ParserFactory,
} from './answer-ui.js';

/**
 * The content with every interactive block removed, from its opening line
 * through its closing line or, when unclosed, the end of the content. It is
 * undefined when a block cannot be found or when the result, read again as
 * Markdown, would still hold an interactive block.
 */
export function prose(
  createParser: ParserFactory,
  source: string,
  parts: readonly AnswerUiPart[]
): string | undefined {
  // Scan and slice the same text used to locate the rendered blocks.
  const content = createParserText()(source);
  const fences = scanFences(content);
  const kept: string[] = [];
  let cursor = 0;
  let at = 0;
  for (const part of parts) {
    // Leave quoted and indented examples intact even if the source is identical.
    let found = matchFence(fences, at, part.source);
    while (found !== -1 && !fences[found].eligible)
      found = matchFence(fences, found + 1, part.source);
    if (found === -1) return undefined;
    kept.push(content.slice(cursor, fences[found].start));
    cursor = fences[found].end;
    at = found + 1;
  }
  kept.push(content.slice(cursor));
  // Only the blank lines next to a removed block change: one stays.
  const text = kept.reduce((joined, piece) => {
    const before = joined.replace(/\n+$/, '');
    const after = piece.replace(/^\n+/, '');
    return before && after ? `${before}\n\n${after}` : before || after;
  });
  // The scan sees fences only. The parser decides what a block is, so the
  // result is read again: a block that is still there means the wrong lines
  // were removed.
  // The parser alone, not a Markdown owner: this module loads on first use,
  // and the owner would come with it into every application that has a chat.
  try {
    const parser = createParser();
    parser.push(text);
    parser.finish();
    const { root } = parser;
    const left = root
      ? locateBlocks(
          createParser,
          { generation: 'copy', phase: 'complete', content: text },
          root.children
        ).size
      : 0;
    return left ? undefined : text;
  } catch {
    return undefined;
  }
}
