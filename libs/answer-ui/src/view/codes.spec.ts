import { expect, test } from 'vitest';
import {
  chartBound,
  chartValue,
  handleBase,
  stepCount,
  stepOf,
  stepPlace,
  viewChart,
  viewHandle,
  viewMark,
  viewPosition,
} from './codes';

// A mark that a person slides along an axis travels as the number of its
// step. An amount in thousandths could not say 0.00034, nor a step of 200 in
// 40,000 without a place between two steps.
const axes: [min: number, max: number, step: number][] = [
  [0, 40000, 200],
  [0, 0.002, 0.00002],
  // As the guest of a timeline works a step out, with what a division leaves.
  [0, 0.002, 0.000019999999999999998],
  [18, 32, 0.1],
  [-50, 50, 1],
  [720, 1380, 5],
  [0, 1e8, 1000],
  [-0.5, 0.5, 0.001],
];

test('every step of an axis has one place, and every such place its step', () => {
  for (const [min, max, step] of axes) {
    const count = stepCount(min, max, step);
    expect(count).toBe(Math.round((max - min) / step));
    expect(stepPlace(min, max, step, 0)).toBe(min);
    expect(stepPlace(min, max, step, count)).toBe(max);
    const seen = new Set<number>();
    for (const n of [0, 1, 2, 3, Math.floor(count / 3), Math.floor(count / 2), count - 2, count - 1, count]) {
      const at = stepPlace(min, max, step, n);
      seen.add(at);
      expect(at).toBeGreaterThanOrEqual(min);
      expect(at).toBeLessThanOrEqual(max);
      expect(stepOf(min, max, step, at)).toBe(n);
      // Through the code, on any item of a view.
      const code = viewMark(127, n);
      expect([viewPosition(code), ...chartValue(code)]).toEqual([127, 0, n]);
    }
    // No two steps share a place.
    expect(seen.size).toBe(new Set([0, 1, 2, 3, Math.floor(count / 3), Math.floor(count / 2), count - 2, count - 1, count]).size);
  }
});

test('a place reads as the amounts an answer writes, not as what the sum leaves', () => {
  expect([1, 2, 3, 7].map((n) => stepPlace(18, 32, 0.1, n))).toEqual([18.1, 18.2, 18.3, 18.7]);
  expect([1, 17, 50].map((n) => stepPlace(0, 0.002, 0.00002, n))).toEqual([0.00002, 0.00034, 0.001]);
  expect([1, 137, 199].map((n) => stepPlace(0, 40000, 200, n))).toEqual([200, 27400, 39800]);
});

test('the end of an axis is its last step, however far from the one before', () => {
  // Three steps of 3, and then one of 1.
  expect(stepCount(0, 10, 3)).toBe(4);
  expect([0, 1, 2, 3, 4].map((n) => stepPlace(0, 10, 3, n))).toEqual([0, 3, 6, 9, 10]);
  expect([0, 3, 6, 9, 10].map((at) => stepOf(0, 10, 3, at))).toEqual([0, 1, 2, 3, 4]);
  // A place between two steps is the nearer one, and one outside is an end.
  expect([1.4, 1.6, 9.4, 9.9, -5, 99].map((at) => stepOf(0, 10, 3, at))).toEqual([0, 1, 3, 3, 0, 4]);
  // A step that is not a whole number, or not above zero, is the start.
  expect([-1, 0.4, NaN].map((n) => stepPlace(0, 10, 3, n))).toEqual([0, 0, 0]);
  expect([99, 4.4].map((n) => stepPlace(0, 10, 3, n))).toEqual([10, 10]);
  // An axis without length, or a step that is none, has one place.
  expect([stepCount(5, 5, 1), stepCount(0, 10, 0), stepCount(0, 10, NaN), stepCount(10, 0, 1)]).toEqual([0, 0, 0, 0]);
});

test('the handle of a plot travels as two steps in one value', () => {
  for (const [nx, ny] of [[0, 0], [1, 0], [0, 1], [125, 100], [9999, 9999], [9999, 0], [0, 9999]]) {
    const code = viewHandle(3, nx, ny);
    const [at, value] = chartValue(code);
    expect([viewPosition(code), at, value % handleBase, Math.floor(value / handleBase)]).toEqual([3, 1, nx, ny]);
  }
  // The largest is what a chart code carries, and no more.
  expect(chartValue(viewHandle(0, 9999, 9999))[1]).toBeLessThanOrEqual(chartBound);
  for (const [nx, ny] of [[-1, 0], [0, -1], [10000, 0], [0, 10000], [0.5, 0], [NaN, 0]])
    expect(() => viewHandle(0, nx, ny)).toThrow('Invalid handle step');
  // It is a chart code at the second place, so the mark of the same plot is another.
  expect(viewHandle(3, 7, 0)).toBe(viewChart(3, 1, 7));
  expect(viewHandle(3, 7, 0)).not.toBe(viewMark(3, 7));
});
