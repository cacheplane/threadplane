import { isValidElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
// The page reads its analytics entry from a server-only module.
vi.mock('server-only', () => ({}));
import { ApiReferencePage } from './ApiReferencePage';
import { ApiIndexView } from './ApiIndexView';
import { ApiPageActions } from '../PageActions';
import { ApiOutlineRail } from './ApiOutlineRail';
import { WebsiteWorkspace } from '../../workspace/WebsiteWorkspace';
import { WebsiteSignals } from '../../shared/WebsiteSignals';
import {
  apiSourceUrl,
  readApiIndex,
  readApiSymbol,
} from '../../../lib/api-reference';
import { apiOutline } from '../../../lib/api-reference-outline';
import { websiteContentCatalog } from '../../../lib/growth/website-content';
import {
  apiNavigationSymbol,
  apiSymbolListing,
  unpackApiSymbols,
} from '../../../lib/api-reference-model';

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
    // Packed: one run for the import path, and what it unpacks to is exactly
    // what the sidebar reads for each of its exports.
    expect(apiContext.symbols).toHaveLength(1);
    expect(apiContext.symbols[0][0]).toBe('angular/chat');
    const symbols = unpackApiSymbols(apiContext.symbols);
    expect(symbols).toEqual(own.map(apiNavigationSymbol));
    expect(symbols.length).toBeLessThan(index.symbols.length / 2);
    // The browser holds the import paths already, so the page sends none.
    expect(apiContext).not.toHaveProperty('entrypoints');
    expect(apiContext.activeHref).toBe('/docs/api/angular/chat/ChatComponent');
  });

  it.each([[[] as string[]], [['angular', 'chat']]])(
    'carries every export once on index page %j',
    async (segments) => {
      const tree = await ApiReferencePage({ segments });
      const workspace = workspaceOf(tree);
      const { apiContext } = workspace.props.docsContext;
      const view = find(workspace.props.docsSlot, (element) => element.type === ApiIndexView);
      expect(apiContext.symbolsEntrypointId).toBeUndefined();
      expect(unpackApiSymbols(apiContext.symbols)).toEqual(
        index.symbols.map(apiSymbolListing)
      );
      // One array for the index and the sidebar: it is serialized once.
      expect(view.props.index.symbols).toBe(apiContext.symbols);
      // No import paths: both read them from the docs bundle.
      expect(Object.keys(view.props.index)).toEqual(['symbols']);
      expect(apiContext).not.toHaveProperty('entrypoints');
      // A listing costs a few characters more than its name and kind.
      expect(JSON.stringify(apiContext.symbols).length).toBeLessThan(
        index.symbols.reduce(
          (sum, symbol) => sum + symbol.name.length + symbol.kind.length + 4,
          1500
        )
      );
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
      expect(find(tree, (element) => element.type === WebsiteSignals).props.catalog).toEqual({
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

describe('API reference page outline', () => {
  const railOf = (tree: ReactNode) =>
    find(
      workspaceOf(tree).props.docsSlot,
      (element) => element.type === ApiOutlineRail
    );

  it('gives a class page the rail and the header menu entry', async () => {
    const tree = await ApiReferencePage({
      segments: ['angular', 'chat', 'ChatComponent'],
    });
    // A rail per page: one symbol's entries never outlive a navigation.
    expect(railOf(tree).key).toBe('/docs/api/angular/chat/ChatComponent');
    // Both read the rendered sections, so the page ships no outline data.
    expect(railOf(tree).props).toEqual({});
    expect(actionsOf(tree).props.outline).toBe(true);
    expect(actionsOf(tree).props).not.toHaveProperty('headings');
  });

  it('outlines a class as sections with its members one level down', () => {
    const symbol = readApiSymbol('angular/chat', 'ChatComponent');
    if (!symbol) throw new Error('Expected ChatComponent');
    const outline = apiOutline(symbol);
    const sections = outline.filter((item) => item.level === 2);
    expect(sections.map((item) => item.text)).toEqual([
      'Declaration',
      'Constructor',
      'Properties',
      'Methods',
    ]);
    expect(sections.slice(1).map((item) => item.id)).toEqual([
      'constructor',
      'properties',
      'methods',
    ]);
    const after = (id: string) =>
      outline[outline.findIndex((item) => item.id === id) + 1];
    expect(after('properties')).toMatchObject({ level: 3, text: 'a2ui' });
    const ids = outline.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('shows no rail and no menu entry on a page with fewer than three headings', async () => {
    const small = index.symbols.find((item) => {
      const detail = readApiSymbol(item.entrypointId, item.name);
      return detail && apiOutline(detail).length === 0;
    });
    if (!small) throw new Error('Expected a symbol page without an outline');
    const tree = await ApiReferencePage({
      segments: [...small.entrypointId.split('/'), small.name],
    });
    expect(railOf(tree)).toBeUndefined();
    expect(actionsOf(tree).props.outline).toBe(false);
  });

  it.each([[[] as string[]], [['angular', 'chat']]])(
    'leaves index page %j without an outline',
    async (segments) => {
      const tree = await ApiReferencePage({ segments });
      expect(railOf(tree)).toBeUndefined();
      expect(actionsOf(tree).props.outline).toBe(false);
    }
  );
});
