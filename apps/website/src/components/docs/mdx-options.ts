import rehypePrettyCode from 'rehype-pretty-code';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import tokyoNight from 'shiki/themes/tokyo-night.mjs';
import { codeColorReplacements } from '@threadplane/cockpit-shell';
import { rehypeReadableTables } from './rehype-readable-tables';
import { PACKED_CODE_TAG, rehypePackedCode } from './rehype-packed-code';
import { rehypeLineCount } from './rehype-line-count';
import { PackedCodeLines } from './mdx/PackedCodeLines';

const rehypeOptions = {
  // Plain fences need the same focusable scroller as highlighted examples.
  defaultLang: { block: 'text' },
  theme: {
    ...tokyoNight,
    colorReplacements: codeColorReplacements['tokyo-night'],
  },
  keepBackground: true,
};

/**
 * The one MDX compile configuration. `MdxRenderer` uses it for whole pages and
 * `ExampleCode` for the fence it synthesizes, so included code is highlighted
 * and styled exactly like a hand-written block.
 */
export const mdxCompileOptions = {
  mdxOptions: {
    remarkPlugins: [remarkGfm],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rehypePlugins: [rehypeSlug, rehypeReadableTables, [rehypePrettyCode, rehypeOptions] as any, rehypeLineCount, rehypePackedCode],
  },
};

/**
 * Components the compile configuration itself depends on. `rehypePackedCode`
 * emits an element only this mapping can render, so every `MDXRemote` that
 * takes `mdxCompileOptions` spreads these into its `components` too.
 */
export const mdxCompileComponents = {
  [PACKED_CODE_TAG]: PackedCodeLines,
};
