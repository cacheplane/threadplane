import type { InputValue, PointerPhase } from '../api.js';

// Input encodings for one view node. No schema library is needed here, so a
// renderer can import these without the frame validator.
/** How many items of a node can hold a control, which sends a value: the first ones. */
export const slots = 128;
/**
 * How many items a node holds. A press, a key and a point are small beside a
 * value, so their codes have room for any of them.
 */
export const itemsMost = 512;
/** Control values travel in thousandths, so 6.25 and 480000 are both exact. */
export const grain = 1000;
/** The largest value that does, either side of zero. A larger one is whole. */
export const fine = 1e9;
/**
 * The largest value of a control, either side of zero: room for a time in
 * milliseconds and for a count of bytes. A code is one safe integer that also
 * holds the item, so there are 2^53 / 128, about 70 trillion, for the values:
 * 2 trillion are the thousandths up to `fine`, and twice this the rest.
 */
export const bound = 3e13;
/** Steps count from the lowest value, or from zero when there is none. */
export const stepBase = (min = 0) => (min <= -bound ? 0 : min);
const offset = fine * grain;
/** Where whole values past `fine` begin, counted from the lowest of them. */
export const wholes = 2 * offset + 1;
/** A value as it travels: to the thousandth, or past `fine` the nearest whole one. */
export function carried(value: number) {
  const n = Math.round(value * grain) / grain;
  return Math.abs(n) <= fine ? n : Math.round(value);
}

// Preserve positive, one-based presses and the existing integer worker channel.
// Negative codes carry the zero-based item slot and a bounded scalar.
export function viewChange(index: number, value: number | boolean) {
  const n = carried(Number(value));
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= slots ||
    !(Math.abs(n) <= bound)
  )
    throw RangeError('Invalid view change');
  const at =
    Math.abs(n) <= fine ? Math.round(n * grain) + offset : wholes + n + bound;
  return -(1 + index + slots * at);
}
/** The value a change code carries. */
export function viewValue(code: number) {
  const at = Math.floor((-code - 1) / slots);
  return at < wholes ? (at - offset) / grain : at - wholes - bound;
}
/** The largest value of a chart a person can change, either side of zero. */
export const chartBound = 1e8;
const chartOffset = chartBound * grain;
/** A chart's item, the position of one of its values, and the new value. */
export function viewChart(index: number, at: number, value: number) {
  const n = Math.round(value * grain);
  if (
    ![index, at].every((v) => Number.isInteger(v) && v >= 0 && v < slots) ||
    !(Math.abs(n) <= chartOffset)
  )
    throw RangeError('Invalid chart change');
  return -(1 + index + slots * (at + slots * (n + chartOffset)));
}
/** The person moved the mark of a chart. It travels as the value of one place. */
export const viewMark = (index: number, mark: number) =>
  viewChart(index, 0, mark);
/**
 * The handle of a plot moves in steps across and up. Both travel as one
 * value at place 1 of the plot: the step across, plus this many times the
 * step up. The head of an arrow of `vectors` and the aircraft of a `map`
 * travel the same way: the step round, and then the step out.
 */
export const handleBase = 10000;
/**
 * The person moved the handle of a plot to step `nx` across and `ny` up, or
 * the head of an arrow or an aircraft to step `nx` round and `ny` out.
 */
export function viewHandle(index: number, nx: number, ny: number) {
  if (![nx, ny].every((n) => Number.isInteger(n) && n >= 0 && n < handleBase))
    throw RangeError('Invalid handle step');
  return viewChart(index, 1, nx + handleBase * ny);
}
/** The position and the value a chart code carries. */
export function chartValue(code: number): [at: number, value: number] {
  const payload = Math.floor((-code - 1) / slots);
  return [
    payload % slots,
    (Math.floor(payload / slots) - chartOffset) / grain,
  ];
}
/**
 * A mark that moves in steps along an axis travels as the number of its step,
 * counted from the start of the axis. A place is then exact whatever the axis
 * measures: thousandths of a unit, or tens of thousands of them. The last step
 * is the end of the axis, also where that is not a whole step away.
 *
 * Steps may count from an `origin` on the axis that is not its start, as the
 * distances along a runway count from a displaced threshold. The start of the
 * axis is then step 0, however near the first whole step after it is.
 */
export function stepCount(min: number, max: number, step: number, origin = min) {
  const count = Math.ceil((max - stepStart(min, step, origin)) / step - 1e-9);
  return count > 0 && Number.isFinite(count) ? count : 0;
}
/** Where whole steps count from: the origin, taken back by whole steps to the start of the axis or just before it. */
export function stepStart(min: number, step: number, origin = min) {
  const back = Math.ceil((origin - min) / step - 1e-9);
  return back > 0 && Number.isFinite(back) ? Number((origin - back * step).toPrecision(12)) : min;
}
/** The step nearest to a place on the axis. */
export function stepOf(min: number, max: number, step: number, at: number, origin = min) {
  const count = stepCount(min, max, step, origin);
  if (at >= max) return count;
  if (at <= min) return 0;
  const n = Math.round((at - stepStart(min, step, origin)) / step);
  return n > 0 ? Math.min(count, n) : 0;
}
/** The place of a step. The guest has the same sum. */
export function stepPlace(min: number, max: number, step: number, n: number, origin = min) {
  n = Math.round(n);
  if (!(n > 0)) return min;
  return n >= stepCount(min, max, step, origin)
    ? max
    : Number((stepStart(min, step, origin) + n * step).toPrecision(12));
}
/** A number line may show tenths beside a twelve-digit origin. Round only
 * arithmetic noise, keeping both a true zero and adjacent stops distinct.
 * The guest in parts/numberline uses the same calculation. */
export function numberlinePlace(min: number, max: number, step: number, n: number) {
  if (n <= 0) return min;
  if (n >= stepCount(min, max, step)) return max;
  const delta = n * step;
  const value = min + delta;
  const noise = Math.min(step * 1e-9, (Math.abs(min) + delta) * Number.EPSILON);
  const rounded = Math.abs(value) <= noise ? 0 : Number(value.toPrecision(12));
  return Math.abs(value - rounded) <= noise ? rounded : value;
}
/**
 * A turn in steps: how many of them a bearing is from north, where the steps
 * go once round and stop short of north again. The bearing of step `n` is
 * `n * step`, which the guest has as the same sum.
 */
export function turnSteps(step: number) {
  const count = Math.ceil(360 / step - 1e-9);
  return count > 0 && Number.isFinite(count) ? count : 0;
}
/** The step of a bearing, from 0 for north up to the last one before north. */
export function turnOf(step: number, degrees: number) {
  const count = turnSteps(step);
  if (!count) return 0;
  const n = Math.round(((((degrees % 360) + 360) % 360) / step));
  return n >= count ? 0 : n;
}
export function viewPosition(code: InputValue) {
  if (typeof code !== 'number') return code.item;
  return code > 0 ? (code - 1) % itemsMost : (-code - 1) % slots;
}

// Positive codes keep the one-based item in the low slot. Payload zero
// remains a press. Avoid bitwise arithmetic, coordinates can exceed 32 bits.
export const viewKeys = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'Enter',
  ' ',
  'Escape',
  'PageUp',
  'PageDown',
] as const;
/** Keys for a shape the host moves. The others are for `onKey`. */
export const isPageKey = (key: string) => key.startsWith('Page');
export const phases: readonly PointerPhase[] = ['down', 'move', 'up', 'cancel'];
export const side = 4097;
export const pointerBase = 1 + viewKeys.length;
function encode(index: number, payload: number) {
  if (!Number.isInteger(index) || index < 0 || index >= itemsMost)
    throw RangeError('Invalid item');
  return 1 + index + itemsMost * payload;
}
export function viewKey(index: number, key: string) {
  const k = viewKeys.findIndex((v) => v === key);
  if (k < 0) throw RangeError('Unsupported key');
  return encode(index, k + 1);
}
export function viewPointer(
  index: number,
  phase: PointerPhase,
  x: number,
  y: number
) {
  const p = phases.indexOf(phase);
  if (p < 0 || ![x, y].every((v) => Number.isInteger(v) && v >= 0 && v < side))
    throw RangeError('Invalid pointer sample');
  return encode(index, pointerBase + p + phases.length * (x + side * y));
}
export function isPointerMove(code: InputValue) {
  if (typeof code !== 'number') return false;
  const offset = Math.floor((code - 1) / itemsMost) - pointerBase;
  return offset >= 0 && phases[offset % phases.length] === 'move';
}
/** The key a positive code carries, or the point. */
export function readCode(code: InputValue): {
  key?: string;
  point?: [number, number];
} {
  if (typeof code !== 'number') return {};
  const payload = Math.floor((code - 1) / itemsMost);
  if (payload < 1) return {};
  if (payload < pointerBase) return { key: viewKeys[payload - 1] };
  const place = Math.floor((payload - pointerBase) / phases.length);
  return { point: [place % side, Math.floor(place / side)] };
}
