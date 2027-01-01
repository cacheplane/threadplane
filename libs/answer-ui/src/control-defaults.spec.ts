import { expect, test } from 'vitest';
import { scoreControlDefaults } from '../eval/control-defaults.mjs';
import {
  createControlEvidence,
  revisionOf,
} from '../eval/control-evidence.mjs';

const count = { label: 'Count', value: 0 };
const proof = { label: 'Proof', value: false };
const stock = { label: 'Stock', value: 'Linen' };
const previous = [count, stock];

test('reads the generated starting values before applying any edits', async () => {
  const replay = await createControlEvidence();
  const content = `~~~answer-ui-v1
function Answer() {
  const [ferry, setFerry] = useState(true)
  const [exercise, setExercise] = useState(true)
  return <stack>
    <input type="checkbox" label="Ferry" checked={ferry} onChange={setFerry} />
    <input type="checkbox" label="Exercise" checked={exercise} onChange={setExercise} />
    <metric label="Minutes" value={37 + (ferry ? 12 : 0) + (exercise ? 7 : 0)} />
  </stack>
}
~~~`;
  const initial = replay(
    { id: 'walk', content },
    { message: 'walk', revision: revisionOf(content), block: 0, controls: [] },
    { requireFixedControl: true }
  );
  if (!initial) throw Error('Missing initial frame');
  const prior = [{ label: 'Ferry', value: true }];
  const optional = [{ label: 'Exercise', allowed: [false, true] }];
  expect(scoreControlDefaults(prior, optional, initial.controls).pass).toBe(
    true
  );
  expect(
    scoreControlDefaults(
      prior,
      [{ label: 'Exercise', value: false }],
      initial.controls
    )
  ).toEqual({ preserved: true, defaults: false, pass: false });
});

test.each([false, true])('an optional new toggle can start at %s', (value) => {
  const added = [{ label: 'Proof', allowed: [false, true] }];
  const rendered = [stock, { label: 'Proof', value }, count];
  expect(scoreControlDefaults(previous, added, rendered)).toEqual({
    preserved: true,
    defaults: true,
    pass: true,
  });
});

test('an explicit new default is independent of the earlier selections', () => {
  const rendered = [count, stock, { ...proof, value: true }];
  expect(scoreControlDefaults(previous, [proof], rendered)).toEqual({
    preserved: true,
    defaults: false,
    pass: false,
  });
  expect(scoreControlDefaults([count], [stock, proof], [count, stock])).toEqual(
    {
      preserved: true,
      defaults: false,
      pass: false,
    }
  );
});

test('new defaults accept only declared values of the right type', () => {
  const added = [{ label: 'Copies', allowed: [0, 1] }];
  const result = (value: string | number) =>
    scoreControlDefaults(previous, added, [
      ...previous,
      { label: 'Copies', value },
    ]);
  expect(result(0).pass).toBe(true);
  expect(result('0').pass).toBe(false);
  expect(result(2).pass).toBe(false);
});

test.each([
  [stock, proof],
  [count, count, stock, proof],
  [{ ...count, label: 'Quantity' }, stock, proof],
  [{ ...count, value: '0' }, stock, proof],
  [count, { ...stock, value: 'linen' }, proof],
  [count, stock, { ...proof, value: true }],
  [count, stock, { ...proof, value: 0 }],
])(
  'rejects a missing, ambiguous or changed prior setting (%#)',
  (...rendered) => {
    expect(scoreControlDefaults([...previous, proof], [], rendered)).toEqual({
      preserved: false,
      defaults: true,
      pass: false,
    });
  }
);

test('a valid new default cannot hide a reset in a sibling control', () => {
  const added = [{ label: 'Proof', allowed: [false, true] }];
  const rendered = [{ ...count, value: 3 }, stock, proof];
  expect(scoreControlDefaults(previous, added, rendered)).toEqual({
    preserved: false,
    defaults: true,
    pass: false,
  });
});

test('rejects undeclared controls even when all required values match', () => {
  expect(scoreControlDefaults(previous, [], [...previous, proof]).pass).toBe(
    false
  );
});

test('fixtures cannot redeclare an earlier edit as a new default', () => {
  const added = [{ label: 'Count', allowed: [0, 1] }];
  expect(() => scoreControlDefaults(previous, added, previous)).toThrow(
    /label/
  );
});

test('a required zero and a prior false are both checked', () => {
  expect(scoreControlDefaults([proof], [count], [count, proof]).pass).toBe(
    true
  );
  expect(
    scoreControlDefaults(
      [proof],
      [count],
      [
        { ...count, value: 1 },
        { ...proof, value: true },
      ]
    )
  ).toEqual({ preserved: false, defaults: false, pass: false });
});
