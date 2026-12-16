'use client';
import { useSyncExternalStore, useMemo } from 'react';
import { createA2uiTextSnapshot } from '@threadplane/content/markdown';
import { Markdown } from '../../markdown/index.js';
import {
  bindA2uiAttributes,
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

/** Selects one surface from a host-owned runtime and optionally supplies a native React view registry. */
export interface A2uiV1SurfaceProps {
  readonly runtime: A2uiRuntime;
  readonly surfaceId: string;
  readonly catalog?: ReactRenderRegistry;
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
}: {
  node: A2uiNode;
  catalog: ReactRenderRegistry;
}) {
  const entry = catalog[node.type];
  if (!node.occupiesLayout || !Object.hasOwn(catalog, node.type) || !entry)
    return null;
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
            {node.children.map((child) => (
              <NodeView key={child.key} node={child} catalog={catalog} />
            ))}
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
  runtime,
  surfaceId,
  catalog = a2uiEagerCatalog(),
}: A2uiV1SurfaceProps) {
  const read = () => runtime.surface(surfaceId);
  const surface = useSyncExternalStore(runtime.subscribe, read, read);
  return surface?.root ? (
    <div className="a2ui-surface" data-surface-id={surfaceId}>
      <NodeView
        key={surface.generation}
        node={surface.root}
        catalog={catalog}
      />
    </div>
  ) : null;
}
