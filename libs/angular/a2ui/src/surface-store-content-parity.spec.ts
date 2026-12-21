import { createA2uiSurfaces } from '@threadplane/content/a2ui';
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
it('publishes the same snapshots as content after each 1.0 frame', () => {
  const angular = createA2uiSurfaceStore(),
    content = createA2uiSurfaces();
  for (const frame of [
    create,
    {
      version: '1.0',
      updateDataModel: { surfaceId, path: '/title', value: 'Changed' },
    },
    {
      version: '1.0',
      updateComponents: {
        surfaceId,
        components: [{ id: 'root', component: 'Text', text: 'Ready' }],
      },
    },
    { version: '1.0', deleteSurface: { surfaceId } },
  ]) {
    angular.apply(frame);
    content.apply(frame);
    expect([...angular.surfaces().values()]).toEqual(
      content.getSnapshot().surfaces
    );
  }
  angular.dispose();
  content.dispose();
});
