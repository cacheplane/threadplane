import {
  getValue,
  batchWrite,
  ExpressionParser,
  isComponentNode,
  ResolvedBinding,
  WritableBinding,
  ValidationResultSchema,
  type ComponentNode,
  type NodeAction,
} from './engine.generated.js';
import {
  basicCatalogId,
  record,
  copyJson,
  copyModelValue,
  type Model,
} from './protocol.js';

import type { A2uiNode, WritableFields } from './contracts.js';
import { a2uiDateTimeInput } from './date-time.js';
import { safeMediaUrl } from './media.js';
import { consumeGesture } from './attributes.js';

// Check the platform event brand, dispatch phase and trust bit. Never accept
// an activation flag from a renderer or a synthetic event object.
function trustedGesture(event?: object) {
  const NativeEvent = (
    globalThis as {
      Event?: new (...args: never[]) => {
        isTrusted: boolean;
        eventPhase: number;
        type: string;
      };
    }
  ).Event;
  if (!NativeEvent || !(event instanceof NativeEvent)) return false;
  try {
    const phase = Object.getOwnPropertyDescriptor(
      NativeEvent.prototype,
      'eventPhase'
    )?.get?.call(event);
    return (
      !!phase &&
      event.isTrusted &&
      /^(click|input|change|submit|keydown|keyup|pointerup)$/.test(event.type)
    );
  } catch {
    return false;
  }
}

function unwrap(value: unknown): unknown {
  if (value instanceof ResolvedBinding)
    return value.value === undefined ? undefined : copyModelValue(value.value);
  if (isComponentNode(value)) return value.instanceId;
  if (Array.isArray(value)) return value.map(unwrap);
  if (record(value))
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => typeof v !== 'function')
        .map(([k, v]) => [k, unwrap(v)])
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

// A range input clamps and snaps invalid values without firing an input
// event. Project the same value in both views but never rewrite agent data.
function sliderValue(value: number, min: number, max: number, steps: unknown) {
  if (value <= min || max <= min) return min;
  if (value >= max) return max;
  if (typeof steps !== 'number' || steps <= 0) return value;
  const step = (max - min) / steps;
  if (!Number.isFinite(step) || step === 0) return value;
  const index = Math.round((value - min) / step);
  const snapped = index === steps ? max : min + index * step;
  // Keep values such as 0.3 on a 0.1 grid despite floating-point noise.
  const tolerance =
    Number.EPSILON *
    Math.max(Math.abs(value), Math.abs(snapped), Math.abs(min)) *
    4;
  return Math.abs(value - snapped) <= tolerance ? value : snapped;
}

// Check against the entire authored option list, never a view's local filter.
// Project only recoverable selections. The model changes on the next user edit.
function choiceError(props: Record<string, unknown>): string {
  const value = props['value'];
  if (value == null || value === '') return '';
  const options = props['options'];
  const available = new Set(
    Array.isArray(options)
      ? options.flatMap((item) =>
          record(item) && typeof item['value'] === 'string' ? [item['value']] : []
        )
      : []
  );
  const selected = Array.isArray(value)
    ? value
    : [typeof value === 'number' ? String(value) : value];
  const valid = new Set<string>();
  for (const item of selected)
    if (typeof item === 'string' && available.has(item)) valid.add(item);
  const single = props['variant'] !== 'multipleSelection';
  if (valid.size === selected.length && (!single || valid.size <= 1)) return '';
  // Conflicting radios cannot represent the model. Clear the projection so
  // either choice can produce a change event, including the last checked one.
  props['value'] = single ? [] : [...valid];
  return single ? 'Choose one available option.' : 'Review the available options.';
}

// Native date/time strings are zero padded and normalized to local precision.
// Keep optional empty fields valid. Required values still use authored checks.
function dateInputError(props: Record<string, unknown>): string {
  if (props['value'] == null || props['value'] === '') return '';
  const { type, value, min, max } = a2uiDateTimeInput(props);
  if (!value) {
    if (type === 'time') return 'Enter a valid time.';
    if (type === 'date') return 'Enter a valid date.';
    return 'Enter a valid date and time.';
  }
  // An inverted range on a native clock spans midnight.
  if (type === 'time' && min && max && min > max)
    return value < min && value > max
      ? `Choose a time between ${min} and ${max}.`
      : '';
  if (min && value < min) return `Choose ${min} or later.`;
  if (max && value > max) return `Choose ${max} or earlier.`;
  return '';
}

// A native number control sanitizes malformed strings to an empty input.
// Check the wire value before that happens, preserving valid numeric strings.
function validNumber(value: unknown): boolean {
  if (value == null || value === '') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  return (
    typeof value === 'string' &&
    /^-?(?:[0-9]+(?:[.][0-9]+)?|[.][0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(value) &&
    Number.isFinite(Number(value))
  );
}

function usesInvalidField(
  node: ComponentNode,
  action: unknown,
  paths: Set<string>
): boolean {
  if (!paths.size || !node.context || !record(action)) return false;
  const { dataContext } = node.context;
  if (dataContext.surface?.sendDataModel && 'event' in action) return true;
  function reads(value: unknown, parsed = false): boolean {
    if (Array.isArray(value)) return value.some((item) => reads(item, parsed));
    if (!record(value)) return false;
    // The engine represents paths inside formatString as parsed 'path'
    // nodes, distinct from ordinary user data with a property named path.
    if (!parsed && value['@call'] === 'formatString') {
      const args = value['args'];
      if (record(args) && typeof args['value'] === 'string') {
        try {
          return reads(new ExpressionParser().parse(args['value']), true);
        } catch {
          return true;
        }
      }
    }
    const path = value[parsed ? 'path' : '@path'];
    if (typeof path !== 'string')
      return Object.values(value).some((item) => reads(item, parsed));
    const absolute = dataContext.resolvePath(path);
    if (paths.has(absolute) || absolute === '/') return true;
    // An action can read the whole form or a single item of a selection.
    for (const field of paths) {
      if (
        field === '/' ||
        field.startsWith(absolute + '/') ||
        absolute.startsWith(field + '/')
      )
        return true;
    }
    return false;
  }
  return reads(action);
}

export interface ViewOptions {
  invalidFields: Set<string>;
  implicitClocks: WeakSet<ComponentNode>;
  interactive: boolean;
  canSend: boolean;
  ambiguous: ReadonlySet<string>;
  writableFields?: WritableFields;
}

/** Only view data crosses into a framework. Neither adapter owns a model. */
export function project(node: ComponentNode, options: ViewOptions): A2uiNode {
  const { interactive, canSend, ambiguous, writableFields } = options;
  const raw = getValue(node.props);
  const catalogId = node.context?.componentModel.catalog?.id;
  const isBasic = catalogId === basicCatalogId;
  const children: A2uiNode[] = [];
  const slots: Record<string, A2uiNode[]> = Object.create(null);
  function append(slot: string, item: unknown) {
    if (!isComponentNode(item)) return;
    const child = project(item, options);
    (slots[slot] ??= []).push(child);
    children.push(child);
  }
  const props: Record<string, unknown> = Object.create(null);
  for (const [key, value] of Object.entries(raw)) {
    if (
      !isBasic &&
      (isComponentNode(value) ||
        (Array.isArray(value) && value.length && value.every(isComponentNode)))
    ) {
      for (const item of Array.isArray(value) ? value : [value])
        append(key, item);
      continue;
    }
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
  if (isBasic && Array.isArray(raw['children']))
    raw['children'].forEach((item) => append('children', item));
  // Map single-line ATX headings to the native catalog's accessible
  // typography. All text still goes through escaped framework bindings.
  if (
    isBasic &&
    node.type === 'Text' &&
    props['text'] != null &&
    typeof props['text'] !== 'string'
  ) {
    props['text'] = JSON.stringify(props['text']);
  }
  if (isBasic && node.type === 'Text' && typeof props['text'] === 'string') {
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
  if (isBasic) {
    for (const key of ['child', 'trigger', 'content']) append(key, raw[key]);
  }
  if (isBasic && Array.isArray(raw['tabs']))
    props['tabTitles'] = raw['tabs'].map((tab) => {
      append('tabs', tab.child);
      return unwrap(tab.title);
    });
  if (isBasic && ['Image', 'Video', 'AudioPlayer'].includes(node.type)) {
    for (const field of ['url', 'posterUrl'])
      if (field in props) props[field] = safeMediaUrl(props[field]);
  }
  const fields =
    catalogId && writableFields && Object.hasOwn(writableFields, catalogId)
      ? writableFields[catalogId]
      : undefined;
  const editableFields =
    fields && Object.hasOwn(fields, node.type) ? fields[node.type] : ['value'];
  function entry(
    source: Record<string, unknown>,
    slot?: string,
    index?: number
  ): Record<string, unknown> | undefined {
    if (slot === undefined) return source;
    const list = source[slot];
    if (
      !Array.isArray(list) ||
      index === undefined ||
      !Number.isSafeInteger(index) ||
      !Object.hasOwn(list, index)
    )
      return undefined;
    return record(list[index]) ? list[index] : undefined;
  }
  function writable(field: string) {
    if (!interactive || node.disposed) return undefined;
    const match = /^([a-zA-Z]+)\.(\d+)\.([a-zA-Z]+)$/.exec(field);
    const slot = match?.[1],
      index = match ? Number(match[2]) : undefined,
      key = match?.[3] ?? field;
    if (!editableFields.includes(match ? slot + '.*.' + key : field))
      return undefined;
    const binding = entry(raw, slot, index)?.[key];
    if (!(binding instanceof WritableBinding)) return undefined;
    const current = getValue(node.props);
    const owner = entry(current, slot, index);
    if (
      unwrap(owner?.['disabled']) === true ||
      unwrap(current['visible']) === false
    )
      return undefined;
    const live = owner?.[key];
    if (
      live instanceof WritableBinding &&
      live.path === binding.path &&
      unwrap(current['disabled']) !== true &&
      unwrap(current['readOnly']) !== true
    )
      return live;
    return undefined;
  }
  const editable = !!writable('value');
  let fieldError = '';
  if (isBasic && node.type === 'CheckBox') {
    const binding = raw['value'];
    if (binding instanceof WritableBinding && node.context) {
      // The engine coerces a bound value for display. An action reads the
      // original model instead, where even the string "false" is truthy.
      const { dataContext } = node.context;
      const path = dataContext.resolvePath(binding.path);
      const original = getValue(dataContext.dataModel.getSignal(path));
      if (original != null && typeof original !== 'boolean') {
        fieldError = 'Choose a valid checkbox value.';
        options.invalidFields.add(path);
      }
    }
  }
  if (isBasic && node.type === 'Slider') {
    const { value, min = 0, max, steps } = props;
    if (typeof min === 'number' && typeof max === 'number') {
      props['max'] = Math.max(min, max);
      props['step'] =
        typeof steps === 'number' && steps > 0 && max > min
          ? (max - min) / steps
          : 'any';
      const displayed =
        typeof value === 'number' ? sliderValue(value, min, max, steps) : min;
      props['value'] = displayed;
      const binding = raw['value'];
      if (
        value !== displayed &&
        binding instanceof WritableBinding &&
        node.context
      ) {
        options.invalidFields.add(
          node.context.dataContext.resolvePath(binding.path)
        );
        fieldError = 'Choose a valid value on the slider.';
      }
    }
  }
  if (isBasic && node.type === 'ChoicePicker') {
    const binding = raw['value'];
    if (binding instanceof WritableBinding && node.context) {
      fieldError = choiceError(props);
      if (fieldError)
        options.invalidFields.add(
          node.context.dataContext.resolvePath(binding.path)
        );
    }
  }
  if (isBasic && node.type === 'DateTimeInput') {
    // An empty value loses the only clue that an implicit clock is time-only.
    // Retain that inference for this node until new data or explicit flags arrive.
    const { implicitClocks } = options;
    const implicit =
      props['enableTime'] === true &&
      props['enableDate'] === undefined &&
      !props['min'] &&
      !props['max'];
    const empty = props['value'] == null || props['value'] === '';
    if (
      implicit &&
      (empty ? implicitClocks.has(node) : a2uiDateTimeInput(props).type === 'time')
    ) {
      implicitClocks.add(node);
      props['enableDate'] = false;
    } else {
      implicitClocks.delete(node);
    }
    const binding = raw['value'];
    if (binding instanceof WritableBinding && node.context) {
      fieldError = dateInputError(props);
      if (fieldError)
        options.invalidFields.add(
          node.context.dataContext.resolvePath(binding.path)
        );
    }
  }
  if (isBasic && node.type === 'TextField') {
    const binding = raw['value'];
    const value = props['value'];
    const variant = props['variant'];
    if (binding instanceof WritableBinding && node.context) {
      if (variant === 'number') {
        if (!validNumber(value)) fieldError = 'Enter a valid number.';
      } else if (
        variant !== 'longText' &&
        typeof value === 'string' &&
        /[\r\n]/.test(value)
      ) {
        // Native single-line inputs silently strip CR and LF. Keep the
        // original model until the user edits it or the producer corrects it.
        fieldError = 'Enter a single line of text.';
      }
      if (fieldError)
        options.invalidFields.add(
          node.context.dataContext.resolvePath(binding.path)
        );
    }
  }
  const invalid = malformedCheck(node);
  function available(slot?: string, index?: number) {
    if (!interactive || node.disposed || malformedCheck(node)) return undefined;
    const current = getValue(node.props);
    const owner = entry(current, slot, index);
    const action = owner?.['action'];
    const authored = entry(
      node.context?.componentModel.properties ?? {},
      slot,
      index
    )?.['action'];
    if (
      !record(authored) ||
      typeof action !== 'function' ||
      action !== entry(raw, slot, index)?.['action'] ||
      unwrap(current['disabled']) === true ||
      unwrap(owner?.['disabled']) === true ||
      unwrap(current['visible']) === false ||
      current['isValid'] === false ||
      (!('functionCall' in authored) && !canSend)
    )
      return undefined;
    return { action, authored };
  }
  // A button may precede a field in the tree. Consult the completed
  // projection when rendering or dispatching, regardless of child order.
  const primary = available();
  function blocked(action: unknown) {
    return usesInvalidField(node, action, options.invalidFields);
  }
  const errors = Array.isArray(raw['validationErrors'])
    ? raw['validationErrors'].map(String)
    : [];
  if (invalid && !errors.length) errors.push('Validation failed');
  if (fieldError && !errors.length) errors.push(fieldError);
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
    catalogId,
    metadata: metadata ? (copyJson(metadata) as Model) : undefined,
    key: node.id,
    id: node.componentId,
    type: node.type,
    acceptsUnqualifiedView: !ambiguous.has(node.type),
    children,
    slots,
    props,
    accessibility,
    errors,
    get disabled() {
      return !primary || blocked(primary.authored);
    },
    editable,
    canEdit: (field) => !!writable(field),
    write(field, value) {
      writable(field)?.set(copyJson(value));
    },
    writeFields(values) {
      const edits = Object.entries(values).map(([field, value]) => ({
        binding: writable(field),
        value: copyJson(value),
      }));
      if (edits.every((edit) => edit.binding))
        batchWrite(() => {
          for (const edit of edits) edit.binding?.set(edit.value);
        });
    },
    hasAction(slot, index) {
      const selected = available(slot, index);
      return !!selected && !blocked(selected.authored);
    },
    edit(value) {
      if (
        isBasic &&
        node.type === 'DateTimeInput' &&
        typeof value === 'string' &&
        /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) &&
        typeof props['value'] === 'string' &&
        /T\d\d:\d\d:\d\d$/.test(props['value'])
      )
        value += ':00';
      if (editable) view.write('value', value);
    },
    async press(event, slot, index) {
      const selected = available(slot, index);
      if (!selected || blocked(selected.authored)) return;
      const { action, authored } = selected;
      const local = 'functionCall' in authored;
      // The SDK's bound NodeAction assumes every invocation is activated.
      // Resolve programmatic presses with its explicit passive flag, which
      // also checks privileged calls nested inside event contexts.
      if (consumeGesture(view) || trustedGesture(event))
        return (action as NodeAction)();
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
