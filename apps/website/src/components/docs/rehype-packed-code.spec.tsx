// @vitest-environment node
import { compileMDX } from 'next-mdx-remote/rsc';
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { mdxCompileOptions } from './mdx-options';
import { PackedCodeLines } from './mdx/PackedCodeLines';
import { PACKED_CODE_TAG, rehypePackedCode } from './rehype-packed-code';

const withoutPacking = {
  mdxOptions: {
    ...mdxCompileOptions.mdxOptions,
    rehypePlugins: mdxCompileOptions.mdxOptions.rehypePlugins.filter(
      (plugin) => plugin !== rehypePackedCode
    ),
  },
};

/** The markup, and how many blocks reached the browser packed. */
async function render(source: string, options = mdxCompileOptions) {
  let packed = 0;
  const { content } = await compileMDX({
    source,
    options,
    components: {
      [PACKED_CODE_TAG]: (props: ComponentProps<typeof PackedCodeLines>) => {
        packed += 1;
        return <PackedCodeLines {...props} />;
      },
    },
  });
  return { html: renderToStaticMarkup(content), packed };
}

const fence = (lang: string, code: string, meta = '') =>
  ['```' + lang + (meta ? ` ${meta}` : ''), code, '```'].join('\n');

// The line count and containment marker are the only additions permitted
// on eagerly highlighted fences, including titled and numbered examples.
function withoutLayoutHints(html: string) {
  return html
    .replace(/;--docs-code-lines:\d+/, '')
    .replace(' data-deferred-code="true"', '');
}

const TSX = [
  "import { useState } from 'react';",
  '',
  'export function App<T>({ items }: { items: T[] }) {',
  '  const [n, setN] = useState(0); // count & "quotes" <tags>',
  "  return <p className='x'>{items.length > n && `a < b`}</p>;",
  '}',
].join('\n');

describe('rehypePackedCode', () => {
  it('is part of the shared compile configuration', () => {
    expect(withoutPacking.mdxOptions.rehypePlugins).toHaveLength(
      mdxCompileOptions.mdxOptions.rehypePlugins.length - 1
    );
  });

  it.each([
    ['tsx', TSX],
    [
      'python',
      'def f(x: int) -> str:\n    """Doc & <b>."""\n\n    return f"{x}"',
    ],
    ['bash', 'npm install @threadplane/angular'],
    ['json', '{\n  "a": [1, 2, {"b": null}]\n}'],
  ])('reserves the %s fence height without changing its tokens', async (lang, code) => {
    const source = `Intro with \`inline\` code.\n\n${fence(lang, code)}\n`;
    const packed = await render(source);
    const plain = await render(source, withoutPacking);
    expect(packed.packed).toBe(1);
    expect(plain.packed).toBe(0);
    expect(packed.html).toContain(`--docs-code-lines:${code.split('\n').length}"`);
    expect(packed.html).toContain('data-deferred-code="true"');
    expect(withoutLayoutHints(packed.html)).toBe(plain.html);
    expect(packed.html).toContain('<span data-line="">');
  });

  it.each([
    ['a highlighted line', fence('ts', 'const a = 1;\nconst b = 2;', '{2}')],
    ['a marked range', fence('ts', 'const a = 1;', '/a/')],
    [
      'line numbers',
      fence('ts', 'const a = 1;\nconst b = 2;', 'showLineNumbers'),
    ],
    ['a title', fence('ts', 'const a = 1;', 'title="a.ts"')],
    // Unhighlighted text has no coloured tokens to pack.
    ['no language', fence('text', 'plain text\n\nwith a blank line')],
  ])('keeps the markup of a block with %s', async (_name, source) => {
    const packed = await render(source);
    const plain = await render(source, withoutPacking);
    expect(withoutLayoutHints(packed.html)).toBe(plain.html);
  });

  it('leaves inline code alone', async () => {
    const { html, packed } = await render('Use `provideAgent()` here.');
    expect(packed).toBe(0);
    expect(html).toContain('<code>provideAgent()</code>');
  });
});
