import type { ViewItem } from '../api.js';
import { side } from './codes.js';

// Where a draggable shape is and how far it may go, in whole units of its
// drawing. The renderer, the guest host and the settings report share it.
export interface Axis {
  readonly at: number;
  readonly low: number;
  readonly high: number;
  /** The program lets the shape move this way. */
  readonly free: boolean;
}
export interface Travel {
  readonly x: Axis;
  readonly y: Axis;
}
type Point = readonly [x: number, y: number];

const clamp = (value: number, { low, high }: { low: number; high: number }) =>
  Math.min(high, Math.max(low, value));

export function travel(p: ViewItem, svg: ViewItem): Travel {
  // Limits on one axis alone say that the shape moves along that axis.
  const either = !p.dragX && !p.dragY;
  function axis(
    size = 0,
    own = 0,
    limits: [number, number] | undefined,
    extent = 0
  ): Axis {
    const edge = { low: 0, high: Math.min(side - 1, Math.floor(size)) };
    const at = clamp(Math.round(own), edge);
    const [low, high] = limits ?? [0, size - extent];
    return {
      at,
      // Limits that leave out the place it is in would make it jump.
      low: Math.min(at, clamp(Math.ceil(low), edge)),
      high: Math.max(at, clamp(Math.floor(high), edge)),
      free: either || !!limits,
    };
  }
  return {
    x: axis(svg.width, p.cx ?? p.x, p.dragX, p.width),
    y: axis(svg.height, p.cy ?? p.y, p.dragY, p.height),
  };
}

/** The nearest place to a point that the shape may go to. */
export const reach = ({ x, y }: Travel, [px, py]: Point): Point => [
  x.free ? clamp(Math.round(px), x) : x.at,
  y.free ? clamp(Math.round(py), y) : y.at,
];

/**
 * The way a key points, and lines of places to ask the program for, nearest
 * first. A program often rounds the place it is given, and a short step then
 * changes nothing. A handle on a circle or a slope may not go straight, so
 * there is a line to either side as well. Nothing for a key without a meaning.
 */
export function keyPlaces(
  route: Travel,
  key: string
): { way: Point; lines: Point[][] } | undefined {
  const { x, y } = route;
  const single = x.free !== y.free;
  const edge = key === 'Home' || key === 'End';
  if (edge ? !single : !/^(Arrow|Page)/.test(key)) return undefined;
  // Along one axis every arrow works, and up or right is more, as on a slider.
  const more = ['ArrowRight', 'ArrowUp', 'PageUp', 'End'].includes(key);
  const upright = single ? y.free : !['ArrowLeft', 'ArrowRight'].includes(key);
  const { low, high } = upright ? y : x;
  const sign = more === upright ? -1 : 1;
  const way: Point = upright ? [0, sign] : [sign, 0];
  // Far enough to get from one of two places to the other, and no further.
  const last = edge ? high - low : Math.floor((high - low) / 2) + 1;
  const steps: number[] = [];
  let step = edge ? last : 1;
  if (key.startsWith('Page')) step = Math.max(1, Math.round((high - low) / 10));
  for (; step < last; step *= 2) steps.push(step);
  steps.push(last);
  const line = (aside: number) =>
    steps.map((d) =>
      reach(route, [
        x.at + d * (way[0] + aside * way[1]),
        y.at + d * (way[1] + aside * way[0]),
      ])
    );
  return { way, lines: single ? [line(0)] : [line(0), line(1), line(-1)] };
}

/** How far along it is. The bottom of an upright axis is its low end. */
export const portion = ({ at, low, high }: Axis, upright = false) => {
  const share = high > low ? (at - low) / (high - low) : 0;
  return Math.round(100 * (upright ? 1 - share : share));
};
/** The place of a shape in words, unless the program has better ones. */
export function placeText(p: ViewItem, svg: ViewItem): string {
  if (p.display) return p.display;
  const { x, y } = travel(p, svg);
  if (x.free !== y.free)
    return portion(x.free ? x : y, y.free) + '%';
  return `${portion(x)}% across, ${portion(y, true)}% up`;
}
/**
 * The same for the model, which does not see the drawing. It must not take a
 * share of the range for the amount the person chose.
 */
export function placeNote(p: ViewItem, svg: ViewItem): string {
  if (p.display) return p.display;
  const { x, y } = travel(p, svg);
  const way = (axis: Axis, words: string, upright = false) =>
    `${portion(axis, upright)}% of the way ${words}`;
  const place =
    x.free === y.free
      ? way(x, 'across') + ' and ' + way(y, 'up', true)
      : x.free
      ? way(x, 'along its range')
      : way(y, 'up its range', true);
  return place + ' (a position, not an amount)';
}
/** The drawing an item is in. */
export function drawingOf(items: readonly ViewItem[], at: number) {
  while (at > 0 && items[at].tag !== 'svg') at--;
  return items[at];
}
