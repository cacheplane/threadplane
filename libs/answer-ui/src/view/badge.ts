import type { Part } from './part.js';

/** A pill: a word or two in the color of its tone. */
export const badge: Part = {
  make: () => document.createElement('span'),
  draw(el, p) {
    el.setAttribute('data-paint', p.tone ?? 'info');
    el.textContent = p.text ?? '';
  },
};
