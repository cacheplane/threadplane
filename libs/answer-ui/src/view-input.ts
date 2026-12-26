// What a hand-written renderer sends to `answer.input` for an item of a view.
// The package root and both framework entries export these. Keep the browser
// runtime and the schemas out of this module: importing one small function
// must not put them in an application's first download.
import * as codes from './view/codes.js';
import type { PointerPhase, TextEdit } from './api.js';
export type { PointerPhase, TextEdit } from './api.js';

/** Encode integer coordinates in the enclosing SVG viewBox for answer.input. */
export function viewPointer(
  itemIndex: number,
  phase: PointerPhase,
  x: number,
  y: number
): number {
  return codes.viewPointer(itemIndex, phase, x, y);
}
/** Encode a navigation or activation key for the focused item. Throws for unsupported keys. */
export function viewKey(itemIndex: number, key: string): number {
  return codes.viewKey(itemIndex, key);
}
/** Encode the value of a range or checkbox at a zero-based view item index for answer.input. */
export function viewChange(itemIndex: number, value: number | boolean): number {
  return codes.viewChange(itemIndex, value);
}
/** Say what a text field at a zero-based view item index holds, for answer.input. */
export function viewText(itemIndex: number, text: string): TextEdit {
  return { item: itemIndex, text };
}
/** Say that Enter was pressed in a field whose item has `enter`. */
export function viewEnter(itemIndex: number): TextEdit {
  return { item: itemIndex, enter: true };
}
/** Encode a new value for one position of a chart whose item has `change`. */
export function viewChart(
  itemIndex: number,
  position: number,
  value: number
): number {
  return codes.viewChart(itemIndex, position, value);
}
