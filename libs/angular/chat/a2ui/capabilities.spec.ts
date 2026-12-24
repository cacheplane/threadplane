import { it, expect } from 'vitest';
import { basicCatalogId } from '@threadplane/a2ui';
import {
  experimentalFoundationRuntime,
  foundationCatalogId,
} from '@threadplane/a2ui/foundation';
import { a2uiRendererCapabilities } from './capabilities';

it.each([
  { catalogId: '', protocolVersion: '1.0' },
  { catalogId: 'legacy', protocolVersion: '0.9' },
  { catalogId: basicCatalogId, protocolVersion: '1.0' },
])(
  'rejects invalid catalog identifiers or versions before negotiation',
  (catalog) => {
    expect(() =>
      a2uiRendererCapabilities({ runtime: { catalogs: [catalog] } })
    ).toThrow('Expected a unique 1.0 catalog');
  }
);

it('advertises Basic only until Foundation is explicitly enabled', () => {
  expect(a2uiRendererCapabilities()).toEqual({
    '1.0': { supportedCatalogIds: [basicCatalogId] },
  });
  expect(
    a2uiRendererCapabilities({ runtime: experimentalFoundationRuntime() })[
      '1.0'
    ].supportedCatalogIds
  ).toEqual([basicCatalogId, foundationCatalogId]);
  expect(a2uiRendererCapabilities()['1.0'].supportedCatalogIds).toEqual([
    basicCatalogId,
  ]);
});
