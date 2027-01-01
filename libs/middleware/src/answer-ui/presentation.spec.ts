import { readFileSync } from 'node:fs';
import { expect, expectTypeOf, it } from 'vitest';
import type { AnswerUiPresentation } from './index.js';
import { controlAction } from './presentation.js';

const cases: {
  name: string;
  benefit: unknown;
  ordinary: AnswerUiPresentation | null;
  verified: AnswerUiPresentation | null;
}[] = JSON.parse(
  readFileSync(
    new URL(
      '../../../../fixtures/generative-ui/answer-ui-presentation.json',
      import.meta.url
    ),
    'utf8'
  )
);

it.each(cases)('$name', ({ benefit, ordinary, verified }) => {
  expect(controlAction(benefit)).toBe(ordinary ?? undefined);
  for (const surface of ['number', 'form'] as const) {
    expect(controlAction(benefit, surface)).toBe(verified ?? undefined);
  }
});

it('only produces a local action from explicit planner fields', () => {
  expectTypeOf(controlAction).returns.toEqualTypeOf<
    AnswerUiPresentation | undefined
  >();
  const benefit = { change: 'a', observe: 'b' };
  const inherited = Object.create({ action: 'reuse' });
  Object.assign(inherited, benefit, { extra: true });
  expect(controlAction(inherited, 'form')).toBeUndefined();
  Object.defineProperty(benefit, 'action', { value: 'reuse' });
  expect(controlAction(benefit)).toBeUndefined();
  expect(
    controlAction(
      {
        ...benefit,
        get action() {
          throw Error('unexpected access');
        },
      },
      'form'
    )
  ).toBeUndefined();
});
