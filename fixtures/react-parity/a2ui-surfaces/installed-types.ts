import {
  createA2uiSurfaces,
  type A2uiSurfaces,
  type A2uiSurfacesSnapshot,
  type A2uiSurfaceSnapshot,
  type A2uiComponentSnapshot,
  type A2uiValue,
} from '@threadplane/content/a2ui';
import type { A2uiMessage } from '@threadplane/a2ui';
import { useAgent } from '@threadplane/react';
import { observeAgent } from '@threadplane/angular';
const owner: A2uiSurfaces = createA2uiSurfaces();
export function inference() {
  const react = useAgent(owner),
    angular = observeAgent(owner)();
  const same: typeof react = angular;
  const snapshot: A2uiSurfacesSnapshot = same;
  // @ts-expect-error Published collection is immutable.
  snapshot.surfaces.push({});
  // @ts-expect-error Nested components are immutable.
  snapshot.surfaces[0].components[0].component = 'changed';
  // @ts-expect-error No backend aggregate is invented.
  void same.messages;
  return snapshot;
}
export function contracts(
  surface: A2uiSurfaceSnapshot,
  component: A2uiComponentSnapshot,
  value: A2uiValue
) {
  return { surface, component, value };
}
owner.apply({
  version: '1.0',
  createSurface: { surfaceId: 'a' },
});
// @ts-expect-error Model updates must include a value, including for deletion.
const missingValue: A2uiMessage = { version: '1.0', updateDataModel: { surfaceId: 'a', path: '/guest' } };
void missingValue;
