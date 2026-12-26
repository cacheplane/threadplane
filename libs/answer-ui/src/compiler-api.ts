import { messageProfile, profile } from '../server/profile';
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
 * The system instructions for a model that answers with one Markdown message
 * holding interactive blocks. The same text as `answer-ui instructions
 * --message`.
 */
export function messageInstructions(): string {
  return messageProfile;
}

/**
 * The system instructions for a model that answers with one plain JSX file.
 * The same text as `answer-ui instructions`.
 */
export function instructions(): string {
  return profile;
}
