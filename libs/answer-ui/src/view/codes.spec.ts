import { expect, test } from 'vitest';
import {
  bound,
  carried,
  chartBound,
  chartValue,
  fine,
  grain,
  handleBase,
  slots,
  stepCount,
  stepOf,
  stepPlace,
  stepStart,
  turnOf,
  turnSteps,
  viewChange,
  viewChart,
  viewHandle,
  viewMark,
  viewPosition,
  viewValue,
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

test('steps that count from a place inside the axis: the ends are steps too', () => {
  // A runway of 5,850 with its threshold 430 along, in steps of 50 from the threshold.
  const [min, max, step, origin] = [0, 5850, 50, 430];
  // The first whole step is 30 along, 20 before it is where the count would begin.
  expect(stepStart(min, step, origin)).toBe(-20);
  expect(stepCount(min, max, step, origin)).toBe(118);
  expect([0, 1, 2, 9, 10, 117, 118].map((n) => stepPlace(min, max, step, n, origin))).toEqual([0, 30, 80, 430, 480, 5830, 5850]);
  expect([0, 30, 80, 430, 480, 5830, 5850].map((at) => stepOf(min, max, step, at, origin))).toEqual([0, 1, 2, 9, 10, 117, 118]);
  // Every step has one place and every such place its step, from end to end.
  for (let n = 0; n <= 118; n++) expect(stepOf(min, max, step, stepPlace(min, max, step, n, origin), origin)).toBe(n);
  // A place between two whole steps is the nearer, and one outside is an end.
  expect([40, 54, 56, 5820, -5, 9999].map((at) => stepOf(min, max, step, at, origin))).toEqual([1, 1, 2, 117, 0, 118]);
  // An origin that is a whole number of steps along changes nothing, and neither does one at the start.
  for (const at of [0, 400, 5850]) {
    expect(stepStart(min, step, at)).toBe(0);
    expect(stepCount(min, max, step, at)).toBe(stepCount(min, max, step));
    expect([1, 58, 117].map((n) => stepPlace(min, max, step, n, at))).toEqual([50, 2900, 5850]);
  }
  // Without one it is the start, as on any axis.
  expect(stepStart(18, 0.1)).toBe(18);
  // A step that is no whole number of anything keeps what an answer would write.
  expect([1, 2, 3].map((n) => stepPlace(0, 100, 100 / 3, n, 0))).toEqual([33.3333333333, 66.6666666667, 100]);
  expect(stepPlace(0, 0.002, 0.00002, 18, 0.00001)).toBe(0.00035);
});

test('a bearing travels as the number of its step from north, and a full turn is north', () => {
  expect([1, 5, 10, 30, 0.1, 180].map(turnSteps)).toEqual([360, 72, 36, 12, 3600, 2]);
  // Steps that do not divide a turn stop before north: 0, 7, to 357.
  expect(turnSteps(7)).toBe(52);
  expect([0, NaN, -1].map(turnSteps)).toEqual([0, 0, 0]);
  expect([0, 185, 355, 359.9, 360, 720, -5, -360].map((degrees) => turnOf(5, degrees))).toEqual([0, 37, 71, 0, 0, 0, 71, 0]);
  expect([186, 188].map((degrees) => turnOf(5, degrees))).toEqual([37, 38]);
  expect(turnOf(0.1, 184.7)).toBe(1847);
  expect(turnOf(7, 357)).toBe(51);
  expect(turnOf(7, 359)).toBe(51);
  expect(turnOf(0, 90)).toBe(0);
  // Every step of a turn comes back as itself, through the code of a mark.
  for (const step of [1, 2.5, 5, 7, 0.1])
    for (const n of [0, 1, Math.floor(turnSteps(step) / 2), turnSteps(step) - 1]) {
      expect(turnOf(step, Number((n * step).toFixed(3)))).toBe(n);
      expect(chartValue(viewMark(9, n))).toEqual([0, n]);
    }
});

test('the head of an arrow and the aircraft of a map travel as the handle of a plot does', () => {
  // The step round and the step out: 310 degrees in steps of 10, and 18 steps long.
  const arrow = viewHandle(4, turnOf(10, 310), 18);
  expect(chartValue(arrow)).toEqual([1, 31 + handleBase * 18]);
  // A bearing in whole degrees and a range in steps: no more than 359 round, and 9999 out.
  const aircraft = viewHandle(4, 359, 9999);
  const [at, value] = chartValue(aircraft);
  expect([at, value % handleBase, Math.floor(value / handleBase)]).toEqual([1, 359, 9999]);
  expect(value).toBeLessThanOrEqual(chartBound);
});

test('the limits of an input: every value to the thousandth up to one, and whole up to the other', () => {
  expect([fine, bound]).toEqual([1e9, 3e13]);
  for (const value of [0, 0.001, -0.001, 6.25, 1e9 - 0.001, 1e9, 1e9 + 1, 1.8e9, 1.8e12, 2 ** 40, 3e13 - 1, 3e13])
    for (const signed of [value, -value])
      for (const index of [0, 1, slots - 1]) {
        const code = viewChange(index, signed);
        // One integer that no sum on the way rounds.
        expect(Number.isSafeInteger(code)).toBe(true);
        expect(viewPosition(code)).toBe(index);
        expect(viewValue(code)).toBeCloseTo(signed, 9);
      }
  // The largest code of all still has a neighbor on both sides.
  expect(-viewChange(slots - 1, bound)).toBeLessThan(Number.MAX_SAFE_INTEGER);
  // One more thousandth, or one more item slot of them, would not fit.
  expect(2 * bound * grain * slots).toBeGreaterThan(Number.MAX_SAFE_INTEGER);
  for (const value of [bound + 1, -bound - 1, Infinity, NaN]) expect(() => viewChange(0, value)).toThrow('Invalid view change');
  // Codes that were there before are the same.
  expect(viewChange(2, 6.25)).toBe(-(1 + 2 + 128 * (6250 + 1e12)));
  expect(viewChange(0, true)).toBe(viewChange(0, 1));
});

test('what cannot travel is the nearest that can, and no two codes are one', () => {
  expect([0.0004, 2 / 3, 1e9 + 0.4, 1e9 + 0.6, -1e9 - 0.6, 2e12 + 0.25].map(carried)).toEqual([0, 0.667, 1e9, 1e9 + 1, -1e9 - 1, 2e12]);
  expect(viewValue(viewChange(5, 1e9 + 0.0004))).toBe(1e9);
  const near = [-3e13, -1e9 - 1, -1e9, -1e9 + 0.001, 1e9 - 0.001, 1e9, 1e9 + 1, 3e13];
  expect(new Set(near.map((value) => viewChange(0, value))).size).toBe(near.length);
});
