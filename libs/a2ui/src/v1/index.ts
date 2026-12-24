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
  A2uiRejection,
  basicCatalogId,
  copyJson,
  copyModelValue,
  decodeA2ui,
  outbound,
  record,
  type Capabilities,
  type Model,
  type Outbound,
} from './protocol.js';
import { project, type ViewOptions } from './view.js';
import type {
  A2uiNode,
  RpcOptions,
  WritableFields,
  CatalogFunction,
} from './contracts.js';
import { rpcSession, contract } from './rpc.js';
import type { Json, FunctionCall } from './protocol.js';
export type {
  FunctionContract,
  CatalogFunction,
  CatalogFunctionContext,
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
export { a2uiDateTimeInput } from './date-time.js';
export { inspectA2uiMessage, type MessageFinding } from './inspect-message.js';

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
interface LocalAction {
  readonly path: string;
  update(current: Json, args: Model): Json;
}

/** Configures a single agent session, including its transport, trusted catalogs, model sharing and read-only behavior. */
export interface RuntimeOptions extends RpcOptions {
  /** Local actions declared by trusted extension catalogs. A call must name
   * the registered target path and originate from a user gesture. */
  readonly catalogActions?: readonly (LocalAction & {
    readonly catalogId: string;
    readonly name: string;
  })[];
  /** Trusted Basic action extensions. The host chooses the writable field. */
  readonly localActions?: Readonly<Record<string, LocalAction>>;
  /** Set false to discard the retired createSurface.theme field only. */
  readonly strictMode?: boolean;
  /** Opt in to inert placeholders and diagnostics for unknown types and same-scope cycles. */
  readonly renderFallbacks?: boolean;
  /** Local implementations for trusted schemas. These are never callable via agent RPC. */
  readonly catalogFunctions?: Readonly<
    Record<string, Readonly<Record<string, CatalogFunction>>>
  >;
  /** Allowed binding names by catalog ID and component type. Defaults to value. */
  readonly writableFields?: WritableFields;
  /** Trusted host catalog documents. Never load a catalog URL from a frame. */
  readonly catalogs?: readonly Model[];
  readonly send?: (frame: Outbound, metadata: TransportMetadata) => void;
  readonly allowDataModel?: boolean;
  readonly readOnly?: boolean;
  /** Validate but skip RPC frames and disable agent calls in replayable message text. User actions remain available. */
  readonly disableRpc?: boolean;
}
function localExecutor(
  options: RuntimeOptions,
  { path, update }: LocalAction,
  requirePath: boolean,
  mutate: (write: () => void) => void
) {
  if (!path.startsWith('/') || path === '/' || path.split('/').length > 129)
    throw Error('Invalid local action path');
  return (args: Record<string, unknown>, context: DataContext) => {
    if (
      options.readOnly ||
      !context.isActionExecution ||
      !context.isUserActivated ||
      !context.surface ||
      context.surface.disposed
    )
      throw Error('Local action requires a user gesture');
    if (requirePath && args['path'] !== path)
      throw Error('Unauthorized catalog action path');
    const current = copyModelValue(context.dataModel.get(path) ?? null);
    const next = copyJson(update(current, copyJson(args) as Model));
    if (!context.surface.disposed)
      mutate(() => context.dataModel.set(path, next));
  };
}

function sessionBasic(
  options: RuntimeOptions,
  mutate: (write: () => void) => void
) {
  if (!options.localActions) return basic;
  const extensions = Object.entries(options.localActions).map(
    ([name, action]) => {
      if (!isValidUax31Identifier(name) || basic.functions.has(name))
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
        execute: localExecutor(options, action, false, mutate),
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
  const ambiguous = new Set<string>();
  const registrations = [...(options.catalogActions ?? [])];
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
    const implementations =
      options.catalogFunctions && Object.hasOwn(options.catalogFunctions, id)
        ? options.catalogFunctions[id]
        : undefined;
    const validating = new Set<string>();
    const functions = [...catalog.functions.values()].map((fn) => {
      if (implementations && Object.hasOwn(implementations, fn.name)) {
        const implementation = implementations[fn.name];
        if (fn.allowedCallers === 'agentOnly')
          throw Error('Agent-only catalog function');
        if (implementation === 'basic') {
          const shared = basic.functions.get(fn.name);
          if (
            !shared ||
            shared.returnType !== fn.returnType ||
            !!shared.requiresUserActivation !== !!fn.requiresUserActivation
          )
            throw Error('Incompatible Basic function ' + fn.name);
          return { ...shared, schema: fn.schema };
        }
        return {
          ...fn,
          allowedCallers: 'rendererOnly' as const,
          execute(args: Record<string, unknown>, ctx: DataContext) {
            const active = () =>
              !options.readOnly &&
              !!ctx.surface &&
              !ctx.surface.disposed &&
              ctx.isActionExecution &&
              ctx.isUserActivated;
            if (fn.requiresUserActivation && !active())
              throw Error('User gesture required');
            function pathOf(path: string) {
              const resolved = ctx.resolvePath(path);
              if (
                !path ||
                resolved === '/' ||
                resolved.split('/').length > 129 ||
                /(?:^|\/)(?:__proto__|prototype|constructor|\.\.?)(?:\/|$)/.test(
                  path
                )
              )
                throw Error('Invalid action target');
              return resolved;
            }
            return implementation(args as Model, {
              valid(key) {
                const target = ctx.surface?.componentsModel.get(key);
                if (!target || validating.has(key)) return false;
                validating.add(key);
                try {
                  const checks = target.properties['@checks'];
                  return (
                    !Array.isArray(checks) ||
                    checks.every((check) => {
                      const result = ctx.resolveDynamicValue<unknown>(
                        check.condition
                      );
                      return (
                        result === true ||
                        (record(result) &&
                          (result['valid'] === true ||
                            ['warning', 'info'].includes(
                              String(result['severity'])
                            )))
                      );
                    })
                  );
                } finally {
                  validating.delete(key);
                }
              },
              get(path) {
                return copyModelValue(ctx.dataModel.get(pathOf(path)) ?? null);
              },
              set(path, value) {
                if (!fn.requiresUserActivation || !active())
                  throw Error('Write outside a user action');
                mutate(() => ctx.dataModel.set(pathOf(path), copyJson(value)));
              },
            });
          },
        };
      }
      const index = registrations.findIndex(
        (entry) => entry.catalogId === id && entry.name === fn.name
      );
      if (index >= 0) {
        const action = registrations.splice(index, 1)[0];
        if (
          !fn.requiresUserActivation ||
          fn.returnType !== 'void' ||
          fn.allowedCallers === 'agentOnly'
        )
          throw Error('Invalid catalog action');
        return {
          ...fn,
          allowedCallers: 'rendererOnly' as const,
          execute: localExecutor(options, action, true, mutate),
        };
      }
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
      return fn;
    });
    for (const name of catalog.components.keys()) {
      if (names.has(name)) ambiguous.add(name);
      names.add(name);
    }
    catalogIds.add(id);
    return catalog.withEntries([...catalog.components.values()], functions);
  });
  if (registrations.length) throw Error('Unknown or duplicate catalog action');
  const viewOptions = {
    interactive: !options.readOnly,
    canSend: !!options.send,
    ambiguous,
    writableFields: options.writableFields,
  };
  const views = new Map<string, SurfaceView>();
  // Every outbound event can include other surfaces' shared models.
  // Withhold a model until its bound controls are in range.
  const invalidFieldPaths = new Map<string, Set<string>>();
  const cleanups = new Map<string, () => void>();
  const listeners = new Set<() => void>();
  let disposed = false,
    applying = false;
  // Bound writes notify synchronously through the resolver. Local actions
  // can also write paths that only occur in a later event's context.
  let revision = 0;
  function mutate(write: () => void) {
    const before = revision;
    write();
    if (before === revision && !disposed && !applying) notify();
  }
  function notify() {
    revision++;
    for (const listener of listeners) listener();
  }
  function metadata(): TransportMetadata {
    if (!options.allowDataModel) return {};
    const entries = Array.from(processor.getSurfaces())
      .filter(([id, s]) => s.sendDataModel && !invalidFieldPaths.get(id)?.size)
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
    [sessionBasic(options, mutate), ...catalogs],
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
  const skipRpc = options.readOnly || options.disableRpc;
  const rpc = rpcSession(processor, options, send, !!options.send && !skipRpc);
  function attach(id: string) {
    const surface = processor.getSurface(id);
    if (!surface) throw Error('Missing A2UI surface after create');
    // Install policy before resolving the first binding. The SDK owns
    // per-surface sharing, invalidation and cancellation of reactive calls.
    surface.agentFunctionCaller =
      skipRpc || !options.send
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
    // Keep the guard local to this surface and current for retained callbacks.
    const invalidFields = new Set<string>();
    invalidFieldPaths.set(id, invalidFields);
    const projection: ViewOptions = {
      ...viewOptions,
      invalidFields,
      implicitClocks: new WeakSet(),
    };
    const stop = effect(() => {
      const root = getValue(resolver.rootNode);
      const metadata = getValue(surface.metadataSignal);
      invalidFields.clear();
      views.set(id, {
        surfaceId: id,
        generation: current,
        metadata: metadata ? (copyJson(metadata) as Model) : undefined,
        root:
          root && !root.isPlaceholder ? project(root, projection) : undefined,
      });
      if (!applying) notify();
    });
    cleanups.set(id, () => {
      errors.unsubscribe();
      stop();
      resolver.dispose();
      invalidFieldPaths.delete(id);
      views.delete(id);
    });
  }
  function apply(input: unknown) {
    if (disposed || applying) throw Error('Inactive or busy A2UI session');
    const frame = decodeA2ui(input, options);
    if ('callRendererFunction' in frame) {
      if (skipRpc) return;
      return rpc.receive(frame.callRendererFunction);
    }
    if ('agentFunctionResponse' in frame) {
      if (!skipRpc) rpc.response(frame);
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
      if (failure) throw new A2uiRejection(failure.error);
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
