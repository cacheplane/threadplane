import { describe, expect, it } from 'vitest';
import type { DecisionQuestion } from '../contracts/decision.js';
import { choice, defineDecision, score, yesNo } from './define.js';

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
const { invalidDefinitions } = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../../../fixtures/decisions/questions.json', import.meta.url)),
    'utf8'
  )
) as {
  invalidDefinitions: {
    cases: { name: string; questions: Record<string, unknown>; error: string }[];
    accepted: { name: string; questions: Record<string, DecisionQuestion> }[];
  };
};

const def = {
  name: 'route',
  questions: { urgent: yesNo('Is it urgent?'), kind: choice('Kind?', { a: 'A', b: 'B' }) },
};

describe('defineDecision', () => {
  it('returns the definition unchanged', () => {
    expect(defineDecision(def)).toBe(def);
  });

  it.each([
    [{ name: '', questions: { a: yesNo('x') } }, /name/],
    [{ name: 'd', questions: {} }, /at least one question/],
    [{ name: 'd', questions: { '': yesNo('x') } }, /question id/],
    [{ name: 'd', questions: { 'a.b': yesNo('x') } }, /question id/],
    [{ name: 'd', questions: { a: choice('x', {}) } }, /1 to 255 options/],
    [{ name: 'd', questions: { a: score('x', ['only']) } }, /2 to 10 levels/],
    [{ name: 'd', questions: { a: score('x', Array(11).fill('l')) } }, /2 to 10 levels/],
    [{ name: 'd', questions: { a: { type: 'yesNo', ask: 'x', yes: 'y' } } }, /yes and no/],
  ])('rejects %j', (definition, message) => {
    expect(() => defineDecision(definition as never)).toThrow(message);
  });

  it('reads every definition case in the shared fixture', () => {
    expect(invalidDefinitions.cases.length).toBeGreaterThanOrEqual(5);
    expect(invalidDefinitions.accepted.length).toBeGreaterThanOrEqual(1);
  });

  it.each(invalidDefinitions.cases.map((c) => [c.name, c] as const))(
    'rejects %s',
    (_name, c) => {
      expect(() => defineDecision({ name: 'd', questions: c.questions } as never)).toThrow(
        c.error
      );
    }
  );

  it.each(invalidDefinitions.accepted.map((c) => [c.name, c] as const))(
    'accepts %s',
    (_name, c) => {
      expect(() => defineDecision({ name: 'd', questions: c.questions })).not.toThrow();
    }
  );

  it('throws TypeError', () => {
    expect(() => defineDecision({ name: '', questions: {} } as never)).toThrow(TypeError);
  });

  it('accepts 255 options and rejects 256', () => {
    const options = (n: number) =>
      Object.fromEntries(Array.from({ length: n }, (_, i) => [`o${i}`, 'x']));
    expect(() =>
      defineDecision({ name: 'd', questions: { a: choice('x', options(255)) } })
    ).not.toThrow();
    expect(() =>
      defineDecision({ name: 'd', questions: { a: choice('x', options(256)) } })
    ).toThrow(/1 to 255 options/);
  });

  it('builds questions', () => {
    expect(yesNo('q')).toEqual({ type: 'yesNo', ask: 'q' });
    expect(yesNo('q', { yes: 'y', no: 'n' })).toEqual({ type: 'yesNo', ask: 'q', yes: 'y', no: 'n' });
    expect(score('q', ['lo', 'hi'])).toEqual({ type: 'score', ask: 'q', levels: ['lo', 'hi'] });
  });
});
