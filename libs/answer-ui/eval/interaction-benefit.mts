import { z } from 'zod';
import {
  createAnswerUi,
  type AnswerUi,
  type PreparedAnswerUi,
} from '../../middleware/src/answer-ui/index.js';

import { catalog } from '../../middleware/src/answer-ui/catalog.generated.js';
import { withFormat } from '../../middleware/src/answer-ui/control-plan.js';
export { withFormat };

const benefit = z
  .strictObject({ change: z.string(), observe: z.string() })
  .nullable()
  .describe(catalog.controls.benefit);
const business = z.strictObject({ subject: z.string(), benefit });

/** Keep the previous comparison's writer cue fixed, even for a core-only plan. */
export function withInteractionBenefit(
  prepared: PreparedAnswerUi,
  useful: boolean
): PreparedAnswerUi {
  if (!useful) return prepared;
  return withFormat(prepared, 'example');
}

/** Reuse one private planning result for both conditions. Never forward the
 * planner's free text to the writer or use its subject as a routing key. */
export function interactionTrial(
  ui: AnswerUi = createAnswerUi({ strict: true })
) {
  const extension = ui.extendPlan(business, z);
  return {
    providerSchema: extension.providerSchema,
    prepare(raw: unknown) {
      const { plan, selection } = extension.parse(raw);
      const useful = Boolean(
        plan.benefit?.change.trim() && plan.benefit.observe.trim()
      );
      const uncued = ui.prepare({ selection });
      return {
        uncued,
        combined: withInteractionBenefit(uncued, useful),
        useful,
      };
    },
  };
}
