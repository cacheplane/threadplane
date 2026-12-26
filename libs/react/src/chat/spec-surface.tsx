'use client';
import { Suspense, useCallback, useRef, type ReactNode } from 'react';
import { createRenderState } from '@threadplane/content/render-state';
import type { MessageRow } from '@threadplane/content/messages';
import { RenderSpec } from '../render/render-spec.js';
import type {
  ReactRenderRegistry,
  RenderEvent,
  RenderStore,
} from '../render/index.js';
import type { MessageGenerativeUi, SpecTree } from './generative-ui.js';
import { SourceDetails } from './surface.js';

/**
 * @internal One spec's tree with the state it writes to. The caller contains
 * its failures and its loading.
 */
export function SpecSurface({
  row,
  options,
  skeleton,
  tree,
}: {
  readonly row: MessageRow;
  readonly options: MessageGenerativeUi & {
    readonly registry: ReactRenderRegistry;
  };
  readonly skeleton: ReactNode;
  readonly tree: SpecTree | null;
}) {
  const { content, delivery } = row.message;
  const streaming = delivery.phase === 'streaming';
  const progressive = options.progressive === true;
  const { handlers, onRenderEvent } = options;
  const interactive =
    handlers !== undefined ||
    options.store !== undefined ||
    onRenderEvent !== undefined;
  // A spec's own state arrives once, when its `state` object finishes, or,
  // when progressive, one top-level path at a time.
  const seed = tree?.state;
  const seeded = progressive
    ? Object.keys(seed ?? {}).join('/')
    : String(seed !== undefined);
  const own = useRef<{ readonly seeded: string; readonly store: RenderStore }>(
    undefined
  );
  let store = options.store;
  if (interactive && store === undefined) {
    if (own.current?.seeded !== seeded)
      own.current = {
        seeded,
        // A new store, not writes to the old one, so seeding reports no
        // state change; what a view already wrote wins over a later seed.
        store: createRenderState(
          progressive ? { ...seed, ...own.current?.store.getSnapshot() } : seed
        ),
      };
    store = own.current.store;
  }
  const messageId = row.message.id;
  const onEvent = useCallback(
    (event: RenderEvent) => onRenderEvent?.({ messageId, event }),
    [onRenderEvent, messageId]
  );
  if (tree === null) return skeleton;
  const shared = {
    spec: tree.spec,
    registry: options.registry,
    functions: options.functions,
    fallback: options.fallback,
    pendingFallback: options.pendingFallback,
    loading: streaming,
  };
  return (
    <Suspense fallback={skeleton}>
      <div
        className="tp-chat-generative-ui"
        data-kind="spec"
        data-streaming={String(streaming)}
      >
        {store === undefined ? (
          <RenderSpec {...shared} state={tree.state} />
        ) : (
          <RenderSpec
            {...shared}
            store={store}
            handlers={handlers}
            onEvent={onRenderEvent === undefined ? undefined : onEvent}
          />
        )}
      </div>
      <SourceDetails kind="spec" content={content} options={options} />
    </Suspense>
  );
}
