import { isValidElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
// The page reads its analytics entry from a server-only module.
vi.mock('server-only', () => ({}));
import { ApiReferencePage } from './ApiReferencePage';
import { ApiIndexView } from './ApiIndexView';
import { WebsiteWorkspace } from '../../workspace/WebsiteWorkspace';
import { WebsiteSignals } from '../../shared/WebsiteSignals';
import { readApiIndex } from '../../../lib/api-reference';
import { websiteContentCatalog } from '../../../lib/growth/website-content';

function find(node: ReactNode, type: unknown): any {
  if (Array.isArray(node))
    return node.map((child) => find(child, type)).find(Boolean);
  if (!isValidElement<{ children?: ReactNode }>(node)) return undefined;
  return node.type === type ? node : find(node.props.children, type);
}

const index = readApiIndex();

describe('API reference page payload', () => {
  it('carries only the current import path’s exports on a symbol page', async () => {
    const tree = await ApiReferencePage({
      segments: ['angular', 'chat', 'ChatComponent'],
    });
    const { apiContext } = find(tree, WebsiteWorkspace).props.docsContext;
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
      const workspace = find(tree, WebsiteWorkspace);
      const { apiContext } = workspace.props.docsContext;
      const view = find(workspace.props.docsSlot, ApiIndexView);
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
      expect(find(tree, WebsiteSignals).props.catalog).toEqual({
        [path]: entry,
      });
    }
  );
});
