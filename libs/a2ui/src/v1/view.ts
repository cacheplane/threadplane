import {
  getValue,
  isComponentNode,
  ResolvedBinding,
  WritableBinding,
  ValidationResultSchema,
  type ComponentNode,
  type NodeAction,
} from './engine.generated.js';
import { record, copyJson, copyModelValue, type Model } from './protocol.js';

import type { A2uiNode } from './contracts.js';
import { consumeGesture } from './attributes.js';

function unwrap(value: unknown): unknown {
  if (value instanceof ResolvedBinding)
    return value.value === undefined ? undefined : copyModelValue(value.value);
  if (isComponentNode(value)) return value.instanceId;
  if (Array.isArray(value)) return value.map(unwrap);
  if (record(value))
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, unwrap(v)])
    );
  return value;
}

// Core coerces arbitrary truthy path values to a passing check. A check
// must return a boolean or a well-formed ValidationResult.
function malformedCheck(node: ComponentNode) {
  const context = node.context;
  if (!context) return false;
  const checks = context.componentModel.properties['@checks'];
  return (
    Array.isArray(checks) &&
    checks.some(({ condition }) => {
      if (!record(condition) || typeof condition['@path'] !== 'string')
        return false;
      try {
        const path = context.dataContext.resolvePath(condition['@path']);
        const value = getValue(context.dataContext.dataModel.getSignal(path));
        return (
          typeof value !== 'boolean' &&
          !ValidationResultSchema.safeParse(value).success
        );
      } catch {
        return true;
      }
    })
  );
}

/** Only view data crosses into a framework. Neither adapter owns a model. */
export function project(
  node: ComponentNode,
  interactive: boolean,
  canSend: boolean
): A2uiNode {
  const raw = getValue(node.props);
  const children: A2uiNode[] = [];
  function append(item: unknown) {
    if (isComponentNode(item))
      children.push(project(item, interactive, canSend));
  }
  const props: Record<string, unknown> = Object.create(null);
  for (const [key, value] of Object.entries(raw)) {
    switch (key) {
      case 'trigger':
      case 'content':
      case 'child':
      case 'children':
      case 'action':
      case 'tabs':
      case 'accessibility':
      case '@accessibility':
        break;
      default: {
        const resolved = unwrap(value);
        // An absent optional binding is not a pending authored property.
        if (
          resolved !== undefined ||
          Object.hasOwn(node.context?.componentModel.properties ?? {}, key)
        )
          props[key] = resolved;
      }
    }
  }
  if (Array.isArray(raw['children'])) raw['children'].forEach(append);
  // Map single-line ATX headings to the native catalog's accessible
  // typography. All text still goes through escaped framework bindings.
  if (
    node.type === 'Text' &&
    props['text'] != null &&
    typeof props['text'] !== 'string'
  ) {
    props['text'] = JSON.stringify(props['text']);
  }
  if (node.type === 'Text' && typeof props['text'] === 'string') {
    const heading = /^(#{1,5})[ \t]+([^\n\r]+)$/.exec(props['text']);
    if (heading && !/[*_\x60[~]/.test(heading[2])) {
      props['variant'] = 'h' + heading[1].length;
      props['text'] = heading[2];
    } else if (
      /[\r\n*_\x60[~]|^\s*(?:#{1,6}|>|[-+]|\d+[.)])\s/.test(props['text'])
    ) {
      props['markdown'] = true;
    }
  }
  append(raw['child']);
  append(raw['trigger']);
  append(raw['content']);
  if (Array.isArray(raw['tabs']))
    props['tabTitles'] = raw['tabs'].map((tab) => {
      append(tab.child);
      return unwrap(tab.title);
    });
  const binding = raw['value'];
  const editable = interactive && binding instanceof WritableBinding;
  const action = raw['action'];
  const authored = node.context?.componentModel.properties['action'];
  const local = record(authored) && 'functionCall' in authored;
  const invalid = malformedCheck(node);
  const disabled =
    !interactive ||
    invalid ||
    raw['isValid'] === false ||
    (!local && !canSend) ||
    typeof action !== 'function';
  const errors = Array.isArray(raw['validationErrors'])
    ? raw['validationErrors'].map(String)
    : [];
  if (invalid && !errors.length) errors.push('Validation failed');
  const accessibility = (unwrap(raw['@accessibility']) ??
    {}) as A2uiNode['accessibility'];
  const results = raw['validationResults'];
  if (Array.isArray(results)) {
    props['hints'] = results.flatMap((result) =>
      record(result) &&
      (result['severity'] === 'info' || result['severity'] === 'warning') &&
      typeof result['message'] === 'string'
        ? [result['message']]
        : []
    );
  }
  const metadata = getValue(node.metadata);
  const view: A2uiNode = {
    state: node.state,
    occupiesLayout: !node.isPlaceholder,
    catalogId: node.context?.componentModel.catalog?.id,
    metadata: metadata ? (copyJson(metadata) as Model) : undefined,
    key: node.id,
    id: node.componentId,
    type: node.type,
    children,
    props,
    accessibility,
    errors,
    disabled,
    editable,
    edit(value) {
      if (
        node.type === 'DateTimeInput' &&
        typeof value === 'string' &&
        /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) &&
        typeof props['value'] === 'string' &&
        /T\d\d:\d\d:\d\d$/.test(props['value'])
      )
        value += ':00';
      if (!node.disposed && editable) binding.set(copyJson(value));
    },
    async press() {
      if (disabled || node.disposed) return;
      const current = getValue(node.props);
      if (
        malformedCheck(node) ||
        current['isValid'] === false ||
        current['action'] !== action
      )
        return;
      // The SDK's bound NodeAction assumes every invocation is activated.
      // Resolve programmatic presses with its explicit passive flag, which
      // also checks privileged calls nested inside event contexts.
      if (consumeGesture(view)) return (action as NodeAction)();
      const context = node.context;
      if (!context || !record(authored)) return;
      const call = authored['functionCall'];
      if (record(call) && call['@call'] === 'openUrl') {
        await context.dataContext.surface?.dispatchError({
          code: 'EXPRESSION_ERROR',
          expression: 'openUrl',
          message: 'openUrl requires a trusted user gesture.',
        });
        return;
      }
      const result = context.dataContext.resolveAction(authored, {
        userActivation: false,
      });
      const resolved = result instanceof Promise ? await result : result;
      if (!local && record(resolved) && !node.disposed)
        await context.dispatchAction(resolved);
    },
  };
  return view;
}
