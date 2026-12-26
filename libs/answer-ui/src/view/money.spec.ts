import { expect, test } from 'vitest';
import { moneyIn } from './money';

const plain = (size: number) => new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 }).format(size);
const said = (value: number, unit: string, exact?: boolean) => {
  const money = moneyIn(unit, plain);
  return money && money.write(value, exact) + money.after;
};

test.each([
  [26557.2, '$26,557'],
  [29212.92, '$29,213'],
  [999.5, '$999.50'],
  [999.999, '$1,000'],
  [9.5, '$9.50'],
  [9, '$9'],
  [200 / 3, '$66.67'],
  [0.1 + 0.2, '$0.30'],
  [0, '$0'],
  [-9.5, '-$9.50'],
  [-26557.2, '-$26,557'],
  // Two decimals would make another price of these.
  [0.0025, '$0.0025'],
  [0.125, '$0.125'],
  [-0.004, '-$0.004'],
  [0.333, '$0.33'],
  [2.5e18, '$2.5 × 10¹⁸'],
])('%d is %s', (value, text) => expect(said(value, '$')).toBe(text));

test.each([
  [26557.2, '$26,557.20'],
  [26557, '$26,557'],
  [12.125, '$12.125'],
  [0.5, '$0.50'],
  [4000 / 3, '$1,333.33'],
  [-1200.5, '-$1,200.50'],
])('%d the reader set is %s', (value, text) => expect(said(value, '$', true)).toBe(text));

test.each([
  ['€', '€1,200'],
  ['£', '£1,200'],
  ['¥', '¥1,200'],
  ['US$', 'US$1,200'],
  ['CN¥', 'CN¥1,200'],
  ['MX$', 'MX$1,200'],
  [' $ ', '$1,200'],
  ['$/h', '$1,200/h'],
  ['$ / h', '$1,200/h'],
  ['$, thousands', '$1,200, thousands'],
  ['$ per month', '$1,200 per month'],
  ['$ USD', '$1,200 USD'],
  ['$M', '$1,200M'],
  ['£m', '£1,200m'],
  ['M€', '€1,200M'],
  ['k$/year', '$1,200k/year'],
  ['$ million per year', '$1,200 million per year'],
  ['$ more', '$1,200 more'],
])('the unit %s stands around the number as %s', (unit, text) => expect(said(1200, unit)).toBe(text));

test('millions have no cents', () => expect([said(1.2, '$M'), said(-3.456, 'M€')]).toEqual(['$1.2M', '-€3.456M']));

test('an amount as large as the caller says is written its way, unless the reader set it', () => {
  const money = moneyIn('$/yr', (size) => size / 1e6 + 'M', 1e6);
  expect([999_999, 2_500_000, -2_500_000].map((value) => money?.write(value))).toEqual(['$999,999', '$2.5M', '-$2.5M']);
  expect(money?.write(2_500_000, true)).toBe('$2,500,000');
});

test.each([undefined, '', 'kt', '%', '¢', '$000', 'USD', 'kr', 'per $'])('%s is no such unit', (unit) =>
  expect(moneyIn(unit, plain)).toBeUndefined()
);
