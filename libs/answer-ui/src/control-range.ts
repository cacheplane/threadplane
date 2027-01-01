import type { ControlReadings } from './control-replay.js';
import { fine, grain, stepBase } from './view/codes.js';

type Field = ControlReadings['controls'][number];
type Numeric = Extract<Field, { kind: 'number' }>;

/** Check every old stop without enumerating a potentially huge domain. */
export function coversGrid(before: Numeric, after: Numeric) {
  // Use exact integer ticks at the resolution of the view input channel.
  // Outside the fine range only whole-number grids are guaranteed to travel.
  const scale =
    Math.max(Math.abs(after.min), Math.abs(after.max)) > fine ? 1 : grain;
  const ticks = (n: number) => Math.round(n * scale);
  const step = ticks(after.step);
  const base = ticks(stepBase(after.min));
  const points = [before.min, before.max, before.value, after.min, after.max];
  // Align the origin and the stride to preserve every intermediate stop.
  // Check the maximum separately since the host can accept an off-grid end.
  return (
    [...points, before.step, after.step].every(
      (n) => Number.isSafeInteger(ticks(n)) && ticks(n) / scale === n
    ) &&
    ticks(before.step) % step === 0 &&
    points.every((n) => (ticks(n) - base) % step === 0)
  );
}

/** A different setting may have been explicitly requested. Check its value
 * separately from the question of whether the old settings remain available. */
export function preservesControlRange(before: Field, after: Field) {
  if (before.label !== after.label) return false;
  if (before.kind === 'toggle') return after.kind === 'toggle';
  if (before.kind === 'choice') {
    return (
      after.kind === 'choice' &&
      new Set(before.options).size === before.options.length &&
      new Set(after.options).size === after.options.length &&
      before.options.every((option) => after.options.includes(option))
    );
  }
  if (
    after.kind !== 'number' ||
    before.min >= before.max ||
    before.step <= 0 ||
    after.step <= 0 ||
    after.min > before.min ||
    after.max < before.max
  )
    return false;
  // An unchanged control may already have an off-grid maximum. The input
  // channel accepts that endpoint. A new grid must reach every old stop.
  return (
    (after.min === before.min &&
      after.max === before.max &&
      after.step === before.step) ||
    coversGrid(before, after)
  );
}
