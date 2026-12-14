import { isValidElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
// The page reads its analytics entry from a server-only module.
vi.mock('server-only', () => ({}));
import { ApiReferencePage } from './ApiReferencePage';
import { ApiIndexView } from './ApiIndexView';
import { ApiPageActions } from '../PageActions';
import { WebsiteWorkspace } from '../../workspace/WebsiteWorkspace';
import { WebsiteSignals } from '../../shared/WebsiteSignals';
import {
  apiSourceUrl,
  readApiIndex,
  readApiSymbol,
} from '../../../lib/api-reference';
import { websiteContentCatalog } from '../../../lib/growth/website-content';

function find(node: ReactNode, match: (element: any) => boolean): any {
  if (Array.isArray(node))
    return node.map((child) => find(child, match)).find(Boolean);
  if (!isValidElement<{ children?: ReactNode }>(node)) return undefined;
  return match(node) ? node : find(node.props.children, match);
}

const workspaceOf = (tree: ReactNode) =>
  find(tree, (element) => element.type === WebsiteWorkspace);
const actionsOf = (tree: ReactNode) =>
  find(
    workspaceOf(tree).props.pageActions,
    (element) => element.type === ApiPageActions
  );
const pills = (tree: ReactNode) =>
  find(
    workspaceOf(tree).props.docsSlot,
    (element) => element.props.className === 'api-reference-actions'
  );

const index = readApiIndex();

describe('API reference page payload', () => {
  it('carries only the current import path’s exports on a symbol page', async () => {
    const tree = await ApiReferencePage({
      segments: ['angular', 'chat', 'ChatComponent'],
    });
    const { apiContext } = workspaceOf(tree).props.docsContext;
    const own = index.symbols.filter(
      (symbol) => symbol.entrypointId === 'angular/chat'
    );
    expect(apiContext.symbolsEntrypointId).toBe('angular/chat');
    expect(apiContext.symbols.map((symbol: any) => symbol.href)).toEqual(
      own.map((symbol) => symbol.href)
    );
    expect(apiContext.symbols.length).toBeLessThan(index.symbols.length / 2);
    for (const symbol of apiContext.symbols)
      expect(Object.keys(symbol).sort()).toEqual([
        'entrypointId',
        'href',
        'isDeprecated',
        'name',
      ]);
    // The import-path list still drives the libraries panel and scope picker.
    expect(apiContext.entrypoints).toEqual(index.entrypoints);
    expect(apiContext.activeHref).toBe('/docs/api/angular/chat/ChatComponent');
  });

  it.each([[[] as string[]], [['angular', 'chat']]])(
    'carries every export once on index page %j',
    async (segments) => {
      const tree = await ApiReferencePage({ segments });
      const workspace = workspaceOf(tree);
      const { apiContext } = workspace.props.docsContext;
      const view = find(
        workspace.props.docsSlot,
        (element) => element.type === ApiIndexView
      );
      expect(apiContext.symbolsEntrypointId).toBeUndefined();
      expect(apiContext.symbols).toHaveLength(index.symbols.length);
      // One array for the index and the sidebar: it is serialized once.
      expect(view.props.index.symbols).toBe(apiContext.symbols);
      expect(Object.keys(view.props.index).sort()).toEqual([
        'entrypoints',
        'symbols',
      ]);
      for (const symbol of apiContext.symbols)
        expect(symbol).not.toHaveProperty('summary');
    }
  );

  it.each([
    [
      ['angular', 'chat', 'ChatComponent'],
      '/docs/api/angular/chat/ChatComponent',
    ],
    [['angular', 'chat'], '/docs/api/angular/chat'],
    [['react', 'useAgent'], '/docs/api/react/useAgent'],
  ])(
    'sends the analytics entry of its own route %j',
    async (segments, path) => {
      const tree = await ApiReferencePage({ segments });
      const entry = websiteContentCatalog()[path];
      expect(entry).toBeDefined();
      expect(
        find(tree, (element) => element.type === WebsiteSignals).props.catalog
      ).toEqual({
        [path]: entry,
      });
    }
  );
});

describe('API reference page actions', () => {
  const symbol = index.symbols[0];
  afterEach(() => vi.unstubAllEnvs());

  it('hands the index page Markdown to the header menu, not the page body', async () => {
    const tree = await ApiReferencePage({});
    expect(actionsOf(tree).props.markdownUrl).toBe('/api/markdown/api');
    expect(actionsOf(tree).props.sourceUrl).toBeNull();
    expect(pills(tree)).toBeUndefined();
  });

  it('hands an entry-point page its own Markdown', async () => {
    const tree = await ApiReferencePage({ segments: [symbol.entrypointId] });
    expect(actionsOf(tree).props.markdownUrl).toBe(
      `/api/markdown/api/${symbol.entrypointId}`
    );
    expect(actionsOf(tree).props.sourceUrl).toBeNull();
    expect(pills(tree)).toBeUndefined();
  });

  it('hands a symbol page its Markdown and source', async () => {
    const revision = 'a'.repeat(40);
    vi.stubEnv('THREADPLANE_DOCS_BUILD_REVISION', revision);
    const documented = index.symbols.find(
      (item) =>
        apiSourceUrl(readApiSymbol(item.entrypointId, item.name)?.source) !==
        null
    );
    if (!documented) throw new Error('Expected a symbol with a source file');
    const tree = await ApiReferencePage({
      segments: [documented.entrypointId, documented.name],
    });
    const actions = actionsOf(tree);
    expect(actions.props.markdownUrl).toBe(
      `/api/markdown/api/${documented.entrypointId}/${encodeURIComponent(
        documented.name
      )}`
    );
    expect(actions.props.sourceUrl).toMatch(
      new RegExp(
        `^https://github\\.com/cacheplane/threadplane/blob/${revision}/.+#L\\d+$`
      )
    );
    expect(pills(tree)).toBeUndefined();
  });

  it('offers no source link when the build has no revision', async () => {
    vi.stubEnv('THREADPLANE_DOCS_BUILD_REVISION', '');
    const tree = await ApiReferencePage({
      segments: [symbol.entrypointId, symbol.name],
    });
    expect(actionsOf(tree).props.sourceUrl).toBeNull();
  });
});
