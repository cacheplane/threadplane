import { type BaseMessage } from '@langchain/core/messages';
import { z } from 'zod';
import {
  createAnswerUi,
  type AnswerUi,
} from '../../middleware/src/answer-ui/index.js';
import type { VerifiedControls } from '../../middleware/src/answer-ui/receiver/index.js';
import { controlAction } from '../../middleware/src/answer-ui/control-plan.js';
import { catalog } from '../../middleware/src/answer-ui/catalog.generated.js';
import { projectControls } from '../../middleware/src/langgraph/control-projection.js';
import { createControlReplay } from '../src/control-replay.js';
import { withFormat } from './interaction-benefit.mts';

const { context: controlContext, descriptions } = catalog.controls;
export { controlContext };

type Surface = keyof typeof descriptions;

function followUp(surface: Surface) {
  return z.strictObject({
    subject: z.string(),
    benefit: z
      .strictObject({
        action: z.enum(['direct', 'reuse', 'extend', 'replace']),
        change: z.string().nullable(),
        observe: z.string().nullable(),
      })
      .describe(descriptions[surface]),
  });
}

/** Experimental schema for the existing planning call. The action controls
 * presentation independently of the groups accepted by the middleware. */
export function controlPlanningTrial(
  ui: AnswerUi = createAnswerUi({ strict: true }),
  surface: Surface = 'number'
) {
  const extension = ui.extendPlan(followUp(surface), z);
  return {
    providerSchema: extension.providerSchema,
    prepare(raw: unknown) {
      const { plan, selection } = extension.parse(raw);
      const action = controlAction(plan.benefit, surface);
      if (!action) throw Error('Expected a concrete change and observation.');
      return {
        action,
        prepared: withFormat(ui.prepare({ selection }), action, surface),
      };
    },
  };
}

/** Inspect a provider copy in offline adversarial fixtures. The public adapter
 * obtains snapshots directly from the active receiver. */
export async function createControlProjection() {
  const replay = await createControlReplay();
  return (messages: BaseMessage[], controls?: VerifiedControls) => {
    const turn = messages.at(-1)?.id;
    const supplied = controls?.providerMessages(messages);
    const parts = supplied?.at(-1)?.content;
    if (
      !turn ||
      supplied === messages ||
      !Array.isArray(parts) ||
      parts.length !== 2 ||
      parts[1].type !== 'text' ||
      typeof parts[1].text !== 'string'
    )
      return;
    const payload = JSON.stringify(
      JSON.parse(parts[1].text).untrusted_controls
    );
    const result = projectControls(messages, { turn, payload }, replay);
    return result && { messages: result.messages(), surface: result.surface };
  };
}

export async function createControlMessages() {
  const project = await createControlProjection();
  return (messages: BaseMessage[], controls?: VerifiedControls) =>
    project(messages, controls)?.messages ?? messages;
}
