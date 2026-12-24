import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { compileMessage } from './compiler-api';
import { compilerDiagnostic } from '../examples/b4/src/diagnostic';

const fence = (source: string) =>
  'Here it is.\n\n```threadplane-ui-v1\n' + source + '\n```\n';
function refusal(answer: string) {
  try {
    compileMessage(answer);
  } catch (error) {
    return error;
  }
  throw Error('The compiler accepted the answer');
}

test('the server log names why the compiler refused an answer and never holds the answer', () => {
  const secret = 'SECRET-' + 'x'.repeat(40);
  const answer = fence(
    'function Answer() {\n  return (<stack><text>' + secret + '</text><nope /></stack>)\n}'
  );
  const error = refusal(answer);
  const line = compilerDiagnostic(error, answer);
  expect(line).toBe(
    'Rejected an answer of ' +
      answer.length +
      ' characters: ' +
      (error as Error).message
  );
  expect((error as Error).message.length).toBeGreaterThan(0);
  expect(line).not.toContain(secret);
  expect(line).not.toContain('\n');
});

test('a long or multi-line compiler message is cut to one bounded line', () => {
  const long = Error('Unexpected token\n' + 'model text '.repeat(200));
  const line = compilerDiagnostic(long, 'abc');
  expect(line.split('\n')).toHaveLength(1);
  expect(line).toMatch(/^Rejected an answer of 3 characters: Unexpected token model text/);
  expect(line.length).toBeLessThanOrEqual(
    'Rejected an answer of 3 characters: '.length + 201
  );
  expect(line.endsWith('…')).toBe(true);
  // Anything that is not an error has no message to trust.
  expect(compilerDiagnostic('the whole answer', 'abc')).toBe(
    'Rejected an answer of 3 characters: unknown compiler error'
  );
});

test('the example middleware logs the diagnostic and sends the client a fixed message', () => {
  const text = readFileSync(
    resolve(import.meta.dirname, '../examples/b4/src/middleware.ts'),
    'utf8'
  );
  expect(text).toMatch(/catch \(error\) \{[\s\S]*console\.warn\(compilerDiagnostic\(error, finalMessage\)\)/);
  expect(text).toContain("reject(422, { error: 'Unable to compile this answer' })");
  // The answer is named three times: received, compiled, and measured for
  // the diagnostic. It is never handed to a log or to the response.
  expect(text.match(/finalMessage/g)).toHaveLength(3);
});
