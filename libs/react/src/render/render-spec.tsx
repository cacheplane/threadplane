import {
  Fragment,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from 'react';
import {
  evaluateVisibility,
  getByPath,
  resolveBindings,
  resolveElementProps,
  resolveRepeatItemStatePath,
  resolveRepeatStatePath,
  splitRepeatVisibility,
} from '@json-render/core';
import type {
  PropResolutionContext,
  VisibilityCondition,
} from '@json-render/core';
import { createRenderState } from '@threadplane/content/render-state';
import type {
  RenderElementData,
  RenderSpecData,
  RenderSpecProps,
  RenderValue,
} from './types.js';
import { ownRenderValue } from './values.js';
import { ownRenderFunctions } from './functions.js';
import { ReadinessGate } from './readiness.js';
import { RenderPendingFallback } from './pending-fallback.js';
import { RenderDevtoolsMark, RenderDevtoolsScope } from './devtools.js';
import type {
  RenderReadinessEntry,
  RenderStore,
  RenderViewProps,
} from './types.js';
import {
  checkRenderHandlers,
  dispatchElementEvent,
  type Interaction,
} from './interaction.js';

const EMPTY_STATE = Object.freeze({});
const NO_STORE = Object.freeze({});
const noSubscription = () => () => undefined;
declare const process: { readonly env: { readonly NODE_ENV?: string } };
/** The default admission: every resolved prop has a value, as in Angular's renderer. */
const allPropsDefined: RenderReadinessEntry['isReady'] = (props) =>
  Object.values(props).every((value) => value !== undefined);
interface ElementProps
  extends Pick<RenderSpecProps, 'registry' | 'loading' | 'fallback'> {
  readonly pendingFallback: RenderSpecProps['pendingFallback'];
  readonly spec: NonNullable<RenderSpecProps['spec']>;
  readonly elementKey: string;
  readonly context: PropResolutionContext;
  readonly ancestors: ReadonlySet<string>;
  readonly interaction: Interaction;
  readonly writable: boolean;
}
function repeatKey(
  item: unknown,
  field: string | undefined,
  index: number
): string {
  const value =
    field !== undefined &&
    item !== null &&
    typeof item === 'object' &&
    Object.hasOwn(item, field)
      ? (item as Record<string, unknown>)[field]
      : undefined;
  return typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value))
    ? `key:${typeof value}:${value}`
    : `index:${index}`;
}
/** Compute visible row scopes once for both default children and named slots. */
function repeatRows(
  elementKey: string,
  repeat: NonNullable<RenderElementData['repeat']>,
  context: PropResolutionContext,
  itemFilter: VisibilityCondition | undefined
) {
  // The nested path can arrive in a later spec patch.
  const { statePath } = repeat;
  if (typeof statePath !== 'string' && typeof statePath?.$item !== 'string')
    return null;
  const path = resolveRepeatStatePath(statePath, context.repeatBasePath);
  if (path === undefined) return null;
  const items = getByPath(context.stateModel, path);
  if (!Array.isArray(items)) return null;
  const identities = new Set<string>();
  const rows: { key: string; context: PropResolutionContext }[] = [];
  items.forEach((item: unknown, index: number) => {
    const row = {
      ...context,
      repeatItem: item,
      repeatIndex: index,
      repeatBasePath: resolveRepeatItemStatePath(path, index),
    };
    if (!evaluateVisibility(itemFilter, row)) return;
    const key = repeatKey(item, repeat.key, index);
    if (identities.has(key))
      throw new TypeError(
        `Duplicate repeat identity in render element ${JSON.stringify(
          elementKey
        )}.`
      );
    identities.add(key);
    rows.push({ key, context: row });
  });
  return rows;
}

function Element({
  spec,
  elementKey,
  registry,
  loading,
  fallback,
  pendingFallback,
  context,
  ancestors,
  interaction,
  writable,
}: ElementProps) {
  if (ancestors.has(elementKey) || !Object.hasOwn(spec.elements, elementKey))
    return null;
  const element = spec.elements[elementKey];
  const visible = (
    context.directives ? ownRenderValue(element.visible) : element.visible
  ) as VisibilityCondition | undefined;
  const { container, itemFilter } = element.repeat
    ? splitRepeatVisibility(visible, context.directives)
    : { container: visible, itemFilter: undefined };
  if (!evaluateVisibility(container, context)) return null;
  const registered = Object.hasOwn(registry, element.type)
    ? registry[element.type]
    : undefined;
  const entry = registered ?? fallback;
  if (!entry) return null;
  const rawProps = ownRenderValue(element.props, true) as Record<
    string,
    unknown
  >;
  const props = ownRenderValue(
    resolveElementProps(rawProps, context)
  ) as Readonly<Record<string, RenderValue>>;
  const bindings = resolveBindings(rawProps, context);
  const nextAncestors = new Set([...ancestors, elementKey]);
  const rows = element.repeat
    ? repeatRows(elementKey, element.repeat, context, itemFilter)
    : undefined;
  const childrenFor = (
    childKeys: readonly string[],
    childContext: PropResolutionContext
  ) =>
    childKeys.map((key) => (
      <Element
        key={key}
        spec={spec}
        elementKey={key}
        registry={registry}
        loading={loading}
        fallback={fallback}
        pendingFallback={pendingFallback}
        context={childContext}
        ancestors={nextAncestors}
        interaction={interaction}
        writable={writable}
      />
    ));
  const renderGroup = (keys: readonly string[]) => {
    if (new Set(keys).size !== keys.length)
      throw new TypeError(
        `Duplicate child IDs in render element ${JSON.stringify(elementKey)}.`
      );
    if (rows === undefined) return childrenFor(keys, context);
    return (
      rows &&
      rows.map((row) => (
        <Fragment key={row.key}>{childrenFor(keys, row.context)}</Fragment>
      ))
    );
  };
  const children = renderGroup(element.children ?? []);
  let slots: Record<string, ReactNode> | undefined;
  if (element.slots) {
    slots = Object.create(null) as Record<string, ReactNode>;
    for (const [name, keys] of Object.entries(element.slots)) {
      if (Array.isArray(keys))
        slots[name] = renderGroup(
          keys.filter((key) => typeof key === 'string')
        );
    }
    Object.freeze(slots);
  }
  const on = element.on;
  const view: RenderViewProps = {
    props,
    bindings: bindings ? Object.freeze({ ...bindings }) : undefined,
    elementKey,
    loading,
    children,
    slots,
    emit: (event, payload, source) =>
      dispatchElementEvent(interaction, on, event, context, payload, source),
    set: writable
      ? (path, value) => {
          if (interaction.alive())
            interaction.store()?.set(path, ownRenderValue(value));
        }
      : undefined,
    result: (value) => {
      if (interaction.alive())
        interaction.report({
          type: 'result',
          value: ownRenderValue(value),
          elementKey,
        });
    },
  };
  const Component = entry as Exclude<typeof entry, RenderReadinessEntry>;
  // As in Angular, a registered component waits while any resolved prop is
  // undefined, and a readiness entry without its own fallback shows the tree's
  // placeholder. `pendingFallback={null}` turns both off. The unknown-type
  // `fallback` is not a registry entry and mounts at once.
  const placeholder =
    pendingFallback === null
      ? undefined
      : pendingFallback ?? RenderPendingFallback;
  const own =
    Object.hasOwn(entry, 'kind') &&
    (entry as RenderReadinessEntry).kind === 'readiness'
      ? (entry as RenderReadinessEntry)
      : undefined;
  const gate: RenderReadinessEntry | undefined = own
    ? own.fallback !== undefined || placeholder === undefined
      ? own
      : { ...own, fallback: placeholder }
    : registered !== undefined && placeholder !== undefined
    ? {
        kind: 'readiness',
        component: Component,
        isReady: allPropsDefined,
        fallback: placeholder,
      }
    : undefined;
  return (
    <ElementLifecycle
      interaction={interaction}
      elementKey={elementKey}
      elementType={element.type}
    >
      {gate !== undefined ? (
        <ReadinessGate
          entry={gate}
          type={element.type}
          {...view}
        />
      ) : process.env.NODE_ENV !== 'production' ? (
        // Development only: the DevTools render report (see ./devtools.tsx).
        <>
          <RenderDevtoolsMark elementKey={elementKey} state="mounted" />
          <Component {...view} />
        </>
      ) : (
        <Component {...view} />
      )}
    </ElementLifecycle>
  );
}

/** Reports an element's view mounting and leaving, including the leaving after the tree unmounts. */
function ElementLifecycle({
  interaction,
  elementKey,
  elementType,
  children,
}: {
  readonly interaction: Interaction;
  readonly elementKey: string;
  readonly elementType: string;
  readonly children: ReactNode;
}) {
  useEffect(() => {
    const event = { type: 'lifecycle', scope: 'element', elementKey, elementType } as const;
    interaction.report({ ...event, event: 'mounted' });
    return () => interaction.report({ ...event, event: 'destroyed' });
  }, [interaction, elementKey, elementType]);
  return children;
}

/**
 * Present a caller-prepared tree. Application code owns validation, state and actions: the spec
 * names actions in its `on` bindings, and only `handlers` the application supplies run. With a
 * `store`, views can write state; with `state`, the tree is read-only. With neither, a spec that
 * carries `state` seeds a store the tree owns, so views can write.
 */
export function RenderSpec({
  spec,
  registry,
  state,
  store: suppliedStore,
  functions,
  directives,
  loading,
  fallback,
  pendingFallback,
  handlers,
  onEvent,
}: RenderSpecProps) {
  if (state !== undefined && suppliedStore !== undefined)
    throw new TypeError('RenderSpec takes state or a store, not both.');
  checkRenderHandlers(handlers);
  const store = useSeededStore(spec, state, suppliedStore);
  // Actions read the handlers, store and listener of the latest render.
  const latest = useRef({ handlers, store, state, onEvent });
  latest.current = { handlers, store, state, onEvent };
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const interaction = useMemo<Interaction>(
    () => ({
      handler: (action) => {
        const map = latest.current.handlers;
        return map && Object.hasOwn(map, action) ? map[action] : undefined;
      },
      store: () => latest.current.store,
      stateModel: () =>
        ownRenderValue(
          latest.current.store?.getSnapshot() ??
            latest.current.state ??
            EMPTY_STATE
        ) as Record<string, unknown>,
      report: (event) => latest.current.onEvent?.(event),
      alive: () => mounted.current,
    }),
    []
  );
  useEffect(() => {
    interaction.report({ type: 'lifecycle', event: 'mounted', scope: 'spec' });
    return () =>
      interaction.report({
        type: 'lifecycle',
        event: 'destroyed',
        scope: 'spec',
      });
  }, [interaction]);
  const subscribe = useCallback(
    (notify: () => void) =>
      store ? store.subscribe(notify) : noSubscription(),
    [store]
  );
  const read = useCallback(
    () => (store ? store.getSnapshot() : NO_STORE),
    [store]
  );
  const snapshot = useSyncExternalStore(subscribe, read, read);
  useStateChangeEvents(store, interaction);
  if (!spec) return null;
  // Keep resolver reads on owned plain data, including absent prototype-named paths.
  const stateModel = ownRenderValue(
    store ? snapshot : state ?? EMPTY_STATE
  ) as Record<string, unknown>;
  const tree = (
    <Element
      spec={spec}
      elementKey={spec.root}
      registry={registry}
      loading={loading}
      fallback={fallback}
      pendingFallback={pendingFallback}
      context={{
        stateModel,
        functions: ownRenderFunctions(functions),
        directives,
      }}
      ancestors={new Set()}
      interaction={interaction}
      writable={store !== undefined}
    />
  );
  // Development only: the DevTools render report (see ./devtools.tsx).
  if (process.env.NODE_ENV !== 'production')
    return (
      <RenderDevtoolsScope spec={spec} registry={registry}>
        {tree}
      </RenderDevtoolsScope>
    );
  return tree;
}

/**
 * The store the tree reads: the supplied one, else (without `state`) one seeded from the first
 * spec that carries `state`. The seeded store is created once and kept for the tree's lifetime.
 */
function useSeededStore(
  spec: RenderSpecData | null | undefined,
  state: RenderSpecProps['state'],
  supplied: RenderStore | undefined
): RenderStore | undefined {
  const seeded = useRef<RenderStore | undefined>(undefined);
  if (supplied !== undefined) return supplied;
  if (state !== undefined) return undefined;
  if (seeded.current === undefined && spec?.state !== undefined)
    seeded.current = createRenderState(
      ownRenderValue(spec.state) as Record<string, unknown>
    );
  return seeded.current;
}

/** Reports each store write as a `stateChange` event while the tree is mounted. */
function useStateChangeEvents(
  store: RenderStore | undefined,
  interaction: Interaction
) {
  useEffect(() => {
    if (!store) return;
    return store.subscribe(() => {
      if (!interaction.alive()) return;
      const snapshot = store.getSnapshot();
      const change = store.lastChange?.();
      interaction.report({
        type: 'stateChange',
        path: change?.path ?? '/',
        value: change ? change.value : snapshot,
        snapshot,
      });
    });
  }, [store, interaction]);
}
