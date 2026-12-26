import type { AnswerUiError, Program } from './api.js';

const told = new Set<string>();

/**
 * Say once for the page why none of its blocks can run. A block shows only
 * that it is unavailable, and the network panel shows only that some file
 * did not load, so name that file and the way to serve it.
 */
function tell(file: string, help: string, reason: unknown[]) {
  if (told.has(file)) return;
  told.add(file);
  console.error(
    `Threadplane Answer UI: ${file} did not load, so no interactive block can run. ` +
      'Check that it is deployed and that your Content Security Policy allows it. ' +
      'Your bundler made it a part of your app, where it may have another name. ' +
      'An old page asks for a file that a new deployment removed.' +
      help,
    ...reason
  );
}

/**
 * The runtime, or one of the files it loads.
 *
 * @internal
 */
export function reportRuntime(file: string, ...reason: unknown[]): void {
  tell(
    file,
    ' If you pass "loadRuntime" in the options, check the address it reads. ' +
      'See "When a block does not appear" in the README of @threadplane/answer-ui.',
    reason
  );
}

/**
 * The compiler, which `loadRuntime` does not load.
 *
 * @internal
 */
export function reportCompiler(...reason: unknown[]): void {
  tell('the compiler (page-compiler.js)', '', reason);
}

// The programs that were refused, so that Retry or a new mount of the same
// block says nothing new. A page that stays open for days forgets the oldest.
const refused: string[] = [];
const mostKept = 100;

/**
 * Say once for each block why the compiler refused it, and whether that is
 * what this error is. The page shows a reader only that the block is
 * unavailable.
 *
 * @internal
 */
export function reportRefusal(error: unknown): boolean {
  const { refused: source, message } = (error ?? {}) as {
    refused?: unknown;
    message?: unknown;
  };
  if (typeof source !== 'string') return false;
  // A block may be refused before its last line is there, and again when it
  // is mounted whole. What came so far ends in a line feed. A shorter block
  // that is complete is another block, with a reason of its own.
  const begins = (part: string, block: string) =>
    part.endsWith('\n') && block.startsWith(part);
  if (
    refused.some(
      (old) => old === source || begins(old, source) || begins(source, old)
    )
  )
    return true;
  if (refused.push(source) > mostKept) refused.shift();
  // The message can quote the model: keep it short and on one line.
  const reason = String(message)
    .slice(0, 200)
    .replace(/[\p{C}\p{Zl}\p{Zp}]+/gu, ' ');
  warn(
    'an interactive block does not compile. ' +
      '"npx @threadplane/answer-ui check-message <file>" says which line. ' +
      `The compiler says: ${reason}`
  );
  return true;
}

function warn(text: string) {
  try {
    console.warn('@threadplane/answer-ui: ' + text);
  } catch {
    // A console that throws must not change what the block shows.
  }
}

// The worker keeps what went wrong inside it to itself, because that can hold
// the text of the answer and what a person typed. These say which step failed.
const reasons: Partial<Record<AnswerUiError['code'], string>> = {
  'invalid-program': 'its program is over a limit or not in order',
  timeout: 'its worker took too long to answer',
  'guest-failed': 'its code failed, drew something that is not allowed, or could not start',
  'invalid-reply': 'it drew something that is not allowed',
  'restore-failed': 'its state could not be restored',
  'host-failed': 'the page failed to draw it',
};
const failed: string[] = [];

/**
 * Say once for each block that it compiled and then stopped, and at which
 * step. `programs` is what the block had been given: up to the revision that
 * failed it is the same each time the block is tried. A worker that is lost
 * says nothing about the block. Nor does one that never answered: a block that
 * runs too long is ended inside its worker, which then says so.
 *
 * @internal
 */
export function reportFailure(
  { code, revision }: AnswerUiError,
  programs: readonly Program[]
): void {
  const reason = reasons[code];
  if (!reason) return;
  const silent = code === 'timeout' && !revision;
  const block = silent ? code : JSON.stringify(programs.slice(0, revision + 1));
  if (failed.includes(block)) return;
  if (failed.push(block) > mostKept) failed.shift();
  if (silent)
    return warn(
      'an interactive block did not start in time (timeout), because its worker never answered. ' +
        'Its program is not at fault. See in the network panel whether every file of your app arrives.'
    );
  warn(
    `an interactive block stopped: ${reason} (${code}). ` +
      '"npx @threadplane/answer-ui check-message <file>" runs it up to its first picture and says why.'
  );
}
