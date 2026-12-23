import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { compileQuestions, readAnswers } from './compile.js';
import type { DecisionQuestion } from './types.js';

interface Case {
  name: string;
  neutral: Record<string, DecisionQuestion>;
  compiled: Record<string, unknown>;
  providerAnswers?: Record<string, unknown>;
  answers?: Record<string, unknown>;
}

interface InvalidAnswerCase {
  name: string;
  neutral: Record<string, DecisionQuestion>;
  providerAnswers: Record<string, unknown>;
  error: string;
}

const NON_FINITE: Record<string, number> = {
  NaN: Number.NaN,
  Infinity: Number.POSITIVE_INFINITY,
  '-Infinity': Number.NEGATIVE_INFINITY,
};

/** JSON has no spelling for NaN or the infinities, so the fixture writes them as strings. */
function revive(value: unknown): unknown {
  if (typeof value === 'string' && value in NON_FINITE) return NON_FINITE[value];
  if (Array.isArray(value)) return value.map(revive);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, revive(entry)]));
  }
  return value;
}

const { cases, invalidAnswers } = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../../../../fixtures/decisions/questions.json', import.meta.url)),
    'utf8'
  )
) as { cases: Case[]; invalidAnswers: { cases: InvalidAnswerCase[] } };

describe('the questions fixture', () => {
  it('has every case', () => {
    expect(cases.length).toBeGreaterThanOrEqual(5);
    expect(cases.filter((c) => c.providerAnswers).length).toBeGreaterThanOrEqual(4);
    expect(invalidAnswers.cases.length).toBeGreaterThanOrEqual(7);
  });
});

describe('compileQuestions', () => {
  it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    expect(compileQuestions(c.neutral)).toEqual(c.compiled);
  });

  it('keeps the order of the questions', () => {
    const c = cases.find((x) => x.name === 'several questions keep their order') as Case;
    expect(Object.keys(compileQuestions(c.neutral))).toEqual(['b', 'a']);
  });

  // Assigning `__proto__` to a plain object sets its prototype; the question
  // must be an own property so it is sent to the model.
  it('keeps a question whose id is __proto__ as an own property', () => {
    const neutral = JSON.parse('{"__proto__":{"type":"yesNo","ask":"Urgent?"}}') as Record<
      string,
      DecisionQuestion
    >;
    const compiled = compileQuestions(neutral);
    expect(Object.keys(compiled)).toEqual(['__proto__']);
    expect(Object.getPrototypeOf(compiled)).toBe(Object.prototype);
    expect(JSON.stringify(compiled)).toBe(
      '{"__proto__":{"type":"noul","instructions":"Urgent?"}}'
    );
  });
});

describe('readAnswers', () => {
  it.each(cases.filter((c) => c.providerAnswers).map((c) => [c.name, c] as const))(
    'maps %s back to neutral answers',
    (_name, c) => {
      expect(readAnswers(c.neutral, c.providerAnswers ?? {})).toEqual(c.answers);
    }
  );

  const questions: Record<string, DecisionQuestion> = {
    kind: { type: 'choice', ask: 'q', options: { a: 'A', b: 'B' } },
    urgent: { type: 'yesNo', ask: 'q' },
  };

  it('returns answers in the order of the questions and ignores extras', () => {
    const out = readAnswers(questions, {
      extra: { type: 'noul', noul: 1 },
      urgent: { type: 'noul', noul: 0.5 },
      kind: { type: 'choice', choice: 'a', probabilities: { a: 1, b: 0 } },
    });
    expect(Object.keys(out)).toEqual(['kind', 'urgent']);
    expect(out['kind']).toEqual({ type: 'choice', choice: 'a', probabilities: { a: 1, b: 0 } });
  });

  it('keeps the answer to a question whose id is __proto__ as an own property', () => {
    const neutral = JSON.parse('{"__proto__":{"type":"yesNo","ask":"Urgent?"}}') as Record<
      string,
      DecisionQuestion
    >;
    const out = readAnswers(
      neutral,
      JSON.parse('{"__proto__":{"type":"noul","noul":0.75}}') as Record<string, unknown>
    );
    expect(Object.keys(out)).toEqual(['__proto__']);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(JSON.stringify(out)).toBe('{"__proto__":{"type":"yesNo","probability":0.75}}');
  });

  it('throws on a missing question id', () => {
    expect(() => readAnswers(questions, { urgent: { type: 'noul', noul: 1 } })).toThrow(/"kind"/);
  });

  it('throws on a wrong answer type', () => {
    expect(() =>
      readAnswers(questions, {
        kind: { type: 'noul', noul: 1 },
        urgent: { type: 'noul', noul: 1 },
      })
    ).toThrow(/"kind"/);
  });

  it('throws on a choice that is not a declared option', () => {
    expect(() =>
      readAnswers(questions, {
        kind: { type: 'choice', choice: 'zzz', probabilities: {} },
        urgent: { type: 'noul', noul: 1 },
      })
    ).toThrow(/"kind".*zzz/);
  });

  it.each(invalidAnswers.cases.map((c) => [c.name, c] as const))(
    'rejects %s',
    (_name, c) => {
      expect(() =>
        readAnswers(c.neutral, revive(c.providerAnswers) as Record<string, unknown>)
      ).toThrow(c.error);
    }
  );

  it('omits a non-finite confidence', () => {
    for (const confidence of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const out = readAnswers(
        { s: { type: 'score', ask: 'q', levels: ['a', 'b'] } },
        { s: { type: 'score', score: 0.5, probabilities: { 0: 0.5, 1: 0.5 }, confidence } }
      );
      expect('confidence' in out['s']).toBe(false);
    }
  });

  it('omits confidence when absent', () => {
    const out = readAnswers(
      { s: { type: 'score', ask: 'q', levels: ['a', 'b'] } },
      { s: { type: 'score', score: 0.5, probabilities: { a: 0.5, b: 0.5 } } }
    );
    expect('confidence' in out['s']).toBe(false);
  });
});
