import type { ViewItem } from '../api.js';
import { sayToned } from './sign.js';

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
  if (!p.detail) return small?.remove();
  const detail = small ?? el.appendChild(document.createElement('small'));
  // Quiet words, as a muted text is: on a colored card they take its color.
  detail.setAttribute('data-tone', 'muted');
  detail.textContent = p.detail;
}
