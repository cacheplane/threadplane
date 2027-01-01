import { z } from 'zod';
import {
  createAnswerUi,
  type AnswerUi,
} from '../../middleware/src/answer-ui/index.js';
import { createControlAgent as integrate } from '../../middleware/src/langgraph/control-agent.js';
import { createControlReplay } from '../src/control-replay.js';

/** Benchmark business schema. Both provider steps use the public agent adapter. */
export async function createControlAgent(
  ui: AnswerUi = createAnswerUi({ strict: true })
) {
  return integrate({
    ui,
    planner: ui.extendPlan(z.strictObject({ subject: z.string() }), z),
    replay: await createControlReplay(),
  });
}
