import type { ViewItem } from '../api.js';
import { fitTo } from './label-room.js';
import { sayToned } from './sign.js';

const placed = new WeakMap<Element, string>();
/** The sizes of a value that has no room at its own, in sizes of its label. */
const steps = [1.6, 1.35, 1.2, 1.1, 1];
/** Let a value be as large as leaves it on one line. One that is too long at the last size breaks. */
function fitValue(value: HTMLElement, room: number) {
  value.style.removeProperty('font-size');
  // Several words are small already, and read as a sentence does.
  if (value.getAttribute('data-long') === 'more') return;
  value.setAttribute('data-measured', '');
  const wide = value.offsetWidth;
  value.removeAttribute('data-measured');
  if (wide <= room) return;
  const sizeOf = (el: Element) => parseFloat(getComputedStyle(el).fontSize);
  const most = (sizeOf(value) * room) / wide / sizeOf(value.previousElementSibling ?? value);
  value.style.fontSize = (steps.find((step) => step <= most) ?? 1) + 'em';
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
  const said = `${p.tone} ${p.text}`;
  if (placed.get(el) !== said) {
    placed.set(el, said);
    fitTo(el, (room) => fitValue(value as HTMLElement, room));
  }
  if (!p.detail) return small?.remove();
  const detail = small ?? el.appendChild(document.createElement('small'));
  // Quiet words, as a muted text is: on a colored card they take its color.
  detail.setAttribute('data-tone', 'muted');
  detail.textContent = p.detail;
}
