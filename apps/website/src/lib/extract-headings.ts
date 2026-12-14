import type { Element } from 'hast';
import rehypeSlug from 'rehype-slug';

export interface DocHeading {
  id: string;
  text: string;
  level: number;
  /**
   * Zero-based index of this heading's own line in the source passed to
   * `extractHeadings`. Additive: existing callers (the TOC, PageActions)
   * destructure only `id`/`text`/`level` and are unaffected. It exists so a
   * second consumer (the search indexer) can split a document into sections
   * without re-scanning for headings itself — see `indexDocSections` in
   * `docs-search-index.ts`, which is the reason this field was added.
   */
  line: number;
}

/** Extract ## and ### headings from MDX source for TOC */
export function extractHeadings(source: string): DocHeading[] {
  const lines = source.split('\n');
  const headings: Omit<DocHeading, 'id'>[] = [];
  let inCodeBlock = false;

  lines.forEach((line, index) => {
    if (line.trim().startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      return;
    }
    if (inCodeBlock) return;

    const match = line.match(/^(#{2,3})\s+(.+)$/);
    if (match) {
      const text = match[2].replace(/`/g, '');
      headings.push({ text, level: match[1].length, line: index });
    }
  });

  // Apply the article renderer’s slug plugin once per document so punctuation,
  // emoji and duplicate headings have the same IDs in search and navigation.
  const nodes: Element[] = headings.map(({ text, level }) => ({
    type: 'element',
    tagName: `h${level}`,
    properties: {},
    children: [{ type: 'text', value: text }],
  }));
  rehypeSlug()({ type: 'root', children: nodes });
  return headings.map((heading, i) => ({ ...heading, id: String(nodes[i].properties.id) }));
}
