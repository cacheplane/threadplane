import { expect, test } from 'vitest';
import type { ControlEvidence } from '../eval/control-evidence.mjs';
import { createControlExtensionVerifier } from '../eval/control-extension.mjs';
import { preservesControlRange } from './control-range.js';

const verify = await createControlExtensionVerifier();
const rows = {
  kind: 'number' as const,
  label: 'Rows',
  min: 2,
  max: 20,
  step: 2,
  value: 12,
};
const previous: ControlEvidence = { controls: [rows], outputs: [] };

function reply(changes: Partial<typeof rows> = {}) {
  const { label, min, max, step, value } = { ...rows, ...changes };
  return `~~~answer-ui-v1
function Answer() {
  const [n, setN] = useState(${value})
  return <stack>
    <input type="range" label="${label}" min={${min}} max={${max}} step={${step}} value={n} onChange={setN} />
    <metric label="Dots" value={3*n} />
  </stack>
}
~~~`;
}

test('a finer step must retain the full original range around the selection', () => {
  expect(verify(previous, reply({ min: 12, max: 15, step: 1 }))).toBe('range');
  expect(verify(previous, reply({ step: 1 }))).toBe('preserved');
  expect(verify(previous, reply({ min: -2, max: 22 }))).toBe('preserved');
  expect(verify(previous, reply({ max: 22, value: 14 }))).toBe('selection');
  expect(verify(previous, reply())).toBe('unchanged');
});

test('keeping both endpoints and the selection is insufficient if intermediate settings disappear', () => {
  const source = { ...rows, value: 8 };
  expect(
    verify({ controls: [source], outputs: [] }, reply({ value: 8, step: 1.5 }))
  ).toBe('grid');
});

test('displaying the right count at an array index does not preserve the control value', () => {
  const field = {
    ...rows,
    label: 'Badges',
    min: 5,
    max: 45,
    step: 5,
    value: 25,
  };
  const before = { controls: [field], outputs: [] };
  const indexed = reply({ ...field, min: 0, max: 12, step: 1, value: 4 })
    .replace(
      'return <stack>',
      'const counts = [5,10,15,20,25,26,27,28,29,30,35,40,45]\n  return <stack>'
    )
    .replace('value={n}', 'value={n} display={String(counts[n])}');
  expect(verify(before, indexed)).toBe('selection');
  expect(verify(before, reply({ ...field, step: 1 }))).toBe('preserved');
});

test('a previous off-grid maximum must also become reachable', () => {
  const source = { controls: [{ ...rows, max: 19 }], outputs: [] };
  expect(verify(source, reply())).toBe('grid');
  expect(verify(source, reply({ step: 1 }))).toBe('preserved');
  expect(verify(source, reply({ max: 19, min: 0 }))).toBe('preserved');
  expect(verify(previous, reply({ max: 21 }))).toBe('unchanged');
  expect(verify(previous, reply({ min: 1, max: 21 }))).toBe('control');
});

test('an off-grid maximum can preserve the range without adding a slider stop', () => {
  const field = { ...rows, min: 0, max: 9, step: 3, value: 6 };
  const before = { controls: [field], outputs: [] };
  const wider = { ...field, max: 10 };
  expect(preservesControlRange(field, wider)).toBe(true);
  expect(verify(before, reply(wider))).toBe('unchanged');
  expect(verify(before, reply({ ...field, max: 13 }))).toBe('preserved');
  expect(verify(before, reply({ ...field, max: 10, step: 2 }))).toBe('grid');
});

test('decimal expansion starts exactly at the next step', () => {
  const field = { ...rows, min: 0, max: 0.3, step: 0.1, value: 0.2 };
  const before = { controls: [field], outputs: [] };
  expect(verify(before, reply({ ...field, max: 0.399 }))).toBe('unchanged');
  expect(verify(before, reply({ ...field, max: 0.4 }))).toBe('preserved');
});

test('a step larger than the old span leaves only the endpoints to preserve', () => {
  const field = { ...rows, min: 0, max: 4, step: 5, value: 0 };
  const before = { controls: [field], outputs: [] };
  const wider = { ...field, max: 6, step: 2 };
  expect(verify(before, reply(field))).toBe('unchanged');
  expect(verify(before, reply(wider))).toBe('preserved');
  expect(preservesControlRange(field, wider)).toBe(true);
  expect(verify(before, reply({ ...wider, step: 3 }))).toBe('grid');
});

test('decimal steps work across zero without rounding a misaligned grid into place', () => {
  const field = { ...rows, min: -0.3, max: 0.5, step: 0.2, value: -0.1 };
  const before = { controls: [field], outputs: [] };
  expect(verify(before, reply({ ...field, min: -0.4, step: 0.1 }))).toBe(
    'preserved'
  );
  const atEnd = { ...field, value: field.max };
  expect(
    verify(
      { controls: [atEnd], outputs: [] },
      reply({ ...atEnd, min: -0.401, step: 0.1 })
    )
  ).toBe('grid');
  expect(verify(before, reply({ ...field, step: -0.1 }))).toBe('control');
});

test('rejects missing, renamed, extra and ambiguous controls', () => {
  const valid = reply({ step: 1 });
  for (const content of [
    'Try moving the slider.',
    reply({ step: 1, label: 'Columns' }),
    valid.replace(
      '<metric',
      '<input type="range" label="Columns" value={n} onChange={setN} /><metric'
    ),
    valid + '\n' + valid,
  ])
    expect(verify(previous, content)).toBe('control');
});

test('a large range can expand in whole steps without enumerating every setting', () => {
  const max = 2_000_000_000;
  expect(verify(previous, reply({ max }))).toBe('preserved');
  expect(verify(previous, reply({ max, step: 0.5 }))).toBe('grid');
});

test('rejects controls whose bounds shrink only after a move or that disable at the old endpoint', () => {
  const valid = reply({ step: 1 });
  expect(
    verify(previous, valid.replace('max={20}', 'max={n === 8 ? 12 : 20}'))
  ).toBe('control');
  expect(
    verify(previous, valid.replace('max={20}', 'max={20} disabled={n === 20}'))
  ).toBe('control');
});

test('does not infer which prior control the writer intended to extend', () => {
  const other = { kind: 'toggle' as const, label: 'Double', value: false };
  expect(
    verify({ ...previous, otherInteractions: true }, reply({ step: 1 }))
  ).toBe('unsupported');
  for (const controls of [
    [],
    [other],
    [rows, other],
    [{ ...rows, step: -2 }],
  ]) {
    expect(verify({ controls, outputs: [] }, reply({ step: 1 }))).toBe(
      'unsupported'
    );
  }
});
