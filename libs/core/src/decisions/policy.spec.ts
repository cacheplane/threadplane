import { describe, expect, it } from 'vitest';
import type { DecisionAnswer } from '../contracts/decision.js';
import { band, pickMany, pickOne } from './policy.js';

// The spec project carries no Node typings, so the two Node modules load
// through a string specifier the compiler does not resolve.
const nodeFs = 'node:fs';
const nodeUrl = 'node:url';
const { readFileSync } = (await import(nodeFs)) as {
  readFileSync(path: string, encoding: 'utf8'): string;
};
const { fileURLToPath } = (await import(nodeUrl)) as {
  fileURLToPath(url: URL): string;
};
const fixture: unknown = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../../../fixtures/decisions/policy.json', import.meta.url)),
    'utf8'
  )
);

const NON_FINITE: Record<string, number> = {
  NaN: Number.NaN,
  Infinity: Number.POSITIVE_INFINITY,
  '-Infinity': Number.NEGATIVE_INFINITY,
};

/** The fixture is plain JSON, so NaN and the infinities are strings. */
function revive(value: unknown): unknown {
  if (typeof value === 'string' && Object.hasOwn(NON_FINITE, value)) return NON_FINITE[value];
  if (Array.isArray(value)) return value.map(revive);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, revive(entry)])
    );
  }
  return value;
}

interface Case {
  name: string;
  input: unknown;
  options: Record<string, number | null>;
  expected: unknown;
}
const cases = (key: string): Case[] =>
  (fixture as Record<string, unknown[]>)[key].map(
    (entry) => revive(entry) as Case
  );

describe('the policy fixture', () => {
  it('has every case', () => {
    expect(cases('pickOne').length).toBeGreaterThanOrEqual(16);
    expect(cases('pickMany').length).toBeGreaterThanOrEqual(13);
    expect(cases('band').length).toBeGreaterThanOrEqual(12);
  });
});

describe('pickOne', () => {
  it.each(cases('pickOne'))('$name', ({ input, options, expected }) => {
    const answer = input as { choice: string; probabilities: Record<string, number> };
    expect(pickOne(answer, options as never) ?? null).toBe(expected);
  });
});

describe('pickMany', () => {
  it.each(cases('pickMany'))('$name', ({ input, options, expected }) => {
    expect(pickMany(input as Record<string, DecisionAnswer>, options as never)).toEqual(
      expected
    );
  });
});

describe('band', () => {
  it.each(cases('band'))('$name', ({ input, options, expected }) => {
    expect(band(input as number, options as never)).toBe(expected);
  });
});
