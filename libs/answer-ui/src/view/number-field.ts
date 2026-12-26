import type { InputValue, ViewItem } from '../api.js';
import { bound, carried, stepBase, viewChange } from './codes.js';
import { drafts, isEnter } from './text-field.js';

/**
 * Fields where Enter was pressed, with the number it was for. All of that is
 * selected until the person goes on, so the next digit begins a new number
 * and is never added to one the answer is about to take or replace.
 */
const entered = new WeakMap<HTMLInputElement, number>();
function finish(input: HTMLInputElement) {
  entered.set(input, input.valueAsNumber);
  input.select();
}

/** A long number has a wider field, so that all of it is in sight. */
function widen(input: HTMLInputElement) {
  input.style.setProperty('--long', String(input.value.length));
}

/** Draw one number field into an input of the page. */
export function drawNumber(
  input: HTMLInputElement,
  p: ViewItem,
  i: number,
  press: (action: InputValue) => void
) {
  const min = p.min ?? 0;
  const max = p.max ?? 0;
  const step = p.step ?? 1;
  const value = p.value ?? 0;
  if (min > -bound) input.min = String(min);
  else input.removeAttribute('min');
  if (max < bound) input.max = String(max);
  else input.removeAttribute('max');
  input.step = String(step);
  input.inputMode = min < 0 ? 'text' : 'decimal';
  // Never rewrite what the reader is still typing.
  const focused =
    !input.disabled && input === input.ownerDocument.activeElement;
  const typing = focused && drafts.has(input);
  if (!typing) drafts.delete(input);
  if (!typing && input.valueAsNumber !== value) {
    input.value = String(value);
    if (focused && entered.has(input)) finish(input);
  }
  const base = stepBase(min);
  const nearest = (typed: number) =>
    carried(
      Math.min(
        max,
        Math.max(min, base + Math.round((typed - base) / step) * step)
      )
    );
  let sent = false;
  widen(input);
  input.oninput = () => {
    widen(input);
    drafts.add(input);
    entered.delete(input);
    const typed = input.valueAsNumber;
    if (
      typed >= min &&
      typed <= max &&
      Math.abs(nearest(typed) - typed) < 1e-6
    )
      press(viewChange(i, typed));
  };
  input.onchange = () => {
    const typed = input.valueAsNumber;
    const next = Number.isFinite(typed) ? nearest(typed) : value;
    drafts.delete(input);
    if (input.disabled) {
      input.value = String(value);
      return;
    }
    input.value = String(next);
    widen(input);
    // Enter has sent it, and maybe acted on it by now.
    if (next === value || entered.get(input) === input.valueAsNumber) return;
    sent = true;
    press(viewChange(i, next));
  };
  input.onkeydown = !p.enter
    ? null
    : (e) => {
        if (e.key !== 'Enter' || e.isComposing) return;
        // Held down it does no more, and never submits a form.
        e.preventDefault();
        if (!isEnter(e)) return;
        input.onchange?.(e);
        finish(input);
        press({ item: i, label: p.label, enter: true });
      };
  // The answer may have settled on something else than what was typed.
  input.onblur = () => {
    drafts.delete(input);
    entered.delete(input);
    if (!sent) input.value = String(value);
    widen(input);
  };
}

/** The field that had the focus was built again. Go on where the person was. */
export function resumeNumber(input: HTMLInputElement, old: HTMLInputElement) {
  if (drafts.has(old)) {
    input.value = old.value;
    drafts.add(input);
  }
  if (entered.has(old)) finish(input);
}
