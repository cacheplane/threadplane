const LIMIT = 200;

/**
 * One line for the server log about an answer the compiler refused: the
 * size of the answer and the compiler's own message, on one line and cut to
 * 200 characters. The compiler's messages are short fixed strings; a syntax
 * error from the parser can quote a token and a position. The answer itself
 * is never part of the line.
 */
export function compilerDiagnostic(error: unknown, answer: string): string {
  const message =
    error instanceof Error && error.message
      ? error.message.replace(/\s+/g, ' ').trim()
      : 'unknown compiler error';
  return (
    'Rejected an answer of ' +
    answer.length +
    ' characters: ' +
    (message.length > LIMIT ? message.slice(0, LIMIT) + '…' : message)
  );
}
