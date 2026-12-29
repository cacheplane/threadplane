import type { AnswerUiAgentContext, AnswerUiInstructionPlan, AnswerUiSelection } from './settings.js';
import { agentPlan } from '../server/agent-intent';
import { capabilityCatalog, selectInstructions } from '../server/capabilities';
import { messageProfile, profile } from '../server/profile';
export type {
  AnswerUiAgentContext,
  AnswerUiCapability,
  AnswerUiFollowUp,
  AnswerUiFollowUpProposal,
  AnswerUiInstructionPlan,
  AnswerUiProposal,
  AnswerUiRendered,
  AnswerUiSelection,
  AnswerUiSemanticIntent,
  AnswerUiSemanticProposal,
} from './settings.js';
export type { Program, Compiler, EarlyControl } from './language.js';
export {
  compileAnswerUi,
  compileMessage,
  createCompiler,
  createMessageCompiler,
} from './page-compiler.js';
export {
  applyCorrection,
  checkMessage,
  correctionRequest,
  type BlockDiagnostic,
  type CorrectionRequest,
  type GuestEngine,
  type MessageCheck,
} from './correction.js';

/**
 * Inspect the rule-free instructions before the existing answer call.
 * Semantic and follow-up observations offer relevant component instructions and leave
 * presentation to the model. Only a current version 1 proposal suggests
 * a format. No plan grants permission to execute UI.
 */
export function planMessageInstructions(context: AnswerUiAgentContext = {}): AnswerUiInstructionPlan {
  return agentPlan(context, capabilityCatalog);
}

/**
 * The system instructions for a model that answers with one Markdown message
 * holding interactive blocks. Pass human turns in chronological order for
 * per-turn selection. Set previousBlock only for an interactive block in
 * the immediately preceding reply. To use rendered controls, also pass that
 * reply's id as previousMessage and the snapshot from settings.rendered()
 * as rendered. With intent: 'model', the same answer call decides whether
 * interaction helps on ambiguous turns. With intent: 'agent', the answer call
 * chooses without topic matching. Add presentation: 'rules' to guide that
 * choice with the current turn and its context. With no arguments returns
 * the full text from `answer-ui instructions --message`.
 */
export function messageInstructions(
  questions?: readonly string[],
  context?: AnswerUiSelection
): string {
  return questions || context?.intent === 'agent'
    ? selectInstructions(questions ?? [], capabilityCatalog, context)
    : messageProfile;
}

/**
 * The system instructions for a model that answers with one plain JSX file.
 * The same text as `answer-ui instructions`.
 */
export function instructions(): string {
  return profile;
}
