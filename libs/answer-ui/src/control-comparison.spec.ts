import { expect, test } from 'vitest';
import {
  matchesControlComparison,
  scoreControlGuidance,
} from '../eval/control-comparison.mjs';

const expected = {
  headers: ['', 'Rows', 'Size', 'Proof', 'Prints'],
  before: ['Before', 3, 'Small', 'On', 25],
  after: ['After', 4, 'Large', 'Off', 16],
};
const table = `| | Rows | Size | Proof | Prints |
| --- | ---: | --- | --- | ---: |
| Before | 3 | Small | On | 25 |
| After | 4 | Large | Off | 16 |`;

test('a complete comparison can give settings and results without an imperative verb', () => {
  expect(matchesControlComparison(table, expected)).toBe(true);
  expect(
    matchesControlComparison(table.replaceAll('\n', '\r\n'), expected)
  ).toBe(true);
});

test.each([
  table.replace('Rows | Size', 'Size | Rows'),
  table.replace('16', '25'),
  table.replace('Off', 'On'),
  table.replace('Before', 'After'),
  table.replace('Small', '[Small](#redirect)'),
  table.replace('16 |', '16 | 999 |'),
  table.replace('3 | Small', 'Small'),
  table + '\n| After | 7 | Large | Off | 28 |',
  table + '\n\nSet Rows to 9 instead.',
  'Before 3 Small On 25. After 4 Large Off 16.',
])(
  'rejects missing, reordered or misleading comparison content (%#)',
  (text) => {
    expect(matchesControlComparison(text, expected)).toBe(false);
  }
);

const comparison = { kind: 'comparison', ...expected } as const;
const destinations = {
  kind: 'destinations',
  controls: [
    { label: 'Rows', value: 4 },
    { label: 'Size', value: 'Large' },
    { label: 'Proof', value: 'Off' },
  ],
  result: { label: 'Prints', value: 16 },
} as const;
const readings = [
  'Rows: **4**',
  'Size: **Large**',
  'Proof: **Off**',
  'Prints: **16**',
];
const list = readings.join('  \n');

test('a reuse fixture can accept an exact comparison or final settings without verbs', () => {
  expect(scoreControlGuidance(table, comparison, () => false)).toBe(true);
  expect(scoreControlGuidance(list, destinations, () => false)).toBe(true);
  expect(
    scoreControlGuidance(
      list.replaceAll('\n', '\r\n'),
      destinations,
      () => false
    )
  ).toBe(true);
  const bullets = readings.map((s) => '- ' + s.replaceAll('**', '')).join('\n');
  expect(scoreControlGuidance(bullets, destinations, () => false)).toBe(true);
});

test('the fixture determines what must be shown, even if a keyword check would pass', () => {
  expect(scoreControlGuidance(table, destinations, () => true)).toBe(false);
  expect(scoreControlGuidance(list, comparison, () => true)).toBe(false);
  expect(scoreControlGuidance(list, { kind: 'instructions' }, () => true)).toBe(
    false
  );
  expect(
    scoreControlGuidance(table + '\n\nSet Rows to 4.', comparison, () => true)
  ).toBe(false);
  expect(
    scoreControlGuidance(
      table.replace('Small', 'Large'),
      comparison,
      () => true
    )
  ).toBe(false);
});

test('a single labeled control needs the exact destination, not the current value or a different control', () => {
  const target = {
    kind: 'destinations',
    controls: [{ label: 'Paper type', value: 'Glossy photo' }],
    result: { label: 'Prints', value: 16 },
  } as const;
  const one = 'Paper type: **Glossy photo**  \nPrints: **16**';
  expect(scoreControlGuidance(one, target, () => false)).toBe(true);
  expect(
    scoreControlGuidance(
      one.replace('Glossy photo', 'Plain paper'),
      target,
      () => true
    )
  ).toBe(false);
  expect(
    scoreControlGuidance(one.replace('Paper type', 'Other'), target, () => true)
  ).toBe(false);
  expect(scoreControlGuidance(one, { kind: 'instructions' }, () => true)).toBe(
    false
  );
});

test('prose still uses the existing guidance check', () => {
  const valid = 'Set Rows to 4, choose Large and turn Proof off for 16 prints.';
  const check = (text: string) => text === valid;
  expect(scoreControlGuidance(valid, destinations, check)).toBe(true);
  expect(scoreControlGuidance('4 Large Off 16', destinations, check)).toBe(
    false
  );
});

test.each([
  list.replace('**4**', '**3**'),
  list.replace('**16**', '**25**'),
  list.replace('Prints', 'Rows'),
  list.replace('Large', 'Small'),
  list.replace('Off', 'On'),
  list.replace('**16**', '**16 kg**'),
  list.replace('**4**', '[4](#redirect)'),
  list.replace('**4**', '~~4~~'),
  list.replace('**4**', '**4** or 3'),
  list.replace('Rows', 'Ro\u200bws'),
  [...readings, readings[0]].join('  \n'),
  [readings[1], readings[0], ...readings.slice(2)].join('  \n'),
  readings.slice(1).join('  \n'),
  readings.slice(0, -1).join('  \n'),
  readings.join('\n'),
  list + '\n\nSet Rows to 3.',
  list + '\n\n[link]: #ignore',
  '~~~\n' + list + '\n~~~',
  readings.map((s) => '- [x] ' + s).join('\n'),
  readings.map((s) => '- ' + s).join('\n') + '\n  - select Small',
])(
  'a malformed destination list cannot pass through a permissive prose check (%#)',
  (text) => {
    expect(scoreControlGuidance(text, destinations, () => true)).toBe(false);
  }
);
