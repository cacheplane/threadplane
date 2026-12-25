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
it('tracks immutable store state through replacement, deletion and teardown', () => {
  const store = createA2uiSurfaceStore(),
    state = store.surfaceState(surfaceId);
  store.apply(create);
  const first = state();
  expect(first?.surface.dataModel['title']).toBe('Booking');
  store.setValue(surfaceId, '/title', 'New');
  expect(state()?.surface.dataModel['title']).toBe('New');
  expect(first?.surface.dataModel['title']).toBe('Booking');
  store.apply({ version: '1.0', deleteSurface: { surfaceId } });
  expect(state()).toBeUndefined();
  store.apply(create);
  expect(store.surfaces().size).toBe(1);
  store.dispose();
  expect(() => store.apply(create)).toThrow();
});
it.each(['v0.9', 'v0.9.1', undefined])('rejects %s frames', (version) => {
  const store = createA2uiSurfaceStore();
  expect(() => store.apply({ ...create, version })).toThrow();
  expect(store.surfaces().size).toBe(0);
  store.dispose();
});
