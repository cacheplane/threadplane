import { expect, test } from 'vitest';
import { createControlCapture } from '../eval/control-capture.mjs';
import {
  createControlContinuityCheck,
  createControlReplay,
} from './control-replay';

const capture = await createControlCapture();
const replay = await createControlReplay();
const check = await createControlContinuityCheck();
const source = {
  id: 'sheet',
  content: `~~~answer-ui-v1
function Answer() {
  const [rows, setRows] = useState(2)
  const [stock, setStock] = useState("Linen")
  const [proof, setProof] = useState(true)
  return <stack>
    <input type="range" label="Rows" min={2} max={10} step={2} value={rows} onChange={setRows}/>
    <select label="Stock" options={["Linen","Gloss"]} value={stock} onChange={setStock}/>
    <input type="checkbox" label="Proof" checked={proof} onChange={setProof}/>
    <metric label="Prints" value={rows * (stock === "Gloss" ? 2 : 1) + (proof ? 1 : 0)}/>
  </stack>
}
~~~`,
};
const edits = [
  { label: 'Proof', value: false },
  { label: 'Rows', value: 6 },
  { label: 'Stock', value: 'Gloss' },
];
function readingsAfter(changes: typeof edits) {
  const { controls, ...claim } = capture(source, changes).settings[0];
  const result = replay(source, {
    ...claim,
    controls: controls.map(({ label, value }) => ({ label, value })),
  });
  if (!result) throw Error('Expected verified control readings');
  return result;
}
const readings = readingsAfter(edits);
const reply = source.content
  .replace('useState(2)', 'useState(6)')
  .replace('useState("Linen")', 'useState("Gloss")')
  .replace('useState(true)', 'useState(false)')
  .replace('["Linen","Gloss"]', '["Gloss","Matte","Linen"]')
  .replace('max={10} step={2}', 'max={12} step={1}');
const extra = reply
  .replace('return <stack>', 'const [n,setN] = useState(0)\n  return <stack>')
  .replace(
    '<metric',
    '<input type="range" label="Extra" min={0} max={4} value={n} onChange={setN}/>\n    <metric'
  )
  .replace('value={rows *', 'value={n + rows *');

test('checks real edits by label and independently exercises the new answer', () => {
  const result = check(readings, extra, {
    added: [{ label: 'Extra', allowed: [0, 1] }],
    probes: [
      { label: 'Rows', value: 11, output: 'Prints', expected: 22 },
      { label: 'Stock', value: 'Matte', output: 'Prints', expected: '6' },
      { label: 'Proof', value: true, output: 'Prints', expected: 13 },
      { label: 'Extra', value: 2, output: 'Prints', expected: 14 },
    ],
  });
  expect(result).toEqual({
    preserved: true,
    defaults: true,
    ranges: true,
    updates: true,
    pass: true,
  });
  expect(readings.outputs).toEqual([{ label: 'Prints', value: '12' }]);
});

test('only explicit settings override a current reading, including untouched siblings', () => {
  const partial = readingsAfter([edits[1]]);
  const set = [{ label: 'Stock', value: 'Gloss' }];
  expect(check(partial, reply, { set })).toMatchObject({
    preserved: false,
    pass: false,
  });
  expect(check(partial, reply, { set: [...set, edits[0]] })?.pass).toBe(true);
  expect(
    check(readings, reply.replace('useState(6)', 'useState(11)'), {
      set: [{ label: 'Rows', value: 11 }],
    })?.pass
  ).toBe(true);
});

test('the caller names retained controls when replacing a form', () => {
  const reduced = reply
    .replace(/.*setProof.*/g, '')
    .replace(' + (proof ? 1 : 0)', '');
  expect(check(readings, reduced)?.pass).toBe(false);
  expect(check(readings, reduced, { retain: ['Rows', 'Stock'] })?.pass).toBe(
    true
  );
});

test.each([
  ['max={12}', 'max={9}'],
  ['min={2}', 'min={3}'],
  ['step={1}', 'step={4}'],
  ['"Matte","Linen"', '"Matte"'],
])('a valid seed cannot hide a lost range, step or option (%#)', (from, to) => {
  expect(check(readings, reply.replace(from, to))).toMatchObject({
    preserved: true,
    ranges: false,
    pass: false,
  });
});

test('a nonuniform last step can extend a numeric control without losing prior settings', () => {
  const extended = reply.replace('max={12} step={1}', 'max={13} step={2}');
  const probes = [2, 4, 8, 10, 13].map((value) => ({
    label: 'Rows',
    value,
    output: 'Prints',
    expected: value * 2,
  }));
  expect(check(readings, extended, { probes })).toMatchObject({
    pass: true,
    ranges: true,
    updates: true,
  });
});

test('new defaults and previous readings fail independently', () => {
  const added = [{ label: 'Extra', value: 1 }];
  expect(check(readings, extra, { added })).toMatchObject({
    defaults: false,
    preserved: true,
    pass: false,
  });
  expect(
    check(readings, extra.replace('useState(6)', 'useState(2)'), {
      added: [{ label: 'Extra', value: 0 }],
    })
  ).toMatchObject({ defaults: true, preserved: false, pass: false });
  expect(check(readings, extra)?.pass).toBe(false);
});

test('movement alone cannot satisfy an output probe', () => {
  const probes = [{ label: 'Rows', value: 8, output: 'Prints' }];
  for (const text of [
    reply.replace('value={rows *', 'value={6 *'),
    reply.replace('label="Prints"', 'label="Boxes"'),
  ]) {
    expect(check(readings, text, { probes })).toMatchObject({
      updates: false,
      pass: false,
    });
  }
  for (const change of [
    { value: 6 },
    { value: 13 },
    { expected: '16 units' },
  ]) {
    expect(
      check(readings, reply, { probes: [{ ...probes[0], ...change }] })?.pass
    ).toBe(false);
  }
});

test('declines indirect or ambiguous evidence and never replays a reset as a correction', () => {
  expect(
    check({ ...readings, otherInteractions: true }, reply)
  ).toBeUndefined();
  expect(
    check(readings, reply.replace('max={12}', 'max={rows + 10}'))
  ).toBeUndefined();
  expect(check(readings, reply + '\n' + reply)).toBeUndefined();
  expect(check(readings, 'Use the previous controls.')).toBeUndefined();
  expect(check(readings, source.content)?.preserved).toBe(false);
});

test('invalid declarations cannot silently bypass preservation', () => {
  for (const options of [
    { retain: ['Missing'] },
    { retain: ['Proof', 'Proof'] },
    { set: [edits[0], edits[0]] },
    { set: [{ label: 'Missing', value: true }] },
    { added: [edits[0]] },
    { retain: ['Rows'], added: [edits[0]] },
    { probes: Array(17).fill({ label: 'Rows', value: 8, output: 'Prints' }) },
  ]) {
    expect(() => check(readings, reply, options)).toThrow(/expectations/);
  }
});
