import type { Part } from './part.js';

const svg = 'http://www.w3.org/2000/svg';
// The sign of each tone on a square of 16, and what it is called. A hole in
// it is the stroke inside. Each has an outline of its own, so the color is not
// all that tells them apart.
export const signs: Record<string, readonly [path: string, name: string]> = {
  info: [
    'M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1ZM8 3.75a1 1 0 1 1 0 2a1 1 0 0 1 0-2ZM7.25 7h1.5v4.75h-1.5Z',
    '',
  ],
  good: [
    'M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1ZM4.4 8.3L5.5 7.2L7.1 8.8L10.6 5.3L11.7 6.4L7.1 11Z',
    'Good',
  ],
  warn: [
    'M8 1L15.5 14.5H0.5ZM7.25 6h1.5v4h-1.5ZM8 11a1 1 0 1 1 0 2a1 1 0 0 1 0-2Z',
    'Warning',
  ],
  bad: [
    'M5.1 1h5.8L15 5.1v5.8L10.9 15H5.1L1 10.9V5.1ZM7.25 4.5h1.5v4.5h-1.5ZM8 10.25a1 1 0 1 1 0 2a1 1 0 0 1 0-2Z',
    'Problem',
  ],
};

/** A callout: the sign of its tone, its label and what it says. */
export const note: Part = {
  make() {
    const el = document.createElement('div');
    el.setAttribute('role', 'note');
    const sign = document.createElementNS(svg, 'svg');
    sign.setAttribute('viewBox', '0 0 16 16');
    sign.append(document.createElementNS(svg, 'path'));
    el.append(sign, document.createElement('b'), document.createElement('span'));
    return el;
  },
  draw(el, p) {
    const [sign, label, words] = Array.from(el.children);
    const tone = p.tone && Object.hasOwn(signs, p.tone) ? p.tone : 'info';
    const [path, name] = signs[tone];
    el.setAttribute('data-paint', tone);
    sign.firstElementChild?.setAttribute('d', path);
    // The role says that it is a note. Any other tone is said in a word.
    for (const [key, value] of [
      ['role', name && 'img'],
      ['aria-label', name],
      ['aria-hidden', name ? '' : 'true'],
    ])
      if (value) sign.setAttribute(key, value);
      else sign.removeAttribute(key);
    label.textContent = p.label ?? '';
    (label as HTMLElement).hidden = !p.label;
    words.textContent = p.text ?? '';
  },
};
