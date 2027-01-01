import { catalog } from './catalog.generated.js';
import type { PreparedAnswerUi } from './prepare.js';
import { record } from './receiver/validation.js';

const cues = catalog.controls;
const actions = ['direct', 'reuse', 'extend', 'replace'] as const;
type Action = (typeof actions)[number] | 'example';
export type Surface = keyof typeof cues.descriptions;

/** Add one field to the application's existing plan without changing its parser. */
export function controlSchema(
  base: Record<string, unknown>,
  surface?: Surface
) {
  if (!record(base.properties) || Object.hasOwn(base.properties, 'benefit'))
    throw new TypeError('Expected a plan with no benefit field');
  const { answerUi, ...business } = base.properties;
  const required = Array.isArray(base.required) ? base.required : [];
  const field = surface ? { type: ['string', 'null'] } : { type: 'string' };
  const object = {
    type: 'object',
    properties: {
      ...(surface && { action: { type: 'string', enum: [...actions] } }),
      change: field,
      observe: field,
    },
    required: [...(surface ? ['action'] : []), 'change', 'observe'],
    additionalProperties: false,
  };
  const benefit = surface
    ? { ...object, description: cues.descriptions[surface] }
    : { anyOf: [object, { type: 'null' }], description: cues.benefit };
  return {
    ...base,
    properties: { ...business, benefit, answerUi },
    required: [
      ...required.filter((k) => k !== 'answerUi'),
      'benefit',
      ...(required.includes('answerUi') ? ['answerUi'] : []),
    ],
  };
}

export function controlAction(
  value: unknown,
  surface?: Surface
): Action | undefined {
  if (
    !record(value) ||
    Object.keys(value).length !== (surface ? 3 : 2) ||
    !Object.hasOwn(value, 'change') ||
    !Object.hasOwn(value, 'observe')
  )
    return;
  const { action, change, observe } = value;
  if (surface && !Object.hasOwn(value, 'action')) return;
  if (surface && action === 'direct')
    return change === null && observe === null ? 'direct' : undefined;
  if (
    typeof change !== 'string' ||
    !change.trim() ||
    typeof observe !== 'string' ||
    !observe.trim()
  )
    return;
  if (!surface) return 'example';
  return actions.find((known) => known === action);
}

/** The planner's strings are private. Only a locally authored cue can reach the writer. */
export function withFormat(
  prepared: PreparedAnswerUi,
  action: Action,
  surface: Surface = 'number'
): PreparedAnswerUi {
  const [before, after, ...extra] = prepared.instructions.split(cues.format);
  if (after === undefined || extra.length)
    throw Error(
      'Expected exactly one format instruction in the comparison catalog.'
    );
  const instructions = before + cues.cues[surface][action] + after;
  const diagnostics = Object.freeze({
    ...prepared.diagnostics,
    instructionBytes: Buffer.byteLength(instructions),
  });
  return Object.freeze({ ...prepared, instructions, diagnostics });
}
