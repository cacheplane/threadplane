import type {
  A2uiRuntime,
  A2uiSurface,
  A2uiComponent,
  Json,
  RuntimeOptions,
} from '@threadplane/a2ui';
/** Finite plain data. Arrays preserve holes and explicit undefined entries. */
export type A2uiValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | { readonly [key: string]: A2uiValue }
  | readonly A2uiValue[];

/** Immutable snapshot of a surface-local component descriptor. */
export type A2uiComponentSnapshot = Readonly<A2uiComponent>;
/** A published surface with owned component data and current model values. */
export type A2uiSurfaceSnapshot = Readonly<A2uiSurface>;
/** Ordered immutable collection of live surfaces that have both creation metadata and a root component. */
export interface A2uiSurfacesSnapshot {
  /** At least one action handler is still submitting this message. */
  readonly actionPending?: boolean;
  readonly surfaces: readonly A2uiSurfaceSnapshot[];
}

/** Application-owned accumulator that applies parsed A2UI envelopes and local edits, and publishes immutable live-surface snapshots. */
export interface A2uiSurfaces {
  readonly getSnapshot: () => A2uiSurfacesSnapshot;
  readonly subscribe: (notify: () => void) => () => void;
  readonly runtime: A2uiRuntime;
  readonly listen: (handler: NonNullable<RuntimeOptions['send']>) => () => void;
  readonly apply: (message: unknown) => void;
  /**
   * Writes one local edit into a live surface's data model, with the same
   * replace semantics as an agent `updateDataModel`. Nothing is sent anywhere.
   * Returns false, and publishes nothing, for a surface that is not live or a
   * value that is already there. `path` names one value below the root.
   */
  readonly setValue: (surfaceId: string, path: string, value: Json) => boolean;
  readonly dispose: () => void;
}
