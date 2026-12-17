import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import {
  A2uiExpressionError,
  ExpressionParser,
  ComponentsListSchema,
} from './engine.generated.js';

interface ExpressionCase {
  action: string;
  name: string;
  input: string;
  expect?: unknown[];
  expect_error?: { category: string; message?: string };
}
const cases: ExpressionCase[] = parse(
  readFileSync(join(__dirname, '../../schemas/v1/expressions.yaml'), 'utf8')
);
const templates = cases.filter(
  (test) => test.action === 'parse_expression_template'
);
it('loads the complete pinned template parser suite', () => {
  expect(templates).toHaveLength(105);
});
it.each(templates)('$name', (test) => {
  const parser = new ExpressionParser();
  if (test.expect_error) {
    expect(test.expect_error.category).toBe('ParseError');
    const run = () => parser.parse(test.input);
    expect(run).toThrow(A2uiExpressionError);
    if (test.expect_error.message)
      expect(run).toThrow(new RegExp(test.expect_error.message));
    return;
  }
  // The upstream harness coalesces adjacent literals around empty parts.
  const joined: unknown[] = [];
  for (const part of parser.parse(test.input)) {
    const last = joined.at(-1);
    if (typeof part === 'string' && typeof last === 'string')
      joined[joined.length - 1] = last + part;
    else joined.push(part);
  }
  expect(joined.filter((part) => part !== '')).toStrictEqual(test.expect);
});

it('preserves null arguments at any depth without changing strings or bare interpolation', () => {
  const parser = new ExpressionParser();
  expect(parser.parse('${f(x: null)}')).toEqual([
    { call: 'f', args: { x: null }, returnType: 'any' },
  ]);
  expect(parser.parse('${outer(x: f(y: null), s:"null", empty:"")}')).toEqual([
    {
      call: 'outer',
      returnType: 'any',
      args: {
        x: { call: 'f', args: { y: null }, returnType: 'any' },
        s: 'null',
        empty: '',
      },
    },
  ]);
  expect(parser.parse('a${null}b').join('')).toBe('ab');
});
it('stops parsing at the first invalid array member, sync and async', async () => {
  const values: unknown[] = [{ id: 'root', component: 'Text' }, {}];
  Object.defineProperty(values, 2, {
    get() {
      throw Error('read past invalid entry');
    },
  });
  for (const result of [
    ComponentsListSchema.safeParse(values),
    await ComponentsListSchema.safeParseAsync(values),
  ]) {
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path[0]).toBe(1);
  }
  expect(
    ComponentsListSchema.safeParse(Array(10000).fill({})).error?.issues
  ).toHaveLength(2);
});
