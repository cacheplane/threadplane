import type { InputValue, ViewItem } from '../api.js';
import { viewChange } from './codes.js';
import { day, timeOf, timeText } from './text.js';
import { drafts } from './text-field.js';

/** The time the answer last had from a field, or showed in it. */
const told = new WeakMap<HTMLInputElement, number>();

/**
 * Draw one time of day into a time field of the page. The browser shows it
 * the way the reader writes times. It travels as minutes after midnight.
 */
export function drawTime(
  input: HTMLInputElement,
  p: ViewItem,
  i: number,
  press: (action: InputValue) => void
) {
  const { min = 0, max = day - 1, step = 1, value = 0 } = p;
  if (min > 0) input.min = timeText(min);
  else input.removeAttribute('min');
  if (max < day - 1) input.max = timeText(max);
  else input.removeAttribute('max');
  // In seconds. Whole minutes, so the field has no place for seconds.
  input.step = String(step * 60);
  // Never rewrite what the reader is still setting, part by part.
  const focused =
    !input.disabled && input === input.ownerDocument.activeElement;
  const typing = focused && drafts.has(input);
  if (!typing) {
    drafts.delete(input);
    told.set(input, value);
    if (input.value !== timeText(value)) input.value = timeText(value);
  }
  /** Say a time the answer does not have from here yet. */
  const tell = (minutes: number) => {
    if (minutes === told.get(input) || input.disabled) return false;
    told.set(input, minutes);
    press(viewChange(i, minutes));
    return true;
  };
  // An empty field or half a time says nothing, and the answer keeps the last
  // one. A time outside the limits waits until the person leaves the field.
  input.oninput = input.onchange = () => {
    drafts.add(input);
    const typed = timeOf(input.value);
    if (typed >= min && typed <= max) tell(typed);
  };
  input.onblur = () => {
    const typed = timeOf(input.value);
    drafts.delete(input);
    // The nearest time it allows, as a number field does. With nothing new to
    // say, the field shows what the answer made of the last time it was told.
    const next = Math.min(max, Math.max(min, typed));
    input.value = timeText(!Number.isNaN(typed) && tell(next) ? next : value);
  };
}
