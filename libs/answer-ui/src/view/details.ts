import type { Part } from './part.js';

/**
 * A disclosure. The element itself holds whether it is open, so that stays
 * as the reader left it for as long as the element does.
 */
export const details: Part = {
  make() {
    const el = document.createElement('details');
    el.append(document.createElement('summary'), document.createElement('div'));
    return el;
  },
  draw(el, p, { was }) {
    const [summary] = Array.from(el.children);
    summary.textContent = p.label ?? '';
    // The answer says how it starts, and may open or close it later.
    if (!was || !was.open !== !p.open) (el as HTMLDetailsElement).open = !!p.open;
  },
  inside: (el) => el.lastElementChild ?? el,
  focus: (el) => el.querySelector('summary'),
};
