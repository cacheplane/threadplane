import { expect, test } from 'vitest';
import { checkEquation } from './equation-check';

test.each([
  ['3(x + 4) = 30', 'x + 4 = 10', '3'],
  ['−5 × (x − 2) = 40', 'x − 2 = −8', '-5'],
  ['0.3 = 3(x + 1)', '1/10 = x + 1', '3'],
  ['6x + 9 = 3x − 12', '2x + 3 = x − 4', '3'],
  ['9007199254740993x = 18014398509481986', 'x = 2', '9007199254740993'],
])(
  'recognizes the exact scale of both sides of %s',
  (original, attempt, factor) => {
    expect(checkEquation(original, attempt)).toEqual({
      equivalent: true,
      message:
        'Equivalent. Dividing both sides by ' + factor + ' gives this line.',
    });
  }
);

test.each([
  ['3(x + 4) = 30', 'x + 5 = 11'],
  ['3(x + 4) = 30', 'x + 4 = 2x − 2'],
  ['3(x + 4) = 30', '10 = x + 4'],
  ['3(x + 4) = 30', 'x + 4 = 10.0000000000000001'],
  ['3(x + 4) = 30', 'x + 4 = 30'],
  ['3(x + 4) = 30', 'x + 4 = 30/2'],
  ['3(x + 4) = 30', '6(x + 4) = 60'],
  ['3(x + 4) = 30', '3(x + 4) = 30'],
  ['3(x + 4) = 3x', 'x + 4 = x + 1'],
  ['3(x + 4) = 3x + 12', '1 = 1'],
  ['0(x + 4) = 0', 'x + 4 = 10'],
  ['9007199254740993x = 0', '9007199254740992x = 0'],
])('does not infer a common divisor from %s and %s', (original, attempt) => {
  expect(checkEquation(original, attempt).message).not.toMatch(/divid/i);
});

test('the same original can be expanded or divided without revealing the root', () => {
  const original = '3(x + 4) = 30';
  const divided = checkEquation(original, 'x + 4 = 10');
  expect(divided.message).not.toMatch(/distribut|x\s*=\s*6/i);
  expect(divided.example).toBeUndefined();
  expect(checkEquation(original, '3x + 12 = 30').message).toMatch(
    /distributed/
  );
  expect(checkEquation(original, '3x + 4 = 30').message).toMatch(/multiplies/);
});
