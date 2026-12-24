import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { MDXRemote } from 'next-mdx-remote/rsc';
import { MdxRenderer } from './MdxRenderer';

function BlogProbe() {
  return null;
}
function BlogPre() {
  return null;
}
vi.mock('../blog/blog-mdx-components', () => ({
  blogMdxComponents: { BlogProbe, pre: BlogPre },
}));

function findMdx(
  node: ReactNode
): ReactElement<{ components: Record<string, unknown> }> | null {
  if (
    !isValidElement<{
      components: Record<string, unknown>;
      children?: ReactNode;
    }>(node)
  )
    return null;
  if (node.type === MDXRemote) return node;
  return findMdx(node.props.children);
}

describe('MdxRenderer', () => {
  it('always registers ExampleCode, bound to the page context', () => {
    const withContext = findMdx(
      MdxRenderer({
        source: '# x',
        exampleCode: {
          docsPath: '/docs/p',
          assetPaths: ['a/b.ts'],
          sources: { 'a/b.ts': '' },
        },
      })
    );
    const without = findMdx(
      MdxRenderer({ source: '# x', docsPath: '/docs/only' })
    );

    expect(typeof withContext?.props.components['ExampleCode']).toBe(
      'function'
    );
    // Not just "a function": an unresolvable file must fail against THIS
    // page's context, which a hard-coded createExampleCode(null) could not do.
    expect(() =>
      (
        withContext?.props.components['ExampleCode'] as (p: {
          file: string;
        }) => unknown
      )({ file: 'nope.ts' })
    ).toThrow(/\/docs\/p/);

    expect(typeof without?.props.components['ExampleCode']).toBe('function');
    expect(() =>
      (
        without?.props.components['ExampleCode'] as (p: {
          file: string;
        }) => unknown
      )({ file: 'b.ts' })
    ).toThrow(/mapped example/);
    expect(() =>
      (
        without?.props.components['ExampleCode'] as (p: {
          file: string;
        }) => unknown
      )({ file: 'b.ts' })
    ).toThrow(/\/docs\/only/);
  });

  const componentsOf = (variant?: 'docs' | 'blog') => {
    const mdx = findMdx(MdxRenderer({ source: '# x', variant }));
    if (!mdx) throw new Error('MdxRenderer rendered no MDX element');
    return mdx.props.components;
  };

  it('renders docs pages with the docs components by default', () => {
    const byDefault = componentsOf();
    const docs = componentsOf('docs');
    expect(Object.keys(byDefault).sort()).toEqual(Object.keys(docs).sort());
    expect(byDefault['BlogProbe']).toBeUndefined();
    expect(byDefault['pre']).not.toBe(BlogPre);
  });

  it('adds and overrides blog components on the blog variant', () => {
    const blog = componentsOf('blog');
    expect(blog['BlogProbe']).toBe(BlogProbe);
    expect(blog['pre']).toBe(BlogPre);
    expect(typeof blog['Callout']).toBe('function');
  });
});
