// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  apiSymbolHref,
  apiSymbolFileName,
  filterApiSymbols,
  apiMemberAnchor,
  apiNavigationSymbol,
  packApiSymbols,
  unpackApiSymbols,
} from './api-reference-model';

describe('API reference identity and discovery', () => {
  it('keeps subpaths and duplicate exported names distinct', () => {
    expect(apiSymbolHref('react/chat', 'Chat')).toBe(
      '/docs/api/react/chat/Chat'
    );
    expect(apiSymbolHref('chat', 'Chat')).toBe('/docs/api/chat/Chat');
    expect(apiSymbolHref('core', 'Tools.define')).toBe(
      '/docs/api/core/Tools.define'
    );
    expect(() => apiSymbolHref('../escape', 'Chat')).toThrow();
    expect(apiSymbolFileName('A2uiRendererCapabilities').toLowerCase()).not.toBe(
      apiSymbolFileName('a2uiRendererCapabilities').toLowerCase()
    );
  });

  it('distinguishes static, instance and overload member anchors', () => {
    expect(apiMemberAnchor({ name: 'read', isStatic: true }, 1)).not.toBe(
      apiMemberAnchor({ name: 'read', isStatic: false }, 1)
    );
    expect(apiMemberAnchor({ name: 'read' }, 1)).not.toBe(
      apiMemberAnchor({ name: 'read' }, 2)
    );
    const member = {
      name: 'read',
      canonicalReference: '@threadplane/core!Client.read:member(1)',
    };
    expect(apiMemberAnchor(member, 1)).toBe(apiMemberAnchor(member, 9));
  });

  it('keeps deprecated and development symbols discoverable', () => {
    const symbols = [
      {
        name: 'Chat',
        entrypointId: 'react/chat',
        kind: 'Function',
        isDeprecated: true,
      },
      {
        name: 'ChatComponent',
        entrypointId: 'chat',
        kind: 'Class',
        isDeprecated: false,
      },
    ];
    const entries = [
      { id: 'react/chat', framework: 'react', status: 'development' },
      { id: 'chat', framework: 'angular', status: 'published' },
    ];
    expect(
      filterApiSymbols(symbols, entries, { query: 'chat', framework: 'react' })
    ).toEqual([symbols[0]]);
    expect(
      filterApiSymbols(symbols, entries, { query: '', framework: 'all' })
    ).toEqual(symbols);
  });
  it('keeps the dedicated shared and backend filters distinct', () => {
    const symbols = [
      { name: 'Protocol', entrypointId: 'core', kind: 'Interface' },
      {
        name: 'Middleware',
        entrypointId: 'middleware/langgraph',
        kind: 'Function',
      },
    ];
    const entries = [
      { id: 'core', framework: 'shared' as const },
      { id: 'middleware/langgraph', framework: 'backend' as const },
    ];
    expect(filterApiSymbols(symbols, entries, { framework: 'shared' })).toEqual(
      [symbols[0]]
    );
    expect(
      filterApiSymbols(symbols, entries, { framework: 'backend' })
    ).toEqual([symbols[1]]);
  });
});

describe('packed API listings', () => {
  const listings = [
    { name: 'Agent', entrypointId: 'angular', kind: 'Interface', href: '/docs/api/angular/Agent', isDeprecated: false },
    { name: 'agent', entrypointId: 'angular', kind: 'Function', href: '/docs/api/angular/agent', isDeprecated: true },
    { name: '$state', entrypointId: 'angular/chat', kind: 'Variable', href: '/docs/api/angular/chat/%24state', isDeprecated: false },
    { name: 'Agent', entrypointId: 'angular', kind: 'Class', href: '/docs/api/angular/Agent', isDeprecated: false },
  ];

  it('writes runs of one import path and reads back the same listings, in order', () => {
    const packed = packApiSymbols(listings);
    expect(packed).toEqual([
      ['angular', 'Agent:Interface agent:Function!'],
      ['angular/chat', '$state:Variable'],
      ['angular', 'Agent:Class'],
    ]);
    expect(unpackApiSymbols(packed)).toEqual(listings);
  });

  it('leaves the kind out of a sidebar listing', () => {
    const navigation = listings.map(apiNavigationSymbol);
    const packed = packApiSymbols(navigation);
    expect(packed[0]).toEqual(['angular', 'Agent agent!']);
    const unpacked = unpackApiSymbols(packed);
    expect(unpacked).toEqual(navigation);
    for (const symbol of unpacked) expect(symbol).not.toHaveProperty('kind');
  });

  it('packs nothing to nothing', () => {
    expect(packApiSymbols([])).toEqual([]);
    expect(unpackApiSymbols([])).toEqual([]);
  });

  it.each([
    ['a link the import path and name do not give', { href: '/docs/api/elsewhere/Agent' }],
    ['a name with a separator in it', { name: 'A B', href: '/docs/api/angular/A%20B' }],
    ['a kindless name that ends like a deprecation', { name: 'A!', kind: undefined, href: '/docs/api/angular/A!' }],
    ['a kind with a separator in it', { kind: 'Type:Alias' }],
  ])('refuses %s', (_name, change) => {
    expect(() => packApiSymbols([{ ...listings[0], ...change }])).toThrow(
      /do not survive packing/
    );
  });
});
