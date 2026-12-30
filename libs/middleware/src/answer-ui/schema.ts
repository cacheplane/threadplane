import { catalog } from './catalog.generated.js';
import type { configuration } from './selection.js';

type Schema = Record<string, unknown>;
type Config = ReturnType<typeof configuration>;

function object(properties: Schema, strict: boolean) {
  return {
    type: 'object', additionalProperties: false,
    properties: Object.fromEntries(Object.entries(properties).map(([key, schema]) =>
      [key, { anyOf: [schema, { type: 'null' }] }])),
    ...(strict && { required: Object.keys(properties) }),
  };
}

export function selectionSchema({ allowed, strict, intent }: Config) {
  const properties: Schema = {};
  if (allowed.length) {
    properties.capabilities = {
      type: 'array', items: { type: 'string', enum: [...allowed] },
      description: catalog.groups.filter(g => allowed.includes(g.id))
        .map(g => g.id + ' — ' + g.description).join('\n'),
    };
  }
  if (intent) {
    const fields: Schema = {};
    for (const [name, values] of Object.entries(catalog.vocabulary)) {
      const item = { type: 'string', enum: [...values] };
      fields[name] = name === 'interaction' || name === 'followUp' ? item
        : { type: 'array', items: item, minItems: name === 'goals' ? 1 : 0, maxItems: 3 };
    }
    properties.intent = object(fields, strict);
  }
  return object(properties, strict);
}

/** Generate provider JSON Schema with the application's Zod. Validate the raw
 * business result separately, retaining all defaults, transforms and refinements. */
export function planExtension(cfg: Config) {
  return function extendPlan<P extends { parse(raw: unknown): unknown }>(
    plan: P,
    z: { toJSONSchema(schema: P, options: { io: 'input' }): Schema },
  ) {
    const base = z.toJSONSchema(plan, { io: 'input' });
    const properties = base['properties'];
    if (base['type'] !== 'object' || !properties || typeof properties !== 'object')
      throw new TypeError('Expected an object plan schema');
    if (Object.hasOwn(properties, 'answerUi')) throw new Error('Plan answerUi collision');
    const required = Array.isArray(base['required']) ? [...base['required']] : [];
    if (cfg.strict) required.push('answerUi');
    const providerSchema = {
      ...base, required,
      properties: { ...properties, answerUi: { anyOf: [selectionSchema(cfg), { type: 'null' }] } },
    };
    return {
      providerSchema,
      parse(raw: unknown) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          return { plan: plan.parse(raw) as ReturnType<P['parse']>, selection: undefined };
        }
        const { answerUi, ...business } = raw as Schema;
        // A planner cannot provide server identities. Malformed extensions
        // remain malformed until preparation reports the reason.
        const selection = answerUi && typeof answerUi === 'object' && 'binding' in answerUi
          ? false : answerUi;
        return { plan: plan.parse(business) as ReturnType<P['parse']>, selection };
      },
    };
  };
}
