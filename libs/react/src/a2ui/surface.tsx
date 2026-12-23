'use client';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type {
  A2uiActionMessage,
  A2uiErrorMessage,
  TransportMetadata,
} from '@threadplane/a2ui';
import {
  replayA2uiSurface,
  type A2uiSurfaces,
  type A2uiSurfaceSnapshot,
} from '@threadplane/content/a2ui';
import { A2uiV1Surface, type A2uiV1SurfaceProps } from './v1/index.js';

export interface SurfaceOptions
  extends Pick<A2uiV1SurfaceProps, 'className' | 'catalog' | 'catalogs'> {
  /** Return the submission promise to prevent repeat actions until it settles. Handle errors in the host. */
  readonly onAction?: (
    message: A2uiActionMessage,
    metadata: TransportMetadata
  ) => void;
  readonly onValidationError?: (message: A2uiErrorMessage) => void;
}
/** Select a live surface by ID or render a published snapshot with its optional store. */
export type A2uiSurfaceProps =
  | A2uiV1SurfaceProps
  | (SurfaceOptions & {
      readonly surface: A2uiSurfaceSnapshot;
      readonly surfaces?: A2uiSurfaces;
    });

const noSubscription = () => () => undefined;

function SnapshotSurface({
  surface,
  surfaces,
  onAction,
  onValidationError,
  ...view
}: Extract<A2uiSurfaceProps, { surface: unknown }>) {
  const session = useMemo(
    () => surfaces?.runtime ?? replayA2uiSurface(surface),
    [surfaces, surface]
  );
  const id = surface.surfaceId;
  const readPending = () => surfaces?.getSnapshot().actionPending === true;
  const pending = useSyncExternalStore(
    surfaces?.subscribe ?? noSubscription,
    readPending,
    readPending
  );
  useEffect(
    () =>
      surfaces?.listen((message, metadata) => {
        if ('action' in message && message.action.surfaceId === id)
          return onAction?.(message, metadata);
        if ('error' in message && message.error.surfaceId === id)
          onValidationError?.(message);
      }),
    [id, surfaces, onAction, onValidationError]
  );
  return (
    <A2uiV1Surface
      {...view}
      runtime={session}
      surfaceId={id}
      pending={pending}
    />
  );
}
/** Render a live runtime by ID or a published snapshot. A detached snapshot is read-only. */
/** Detached surface descriptors and data for store consumers and read-only replay. */
export function A2uiSurface(props: A2uiSurfaceProps) {
  return 'runtime' in props ? (
    <A2uiV1Surface {...props} />
  ) : (
    <SnapshotSurface {...props} />
  );
}
