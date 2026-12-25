import type {
  CatalogFunction,
  Json,
  Model,
  RuntimeOptions,
} from '../v1/index.js';
import { foundationSchema } from './schema.js';
export { foundationIcon, foundationColor, foundationShape } from './tokens.js';
export { safeMediaUrl } from '../v1/media.js';

/** Canonical ID of the experimental Foundation v1alpha catalog. */
export const foundationCatalogId = foundationSchema.catalogId;
/** Component names in the pinned experimental Foundation schema. */
export type FoundationComponentName = keyof typeof foundationSchema.components;
/** Function names registered by the experimental Foundation runtime. */
export type FoundationFunctionName = keyof typeof foundationSchema.functions;

function number(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value))
    throw Error('Expected a finite number');
  return value;
}
function bound(value: number, min: unknown, max: unknown) {
  return Math.max(
    min == null ? -Infinity : number(min),
    Math.min(max == null ? Infinity : number(max), value)
  );
}
function path(value: unknown) {
  if (typeof value !== 'string' || !value) throw Error('Missing model path');
  return value;
}
function date(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\d$/.test(value) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    throw Error('Expected an ISO date');
  return value;
}
function field(item: Json, key: Json) {
  if (typeof key !== 'string' || !key) return item;
  let value: Json = item;
  for (const part of key.split('/')) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, part))
      return null;
    value = (value as Model)[part];
  }
  return value;
}
function aggregate({ items, field: key, weightField, op }: Model) {
  if (!Array.isArray(items)) return 0;
  if (op === 'count')
    return key ? items.filter((item) => field(item, key)).length : items.length;
  const numeric = (value: Json) =>
    typeof value === 'boolean' ? Number(value) : number(value ?? 0);
  const values = items.map(
    (item) =>
      numeric(field(item, key)) *
      (weightField ? numeric(field(item, weightField)) : 1)
  );
  if (!values.length) return 0;
  if (op === 'min' || op === 'max')
    return values.reduce((a, b) =>
      op === 'min' ? Math.min(a, b) : Math.max(a, b)
    );
  const sum = values.reduce((a, b) => a + b, 0);
  return op === 'avg' ? sum / values.length : sum;
}
function equal(a: Json, b: Json): boolean {
  if (a === b) return true;
  if (
    !a ||
    !b ||
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    Array.isArray(a) !== Array.isArray(b)
  )
    return false;
  return (
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every(
      (k) => Object.hasOwn(b, k) && equal((a as Model)[k], (b as Model)[k])
    )
  );
}

const functions: Record<FoundationFunctionName, CatalogFunction> = {
  required: 'basic',
  regex: 'basic',
  length: 'basic',
  numeric: 'basic',
  email: 'basic',
  formatString: 'basic',
  formatNumber: 'basic',
  formatCurrency: 'basic',
  formatDate: 'basic',
  pluralize: 'basic',
  openUrl: 'basic',
  and: 'basic',
  or: 'basic',
  not: 'basic',
  areComponentsValid: ({ componentIds }, ctx) =>
    Array.isArray(componentIds) &&
    componentIds.every((id) => typeof id === 'string' && ctx.valid(id)),
  dateEquals: ({ a, b }) => date(a) === date(b),
  dateIsBefore: ({ a, b }) => date(a) < date(b),
  dateIsBeforeOrEqual: ({ a, b }) => date(a) <= date(b),
  setValue: (args, ctx) => ctx.set(path(args['path']), args['value']),
  toggleValue: (args, ctx) =>
    ctx.set(path(args['path']), !ctx.get(path(args['path']))),
  adjustValue: (args, ctx) =>
    ctx.set(
      path(args['path']),
      bound(
        number(ctx.get(path(args['path'])) ?? 0) + number(args['delta']),
        args['min'],
        args['max']
      )
    ),
  add: ({ a, b }) => number(a) + number(b),
  subtract: ({ a, b }) => number(a) - number(b),
  multiply: ({ a, b }) => number(a) * number(b),
  divide: ({ a, b }) => (b === 0 ? 0 : number(a) / number(b)),
  round: ({ value, decimals }) => {
    const factor = 10 ** number(decimals ?? 0);
    return number(Math.round(number(value) * factor) / factor);
  },
  clamp: ({ value, min, max }) => bound(number(value), min, max),
  aggregate,
  equals: ({ a, b }) => equal(a, b),
  compare: ({ a, b, op }) => {
    const x = number(a),
      y = number(b);
    return (
      {
        gt: x > y,
        gte: x >= y,
        lt: x < y,
        lte: x <= y,
        eq: x === y,
        neq: x !== y,
      }[String(op) as 'eq'] ?? false
    );
  },
  select: (args) => (args['condition'] === true ? args['then'] : args['else']),
};

const writable: Partial<Record<FoundationComponentName, string[]>> = {
  Banner: ['visible'],
  Button: ['selected'],
  IconButton: ['selected'],
  Checkbox: ['checked', 'indeterminate'],
  Chips: ['value', 'options.*.selected'],
  Datepicker: ['value', 'endDate'],
  Dialog: ['open'],
  List: ['items.*.selected'],
  OptionSelector: ['selectedValues'],
  RadioButton: ['value'],
  Search: ['inputText'],
  SegmentedButton: ['selectedValues'],
  Slider: ['value', 'endValue'],
  Switch: ['checked'],
  TextField: ['value'],
  Timepicker: ['value'],
};

/** Explicitly enable the pinned experimental Foundation alpha.12 extension. */
export function experimentalFoundationRuntime(): RuntimeOptions {
  return {
    catalogs: [foundationSchema as unknown as Model],
    catalogFunctions: { [foundationCatalogId]: functions },
    writableFields: {
      [foundationCatalogId]: Object.fromEntries(
        Object.keys(foundationSchema.components).map((name) => [
          name,
          writable[name as FoundationComponentName] ?? [],
        ])
      ),
    },
  };
}

/** Couple one complete native registry to its runtime configuration. */
export function registerFoundation<T>(
  views: Record<FoundationComponentName, T>
): {
  runtime: RuntimeOptions;
  catalogs: Record<string, Record<FoundationComponentName, T>>;
} {
  for (const name of Object.keys(foundationSchema.components))
    if (!Object.hasOwn(views, name) || !views[name as FoundationComponentName])
      throw Error('Missing Foundation view ' + name);
  return {
    runtime: experimentalFoundationRuntime(),
    catalogs: { [foundationCatalogId]: views },
  };
}
