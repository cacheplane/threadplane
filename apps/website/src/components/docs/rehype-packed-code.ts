/**
 * rehypePackedCode — sends a highlighted code block as its text and colours
 * instead of as one element per token.
 *
 * rehype-pretty-code turns a fence into a `<span>` for every token. A page
 * ships server-rendered markup twice: once as HTML, once in the payload React
 * hydrates from, where an element costs about twice what it does as HTML. For
 * a docs page that includes its example's files, those token elements were
 * most of the payload.
 *
 * This runs after the highlighter. Where a block is nothing but lines of
 * coloured tokens, it replaces the `<code>` with a `<packedcode>` element, which
 * `MdxRenderer` maps to `PackedCodeLines`: a client component that rebuilds
 * the identical markup, on the server for the HTML and in the browser for
 * hydration. A block with anything else in it (a highlighted line, a marked
 * range, line numbers) is left exactly as the highlighter wrote it.
 */
import { packCodeLines, type CodeToken } from '../../lib/packed-code';

interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

/**
 * MDX offers an element to the `components` map only when its name is a valid
 * identifier, so this has no hyphen.
 */
export const PACKED_CODE_TAG = 'packedcode';

/** The value of `name` when it is the node's only property that is set. */
const onlyProperty = (node: HastNode, name: string): unknown => {
  const set = Object.entries(node.properties ?? {}).filter(
    ([, value]) => value !== undefined && value !== null
  );
  return set.length === 1 && set[0][0] === name ? set[0][1] : undefined;
};

/** A line's tokens, or null when the line holds anything but plain tokens. */
function lineTokens(line: HastNode): CodeToken[] | null {
  const tokens: CodeToken[] = [];
  for (const child of line.children ?? []) {
    if (child.type === 'text') {
      if (!child.value) return null;
      tokens.push({ style: null, text: child.value });
      continue;
    }
    const style = onlyProperty(child, 'style');
    const [text, ...rest] = child.children ?? [];
    if (
      child.tagName !== 'span' ||
      typeof style !== 'string' ||
      // The style is written into an attribute and joined on newlines.
      /["\n]/.test(style) ||
      rest.length ||
      text?.type !== 'text' ||
      !text.value
    )
      return null;
    tokens.push({ style, text: text.value });
  }
  return tokens;
}

function pack(code: HastNode): void {
  const lines: CodeToken[][] = [];
  const children = code.children ?? [];
  for (const [index, child] of children.entries()) {
    // Lines are separated by a newline and by nothing else.
    if (index % 2) {
      if (child.type !== 'text' || child.value !== '\n') return;
      continue;
    }
    if (child.tagName !== 'span' || onlyProperty(child, 'data-line') !== '')
      return;
    const tokens = lineTokens(child);
    if (!tokens) return;
    lines.push(tokens);
  }
  if (!lines.length || children.length !== lines.length * 2 - 1) return;
  const packed = packCodeLines(lines);
  if (!packed) return;
  code.tagName = PACKED_CODE_TAG;
  code.children = [];
  code.properties = {
    ...code.properties,
    'data-code-styles': packed.styles.join('\n'),
    'data-code-text': packed.text,
    'data-code-runs': packed.runs,
  };
}

export function rehypePackedCode() {
  return (tree: HastNode) => {
    const visit = (node: HastNode) => {
      for (const child of node.children ?? []) {
        if (node.tagName === 'pre' && child.tagName === 'code') pack(child);
        else visit(child);
      }
    };
    visit(tree);
  };
}
