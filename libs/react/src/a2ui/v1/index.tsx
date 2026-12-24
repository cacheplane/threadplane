'use client';
import {
  useSyncExternalStore,
  useMemo,
  type ComponentType,
  type ReactNode,
} from 'react';
import { createA2uiTextSnapshot } from '@threadplane/content/markdown';
import { Markdown } from '../../markdown/index.js';
import {
  bindA2uiAttributes,
  basicCatalogId,
  type A2uiRuntime,
  type A2uiNode,
  type Json,
} from '@threadplane/a2ui/v1';
import type {
  ReactRenderRegistry,
  RenderViewProps,
} from '../../render/index.js';
import { a2uiEagerCatalog } from '../catalog/index.js';
import { A2uiSurfaceContext, A2uiActionContext } from '../surface-context.js';

/** A catalog-specific view reads its resolved node and renders each named slot once. */
export interface A2uiV1ViewProps {
  readonly node: A2uiNode;
  readonly renderSlot: (name: string) => ReactNode;
}

/** Native views indexed first by catalog ID and then by component name. */
export type A2uiV1Catalogs = Readonly<
  Record<string, Readonly<Record<string, ComponentType<A2uiV1ViewProps>>>>
>;

/** Selects one surface from a host-owned runtime and optionally supplies a native React view registry. */
export interface A2uiV1SurfaceProps {
  /** Prevent interaction while an action is being submitted. */
  readonly pending?: boolean;
  readonly runtime: A2uiRuntime;
  readonly surfaceId: string;
  readonly className?: string;
  readonly catalog?: ReactRenderRegistry;
  readonly catalogs?: A2uiV1Catalogs;
}

function FormattedText({ props }: RenderViewProps) {
  const text = String(props['text']);
  const snapshot = useMemo(() => createA2uiTextSnapshot(text), [text]);
  return (
    <div
      className={
        props['variant'] === 'caption' ? 'a2ui-text-caption' : 'a2ui-text-body'
      }
    >
      <Markdown snapshot={snapshot} />
    </div>
  );
}
function NodeView({
  node,
  catalog,
  catalogs,
}: {
  node: A2uiNode;
  catalog: ReactRenderRegistry;
  catalogs: A2uiV1Catalogs;
}) {
  const id = node.catalogId;
  if (!node.occupiesLayout || !id) return null;
  const views = Object.hasOwn(catalogs, id) && catalogs[id];
  const renderChild = (child: A2uiNode) => (
    <NodeView
      key={child.key}
      node={child}
      catalog={catalog}
      catalogs={catalogs}
    />
  );
  if (views && Object.hasOwn(views, node.type)) {
    const Native = views[node.type];
    const { live, hidden } = node.accessibility;
    return (
      <div
        style={{ display: 'contents' }}
        data-a2ui-id={node.id}
        aria-live={live}
        aria-hidden={hidden || undefined}
        inert={hidden}
        ref={(host) =>
          host && node.type === 'Button'
            ? bindA2uiAttributes(host, node)
            : undefined
        }
      >
        <Native
          node={node}
          renderSlot={(name) => node.slots[name]?.map(renderChild)}
        />
      </div>
    );
  }
  if (!node.acceptsUnqualifiedView && id !== basicCatalogId) return null;
  // A pending trigger has no focusable content. Keep its slot separate
  // from the body until the trigger arrives in a later frame.
  if (
    id === basicCatalogId &&
    node.type === 'Modal' &&
    !node.slots['trigger']?.[0]?.occupiesLayout
  )
    return null;
  const entry = catalog[node.type];
  if (!Object.hasOwn(catalog, node.type) || !entry) return null;
  const native =
    typeof entry === 'object' && 'kind' in entry ? entry.component : entry;
  const View =
    node.type === 'Text' &&
    native === a2uiEagerCatalog()['Text'] &&
    node.props['markdown']
      ? FormattedText
      : native;
  const props = node.props as RenderViewProps['props'];
  if (typeof entry === 'object' && 'kind' in entry && !entry.isReady(props)) {
    const Pending = entry.fallback;
    return Pending ? <Pending props={props} elementKey={node.key} /> : null;
  }
  const act = () => void node.press();
  return (
    <A2uiSurfaceContext.Provider
      value={{
        editable: node.editable,
        write: (path, value) => {
          if (path === 'value') node.edit(value as Json);
        },
      }}
    >
      <A2uiActionContext.Provider
        value={{
          actionable: () => !node.disabled,
          act,
          error: () => node.errors[0] ?? '',
        }}
      >
        <div
          style={{ display: 'contents' }}
          ref={(host) => (host ? bindA2uiAttributes(host, node) : undefined)}
        >
          <View
            elementKey={node.key}
            props={props}
            bindings={node.editable ? { value: 'value' } : {}}
            emit={act}
          >
            {node.children.map(renderChild)}
          </View>
          {Array.isArray(node.props['hints']) &&
            node.props['hints'].map(
              (hint, i) =>
                typeof hint === 'string' && (
                  <span className="a2ui-text-caption" key={i}>
                    {hint}
                  </span>
                )
            )}
        </div>
      </A2uiActionContext.Provider>
    </A2uiSurfaceContext.Provider>
  );
}

/** Renders a live A2UI 1.0 surface in React. The host manages the lifetime of the runtime across renders. */
export function A2uiV1Surface({
  pending,
  runtime,
  surfaceId,
  className,
  catalog = a2uiEagerCatalog(),
  catalogs = {},
}: A2uiV1SurfaceProps) {
  const read = () => runtime.surface(surfaceId);
  const surface = useSyncExternalStore(runtime.subscribe, read, read);
  return surface?.root ? (
    <div
      className={className ? 'a2ui-surface ' + className : 'a2ui-surface'}
      data-surface-id={surfaceId}
      inert={pending || undefined}
      aria-busy={pending || undefined}
    >
      <NodeView
        key={surface.generation}
        node={surface.root}
        catalog={catalog}
        catalogs={catalogs}
      />
    </div>
  ) : null;
}
