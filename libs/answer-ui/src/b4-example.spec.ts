import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { compileMessage } from './compiler-api';
import { compilerDiagnostic } from '../examples/b4/src/diagnostic';

const fence = (source: string) =>
  'Here it is.\n\n```answer-ui-v1\n' + source + '\n```\n';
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
  expect(text).toMatch(/catch \(error\) \{[\s\S]*console\.info\(compilerDiagnostic\(error, finalMessage\)\)/);
  // `b4 dev` 0.15.5 prints the app's stdout and swallows its stderr.
  expect(text).not.toMatch(/console\.(?:warn|error)\(/);
  expect(text).toContain(
    "reject(422, {\n      error: 'That answer could not be shown. Please try again.',\n    })"
  );
  // The answer is named four times: received, typed, compiled, and measured
  // for the diagnostic. It is never handed to a log or to the response.
  expect(text.match(/finalMessage/g)).toHaveLength(4);
});

test('the example streams unless the check is asked for', () => {
  const text = readFileSync(
    resolve(import.meta.dirname, '../examples/b4/src/middleware.ts'),
    'utf8'
  );
  // B4.run buffers every answer as soon as the middleware has an `after`.
  expect(text.match(/\bafter\b(?!`)/g)).toHaveLength(1);
  expect(text).toContain(
    "...(process.env['CHECK_ANSWERS'] === '1' ? { after: checkAnswer } : {})"
  );
});

test('the example answers a page on the dev ports of Vite and the Angular CLI', () => {
  const text = readFileSync(
    resolve(import.meta.dirname, '../examples/b4/b4.config.ts'),
    'utf8'
  );
  expect(text.match(/http:\/\/[\w.]+:\d+/g)).toEqual([
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:4200',
    'http://127.0.0.1:4200',
  ]);
});
