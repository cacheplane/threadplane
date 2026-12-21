import { useSyncExternalStore } from 'react';
import { basicCatalogId, type RuntimeOptions } from '@threadplane/a2ui';
import {
  createA2uiSurfaces,
  type A2uiSurfaces,
} from '@threadplane/content/a2ui';
import { A2uiSurface, type A2uiSurfaceProps } from '../src/a2ui/index.js';

export function store(
  components: readonly Record<string, unknown>[],
  dataModel: unknown = {},
  options: RuntimeOptions & { surfaceId?: string; sendDataModel?: boolean } = {}
) {
  const { surfaceId = 's', sendDataModel = false, ...configuration } = options;
  const surfaces = createA2uiSurfaces(configuration);
  surfaces.apply({
    version: '1.0',
    createSurface: {
      surfaceId,
      catalogId: basicCatalogId,
      components,
      dataModel,
      sendDataModel,
    },
  });
  return surfaces;
}

export function Host({
  surfaces,
  editable = true,
  ...props
}: Omit<
  Extract<A2uiSurfaceProps, { surface: unknown }>,
  'surface' | 'surfaces'
> & { surfaces: A2uiSurfaces; editable?: boolean }) {
  const snapshot = useSyncExternalStore(
    surfaces.subscribe,
    surfaces.getSnapshot,
    surfaces.getSnapshot
  );
  return (
    <A2uiSurface
      surface={snapshot.surfaces[0]}
      surfaces={editable ? surfaces : undefined}
      {...props}
    />
  );
}

export function surface(
  components: readonly Record<string, unknown>[],
  dataModel: unknown = {}
) {
  const surfaces = store(components, dataModel);
  const snapshot = surfaces.getSnapshot().surfaces[0];
  surfaces.dispose();
  return snapshot;
}
