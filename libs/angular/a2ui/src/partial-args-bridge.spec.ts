import { createPartialArgsBridge } from './partial-args-bridge';
import { basicCatalogId } from '@threadplane/a2ui';
import { it, expect } from 'vitest';
import { createA2uiSurfaceStore } from './surface-store';
const surfaceId = 's';
const create = {
  version: '1.0',
  createSurface: {
    surfaceId,
    catalogId: basicCatalogId,
    components: [
      { id: 'root', component: 'Text', text: { '@path': '/title' } },
    ],
    dataModel: { title: 'Booking' },
  },
};
it('commits a completed frame only once while the array is still streaming', () => {
  const store = createA2uiSurfaceStore(),
    bridge = createPartialArgsBridge(store);
  const args = JSON.stringify({ envelopes: [create] });
  bridge.push('c', args.slice(0, -3));
  expect(store.isPartialLive('c')).toBe(false);
  bridge.push('c', args.slice(0, -2));
  expect(store.surface(surfaceId)()?.dataModel['title']).toBe('Booking');
  store.setValue(surfaceId, '/title', 'Edited');
  bridge.push('c', args);
  expect(store.surface(surfaceId)()?.dataModel['title']).toBe('Edited');
  store.dispose();
});
it.each([
  '{broken',
  JSON.stringify({ envelopes: [{ ...create, version: 'v0.9' }] }),
  JSON.stringify({
    envelopes: [
      {
        version: '1.0',
        updateComponents: {
          surfaceId,
          components: create.createSurface.components,
        },
      },
    ],
  }),
])('rejects bad arguments without inventing a surface', (args) => {
  const store = createA2uiSurfaceStore(),
    bridge = createPartialArgsBridge(store);
  bridge.push('c', args);
  expect(bridge.isPoisoned('c')).toBe(true);
  expect(store.surfaces().size).toBe(0);
  store.dispose();
});
