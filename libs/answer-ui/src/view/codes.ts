import type { InputValue, PointerPhase } from '../api.js';

// Input encodings for one view node. No schema library is needed here, so a
// renderer can import these without the frame validator.
export const slots = 128;
/** The largest value of a control, either side of zero. */
export const bound = 1e9;
/** Control values travel in thousandths, so 6.25 and 480000 are both exact. */
export const grain = 1000;
/** Steps count from the lowest value, or from zero when there is none. */
export const stepBase = (min = 0) => (min <= -bound ? 0 : min);
const offset = bound * grain;

// Preserve positive, one-based presses and the existing integer worker channel.
// Negative codes carry the zero-based item slot and a bounded scalar.
export function viewChange(index: number, value: number | boolean) {
  const n = Math.round(Number(value) * grain);
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= slots ||
    !(Math.abs(n) <= offset)
  )
    throw RangeError('Invalid view change');
  return -(1 + index + slots * (n + offset));
}
/** The value a change code carries. */
export function viewValue(code: number) {
  return (Math.floor((-code - 1) / slots) - offset) / grain;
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
 * step up.
 */
export const handleBase = 10000;
/** The person moved the handle of a plot to step `nx` across and `ny` up. */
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
 */
export function stepCount(min: number, max: number, step: number) {
  const count = Math.ceil((max - min) / step - 1e-9);
  return count > 0 && Number.isFinite(count) ? count : 0;
}
/** The step nearest to a place on the axis. */
export function stepOf(min: number, max: number, step: number, at: number) {
  const count = stepCount(min, max, step);
  if (at >= max) return count;
  const n = Math.round((at - min) / step);
  return n > 0 ? Math.min(count, n) : 0;
}
/** The place of a step. The guest has the same sum. */
export function stepPlace(min: number, max: number, step: number, n: number) {
  n = Math.round(n);
  if (!(n > 0)) return min;
  return n >= stepCount(min, max, step)
    ? max
    : Number((min + n * step).toPrecision(12));
}
export function viewPosition(code: InputValue) {
  if (typeof code !== 'number') return code.item;
  return (Math.abs(code) - 1) % slots;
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
  if (!Number.isInteger(index) || index < 0 || index >= slots)
    throw RangeError('Invalid item');
  return 1 + index + slots * payload;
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
  const offset = Math.floor((code - 1) / slots) - pointerBase;
  return offset >= 0 && phases[offset % phases.length] === 'move';
}
/** The key a positive code carries, or the point. */
export function readCode(code: InputValue): {
  key?: string;
  point?: [number, number];
} {
  if (typeof code !== 'number') return {};
  const payload = Math.floor((code - 1) / slots);
  if (payload < 1) return {};
  if (payload < pointerBase) return { key: viewKeys[payload - 1] };
  const place = Math.floor((payload - pointerBase) / phases.length);
  return { point: [place % side, Math.floor(place / side)] };
}
