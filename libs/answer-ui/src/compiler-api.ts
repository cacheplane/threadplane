import { messageProfile, profile } from '../server/profile';
export type { AnswerUiRendered } from './settings.js';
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

function requireStatic(count: number) {
  if (count) throw new TypeError(
    'Answer UI compiler instructions are static. Use createAnswerUi from @threadplane/middleware/answer-ui for per-turn instructions.'
  );
}

/** Static instructions for a Markdown message with interactive blocks. */
export function messageInstructions(): string {
  requireStatic(arguments.length);
  return messageProfile;
}

/** Static instructions for a single plain JSX file. */
export function instructions(): string {
  requireStatic(arguments.length);
  return profile;
}
