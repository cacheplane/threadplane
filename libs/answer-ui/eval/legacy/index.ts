/** Benchmark replay only. Keep the historical policies out of every package entry. */
import { messageProfile } from '../../server/profile';
import { agentPlan } from './agent-intent';
import { capabilityCatalog, selectInstructions } from './capabilities';
import type { AnswerUiAgentContext, AnswerUiInstructionPlan, AnswerUiSelection } from './types';

export type * from './types';
export { agentPlan, capabilityCatalog, selectInstructions };
export { selectRule } from './capabilities';

/** Reproduce the original proposal policy for the frozen vectors. */
export function planMessageInstructions(context: AnswerUiAgentContext = {}): AnswerUiInstructionPlan {
  return agentPlan(context, capabilityCatalog);
}

/** Reproduce full, rules, hybrid and agent prompts for historical comparisons. */
export function messageInstructions(
  questions?: readonly string[],
  context?: AnswerUiSelection
): string {
  return questions || context?.intent === 'agent'
    ? selectInstructions(questions ?? [], capabilityCatalog, context)
    : messageProfile;
}
