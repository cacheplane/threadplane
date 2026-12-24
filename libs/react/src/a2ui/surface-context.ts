import { createContext, useContext } from 'react';
import type { A2uiValue } from '@threadplane/content/a2ui';
import type { RenderValue, RenderViewProps } from '../render/index.js';

/** What a mounted surface offers its input components. */
export interface A2uiSurfaceWriter {
  /** False when the surface was given no store: inputs then show values and change nothing. */
  readonly editable: boolean;
  /** Writes one edit at a data model path; a missing path (a literal prop) is ignored. */
  readonly write: (path: string | undefined, value: A2uiValue) => void;
}

const READ_ONLY: A2uiSurfaceWriter = Object.freeze({
  editable: false,
  write: () => undefined,
});

/** Null outside a surface, so a catalog input can tell "no surface" from a read-only one. */
export const A2uiSurfaceContext = createContext<A2uiSurfaceWriter | null>(null);

/** The surrounding surface's write channel; read-only outside an editable `A2uiSurface`. */
export function useA2uiSurfaceWriter(): A2uiSurfaceWriter {
  return useContext(A2uiSurfaceContext) ?? READ_ONLY;
}

/**
 * Internal: where a catalog input writes. Inside a surface, the surface. In a
 * `RenderSpec` tree with a store, the view's own `set`, so the catalog also
 * serves as a registry for a JSON Render spec. Read-only otherwise.
 */
export function useA2uiInputWriter(
  set: RenderViewProps['set']
): A2uiSurfaceWriter {
  const surface = useContext(A2uiSurfaceContext);
  if (surface !== null) return surface;
  if (set === undefined) return READ_ONLY;
  return {
    editable: true,
    write: (path, value) => {
      if (path !== undefined) set(path, value as RenderValue);
    },
  };
}

/** Internal: which components can send an event action from this surface, and how. */
export interface A2uiSurfaceActions {
  readonly actionable: (componentId: string) => boolean;
  readonly act: (componentId: string) => void;
  /** The validation message to show for a component; empty when there is none. */
  readonly error: (componentId: string) => string;
}

export const A2uiActionContext = createContext<A2uiSurfaceActions>(
  Object.freeze({
    actionable: () => false,
    act: () => undefined,
    error: () => '',
  })
);

/** Internal: lets a Button used as a Modal's trigger be the one control that opens it. */
export interface A2uiModalTrigger {
  readonly expanded: boolean;
  readonly open: () => void;
  /** Called while a Button is mounted in the trigger; returns its release. */
  readonly claim: () => () => void;
}

export const A2uiModalTriggerContext = createContext<A2uiModalTrigger | null>(
  null
);
