import { expect, test } from 'vitest';
import * as z from 'zod';
import { checkDistribution, distributionAttributes, distributionFields, distributionGuest } from './distribution';
import { guest } from './try-guest';

const shape = guest(distributionGuest);
const item = z.strictObject(distributionFields);
const books = { label: 'Books read', values: [0, 3, 4, 5, 5, 6, 9, 10, 12, 14] };

test('the frame carries the observations, preserving duplicates and leaving counts to the host', () => {
  const { rest, handler } = shape({ ...books, width: 5, start: 0 });
  expect(handler).toBeUndefined();
  expect(rest).toEqual({
    label: books.label, kind: 'histogram', samples: books.values, binWidth: 5, binStart: 0,
  });
  expect(checkDistribution(item.parse(rest))).toBeUndefined();
  expect(shape({ ...books, kind: 'box' }).rest).toEqual({
    label: books.label, kind: 'box', samples: books.values,
  });
  expect(shape({ ...books, values: [] }).handler).toBeNull();
});

test('alternate spellings and decimal inputs leave only canonical fields', () => {
  const props = Object.fromEntries(distributionAttributes.map((key) => [key, undefined]));
  const { rest } = shape({ ...props, title: ' Readings ', samples: ['-1.2', 0.1 + 0.2], binWidth: '0.1', binStart: '-1.2' });
  expect(rest).toEqual({ label: 'Readings', samples: [-1.2, 0.3], kind: 'histogram', binStart: -1.2, binWidth: 0.1 });
  expect(checkDistribution(item.parse(rest))).toBeUndefined();
});

test('invalid observations are refused instead of changing the sample size or counting them as zeros', () => {
  for (const bad of [true, false, null, undefined, '', ' ', 'missing', NaN, Infinity, -Infinity, 1e-7, 1e9, {}])
    expect(() => shape({ ...books, values: [1, bad, 2] })).toThrow(/distribution/);
  expect(() => shape({ ...books, label: ' ' })).toThrow(/label/);
  expect(() => shape({ ...books, kind: 'bars' })).toThrow(/kind/);
  expect(() => shape({ ...books, values: Array(129).fill(1) })).toThrow(/128/);
  expect(shape({ ...books, values: Array(128).fill(1) }).rest.samples).toHaveLength(128);
});

test('guest and host enforce the same histogram bounds and reject box plot bins', () => {
  const valid = { label: 'Test', kind: 'histogram', samples: [0, 2.3], binStart: 0, binWidth: 0.1 };
  expect(checkDistribution(item.parse(valid))).toBeUndefined();
  for (const bad of [
    { ...valid, samples: [0, 2.4] },
    { ...valid, binStart: 0.1 },
    { ...valid, kind: 'box' },
    { ...valid, kind: 'box', binWidth: undefined },
    { ...valid, kind: 'box', binStart: undefined },
  ]) {
    expect(() => shape(bad)).toThrow(/distribution/);
    expect(checkDistribution(item.parse(bad))).toMatch(/distribution/);
  }
  for (const binWidth of [0, -1, 1e-7, Infinity]) {
    expect(() => shape({ ...valid, binWidth })).toThrow(/distribution/);
    expect(item.safeParse({ ...valid, binWidth }).success).toBe(false);
  }
});

test('an untrusted frame cannot supply precomputed statistics or invalid samples', () => {
  const valid = { label: 'Readings', kind: 'box', samples: [-1e8, 0, 1e8] };
  expect(checkDistribution(item.parse(valid))).toBeUndefined();
  for (const patch of [
    { label: '' }, { kind: 'other' }, { samples: [] }, { samples: [1, null] },
    { samples: [0.1234567] }, { samples: [1e9] }, { samples: Array(129).fill(1) },
    { median: 1 }, { counts: [1, 2] }, { samples: ['1'] },
  ]) expect(item.safeParse({ ...valid, ...patch }).success).toBe(false);
});
