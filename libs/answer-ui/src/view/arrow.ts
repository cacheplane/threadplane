import type { ViewItem } from '../api.js';
import { cssColor, paintName } from './color.js';
import type { End } from './path.js';

// Arrowheads. The host draws those of a line as one more shape straight
// after it, in the paint of the line. A marker would need a definition for
// each color and an id that the whole page shares, and a browser that does
// not know `context-stroke` would draw it black. The line itself ends under
// its head, so the tip of the head is the end of the line and is sharp.
const svg = 'http://www.w3.org/2000/svg';
const heads = new WeakMap<Element, Element>();

/** How long the head of a line is, and half of how wide, by the width of the line. */
const sizeOf = ({ strokeWidth = 1 }: ViewItem) =>
  [4 + 3 * strokeWidth, 1.5 + 1.25 * strokeWidth] as const;
/** As much of a line as its head hides. */
export const hidden = (p: ViewItem) => sizeOf(p)[0] / 2;

/** What comes after a shape in the page, behind its arrowheads. */
export const pastShape = (el: Element) => (heads.get(el) ?? el).nextSibling;
/** Take a shape from the page, with its arrowheads. */
export function dropShape(el: Element) {
  heads.get(el)?.remove();
  el.remove();
}

/** The shape for the heads of a line, or none for a line without. */
export function headsOf(el: Element, p: ViewItem) {
  let head = heads.get(el);
  if (!p.arrow) {
    head?.remove();
    heads.delete(el);
    return undefined;
  }
  if (!head) {
    head = document.createElementNS(svg, 'path');
    heads.set(el, head);
    el.after(head);
  }
  const paint = p.stroke ?? p.fill ?? 'ink';
  head.setAttribute('fill', cssColor(paint));
  head.setAttribute('data-head', paintName(paint));
  if (p.opacity === undefined) head.removeAttribute('opacity');
  else head.setAttribute('opacity', String(p.opacity));
  return head;
}

const round = (n: number) => Number(n.toFixed(3));
/** Put the heads on the ends of their line: the tip on the end, the way it points. */
export function aimHeads(head: Element, p: ViewItem, start: End, end: End) {
  const [long, half] = sizeOf(p);
  const one = ([x, y, dx, dy]: End) => {
    const far = Math.hypot(dx, dy) || 1;
    const [ux, uy] = [dx / far, dy / far];
    const [bx, by] = [x - ux * long, y - uy * long];
    return (
      'M' +
      [
        [x, y],
        [bx - uy * half, by + ux * half],
        [bx + uy * half, by - ux * half],
      ]
        .map(([px, py]) => round(px) + ' ' + round(py))
        .join('L') +
      'Z'
    );
  };
  head.setAttribute(
    'd',
    (p.arrow === 'end' ? '' : one(start)) + (p.arrow === 'start' ? '' : one(end))
  );
}
