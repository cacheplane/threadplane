import { it, expect } from 'vitest';
import { basicCatalogId } from '@threadplane/a2ui';
import {
  experimentalFoundationRuntime,
  foundationCatalogId,
} from '@threadplane/a2ui/foundation';
import { a2uiRendererCapabilities } from './capabilities';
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
