import type { PointerPhase } from '../api.js';

// Input encodings for one view node. No schema library is needed here, so a
// renderer can import these without the frame validator.
export const slots = 128;
export const bound = 10000;

// Preserve positive, one-based presses and the existing integer worker channel.
// Negative codes carry the zero-based item slot and a bounded scalar.
export function viewChange(index: number, value: number | boolean) {
  const n = typeof value === 'boolean' ? Number(value) : value;
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= slots ||
    !Number.isInteger(n) ||
    Math.abs(n) > bound
  )
    throw RangeError('Invalid view change');
  return -(1 + index + slots * (n + bound));
}
export function viewPosition(code: number) {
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
] as const;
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
export function isPointerMove(code: number) {
  const offset = Math.floor((code - 1) / slots) - pointerBase;
  return offset >= 0 && phases[offset % phases.length] === 'move';
}
