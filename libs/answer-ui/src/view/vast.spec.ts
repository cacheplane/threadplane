import { expect, test } from 'vitest';
import { vast } from './vast';

test.each([
  [9007199254740991, '9.007 × 10¹⁵'],
  [1e15, '10¹⁵'],
  [-1e21, '-10²¹'],
  [6.02214e23, '6.022 × 10²³'],
  [2.5e-17, '2.5 × 10⁻¹⁷'],
  [9.9999e99, '10¹⁰⁰'],
])('%d is written as %s', (value, said) => expect(vast(value)).toBe(said));

test.each([0, 1, -40, 999_999_999_999_999, 1e-6, 0.25, NaN, Infinity])('%d is written as it is elsewhere', (value) =>
  expect(vast(value)).toBeUndefined()
);
