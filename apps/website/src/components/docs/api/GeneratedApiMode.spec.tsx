// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GeneratedApiMode } from './GeneratedApiMode';
import { ApiIndexView } from './ApiIndexView';
import { readApiIndex } from '../../../lib/api-reference';
import {
  apiSymbolListing,
  unpackApiSymbols,
} from '../../../lib/api-reference-model';

afterEach(cleanup);

describe('generated API mode', () => {
  it('uses the Angular document’s extracted package declarations', () => {
    render(
      GeneratedApiMode({ docsPath: '/docs/angular/ag-ui/guides/interrupts' })
    );
    // The backend package is framework-neutral, so the Angular page lists it
    // together with the Angular binding that observes its session.
    expect(
      screen.getByRole('link', { name: 'createSession' }).getAttribute('href')
    ).toBe('/docs/api/ag-ui/createSession');
    expect(
      screen.getByRole('link', { name: 'injectAgent' }).getAttribute('href')
    ).toBe('/docs/api/angular/injectAgent');
    expect(
      screen.getByRole('link', { name: 'provideFakeAgent' }).getAttribute('href')
    ).toBe('/docs/api/angular/testing/provideFakeAgent');
    expect(screen.queryByRole('link', { name: 'useAgent' })).toBeNull();
    expect(screen.queryByText('InterruptsComponent')).toBeNull();
  });

  it('keeps React package identities separate', () => {
    render(
      GeneratedApiMode({ docsPath: '/docs/react/ag-ui/guides/interrupts' })
    );
    expect(
      screen.getByRole('link', { name: 'useAgent' }).getAttribute('href')
    ).toBe('/docs/api/react/useAgent');
    expect(
      screen.getByRole('link', { name: 'createSession' }).getAttribute('href')
    ).toBe('/docs/api/ag-ui/createSession');
    expect(screen.queryByRole('link', { name: 'injectAgent' })).toBeNull();
  });

  it('falls back to the package index when a page has no library', () => {
    render(GeneratedApiMode({ docsPath: '/docs/examples' }));
    expect(
      screen.getByRole('link', { name: '@threadplane/ag-ui' })
    ).toBeTruthy();
    expect(
      screen.getByRole('link', { name: '@threadplane/react' })
    ).toBeTruthy();
  });

  it('hands the browser listings, not the generated records', () => {
    const tree = GeneratedApiMode({
      docsPath: '/docs/angular/chat/getting-started/introduction',
    });
    const find = (node: any): any =>
      Array.isArray(node)
        ? node.map(find).find(Boolean)
        : node?.type === ApiIndexView
        ? node
        : node?.props
        ? find(node.props.children)
        : undefined;
    const { index } = find(tree).props;
    expect(Object.keys(index).sort()).toEqual(['entrypoints', 'symbols']);
    // Import paths by id, listings packed: no generated record crosses over.
    for (const entry of index.entrypoints) expect(typeof entry).toBe('string');
    expect(index.entrypoints).toContain('angular/chat');
    const full = readApiIndex();
    const symbols = unpackApiSymbols(index.symbols);
    expect(symbols.length).toBeGreaterThan(100);
    expect(symbols).toEqual(
      full.symbols
        .filter((symbol) => index.entrypoints.includes(symbol.entrypointId))
        .map(apiSymbolListing)
    );
  });
});
