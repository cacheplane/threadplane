import { createA2uiSurfaces, type A2uiSurfacesSnapshot } from './index.js';
import type { A2uiCatalogComponent, A2uiMessage } from '@threadplane/a2ui';
const store = createA2uiSurfaces();
const snapshot: A2uiSurfacesSnapshot = store.getSnapshot();
// @ts-expect-error published surfaces are immutable
snapshot.surfaces.push({});
// @ts-expect-error a frame requires a wire version
const missing: A2uiMessage = { createSurface: { surfaceId: 's' } };
store.apply(missing);
// @ts-expect-error no undefined in wire data
store.setValue('s', '/a', undefined);
store.dispose();
const components: A2uiCatalogComponent[] = [
  {
    id: 'root',
    component: 'TextField',
    label: 'Guest',
    value: { '@path': '/guest' },
    '@checks': [
      {
        condition: {
          '@call': 'required',
          args: { value: { '@path': '/guest' } },
        },
      },
    ],
  },
];
const update: A2uiMessage = {
  version: '1.0',
  updateComponents: { surfaceId: 's', components },
};
store.apply(update);
const heading: A2uiCatalogComponent = {
  id: 'root',
  component: 'Text',
  text: 'Title',
  // @ts-expect-error 1.0 headings use Markdown
  variant: 'h1',
};
store.apply(heading);
