import { expect, test } from 'vitest';
import {
  createControlEvidence,
  revisionOf,
  type ControlEvidence,
} from '../eval/control-evidence.mjs';
import { createControlReplacementVerifier } from '../eval/control-replacement.mjs';

const verify = await createControlReplacementVerifier();
const rows = {
  kind: 'number' as const,
  label: 'Rows',
  min: 2,
  max: 11,
  step: 2,
  value: 6,
};
const previous: ControlEvidence = {
  controls: [rows],
  outputs: [{ label: 'Area', value: '18' }],
};
const perimeter = { label: 'Perimeter', value: (n: number) => 2 * (n + 3) };

function reply(formula = '2*n + 6', changes: Partial<typeof rows> = {}) {
  const { label, min, max, step, value } = { ...rows, ...changes };
  return `~~~answer-ui-v1
function Answer() {
  const [n, setN] = useState(${value})
  return <stack>
    <input type="range" label="${label}" min={${min}} max={${max}} step={${step}} value={n} onChange={setN} />
    <metric label="Perimeter" value={${formula}} />
  </stack>
}
~~~`;
}

test('an updated metric must follow the requested relationship across the domain', () => {
  expect(verify(previous, reply(), perimeter)).toBe('replaced');
  // All of these agree with the new formula at the current selection.
  for (const formula of [
    '18',
    '3*n',
    'n === 8 ? 3*n : 2*n + 6',
    'n === 11 ? 3*n : 2*n + 6',
  ]) {
    expect(verify(previous, reply(formula), perimeter)).toBe('value');
  }
});

test('checks the exact displayed suffix at every setting, including outside the provider vocabulary', () => {
  const expected = {
    label: 'Perimeter',
    value: (n: number) => perimeter.value(n) + ' fence panels',
  };
  const answer = reply('(2*n + 6) + " fence panels"');
  expect(verify(previous, answer, expected)).toBe('replaced');
  expect(verify(previous, answer, perimeter)).toBe('value');
  const stale = reply(
    '(2*n + 6) + (n === 8 ? " fence posts" : " fence panels")'
  );
  expect(verify(previous, stale, expected)).toBe('value');
  const duplicate = '<metric label="Perimeter" value="18 fence panels" />';
  expect(
    verify(
      previous,
      answer.replace('</stack>', duplicate + '</stack>'),
      expected
    )
  ).toBe('output');
  const privateField = '<equation original="3x=12" />';
  expect(
    verify(
      previous,
      answer.replace('</stack>', privateField + '</stack>'),
      expected
    )
  ).toBe('control');
});

test('uses the visible meter text instead of its backing number', () => {
  const meter = reply().replace(
    '<metric label="Perimeter"',
    '<meter label="Perimeter" max={50} display={n + " full rows"}'
  );
  expect(verify(previous, meter, perimeter)).toBe('value');
  expect(
    verify(previous, meter, {
      label: 'Perimeter',
      value: (n) => n + ' full rows',
    })
  ).toBe('replaced');
});

test('checks formatted meter values without changing provider measurements', async () => {
  const content = reply('n * 1000').replace(
    '<metric label="Perimeter"',
    '<meter label="Perimeter" max={15000}'
  );
  expect(
    verify(previous, content, { label: 'Perimeter', value: (n) => n * 1000 })
  ).toBe('value');
  expect(
    verify(previous, content, { label: 'Perimeter', value: (n) => n + ',000' })
  ).toBe('replaced');
  const evidence = await createControlEvidence();
  expect(
    evidence(
      { id: 'meter', content },
      {
        message: 'meter',
        revision: revisionOf(content),
        block: 0,
        controls: [],
      }
    )?.outputs
  ).toEqual([{ label: 'Perimeter', value: '6000' }]);
});

test('a stacked meter alongside the requested measurement is ambiguous', () => {
  const extra = '<meter label="Perimeter" parts={[["A", 1], ["B", 2]]} />';
  const content = reply().replace('</stack>', extra + '</stack>');
  expect(verify(previous, content, perimeter)).toBe('output');
});

test('the requested relationship can change even if the metric keeps its name', () => {
  const target = { label: 'Area', value: (n: number) => n * n };
  const square = reply('n*n').replace('Perimeter', 'Area');
  expect(verify(previous, square, target)).toBe('replaced');
  expect(verify(previous, square, perimeter)).toBe('output');
  const extra = '<metric label="Area" value={3*n} />';
  expect(
    verify(previous, reply().replace('</stack>', extra + '</stack>'), perimeter)
  ).toBe('output');
});

test('the input, selection, bounds and step must stay intact', () => {
  const check = (change: Partial<typeof rows>) =>
    verify(previous, reply(undefined, change), perimeter);
  expect(check({ label: 'Columns' })).toBe('control');
  expect(check({ value: 2 })).toBe('selection');
  expect(check({ min: 4 })).toBe('grid');
  expect(check({ max: 12 })).toBe('grid');
  expect(check({ step: 1 })).toBe('grid');
});

test('checks decimal stops without accumulating rounding error', () => {
  const field = { ...rows, min: -0.3, max: 0.5, step: 0.2, value: 0.1 };
  const target = { label: 'Perimeter', value: (n: number) => n.toFixed(1) };
  expect(
    verify(
      { ...previous, controls: [field] },
      reply('n.toFixed(1)', field),
      target
    )
  ).toBe('replaced');
});

test('rejects ambiguous replies and declines domains it cannot verify exhaustively', () => {
  expect(verify(previous, reply() + '\n' + reply(), perimeter)).toBe('control');
  expect(
    verify({ ...previous, otherInteractions: true }, reply(), perimeter)
  ).toBe('unsupported');
  for (const field of [{ step: 0 }, { max: 2_000_000 }, { value: 7 }]) {
    expect(
      verify(
        { ...previous, controls: [{ ...rows, ...field }] },
        reply(),
        perimeter
      )
    ).toBe('unsupported');
  }
});
