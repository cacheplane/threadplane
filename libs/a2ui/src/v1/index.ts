import {
  BASIC_FUNCTIONS,
  Catalog,
  MessageProcessor,
  NodeResolver,
  effect,
  getValue,
  RELAXED_VALIDATION,
  validateMetadata,
  isValidUax31Identifier,
  type DataContext,
  type ComponentApi,
} from './engine.generated.js';
import {
  basicCatalogId,
  copyJson,
  copyModelValue,
  decodeA2ui,
  outbound,
  type Capabilities,
  type Model,
  type Outbound,
} from './protocol.js';
import { project } from './view.js';
import type { A2uiNode, RpcOptions } from './contracts.js';
import { rpcSession, contract } from './rpc.js';
import type { Json, FunctionCall } from './protocol.js';
export type {
  FunctionContract,
  RendererFunction,
  RpcOptions,
} from './contracts.js';
export type { FunctionCall } from './protocol.js';
export {
  basicCatalogId,
  createA2uiStream,
  decodeA2ui,
  inspectA2ui,
  negotiateA2ui,
} from './protocol.js';
export type {
  Capabilities,
  Finding,
  Inbound,
  Json,
  Model,
  Outbound,
} from './protocol.js';
export type { A2uiNode } from './contracts.js';
export { bindA2uiAttributes } from './attributes.js';

import { basicDefinitions } from './basic.js';
const definitions = Catalog.fromJson({
  ...basicDefinitions,
  protocolVersion: '1.0',
  catalogId: basicCatalogId,
});
const basic = new Catalog<ComponentApi>(
  basicCatalogId,
  '1.0',
  [...definitions.components.values()],
  BASIC_FUNCTIONS.map((fn) => {
    const current = definitions.functions.get(fn.name);
    return current ? { ...fn, schema: current.schema } : fn;
  }),
  { defs: basicDefinitions.$defs }
);
/** Snapshot of a surface and its resolved root. A new generation indicates that the renderer must discard the previous view. */
export interface SurfaceView {
  readonly metadata?: Model;
  readonly surfaceId: string;
  readonly generation: number;
  readonly root?: A2uiNode;
}
/** Optional model snapshots for the transport. Sharing requires permission from both the host and each surface. */
export interface TransportMetadata {
  a2uiRendererDataModel?: { version: '1.0'; surfaces: Record<string, Model> };
}
/** Configures a single agent session, including its transport, trusted catalogs, model sharing and read-only behavior. */
export interface RuntimeOptions extends RpcOptions {
  /** Trusted Basic action extensions. The host chooses the writable field. */
  readonly localActions?: Readonly<
    Record<
      string,
      {
        path: string;
        update(current: Json, args: Model): Json;
      }
    >
  >;
  /** Set false to discard the retired createSurface.theme field only. */
  readonly strictMode?: boolean;
  /** Opt in to inert placeholders and diagnostics for unknown types and same-scope cycles. */
  readonly renderFallbacks?: boolean;
  /** Trusted host catalog documents. Never load a catalog URL from a frame. */
  readonly catalogs?: readonly Model[];
  readonly send?: (frame: Outbound, metadata: TransportMetadata) => void;
  readonly allowDataModel?: boolean;
  readonly readOnly?: boolean;
}
function sessionBasic(options: RuntimeOptions) {
  if (!options.localActions) return basic;
  const extensions = Object.entries(options.localActions).map(
    ([name, { path, update }]) => {
      if (
        !isValidUax31Identifier(name) ||
        basic.functions.has(name) ||
        !path.startsWith('/') ||
        path === '/' ||
        path.split('/').length > 129
      )
        throw Error('Invalid local action registration');
      const api = Catalog.fromJson({
        protocolVersion: '1.0',
        catalogId: basicCatalogId,
        functions: {
          [name]: {
            type: 'object',
            returnType: 'void',
            allowedCallers: 'rendererOnly',
            requiresUserActivation: true,
            properties: {
              '@call': { const: name },
              args: { type: 'object', additionalProperties: true },
            },
            required: ['@call', 'args'],
          },
        },
      }).functions.get(name);
      if (!api) throw Error('Missing local action schema');
      return {
        ...api,
        execute(args: Record<string, unknown>, context: DataContext) {
          if (
            options.readOnly ||
            !context.isActionExecution ||
            !context.isUserActivated ||
            !context.surface ||
            context.surface.disposed
          )
            throw Error('Local action requires a user gesture');
          const current = copyModelValue(context.dataModel.get(path) ?? null);
          const next = copyJson(update(current, copyJson(args) as Model));
          if (!context.surface.disposed) context.dataModel.set(path, next);
        },
      };
    }
  );
  return new Catalog<ComponentApi>(
    basicCatalogId,
    '1.0',
    [...basic.components.values()],
    [...basic.functions.values(), ...extensions],
    { defs: basicDefinitions.$defs }
  );
}
/** Owns the live surfaces and pending calls for one creating agent. Dispose the runtime when that session ends. */
export interface A2uiRuntime {
  readonly capabilities: Capabilities;
  apply(frame: unknown): void;
  callAgent(surfaceId: string, call: FunctionCall): Promise<Json>;
  surface(id: string): SurfaceView | undefined;
  model(id: string): Model | undefined;
  metadata(): TransportMetadata;
  a2aMetadata(): TransportMetadata & { a2uiRendererCapabilities: Capabilities };
  subscribe(listener: () => void): () => void;
  dispose(): void;
}

// A renderer can switch session owners while keeping the same surface ID.
let generation = 0;

/** One owner (session and creating agent) per runtime. */
export function createA2uiRuntime(options: RuntimeOptions = {}): A2uiRuntime {
  const catalogIds = new Set([basicCatalogId]);
  const names = new Set(basic.components.keys());
  const catalogs = (options.catalogs ?? []).map((document) => {
    const id = document['catalogId'];
    if (
      typeof id !== 'string' ||
      !id ||
      catalogIds.has(id) ||
      document['protocolVersion'] !== '1.0'
    )
      throw Error('Expected a unique 1.0 catalog');
    const source = copyJson(document) as Model;
    validateMetadata(source['metadata']);
    const catalog = Catalog.fromJson(source);
    for (const fn of catalog.functions.values()) {
      if (
        fn.requiresUserActivation ||
        fn.allowedCallers === 'agentOnly' ||
        !contract(
          options.agentFunctions,
          { catalogId: id, '@call': fn.name },
          'rendererOnly'
        )
      )
        throw Error('Missing or unauthorized agent function contract');
    }
    for (const name of catalog.components.keys()) {
      if (names.has(name)) throw Error('Catalog view names must be unique');
      names.add(name);
    }
    catalogIds.add(id);
    return catalog;
  });
  const views = new Map<string, SurfaceView>();
  const cleanups = new Map<string, () => void>();
  const listeners = new Set<() => void>();
  let disposed = false,
    applying = false;
  function notify() {
    for (const listener of listeners) listener();
  }
  function metadata(): TransportMetadata {
    if (!options.allowDataModel) return {};
    const entries = Array.from(processor.getSurfaces())
      .filter(([, s]) => s.sendDataModel)
      .map(([id, s]) => [id, copyModelValue(s.dataModel.get('/'))]);
    return entries.length
      ? {
          a2uiRendererDataModel: {
            version: '1.0',
            surfaces: Object.fromEntries(entries),
          },
        }
      : {};
  }
  function send(value: unknown) {
    if (!disposed && !options.readOnly)
      options.send?.(outbound(value), metadata());
  }
  const processor = new MessageProcessor<ComponentApi>(
    [sessionBasic(options), ...catalogs],
    undefined,
    {
      version: '1.0',
      validationConfig: {
        ...RELAXED_VALIDATION,
        allowUnknownElements: !!options.renderFallbacks,
        targetVersion: '1.0',
      },
      unifiedOutbound: true,
      outboundListener: send,
    }
  );
  const rpc = rpcSession(
    processor,
    options,
    send,
    !!options.send && !options.readOnly
  );
  function attach(id: string) {
    const surface = processor.getSurface(id);
    if (!surface) throw Error('Missing A2UI surface after create');
    // Install policy before resolving the first binding. The SDK owns
    // per-surface sharing, invalidation and cancellation of reactive calls.
    surface.agentFunctionCaller =
      options.readOnly || !options.send
        ? undefined
        : async (call) => {
            const catalog = catalogs.find((c) => c.id === call.catalogId);
            if (
              !catalog?.functions.has(call['@call']) ||
              processor.getSurface(id) !== surface
            )
              throw Error('Undeclared agent function');
            return rpc.callAgent(id, {
              ...call,
              args: copyJson(call.args) as Model,
            });
          };
    const current = ++generation;
    // Unified outbound handles processor failures, but resolution errors
    // are emitted on the surface. Never forward evaluated values in errors.
    const errors = surface.onError.subscribe(
      ({ code, functionCallId, expression }) => {
        if (processor.getSurface(id) !== surface) return;
        if (code === 'UNKNOWN_COMPONENT_TYPE' || code === 'CYCLIC_REFERENCE') {
          send({
            version: '1.0',
            error: {
              code,
              surfaceId: id,
              message: 'Cannot render this component.',
            },
          });
          return;
        }
        // Initial bindings may be incomplete while streaming. Processor
        // rejections already go through unified outbound.
        if (applying && !functionCallId) return;
        if (code !== 'EXPRESSION_ERROR' && code !== 'EXECUTION_ERROR') return;
        send({
          version: '1.0',
          error: {
            code,
            ...(functionCallId ? { functionCallId } : { surfaceId: id }),
            message:
              expression === 'openUrl'
                ? 'openUrl requires a trusted user gesture.'
                : 'A2UI expression or action failed.',
          },
        });
      }
    );
    const resolver = new NodeResolver(surface);
    const stop = effect(() => {
      const root = getValue(resolver.rootNode);
      const metadata = getValue(surface.metadataSignal);
      views.set(id, {
        surfaceId: id,
        generation: current,
        metadata: metadata ? (copyJson(metadata) as Model) : undefined,
        root:
          root && !root.isPlaceholder
            ? project(root, !options.readOnly, !!options.send)
            : undefined,
      });
      if (!applying) notify();
    });
    cleanups.set(id, () => {
      errors.unsubscribe();
      stop();
      resolver.dispose();
      views.delete(id);
    });
  }
  function apply(input: unknown) {
    if (disposed || applying) throw Error('Inactive or busy A2UI session');
    const frame = decodeA2ui(input, options);
    if ('callRendererFunction' in frame) {
      if (options.readOnly) return;
      return rpc.receive(frame.callRendererFunction);
    }
    if ('agentFunctionResponse' in frame) {
      if (!options.readOnly) rpc.response(frame);
      return;
    }
    if (
      'createSurface' in frame &&
      frame.createSurface.sendDataModel &&
      !options.allowDataModel
    )
      throw Error('Data model sharing denied');
    applying = true;
    try {
      const [failure] = processor.processMessagesWithErrors(frame);
      if (failure)
        throw Error(failure.error.code + ': ' + failure.error.message);
      if ('createSurface' in frame) attach(frame.createSurface.surfaceId);
      if ('deleteSurface' in frame) {
        const id = frame.deleteSurface.surfaceId;
        rpc.remove(id);
        cleanups.get(id)?.();
        cleanups.delete(id);
      }
    } finally {
      applying = false;
    }
    notify();
  }
  const capabilities = { '1.0': { supportedCatalogIds: [...catalogIds] } };
  return {
    capabilities,
    a2aMetadata: () => ({
      a2uiRendererCapabilities: capabilities,
      ...metadata(),
    }),
    apply,
    metadata,
    callAgent: rpc.callAgent,
    surface: (id) => views.get(id),
    model(id) {
      const surface = processor.getSurface(id);
      return surface
        ? (copyModelValue(surface.dataModel.get('/')) as Model)
        : undefined;
    },
    subscribe(listener) {
      if (!disposed) listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const stop of cleanups.values()) stop();
      cleanups.clear();
      rpc.dispose();
      processor.dispose();
      notify();
      listeners.clear();
    },
  };
}
