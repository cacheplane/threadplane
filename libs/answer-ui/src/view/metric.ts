import type { ViewItem } from '../api.js';
import { fitTo } from './label-room.js';
import { sayToned } from './sign.js';

const placed = new WeakMap<Element, string>();
/** Metrics whose value went under its name, with the name and the room it was for. */
const under = new WeakMap<Element, string>();
/** The sizes of a value that has no room at its own, in sizes of its label. */
const steps = [1.6, 1.35, 1.2, 1.1, 1];
/** A value beside its name is larger than the name, or it is no headline. */
const least = 1.1;
/** How wide an element is with all of it on one line, or a little more: a page rounds this and the room, and half a pixel too many breaks the line. */
function wide(el: HTMLElement) {
  el.setAttribute('data-measured', '');
  const width = el.offsetWidth;
  el.removeAttribute('data-measured');
  return width && width + 1;
}
/**
 * Let a value be as large as leaves it on one line: beside its name, and under
 * it where that is too small to read as the result. What is below a metric
 * stays where it is while its value changes. So a smaller value keeps the line
 * as high as it was, and one that went under its name stays there as long as
 * the name and the room are the same. One too long at the last size breaks.
 */
function fitValue(el: HTMLElement, value: HTMLElement, room: number) {
  value.removeAttribute('style');
  el.removeAttribute('data-under');
  // Several words are small already, and read as a sentence does.
  const long = value.getAttribute('data-long');
  if (long === 'more') return;
  const name = value.previousElementSibling as HTMLElement;
  /** The first size at which the value is no wider than this, or nothing. */
  const sized = (has: number, smallest: number) => {
    if (wide(value) <= has) return true;
    for (const step of steps) {
      if (step < smallest) break;
      value.style.fontSize = step + 'em';
      if (wide(value) <= has) return true;
    }
    return false;
  };
  let fits = false;
  // In a row or in columns the value is under its name in any case.
  const look = getComputedStyle(el);
  if (look.display === 'flex' && wide(value)) {
    const place = name.textContent + ' ' + room;
    const has = room - wide(name) - (parseFloat(look.columnGap) || 0);
    fits = under.get(el) !== place && sized(has, least);
    if (!fits) {
      under.set(el, place);
      value.style.fontSize = '';
      el.setAttribute('data-under', '');
    }
  }
  fits ||= sized(room, 0);
  if (!fits) return;
  const sizeOf = () => parseFloat(getComputedStyle(value).fontSize);
  const now = sizeOf();
  const own = value.style.fontSize;
  value.style.fontSize = '';
  value.removeAttribute('data-long');
  const headline = sizeOf();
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
    fitTo(el, (room) => fitValue(el, value as HTMLElement, room));
  }
  if (!p.detail) return small?.remove();
  const detail = small ?? el.appendChild(document.createElement('small'));
  // Quiet words, as a muted text is: on a colored card they take its color.
  detail.setAttribute('data-tone', 'muted');
  detail.textContent = p.detail;
}
