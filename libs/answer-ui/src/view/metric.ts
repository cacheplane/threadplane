import type { ViewItem } from '../api.js';
import { fitTogether, type Turns } from './label-room.js';
import { sayToned } from './sign.js';

const placed = new WeakMap<Element, string>();
/** Metrics whose value went under its name, with the name and the room it was for. */
const under = new WeakMap<Element, string>();
/** The sizes of a value that has no room at its own, in sizes of its label. */
const steps = [1.6, 1.35, 1.2, 1.1, 1];
/** A value beside its name is larger than the name, or it is no headline. */
const least = 1.1;
/** How wide elements are with all of their words on one line, or a little more: a page rounds this and the room, and half a pixel too many breaks the line. */
function* wide(...els: HTMLElement[]): Generator<undefined, number[], void> {
  for (const el of els) el.setAttribute('data-measured', '');
  yield;
  const widths = els.map((el) => el.offsetWidth && el.offsetWidth + 1);
  yield;
  for (const el of els) el.removeAttribute('data-measured');
  return widths;
}
/**
 * Let a value be as large as leaves it on one line: beside its name, and under
 * it where that is too small to read as the result. What is below a metric
 * stays where it is while its value changes. So a smaller value keeps the line
 * as high as it was, and one that went under its name stays there as long as
 * the name and the room are the same. One too long at the last size breaks.
 *
 * An answer may have hundreds of metrics, so it takes turns with the others.
 */
function* fitValue(el: HTMLElement, value: HTMLElement, room: number): Turns {
  value.removeAttribute('style');
  el.removeAttribute('data-under');
  // Several words are small already, and read as a sentence does.
  const long = value.getAttribute('data-long');
  if (long === 'more') return;
  const name = value.previousElementSibling as HTMLElement;
  const [first, named] = yield* wide(value, name);
  let is = first;
  /** The first size at which the value is no wider than this, or nothing. */
  function* sized(has: number, smallest: number) {
    if (is <= has) return true;
    for (const step of steps) {
      if (step < smallest) break;
      value.style.fontSize = step + 'em';
      [is] = yield* wide(value);
      if (is <= has) return true;
    }
    return false;
  }
  yield;
  const { display, columnGap } = getComputedStyle(el);
  yield;
  let fits = false;
  // In a row or in columns the value is under its name in any case.
  if (display === 'flex' && is) {
    const place = name.textContent + ' ' + room;
    fits = under.get(el) !== place && (yield* sized(room - named - (parseFloat(columnGap) || 0), least));
    if (!fits) {
      under.set(el, place);
      value.style.fontSize = '';
      el.setAttribute('data-under', '');
      [is] = yield* wide(value);
    }
  }
  fits ||= yield* sized(room, 0);
  const own = value.style.fontSize;
  // At its own size, and that is the size of a headline.
  if (fits && !own && !long) return value.removeAttribute('style');
  if (!fits) return;
  yield;
  const sizeOf = () => parseFloat(getComputedStyle(value).fontSize);
  const now = sizeOf();
  yield;
  value.style.fontSize = '';
  value.removeAttribute('data-long');
  yield;
  const headline = sizeOf();
  yield;
  value.style.fontSize = own;
  if (long) value.setAttribute('data-long', long);
  if (headline > now * 1.01) value.style.setProperty('--was', String(Math.round((headline / now) * 100) / 100));
  else if (!own) value.removeAttribute('style');
}

/**
 * A result: its name, its value, and maybe one short line about it. A value
 * that says something has the color and the sign of its tone.
 */
export function drawMetric(el: HTMLElement, p: ViewItem) {
  if (!el.firstChild) {
    el.className = 'metric';
    el.append(document.createElement('span'), document.createElement('b'));
  }
  const [caption, value, small] = Array.from(el.children);
  caption.textContent = p.label ?? '';
  sayToned(value, p.text ?? '', p.tone);
  // A headline is a figure or a word or two. A longer value is set smaller,
  // so that it reads as the words it is and keeps to its side of the row.
  const length = (p.text ?? '').length;
  if (length > 14) value.setAttribute('data-long', length > 28 ? 'more' : 'some');
  else value.removeAttribute('data-long');
  // It is measured again only when it says something else, or its column changes.
  const said = `${p.tone} ${p.text} ${p.label}`;
  if (placed.get(el) !== said) {
    placed.set(el, said);
    fitTogether(el, (room) => fitValue(el, value as HTMLElement, room));
  }
  if (!p.detail) return small?.remove();
  const detail = small ?? el.appendChild(document.createElement('small'));
  // Quiet words, as a muted text is: on a colored card they take its color.
  detail.setAttribute('data-tone', 'muted');
  detail.textContent = p.detail;
}
