import { computed, signal, type Signal } from '@angular/core';
import type { A2uiMessage, RuntimeOptions } from '@threadplane/a2ui';
import {
  createA2uiSurfaces,
  type A2uiSurfaces,
  type A2uiSurfaceSnapshot,
} from '@threadplane/content/a2ui';

/** Pairs an Angular surface snapshot with its live store for actions and edits. */
export interface A2uiSurfaceState {
  readonly surface: A2uiSurfaceSnapshot;
  readonly store: A2uiSurfaces;
}
/** An application-owned 1.0 session with Angular signals for live surfaces and tool input. */
export interface A2uiSurfaceStore extends A2uiSurfaces {
  readonly surfaces: Signal<ReadonlyMap<string, A2uiSurfaceSnapshot>>;
  readonly surfaceStates: Signal<ReadonlyMap<string, A2uiSurfaceState>>;
  surface(id: string): Signal<A2uiSurfaceSnapshot | undefined>;
  surfaceState(id: string): Signal<A2uiSurfaceState | undefined>;
  applyPartialArgs(id: string, frames: readonly A2uiMessage[]): void;
  isPartialLive(id: string): boolean;
}
/** Angular signals for an agent-owned 1.0 session. Dispose the store when the conversation ends. */
export function createA2uiSurfaceStore(
  options: RuntimeOptions = {}
): A2uiSurfaceStore {
  const store = createA2uiSurfaces(options);
  const live = new Set<string>();
  const snapshot = signal(store.getSnapshot());
  store.subscribe(() => snapshot.set(store.getSnapshot()));
  const surfaces = computed(
    () =>
      new Map(
        snapshot().surfaces.map((surface) => [surface.surfaceId, surface])
      )
  );
  const surfaceStates = computed(
    () =>
      new Map(
        snapshot().surfaces.map((surface) => [
          surface.surfaceId,
          { surface, store },
        ])
      )
  );
  return {
    ...store,
    surfaces,
    surfaceStates,
    surface: (id: string) => computed(() => surfaces().get(id)),
    surfaceState: (id: string) => computed(() => surfaceStates().get(id)),
    applyPartialArgs(id: string, frames: readonly A2uiMessage[]) {
      for (const frame of frames) {
        store.apply(frame);
        live.add(id);
      }
    },
    isPartialLive: (id: string) => live.has(id),
    dispose() {
      live.clear();
      store.dispose();
    },
  };
}
