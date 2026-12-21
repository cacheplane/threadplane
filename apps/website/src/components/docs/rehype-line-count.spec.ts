// @vitest-environment node
import { compileMDX } from 'next-mdx-remote/rsc';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { mdxCompileComponents, mdxCompileOptions } from './mdx-options';

async function html(source: string) {
  const { content } = await compileMDX({ source, options: mdxCompileOptions, components: mdxCompileComponents });
  return renderToStaticMarkup(content);
}

describe('rehypeLineCount', () => {
  it('counts the lines of a packed fence', async () => {
    expect(await html('```ts\nconst a = 1;\nconst b = 2;\nconst c = 3;\n```')).toMatch(
      /<pre[^>]*data-line-count="3"/,
    );
  });

  it('counts the lines of a fence the packer leaves alone', async () => {
    const out = await html('```ts {2}\nconst a = 1;\nconst b = 2;\nconst c = 3;\nconst d = 4;\n```');
    expect(out).toContain('data-highlighted-line');
    expect(out).toMatch(/<pre[^>]*data-line-count="4"/);
  });
});
