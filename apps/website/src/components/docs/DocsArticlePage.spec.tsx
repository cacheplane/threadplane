import { isValidElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
// The article reads its analytics entry from a server-only module.
vi.mock('server-only', () => ({}));
import { DocsArticlePage } from './DocsArticlePage';
import { MdxRenderer } from './MdxRenderer';
import { DocsTOC } from './DocsTOC';
import { PageActions } from './PageActions';
import { WebsiteWorkspace } from '../workspace/WebsiteWorkspace';
import { getNarrativeDocuments } from '../../lib/docs-catalog';
import { getDocMetadataByPath } from '../../lib/docs';
import { WebsiteSignals } from '../shared/WebsiteSignals';
import { websiteContentCatalog } from '../../lib/growth/website-content';
import { getWebsiteWorkspacePage } from '../../lib/workspace-page';
import { expandContentBundle } from '../../lib/workspace-content-bundle';

function find(node: ReactNode, type: unknown): any {
  if (Array.isArray(node)) return node.map(child => find(child, type)).find(Boolean);
  if (!isValidElement<{ children?: ReactNode }>(node)) return undefined;
  return node.type === type ? node : find(node.props.children, type);
}

describe('canonical documentation articles', () => {
  it.each(['angular', 'react'] as const)('selects only %s article, metadata, and source assets', async framework => {
    const pathname = `/docs/${framework}/langgraph/guides/streaming`;
    const tree = await DocsArticlePage({ pathname });
    const workspace = find(tree, WebsiteWorkspace);
    const mdx = find(workspace.props.docsSlot, MdxRenderer);
    expect(workspace.props.framework).toBe(framework);
    expect(workspace.props.frontendVariants).toBeUndefined();
    expect(mdx.props.docsPath).toBe(pathname);
    expect(mdx.props.exampleCode.assetPaths.some((path: string) => path.includes(`/streaming/${framework}/`))).toBe(true);
    // Page actions belong to the workspace header menu, not the article.
    expect(find(workspace.props.docsSlot, PageActions)).toBeUndefined();
    const actions = find(workspace.props.pageActions, PageActions);
    expect(actions.props.documentPath).toBe(`${framework}/langgraph/guides/streaming`);
    expect(actions.props.source).toBe(`${framework}/langgraph/guides/streaming.mdx`);
    const metadata = getDocMetadataByPath(pathname);
    expect(metadata?.alternates?.canonical).toContain(pathname);
    expect(find(workspace.props.docsSlot, DocsTOC).props.headings.length).toBeGreaterThan(0);
  });
  it('sends the analytics entry of its own route and no other', async () => {
    const pathname = '/docs/angular/langgraph/guides/streaming';
    const tree = await DocsArticlePage({ pathname });
    expect(find(tree, WebsiteSignals).props.catalog).toEqual({
      [pathname]: websiteContentCatalog()[pathname],
    });
  });
  it('sends the Code tab packed and keeps the raw sources on the server', async () => {
    const pathname = '/docs/react/langgraph/guides/streaming';
    const tree = await DocsArticlePage({ pathname });
    const { contentBundle, docsSlot } = find(tree, WebsiteWorkspace).props;
    expect(find(docsSlot, MdxRenderer).props.exampleCode.codeFiles).toBe(contentBundle.codeFiles);
    const full = (await getWebsiteWorkspacePage({ docsPath: pathname, title: 'Streaming' })).contentBundle;
    expect(Object.keys(contentBundle.codeFiles)).toEqual(Object.keys(full.codeFiles));
    for (const file of Object.values(contentBundle.codeFiles)) expect(typeof file).toBe('object');
    expect(contentBundle.codeSources).toEqual({});
    expect(contentBundle.docSections).toEqual([]);
    expect(expandContentBundle(contentBundle).codeFiles).toEqual(full.codeFiles);
  });
  it('renders shared middleware without a framework runtime', async () => {
    const tree = await DocsArticlePage({ pathname: '/docs/shared/middleware/getting-started/introduction' });
    const workspace = find(tree, WebsiteWorkspace);
    expect(workspace.props.presentation.kind).toBe('docs-only');
    expect(workspace.props.presentation.runtimeUrl).toBeUndefined();
  });
  it.each(['/docs/langgraph/guides/streaming', '/docs/vue/langgraph/guides/streaming', '/docs/react/langgraph/concepts/angular-signals'])('404s unavailable identity %s', async pathname => {
    await expect(DocsArticlePage({ pathname })).rejects.toThrow();
  });
  it.each(getNarrativeDocuments('react'))('resolves $href with its declared source context', async doc => {
    const tree = await DocsArticlePage({ pathname: doc.href });
    const workspace = find(tree, WebsiteWorkspace);
    const mdx = find(workspace.props.docsSlot, MdxRenderer);
    expect(mdx.props.source).toBeTruthy();
    for (const match of mdx.props.source.matchAll(/<ExampleCode[^>]*\bfile="([^"]+)"/g)) {
      expect(mdx.props.exampleCode?.assetPaths, doc.href).toContain(match[1]);
      expect(mdx.props.exampleCode?.sources[match[1]], doc.href).toBeTruthy();
    }
  });
});
