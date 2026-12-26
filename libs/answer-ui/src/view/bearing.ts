import { widthOf } from './label-room.js';

// Bearings, and room for the names of what is drawn at one. Degrees run
// clockwise from the top, as on a compass. On the page y grows downward.

/** The edges of a name: left, top, right, bottom. */
export type Box = readonly [left: number, top: number, right: number, bottom: number];
/** A straight stroke from one place to another. */
export type Stroke = readonly [x1: number, y1: number, x2: number, y2: number];

/** A bearing from 0 up to 360. */
export const wrap = (degrees: number) => ((degrees % 360) + 360) % 360;
/** How far it is from one bearing to another the short way round, from -180 up to 180. */
export const turnBetween = (from: number, to: number) => wrap(to - from + 180) - 180;
/** The place `far` from the center on a bearing. */
export function toward(degrees: number, far: number): [x: number, y: number] {
  const turn = (degrees * Math.PI) / 180;
  return [far * Math.sin(turn), -far * Math.cos(turn)];
}
/** The bearing of a place from the center. */
export const bearingTo = (x: number, y: number) => wrap((Math.atan2(x, -y) * 180) / Math.PI);
/** A bearing as pilots say it: three digits, and 360 for north. */
export const three = (degrees: number) => String(Math.round(wrap(degrees)) % 360 || 360).padStart(3, '0') + '°';
/** Two decimals are as fine as a drawing gets. */
export const near = (n: number) => Math.round(n * 100) / 100;

export const boxAt = (x: number, y: number, width: number, height: number): Box => [
  x - width / 2,
  y - height / 2,
  x + width / 2,
  y + height / 2,
];
/** Two boxes share some of the page, or are nearer than `gap`. */
export const covers = (a: Box, b: Box, gap = 0) =>
  a[0] < b[2] + gap && a[2] > b[0] - gap && a[1] < b[3] + gap && a[3] > b[1] - gap;
/** A box reaches into the circle of this radius around the center. */
export const reaches = ([left, top, right, bottom]: Box, radius: number) =>
  Math.hypot(Math.max(left, Math.min(0, right)), Math.max(top, Math.min(0, bottom))) < radius;
/** A stroke passes through a box, or nearer to it than `gap`. */
export function crosses([left, top, right, bottom]: Box, [x1, y1, x2, y2]: Stroke, gap = 0) {
  let [from, to] = [0, 1];
  // What is left of the stroke after each edge has cut it.
  for (const [step, low, high] of [
    [x2 - x1, left - gap - x1, right + gap - x1],
    [y2 - y1, top - gap - y1, bottom + gap - y1],
  ]) {
    if (!step) {
      if (low > 0 || high < 0) return false;
      continue;
    }
    const [a, b] = [low / step, high / step];
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
    if (from > to) return false;
  }
  return true;
}
/** The place on a box that is nearest to a place. */
export const nearestOn = ([left, top, right, bottom]: Box, x: number, y: number): [number, number] => [
  Math.max(left, Math.min(right, x)),
  Math.max(top, Math.min(bottom, y)),
];

/** How far a place is from the nearest place on a stroke. */
export function awayFrom(x: number, y: number, [x1, y1, x2, y2]: Stroke) {
  const [dx, dy] = [x2 - x1, y2 - y1];
  const part = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - x1 - part * dx, y - y1 - part * dy);
}

/** A number stays on one line with the unit after it. */
export const tied = (text: string) => text.replace(/(\d) (?=[^\s\d])/g, '$1\u00a0');

/**
 * Centers for boxes side by side from `low` to `high`: each as near to where
 * it wants to be as leaves `gap` between two of them. Boxes that would cover
 * each other share the room around the middle of what they want.
 */
export function spread(wants: readonly { readonly at: number; readonly width: number }[], low: number, high: number, gap = 8) {
  const blocks: { ids: number[]; left: number; width: number }[] = [];
  const settle = (block: (typeof blocks)[number]) => {
    let [from, sum] = [0, 0];
    for (const id of block.ids) {
      sum += wants[id].at - wants[id].width / 2 - from;
      from += wants[id].width + gap;
    }
    block.left = Math.max(low, Math.min(high - block.width, sum / block.ids.length));
    return block;
  };
  for (const id of wants.map((_, i) => i).sort((a, b) => wants[a].at - wants[b].at)) {
    let block = settle({ ids: [id], left: 0, width: wants[id].width });
    // One that reaches into the block before it joins that block.
    for (let before = blocks.at(-1); before && before.left + before.width + gap > block.left; before = blocks.at(-1)) {
      blocks.pop();
      block = settle({ ids: [...before.ids, ...block.ids], left: 0, width: before.width + gap + block.width });
    }
    blocks.push(block);
  }
  const centers = wants.map(() => 0);
  for (const { ids, left } of blocks) {
    let from = left;
    for (const id of ids) {
      centers[id] = from + wants[id].width / 2;
      from += wants[id].width + gap;
    }
  }
  return centers;
}

const turned = new WeakMap<Element, number>();
/**
 * Turn a thing about the center, the short way round from where it was: from
 * 350 to 010 is 20 degrees on, not 340 back. It gives the turn it wrote.
 */
export function turnTo(el: SVGElement, degrees: number) {
  const was = turned.get(el);
  const now = was === undefined ? degrees : was + turnBetween(was, degrees);
  turned.set(el, now);
  el.style.transform = `rotate(${near(now)}deg)`;
  return now;
}

/**
 * How wide and how high words are drawn when they may be so many pixels wide,
 * and make them that wide. Each may be asked for more than once, and is
 * measured once for each width. A page that lays nothing out gets about what
 * letters of that size take. It takes turns to write and to read, as an
 * answer may have hundreds of drawings with names.
 */
export function sizer(els: readonly HTMLElement[], size = 12, line = 15) {
  const naturals: number[] = [];
  const known = new Map<string, readonly [width: number, height: number]>();
  return function* (asked: readonly (readonly [at: number, most: number])[]): Generator<undefined, (readonly [width: number, height: number])[], void> {
    const news = asked.filter(([at, most]) => !known.has(at + ' ' + most));
    const whole = news.filter(([at]) => naturals[at] === undefined);
    if (whole.length) {
      for (const [at] of whole) els[at].style.width = 'max-content';
      yield;
      for (const [at] of whole) naturals[at] = widthOf(els[at], size) + 1;
      yield;
    }
    if (news.length) {
      const widths = news.map(([at, most]) => Math.max(1, Math.min(naturals[at], most)));
      news.forEach(([at], i) => (els[at].style.width = widths[i] + 'px'));
      if (news.some(([at, most]) => naturals[at] > most)) {
        yield;
        // Words on several lines are as wide as their longest line, which is what stands beside a thing.
        const tight = news.map(([at, most]) => {
          if (naturals[at] <= most) return 0;
          const range = document.createRange();
          range.selectNodeContents(els[at]);
          return (range.getBoundingClientRect as (() => DOMRect) | undefined)?.call(range).width ?? 0;
        });
        yield;
        news.forEach(([at], i) => {
          if (tight[i] > 0 && tight[i] + 1 < widths[i]) els[at].style.width = (widths[i] = Math.ceil(tight[i]) + 1) + 'px';
        });
      }
      yield;
      news.forEach(([at, most], i) => known.set(at + ' ' + most, [widths[i], els[at].offsetHeight || line * Math.ceil(naturals[at] / widths[i])]));
      yield;
    }
    return asked.map(([at, most]) => {
      const found = known.get(at + ' ' + most) as readonly [number, number];
      els[at].style.width = found[0] + 'px';
      return found;
    });
  };
}
