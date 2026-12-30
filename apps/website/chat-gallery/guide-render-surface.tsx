import { lazy, useEffect, useState } from 'react';
import { basicCatalogId } from '@threadplane/a2ui';
import { createA2uiSurfaces } from '@threadplane/content/a2ui';
import { A2uiSurface } from '@threadplane/react/a2ui';

const AngularSurface = lazy(async () => ({
  default: (await import('./guide-flight-surface-angular')).AngularSurface,
}));

export default function TripSurface({
  framework,
}: {
  framework: 'angular' | 'react';
}) {
  const [store] = useState(() => {
    const surface = createA2uiSurfaces();
    surface.apply({
      version: '1.0',
      createSurface: {
        surfaceId: 'trip',
        catalogId: basicCatalogId,
        components: [
          {
            id: 'root',
            component: 'Text',
            text: '9:00 AM · Portland Japanese Garden',
          },
        ],
      },
    });
    return surface;
  });
  useEffect(() => () => store.dispose(), [store]);
  const [surface] = store.getSnapshot().surfaces;
  return framework === 'angular' ? (
    <AngularSurface surface={surface} store={store} variant="live" />
  ) : (
    <A2uiSurface runtime={store.runtime} surfaceId="trip" />
  );
}
