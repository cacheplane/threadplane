/**
 * rehypeLineCount — records how many lines a highlighted fence has as
 * `data-line-count` on its `<pre>`.
 *
 * Runs after the highlighter and before `rehypePackedCode`, so the count is
 * there whether or not the block is later packed. Blog posts read it to draw
 * a line-number gutter that is right before any packed block unpacks; on
 * docs pages it is an unused attribute.
 */
interface HastNode {
  type: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

const isLine = (node: HastNode) =>
  node.tagName === 'span' && node.properties?.['data-line'] !== undefined;

export function rehypeLineCount() {
  return (tree: HastNode) => {
    const visit = (node: HastNode) => {
      for (const child of node.children ?? []) {
        if (node.tagName === 'pre' && child.tagName === 'code') {
          const lines = (child.children ?? []).filter(isLine).length;
          if (lines > 0) node.properties = { ...node.properties, 'data-line-count': String(lines) };
        } else visit(child);
      }
    };
    visit(tree);
  };
}
