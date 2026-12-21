import type { Spec, UIElement } from '@json-render/core';
import type {
  A2uiSurface, A2uiAction, A2uiChildren, A2uiComponent, A2uiScope,
} from '@threadplane/a2ui';
import {
  resolveDynamic, getByPointer, isPathRef, isFunctionCall,
  createA2uiFunctionRegistry,
} from '@threadplane/a2ui';

/** Shared standard-function registry (formatString, formatters, logic). */
// Pure: an app that never renders A2UI keeps none of this.
const A2UI_FUNCTIONS = /* @__PURE__ */ createA2uiFunctionRegistry();

/** Keys that are protocol structure (base fields + child/action wiring),
 * not renderable props. */
const RESERVED_PROP_KEYS = new Set([
  'id', 'component', 'catalogId', 'weight', 'accessibility', 'checks',
  'child', 'children', 'action', 'tabs', 'trigger', 'content',
]);

type RenderedAction = Record<string, { action: string; params: Record<string, unknown> }>;

/** One list item a child template is stamped for. */
interface ItemScope {
  /** The item's data model path, which a path without a leading slash is read from. */
  readonly basePath: string;
  /** What tells this item's element keys apart: `__<index>` per enclosing template. */
  readonly suffix: string;
}

/** A path as a path from the root: one written inside a template item is relative to that item. */
function absolutePath(path: string, scope: ItemScope | undefined): string {
  if (!scope || path.startsWith('/')) return path;
  return path === '' || path === '.' ? scope.basePath : `${scope.basePath}/${path}`;
}

/** The scope `resolveDynamic` reads relative paths with. */
function dynamicScope(surface: A2uiSurface, scope: ItemScope | undefined): A2uiScope | undefined {
  return scope && { basePath: scope.basePath, item: getByPointer(surface.dataModel, scope.basePath) };
}

function resolveAction(
  action: A2uiAction | undefined,
  surface: A2uiSurface,
  sourceComponentId: string,
  scope?: ItemScope,
): RenderedAction | undefined {
  if (!action || typeof action !== 'object') return undefined;
  if (!('event' in action)) {
    // Local client-side function action — routed to the surface component's
    // built-in `a2ui:localAction` handler (openUrl et al.).
    if ('functionCall' in action && action.functionCall
        && typeof action.functionCall.call === 'string') {
      return {
        click: {
          action: 'a2ui:localAction',
          params: {
            call: action.functionCall.call,
            args: action.functionCall.args ?? {},
          },
        },
      } as RenderedAction;
    }
    return undefined;
  }
  const event = action.event;
  if (!event || typeof event.name !== 'string') return undefined;
  const resolvedContext: Record<string, unknown> = {};
  if (event.context && typeof event.context === 'object') {
    for (const [key, value] of Object.entries(event.context)) {
      if (isPathRef(value)) {
        // Live marker: the surface component substitutes the CURRENT value
        // (user edits included) from its state store at dispatch time —
        // build-time resolution would freeze the agent-seeded snapshot.
        resolvedContext[key] = { $bindState: absolutePath(value.path, scope) };
      } else {
        resolvedContext[key] = resolveDynamic(value, surface.dataModel, dynamicScope(surface, scope), A2UI_FUNCTIONS);
      }
    }
  }
  return {
    click: {
      action: 'a2ui:event',
      params: {
        surfaceId: surface.surfaceId,
        sourceComponentId,
        name: event.name,
        context: resolvedContext,
      },
    },
  } as RenderedAction;
}

export function surfaceToSpec(surface: A2uiSurface): Spec | null {
  if (surface.components.size === 0) return null;

  const elements: Record<string, UIElement> = {};
  /** The element key each component was stamped under, per list item. */
  const stamped = new Map<string, string>();
  /** The stamps being built, outermost first: one of them reached again is a cycle. */
  const stamping = new Set<string>();

  /** Stamps a template's component for one list item, with everything under
   * it, and returns its element key: none when the component is its own
   * ancestor for that item, so a malformed template cannot recurse forever. */
  function stamp(id: string, scope: ItemScope): string | undefined {
    const stampId = `${id}@${scope.basePath}`;
    if (stamping.has(stampId)) return undefined;
    const known = stamped.get(stampId);
    if (known !== undefined) return known;
    const key = `${id}${scope.suffix}`;
    stamped.set(stampId, key);
    const comp = surface.components.get(id);
    if (comp) {
      stamping.add(stampId);
      elements[key] = toElement(id, comp, scope);
      stamping.delete(stampId);
    }
    return key;
  }

  /** The element keys of a component's children: the ids as written, or inside
   * a template the copies stamped for that item. */
  function childKeys(ids: readonly string[], scope: ItemScope | undefined): string[] {
    if (!scope) return [...ids];
    return ids.flatMap(id => stamp(id, scope) ?? []);
  }

  /** `children` as element keys: an id list, or a template stamped once per
   * item of its list. */
  function listChildren(
    children: A2uiChildren | undefined,
    scope: ItemScope | undefined,
  ): string[] | undefined {
    if (!children) return undefined;
    if (Array.isArray(children)) return childKeys(children, scope);
    if (typeof children === 'object' && 'componentId' in children && 'path' in children) {
      const listPath = absolutePath(children.path, scope);
      const list = getByPointer(surface.dataModel, listPath);
      if (!Array.isArray(list)) return [];
      return list.flatMap((_, index) => stamp(children.componentId, {
        basePath: `${listPath}/${index}`,
        suffix: `${scope?.suffix ?? ''}__${index}`,
      }) ?? []);
    }
    return undefined;
  }

  /** One component as a render element. Inside a template (`scope`), paths
   * without a leading slash belong to the list item, and so do its children. */
  function toElement(id: string, comp: A2uiComponent, scope?: ItemScope): UIElement {
    const type = typeof comp.component === 'string' ? comp.component : 'Text';
    const rawProps = comp as unknown as Record<string, unknown>;
    const dynamic = dynamicScope(surface, scope);

    const resolvedProps: Record<string, unknown> = {};
    const bindings: Record<string, string> = {};

    for (const [key, value] of Object.entries(rawProps)) {
      if (RESERVED_PROP_KEYS.has(key)) continue;
      if (isPathRef(value)) {
        // Leave path refs as json-render two-way binding markers so the
        // render lib resolves them against its state store on every
        // render. Without this, the catalog component receives a static
        // snapshot taken at conversion time and never reflects user
        // input writes back into the store. The `_bindings` map below
        // tells the catalog component which prop names map to which
        // paths so its injectRenderHost().set(path, value) call can
        // write the typed value back to the render state store.
        const path = absolutePath((value as { path: string }).path, scope);
        bindings[key] = path;
        resolvedProps[key] = { $bindState: path };
      } else if (isFunctionCall(value)) {
        const resolved = resolveDynamic(value, surface.dataModel, dynamic, A2UI_FUNCTIONS);
        if (resolved !== undefined) resolvedProps[key] = resolved;
      } else {
        resolvedProps[key] = resolveDynamic(value, surface.dataModel, dynamic, A2UI_FUNCTIONS);
      }
    }
    if (Object.keys(bindings).length > 0) {
      resolvedProps['_bindings'] = bindings;
    }

    // Checkable components surface their live validation message through a
    // reserved store path the surface component writes on failed submits.
    if (componentHasChecks(rawProps)) {
      resolvedProps['errorText'] = { $bindState: `/_a2uiChecks/${id}` };
    }

    // The action names the component as the agent wrote it, also from a
    // stamped copy: that id is what the agent and the action label know.
    const action = (rawProps as { action?: A2uiAction }).action;
    const on = resolveAction(action, surface, id, scope);

    // Map children — Card/Button single child, Modal trigger+content, Tabs tabs[].
    let children: string[] | undefined;
    if ((type === 'Card' || type === 'Button') && typeof rawProps['child'] === 'string') {
      children = childKeys([rawProps['child'] as string], scope);
    } else if (type === 'Modal') {
      const ids: string[] = [];
      if (typeof rawProps['trigger'] === 'string') ids.push(rawProps['trigger'] as string);
      if (typeof rawProps['content'] === 'string') ids.push(rawProps['content'] as string);
      children = childKeys(ids, scope);
    } else if (type === 'Tabs') {
      const items = (rawProps as { tabs?: { title?: unknown; child: string }[] }).tabs ?? [];
      children = childKeys(items.map(t => t.child), scope);
      // Resolve tab titles and pass them as a plain string array for the Tabs component's tab bar.
      resolvedProps['tabTitles'] = items.map(t =>
        t.title !== undefined
          ? String(resolveDynamic(t.title, surface.dataModel, dynamic, A2UI_FUNCTIONS))
          : '',
      );
    } else if (type === 'ChoicePicker') {
      // Resolve options[*].label (DynamicString) so the component receives plain strings.
      const opts = (rawProps as { options?: { label?: unknown; value: string }[] }).options ?? [];
      resolvedProps['options'] = opts.map(o => ({
        label: o.label !== undefined
          ? String(resolveDynamic(o.label, surface.dataModel, dynamic, A2UI_FUNCTIONS))
          : '',
        value: o.value,
      }));
    } else {
      children = listChildren(rawProps['children'] as A2uiChildren | undefined, scope);
    }

    return {
      type,
      props: resolvedProps,
      ...(children ? { children } : {}),
      ...(on ? { on } : {}),
    } as UIElement;
  }

  for (const [id, comp] of surface.components) elements[id] = toElement(id, comp);

  // Use `root` if present in the components map; otherwise prefer first id.
  const root = surface.components.has('root')
    ? 'root'
    : (surface.components.keys().next().value as string);

  // Seed empty check messages so errorText $bindState bindings resolve
  // (render-element defers mounting while any bound prop is undefined).
  const checkSeeds: Record<string, string> = {};
  for (const [id, comp] of surface.components) {
    if (componentHasChecks(comp as unknown as Record<string, unknown>)) checkSeeds[id] = '';
  }
  const state = Object.keys(checkSeeds).length > 0
    ? { ...surface.dataModel, _a2uiChecks: { ...checkSeeds, ...(surface.dataModel['_a2uiChecks'] as Record<string, unknown> ?? {}) } }
    : surface.dataModel;

  return { root, elements, state } as Spec;
}

/** True when the component carries validation rules the renderer enforces:
 * explicit `checks`, or a TextField `validationRegexp` with a bound value. */
export function componentHasChecks(raw: Record<string, unknown>): boolean {
  if (Array.isArray(raw['checks']) && raw['checks'].length > 0) return true;
  return typeof raw['validationRegexp'] === 'string'
    && raw['validationRegexp'].length > 0
    && isPathRef(raw['value']);
}
