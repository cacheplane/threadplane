import type { ViewItem } from '../api.js';

// Where a group puts what is in it: a turn, a size and a place. The page
// works that out for what it draws. What judges a frame without a page does
// it here, in the coordinates of the drawing.
/** x′ = a·x − b·y + e and y′ = b·x + a·y + f. */
export type Group = readonly [a: number, b: number, e: number, f: number];
type Box = [left: number, top: number, right: number, bottom: number];
const none: Group = [1, 0, 0, 0];

/** A place in a group, in its drawing. */
export const inGroup = ([a, b, e, f]: Group, x: number, y: number) =>
  [a * x - b * y + e, b * x + a * y + f] as const;
/** The other way: a place in a drawing, in the group. */
export function outOf([a, b, e, f]: Group, x: number, y: number) {
  const size = a * a + b * b;
  const [dx, dy] = [x - e, y - f];
  return [(a * dx + b * dy) / size, (a * dy - b * dx) / size] as const;
}
/** How many times larger a group draws what is in it. */
export const grown = ([a, b]: Group) => Math.hypot(a, b);

/**
 * How high a drawing gets on `room` pixels of width. It fills its column up to
 * 1.6 times that, and past a column of 480 it grows no more, so that a wide
 * page is not one drawing. The style sheet says the same with `--tall`.
 */
export const tallness = ({ width = 1, height = 1 }: ViewItem) =>
  Math.min(1.6, height / width);
export const drawnHigh = (p: ViewItem, room: number) =>
  Math.min(room * tallness(p), Math.max(330, 480 * tallness(p)));

/** For each item of a view the group it is in, with all the groups around that. */
export function groupsOf(items: readonly ViewItem[]): Group[] {
  const open: Group[] = [];
  return items.map((p) => {
    const around = open[p.depth - 1] ?? none;
    open[p.depth] = around;
    if (p.tag !== 'g') return around;
    const { x = 0, y = 0, cx = 0, cy = 0, rotate = 0, scale = 1 } = p;
    const [cos, sin] = [
      Math.cos((rotate * Math.PI) / 180),
      Math.sin((rotate * Math.PI) / 180),
    ];
    const [a, b] = around;
    // It turns about a place of its own, which stays where it is.
    const [e, f] = inGroup(
      around,
      x + cx - cos * cx + sin * cy,
      y + cy - sin * cx - cos * cy
    );
    open[p.depth] = [
      (a * cos - b * sin) * scale,
      (b * cos + a * sin) * scale,
      e,
      f,
    ];
    return around;
  });
}

/** The box in the drawing around a box in a group. */
export function boxIn(group: Group, [left, top, right, bottom]: Box): Box {
  const corners = [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ].map(([x, y]) => inGroup(group, x, y));
  const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/**
 * About the room the words of a text take in a drawing: `wide` for a letter,
 * `up` and `down` from the line they stand on. They begin, end or have their
 * middle at their place, and turn about it.
 */
export function wordsBox(p: ViewItem, wide: number, up: number, down: number) {
  const { x = 0, y = 0, text = '', anchor, rotate = 0 } = p;
  const size = p.size === 'large' ? 1.35 : p.size === 'small' ? 0.875 : 1;
  // Each letter of code takes the same, also a thin one or a space.
  const long = text.length * size * (p.code ? Math.max(wide, 7.3) : wide * (p.weight ? 1.06 : 1));
  const left = anchor === 'start' ? 0 : anchor === 'end' ? -long : -long / 2;
  const turn = (rotate * Math.PI) / 180;
  return boxIn(
    [Math.cos(turn), Math.sin(turn), x, y],
    [left, -up * size, left + long, down * size]
  );
}
