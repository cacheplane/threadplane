import { catalog } from './catalog.generated.js';
import type { PreparedAnswerUi } from './prepare.js';
import { record } from './receiver/validation.js';
import {
  controlActions,
  type AnswerUiPresentation,
  type Surface,
} from './presentation.js';

export { controlAction, type Surface } from './presentation.js';

const cues = catalog.controls;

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
      ...(surface && { action: { type: 'string', enum: [...controlActions] } }),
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

/** The planner's strings are private. Only a locally authored cue can reach the writer. */
export function withFormat(
  prepared: PreparedAnswerUi,
  action: AnswerUiPresentation,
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
