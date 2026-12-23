import {
  basicCatalogId,
  createA2uiRuntime,
  decodeA2ui,
  getByPointer,
  type A2uiCreateSurface,
  type A2uiComponent,
  type A2uiRuntime,
  type RuntimeOptions,
} from '@threadplane/a2ui';
import { captureValue } from './owned-value.js';
import type {
  A2uiSurfaces,
  A2uiSurfacesSnapshot,
  A2uiSurfaceSnapshot,
} from './types.js';

/** A conversation owns one runtime. Keep descriptors for snapshot consumers and read all live data from that runtime. */
export function createA2uiSurfaces(options: RuntimeOptions = {}): A2uiSurfaces {
  const entries = new Map<
    string,
    { create: A2uiCreateSurface; components: Map<string, A2uiComponent> }
  >();
  const subscribers = new Set<() => void>();
  const handlers = new Set<NonNullable<RuntimeOptions['send']>>();
  let dispatching = false;
  let actionPending = false;
  let disposed = false;
  const engine = createA2uiRuntime({
    ...options,
    send(frame, metadata) {
      if (!('action' in frame)) {
        options.send?.(frame, metadata);
        for (const handler of handlers) handler(frame, metadata);
        return;
      }
      if (dispatching || actionPending) return;
      // Lock before calling the host, including synchronous re-entry. A void
      // listener completes immediately. Wait for every asynchronous recipient.
      dispatching = true;
      const pending: Promise<unknown>[] = [];
      function track(value: unknown) {
        if (value && typeof (value as PromiseLike<unknown>).then === 'function')
          pending.push(Promise.resolve(value));
      }
      try {
        track(options.send?.(frame, metadata));
        for (const handler of handlers) track(handler(frame, metadata));
      } finally {
        dispatching = false;
        if (pending.length) {
          actionPending = true;
          void Promise.allSettled(pending).then(() => {
            actionPending = false;
            if (!disposed) publish();
          });
          if (!disposed) publish();
        }
      }
    },
  });
  let snapshot: A2uiSurfacesSnapshot = Object.freeze({
    surfaces: Object.freeze([]),
  });
  let applying = false;
  function publish() {
    if (applying) return;
    const surfaces: A2uiSurfaceSnapshot[] = [];
    for (const [surfaceId, { create, components }] of entries) {
      if (!engine.surface(surfaceId)?.root) continue;
      surfaces.push({
        ...create,
        surfaceId,
        catalogId: create.catalogId ?? basicCatalogId,
        components: [...components.values()],
        dataModel: engine.model(surfaceId) ?? {},
      });
    }
    if (!surfaces.length && !snapshot.surfaces.length) return;
    snapshot = captureValue({
      surfaces,
      ...(actionPending && { actionPending: true }),
    }) as unknown as A2uiSurfacesSnapshot;
    for (const notify of subscribers) notify();
  }
  const unsubscribe = engine.subscribe(publish);
  function apply(input: unknown) {
    const frame = decodeA2ui(input, options);
    // The internal fan-out callback alone is not a return channel.
    if (
      'callRendererFunction' in frame &&
      !options.readOnly &&
      !options.disableRpc &&
      !options.send &&
      !handlers.size
    )
      throw Error('No A2UI return channel');
    applying = true;
    try {
      engine.apply(frame);
      if ('createSurface' in frame) {
        const create = frame.createSurface;
        entries.set(create.surfaceId, {
          create,
          components: new Map(create.components?.map((c) => [c.id, c])),
        });
      } else if ('updateComponents' in frame) {
        const { surfaceId, components } = frame.updateComponents;
        const entry = entries.get(surfaceId);
        if (entry) for (const c of components) entry.components.set(c.id, c);
      } else if ('deleteSurface' in frame)
        entries.delete(frame.deleteSurface.surfaceId);
    } finally {
      applying = false;
    }
    publish();
  }
  function dispose() {
    disposed = true;
    unsubscribe();
    entries.clear();
    handlers.clear();
    subscribers.clear();
    engine.dispose();
  }
  return {
    runtime: { ...engine, apply, dispose },
    apply,
    dispose,
    getSnapshot: () => snapshot,
    subscribe(notify) {
      subscribers.add(notify);
      return () => {
        subscribers.delete(notify);
      };
    },
    listen(handler) {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    },
    setValue(surfaceId, path, value) {
      const model = engine.model(surfaceId);
      if (
        !model ||
        !engine.surface(surfaceId)?.root ||
        Object.is(getByPointer(model, path), value)
      )
        return false;
      apply({ version: '1.0', updateDataModel: { surfaceId, path, value } });
      return true;
    },
  };
}

/** Replay a detached snapshot without enabling edits, actions, RPC or model sharing. */
export function replayA2uiSurface(
  surface: A2uiSurfaceSnapshot,
  options: RuntimeOptions = {}
): A2uiRuntime {
  const runtime = createA2uiRuntime({
    ...options,
    send: undefined,
    readOnly: true,
  });
  runtime.apply({
    version: '1.0',
    createSurface: { ...surface, sendDataModel: false },
  });
  return runtime;
}
