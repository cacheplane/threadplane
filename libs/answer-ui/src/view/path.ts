import type { ViewItem } from '../api.js';
import { startOf } from './part.js';

// What a `path` and an `arc` draw. No page and no schema library is needed
// here, so the frame validator, the renderer and the checks of a frame share
// one idea of it.
type Point = [x: number, y: number];
/** A step of a path with absolute numbers: M, L, C, Q, A or Z. */
export type Step = readonly [letter: string, ...numbers: number[]];
/** The end of a line, and the way an arrowhead there points. */
export type End = readonly [x: number, y: number, dx: number, dy: number];

/** How many numbers each command takes. */
const takes: Record<string, number> = {
  M: 2,
  L: 2,
  H: 1,
  V: 1,
  C: 6,
  S: 4,
  Q: 4,
  T: 2,
  A: 7,
  Z: 0,
};
/**
 * How much one path holds: a fine grid or a curve of a thousand points. All of
 * a frame together has a limit of its own, which these stay well under.
 */
export const pathLimits = { length: 12000, steps: 1000, far: 4096 };
const sign = /[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|[^\s,]/g;

/**
 * Read the `d` of a path as SVG does, or nothing when it is not one. Every
 * step comes back absolute and as a line, a curve or an arc, so that nothing
 * else has to know the short forms.
 */
export function readPath(d: string): Step[] | undefined {
  if (d.length > pathLimits.length) return undefined;
  const signs = d.match(sign) ?? [];
  const steps: Step[] = [];
  let letter = '';
  let args: number[] = [];
  // A letter is owed its numbers at least once.
  let owed = false;
  let [x, y, x0, y0] = [0, 0, 0, 0];
  // The last bend of a curve, which S and T go on from.
  let bend: [kind: string, x: number, y: number] | undefined;
  const mirror = (kind: string) =>
    bend?.[0] === kind ? [2 * x - bend[1], 2 * y - bend[2]] : [x, y];
  for (let i = 0; i < signs.length; i++) {
    let text = signs[i];
    if (/^[a-zA-Z]$/.test(text)) {
      const kind = text.toUpperCase();
      if (owed || args.length || !(kind in takes) || (!steps.length && kind !== 'M'))
        return undefined;
      letter = text;
      owed = kind !== 'Z';
      if (owed) continue;
      steps.push(['Z']);
      [x, y, bend] = [x0, y0, undefined];
    } else {
      const kind = letter.toUpperCase();
      if (!takes[kind]) return undefined;
      // The two flags of an arc need no space after them.
      if (kind === 'A' && (args.length === 3 || args.length === 4)) {
        if (!/^[01]/.test(text)) return undefined;
        if (text.length > 1) signs[i--] = text.slice(1);
        text = text[0];
      }
      const n = Number(text);
      if (!(Math.abs(n) <= pathLimits.far)) return undefined;
      args.push(n);
      if (args.length < takes[kind]) continue;
      const [a, b, c, e, f, g, h] = args;
      const [dx, dy] = letter === kind ? [0, 0] : [x, y];
      const step: Step =
        kind === 'M' || kind === 'L'
          ? [kind, a + dx, b + dy]
          : kind === 'H'
          ? ['L', a + dx, y]
          : kind === 'V'
          ? ['L', x, a + dy]
          : kind === 'C'
          ? ['C', a + dx, b + dy, c + dx, e + dy, f + dx, g + dy]
          : kind === 'S'
          ? ['C', ...mirror('C'), a + dx, b + dy, c + dx, e + dy]
          : kind === 'Q'
          ? ['Q', a + dx, b + dy, c + dx, e + dy]
          : kind === 'T'
          ? ['Q', ...mirror('Q'), a + dx, b + dy]
          : ['A', a, b, c, e, f, g + dx, h + dy];
      // More pairs after the first of a move are lines.
      if (kind === 'M') letter = letter === 'M' ? 'L' : 'l';
      args = [];
      owed = false;
      bend =
        step[0] === 'C'
          ? ['C', step[3], step[4]]
          : step[0] === 'Q'
          ? ['Q', step[1], step[2]]
          : undefined;
      [x, y] = step.slice(-2) as number[];
      if (kind === 'M') [x0, y0] = [x, y];
      steps.push(step);
    }
    if (steps.length > pathLimits.steps) return undefined;
  }
  return owed || args.length || !steps.length ? undefined : steps;
}

const round = (n: number) => Number(n.toFixed(3));
/** The `d` of these steps, for the page. */
export const writePath = (steps: readonly Step[]) =>
  steps.map(([letter, ...n]) => letter + n.map(round).join(' ')).join('');

/** A step and the place it starts from. A closing step is a line back. */
type Leg = readonly [from: Point, step: Step];
function legs(steps: readonly Step[]): Leg[] {
  let at: Point = [0, 0];
  let first = at;
  return steps.map((step): Leg => {
    const from = at;
    at = step[0] === 'Z' ? first : (step.slice(-2) as unknown as Point);
    if (step[0] === 'M') first = at;
    return [from, step[0] === 'Z' ? ['L', ...first] : step];
  });
}

/** The ellipse an arc step is on, as SVG works it out: its places and ways. */
function arcOf(
  [x0, y0]: Point,
  [, rx, ry, turn, large, sweep, x, y]: Step
) {
  const [cos, sin] = [
    Math.cos((turn * Math.PI) / 180),
    Math.sin((turn * Math.PI) / 180),
  ];
  const [hx, hy] = [(x0 - x) / 2, (y0 - y) / 2];
  const [px, py] = [cos * hx + sin * hy, cos * hy - sin * hx];
  [rx, ry] = [Math.abs(rx), Math.abs(ry)];
  // Without a radius, or from a place to itself, it is a line or nothing.
  if (!rx || !ry || (!px && !py)) return undefined;
  // Radii that do not reach are made longer.
  const short = Math.hypot(px / rx, py / ry);
  if (short > 1) [rx, ry] = [rx * short, ry * short];
  const under = (rx * py) ** 2 + (ry * px) ** 2;
  const k =
    (large === sweep ? -1 : 1) *
    Math.sqrt(Math.max(0, (rx * ry) ** 2 - under) / under);
  const [mx, my] = [(k * rx * py) / ry, (-k * ry * px) / rx];
  const from = Math.atan2((py - my) / ry, (px - mx) / rx);
  let round = Math.atan2((-py - my) / ry, (-px - mx) / rx) - from;
  if (sweep && round < 0) round += 2 * Math.PI;
  if (!sweep && round > 0) round -= 2 * Math.PI;
  const out = (ex: number, ey: number): Point => [
    cos * ex - sin * ey,
    sin * ex + cos * ey,
  ];
  return {
    from,
    round,
    /** About its radius. */
    size: (rx + ry) / 2,
    at(angle: number): Point {
      const [ex, ey] = out(mx + rx * Math.cos(angle), my + ry * Math.sin(angle));
      return [ex + (x0 + x) / 2, ey + (y0 + y) / 2];
    },
    /** The way it goes on at an angle. */
    way: (angle: number) =>
      out(
        -rx * Math.sin(angle) * Math.sign(round),
        ry * Math.cos(angle) * Math.sign(round)
      ),
  };
}

/**
 * The place before an end where a line may stop, under its arrowhead: `cut`
 * before it, or half of the `room` there is.
 */
export function under([x, y, dx, dy]: End, cut: number, room: number): Point {
  const by = Math.min(cut, room / 2) / (Math.hypot(dx, dy) || 1);
  return [round(x - dx * by), round(y - dy * by)];
}

/** The places a leg goes through, with a curve as some short lines. */
function along([from, step]: Leg): Point[] {
  const [kind, ...n] = step;
  const arc = kind === 'A' ? arcOf(from, step) : undefined;
  if (arc) {
    const parts = Math.max(1, Math.ceil(Math.abs(arc.round) / (Math.PI / 8)));
    return Array.from({ length: parts }, (_, i) =>
      arc.at(arc.from + (arc.round * (i + 1)) / parts)
    );
  }
  if (kind !== 'C' && kind !== 'Q') return [n.slice(-2) as unknown as Point];
  return Array.from({ length: 8 }, (_, i) => {
    const t = (i + 1) / 8;
    const s = 1 - t;
    const mix = (a: number) =>
      kind === 'Q'
        ? s * s * from[a] + 2 * s * t * n[a] + t * t * n[2 + a]
        : s ** 3 * from[a] +
          3 * s * s * t * n[a] +
          3 * s * t * t * n[2 + a] +
          t ** 3 * n[4 + a];
    return [mix(0), mix(1)];
  });
}
/** The corners of these steps, with their curves as short lines. */
export const stepPoints = (steps: readonly Step[]) => legs(steps).flatMap(along);
/** The corners of a path. */
export const pathPoints = (d = '') => stepPoints(readPath(d) ?? []);

/** The way a leg of lines and bends sets out, or the way it arrives. */
function wayOf([from, step]: Leg, last: boolean): Point {
  const [kind, ...n] = step;
  // Its bends, and both ends. Two of them can be in one place.
  const all = [from];
  for (let i = kind === 'A' ? 5 : 0; i < n.length; i += 2)
    all.push([n[i], n[i + 1]]);
  if (last) all.reverse();
  const [[x, y], ...rest] = all;
  const [tx, ty] = rest.find(([px, py]) => px !== x || py !== y) ?? [x, y];
  return last ? [x - tx, y - ty] : [tx - x, ty - y];
}

/**
 * Where a path begins and where it ends, each with the way an arrowhead
 * there points, and the path itself made shorter by `cut` at those of the
 * two ends that `at` names, so that it ends under its heads.
 */
export function pathEnds(
  steps: readonly Step[],
  cut: number,
  at: ViewItem['arrow']
): { start: End; end: End; steps: readonly Step[] } {
  const drawn = legs(steps).flatMap((leg, i) =>
    leg[1][0] === 'M' ? [] : [[leg, i] as const]
  );
  const [first] = drawn;
  const last = drawn.at(-1);
  if (!first || !last) return { start: [0, 0, 0, 0], end: [0, 0, 0, 0], steps };
  const shorter = [...steps];
  /** How much of each arc is left, as an angle. */
  const left = new Map<number, number>();
  /** One end, and with `trim` the step that reaches it stopped under its head. */
  const tip = ([leg, i]: typeof first, ends: boolean, trim: boolean): End => {
    const [from, step] = leg;
    const [x, y] = ends ? (step.slice(-2) as Point) : from;
    const out = ends ? 1 : -1;
    let [dx, dy] = wayOf(leg, ends);
    let to = under([x, y, out * dx, out * dy], cut, Math.hypot(dx, dy));
    const arc = step[0] === 'A' ? arcOf(from, step) : undefined;
    if (arc) {
      // An arc stops sooner on its own curve. Moving its end would bend it.
      const all = Math.abs(arc.round);
      const by = Math.min(cut / arc.size, all / 2);
      const angle =
        arc.from + (ends ? arc.round : 0) - out * Math.sign(arc.round) * by;
      // The head lies along the curve: it points the way that goes there.
      [dx, dy] = arc.way(angle);
      to = arc.at(angle);
      if (trim) left.set(i, (left.get(i) ?? all) - by);
    }
    // What draws first follows a move, and that is the step to begin later.
    const k = ends ? i : i - 1;
    if (trim) shorter[k] = [...shorter[k].slice(0, -2), ...to] as unknown as Step;
    return [x, y, out * dx, out * dy];
  };
  const start = tip(first, false, at !== 'end');
  // A path that closes ends where it began, and stays whole.
  const end = tip(last, true, at !== 'start' && steps[last[1]][0] !== 'Z');
  // What is left of an arc may be the short way round.
  for (const [i, angle] of left)
    shorter[i] = shorter[i].map((n, k) =>
      k === 4 ? Number(angle > Math.PI) : n
    ) as unknown as Step;
  return { start, end, steps: shorter };
}

/** The places along an `arc`, near enough to each other to stand for it. */
export function arcPoints(p: ViewItem) {
  const { cx = 0, cy = 0, r = 0, to = 0 } = p;
  const from = startOf(p);
  const parts = Math.max(1, Math.ceil(Math.abs(to - from) / 15));
  return Array.from({ length: parts + 1 }, (_, i): Point => {
    const turn = ((from + ((to - from) * i) / parts) * Math.PI) / 180;
    return [cx + r * Math.sin(turn), cy - r * Math.cos(turn)];
  });
}
