import type { ViewItem } from '../api.js';
import { boxIn, groupsOf, grown, wordsBox, type Group } from './group.js';

// The names in a drawing are 12 units high. A drawing is as wide as the page
// allows, so on a phone they would get too small to read, and on a wide page
// larger than the text around them.
const least = 11;
const most = 15;
const watched = new WeakSet<Element>();
/** What else depends on the size of the names in a drawing. */
export const onNames = new WeakMap<Element, () => void>();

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
    onNames.get(svg)?.();
  });
  watch.observe(svg);
}

/** How far a shape or its words reach in the drawing: left, top, right and bottom. */
function extent(p: ViewItem, group: Group) {
  const { cx = 0, cy = 0, r = 0, x = 0, y = 0, width = 0, height = 0 } = p;
  return boxIn(
    group,
    p.tag === 'text'
      ? // About what a letter takes. Only words beside a shape depend on it.
        wordsBox(p, 7, 10, 3)
      : p.tag === 'rect'
      ? [x, y, x + width, y + height]
      : [cx - r, cy - r, cx + r, cy + r]
  );
}
/**
 * Nudge a short caption only where a later handle and another label obscure
 * it together. Keep the authored position if neither side has room.
 */
export function labelOffsets(items: readonly ViewItem[], groups: readonly Group[], size: number) {
  if (!items.some((p) => p.tag === 'circle' && p.drag)) return undefined;
  let hiddenDepth = Infinity;
  const boxes = items.flatMap((p, i) => {
    if (p.depth > hiddenDepth) return [];
    hiddenDepth = p.opacity === 0 ? p.depth : Infinity;
    if (p.opacity === 0) return [];
    if (p.tag === 'text' && p.text?.trim()) {
      const font = size / grown(groups[i]);
      return [{ i, box: boxIn(groups[i], wordsBox(p, font * 0.6, font * 0.85, font * 0.25)) }];
    }
    if (p.tag === 'circle' && p.drag) return [{ i, box: extent(p, groups[i]) }];
    return [];
  });
  const offsets = new Map<number, number>();
  for (const { i, box } of boxes) {
    const p = items[i];
    const [a, b] = groups[i];
    if (p.tag !== 'text' || p.rotate || a !== 1 || b !== 0 || p.press || p.drag) continue;
    const [left, top, right, bottom] = box;
    if (right - left > 2 * size) continue;
    const intersects = (b: typeof box, dx = 0) =>
      left + dx < b[2] && right + dx > b[0] && top < b[3] && bottom > b[1];
    const handle = boxes.find((b) => b.i > i && items[b.i].tag === 'circle' && intersects(b.box));
    if (!handle || !boxes.some((b) => b.i !== i && items[b.i].tag === 'text' && intersects(b.box))) continue;
    const gap = size / 2;
    const sides = [handle.box[0] - right - gap, handle.box[2] - left + gap];
    const dx = sides.sort((a, b) => Math.abs(a) - Math.abs(b)).find((shift) =>
      Math.abs(shift) <= size * 2 && left + shift >= 0 && right + shift <= (items[0].width ?? 0) &&
      !boxes.some((b) => b.i !== i && intersects(b.box, shift))
    );
    if (dx === undefined) continue;
    offsets.set(i, dx);
    box[0] += dx;
    box[2] += dx;
  }
  return offsets;
}

/** Mark the words on a shape to press or to point at, which leave it the pointer. */
export function markNames(items: readonly ViewItem[], elements: readonly Element[]) {
  const groups = groupsOf(items);
  let shapes: ReturnType<typeof extent>[] = [];
  let names: [ReturnType<typeof extent>, Element][] = [];
  const mark = () => {
    for (const [[left, top, right, bottom], el] of names) {
      const over = shapes.some(
        (at) => left < at[2] && right > at[0] && top < at[3] && bottom > at[1]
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
    else if (p.tag === 'text') names.push([extent(p, groups[i]), elements[i]]);
    else if (p.press || p.pointer) shapes.push(extent(p, groups[i]));
  }
  mark();
}
/** Names in a group that draws larger or smaller keep the size of the others. */
export function sizeNames(items: readonly ViewItem[], elements: readonly Element[]) {
  const groups = groupsOf(items);
  for (const [i, p] of items.entries()) {
    if (p.tag !== 'g') continue;
    // What it holds comes next, and has this group around it.
    const size = items[i + 1]?.depth > p.depth ? grown(groups[i + 1]) : 1;
    const { style } = elements[i] as SVGElement;
    if (Math.abs(size - 1) < 1e-6) style.removeProperty('--grown');
    else style.setProperty('--grown', String(Number(size.toFixed(3))));
  }
}
