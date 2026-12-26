import type { ViewItem } from '../api.js';

// The names in a drawing are 12 units high. A drawing is as wide as the page
// allows, so on a phone they would get too small to read, and on a wide page
// larger than the text around them.
const least = 11;
const most = 15;
const watched = new WeakSet<Element>();

/** Keep the names in a drawing near one size on the screen. */
export function fitNames(svg: SVGSVGElement) {
  if (watched.has(svg) || typeof ResizeObserver === 'undefined') return;
  watched.add(svg);
  let was = 0;
  const watch = new ResizeObserver(() => {
    // It has left the page.
    if (!svg.isConnected) {
      watched.delete(svg);
      return watch.disconnect();
    }
    const { width, height } = svg.getBoundingClientRect();
    const box = svg.viewBox.baseVal;
    const scale = Math.min(width / box.width, height / box.height);
    if (!(scale > 0) || !isFinite(scale) || scale === was) return;
    was = scale;
    const size = Math.min(most, Math.max(least, 12 * scale)) / scale;
    svg.style.setProperty('--name', size.toFixed(2) + 'px');
  });
  watch.observe(svg);
}

/** How far a shape or its words reach: left, right, top and bottom. */
function extent(p: ViewItem): [number, number, number, number] {
  const { cx = 0, cy = 0, r = 0, x = 0, y = 0, width = 0, height = 0 } = p;
  if (p.tag === 'text') {
    // About what a letter takes. Only words beside a shape depend on it.
    const half = (p.text ?? '').length * 3.5;
    return [x - half, x + half, y - 10, y + 3];
  }
  return p.tag === 'rect'
    ? [x, x + width, y, y + height]
    : [cx - r, cx + r, cy - r, cy + r];
}
/** Mark the words on a shape to press or to point at, which leave it the pointer. */
export function markNames(items: readonly ViewItem[], elements: readonly Element[]) {
  let shapes: ReturnType<typeof extent>[] = [];
  let names: [ViewItem, Element][] = [];
  const mark = () => {
    for (const [p, el] of names) {
      const [left, right, top, bottom] = extent(p);
      const over = shapes.some(
        (at) => left < at[1] && right > at[0] && top < at[3] && bottom > at[2]
      );
      el.toggleAttribute('data-over', over);
    }
  };
  for (const [i, p] of items.entries()) {
    if (p.tag === 'svg') {
      mark();
      shapes = [];
      names = [];
    } else if (!(elements[i] instanceof SVGElement)) continue;
    else if (p.tag === 'text') names.push([p, elements[i]]);
    else if (p.press || p.pointer) shapes.push(extent(p));
  }
  mark();
}
