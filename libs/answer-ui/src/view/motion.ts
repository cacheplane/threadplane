import type { ViewItem } from '../api.js';

// Short movement of what is drawn from one frame to the next, so that a
// person sees what went where. Only geometry takes part. Words, values and
// what assistive technology reads are always the last ones at once, and no
// input waits for it.
type Values = readonly number[];
interface Shape {
  from: Values;
  now: Values;
  to: Values;
  draw(values: Values): void;
  /** When it last got a new place, and when and how long it moves there. */
  changed: number;
  start: number;
  span: number;
}
interface Scene {
  readonly moving: Set<Shape>;
  /** The time of the last change, and how long the movement takes. */
  changed: number;
  span: number;
  /** More than two steps in a row that follow each other closely. */
  series: boolean;
  frame?: number;
  /** The shape in the hand of a person. */
  held?: Shape;
  /** What stands where it was drawn when a person took hold of it. */
  readonly stopped: Set<Shape>;
  /** What the pointer did is on its way to the answer. */
  sent: boolean;
  /**
   * The frames that were the last ones the answer gave when that began, and
   * when it did something last. The page may draw them only after that.
   */
  first?: unknown;
  latest?: unknown;
  /** The frames that answered it with a change, and how many of them moved each shape. */
  answers: number;
  along: WeakMap<Shape, number>;
  /** What moved in another frame, once the first answer was there. */
  alone: WeakSet<Shape>;
  /** An answer changed the held item itself. */
  own: boolean;
}
interface Motion {
  /**
   * Draw `key` with these numbers, over a short while where it was drawn with
   * as many others before. A step longer than `far` in a quick series is not
   * a movement: a loop went back to its start.
   */
  move(
    key: object,
    to: Values,
    draw: (values: Values) => void,
    options?: { readonly jump?: boolean; readonly far?: number }
  ): void;
}

/** Milliseconds, as for the bars of a chart. */
const SPAN = 180;
/** Changes closer together than this are a clock, a slider or a held key. */
const STEADY = 120;
const shapes = new WeakMap<object, Shape>();
const scenes = new WeakMap<Element, Scene>();

/**
 * The browser's own frames. Under Zone.js the usual function would make an
 * Angular application check itself for changes sixty times a second.
 */
function nextFrame(view: Window, step: () => void) {
  const { Zone } = globalThis as {
    Zone?: { __symbol__?(name: string): string };
  };
  const name = Zone?.__symbol__?.('requestAnimationFrame') ?? '';
  const own = (view as unknown as Record<string, unknown>)[name];
  return typeof own === 'function'
    ? (own as typeof requestAnimationFrame).call(view, step)
    : view.requestAnimationFrame(step);
}

const newHold = () => ({
  sent: false,
  first: undefined,
  latest: undefined,
  answers: 0,
  along: new WeakMap<Shape, number>(),
  alone: new WeakSet<Shape>(),
  own: false,
});
function sceneOf(host: Element) {
  let scene = scenes.get(host);
  if (!scene) {
    scene = {
      moving: new Set(),
      changed: -Infinity,
      span: SPAN,
      series: false,
      stopped: new Set(),
      ...newHold(),
    };
    scenes.set(host, scene);
  }
  return scene;
}
/** No one sees a movement here, or the reader asked for none. */
function isQuiet({ ownerDocument: page }: Element) {
  const view = page.defaultView;
  return (
    page.hidden ||
    !view?.matchMedia ||
    view.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
/** A frame from before all that waits for an answer. */
const isEarly = ({ first }: Scene, frame?: object) =>
  !!frame && frame === first;
/** Go on drawing until everything is in its place. */
function run(host: Element, scene: Scene) {
  const view = host.ownerDocument.defaultView;
  const { moving } = scene;
  if (!moving.size || !view) return;
  scene.frame ??= nextFrame(view, () => {
    scene.frame = undefined;
    const time = performance.now();
    for (const shape of moving) {
      const { from, to, start, span } = shape;
      const done = Math.min(1, (time - start) / span);
      const share = span < STEADY ? done : 1 - (1 - done) ** 3;
      shape.now = done < 1 ? from.map((n, i) => n + (to[i] - n) * share) : to;
      shape.draw(shape.now);
      if (done === 1) moving.delete(shape);
    }
    run(host, scene);
  });
}

/**
 * The movement in one host for one render. Off, it draws everything at once.
 * `hand` is the held item before and in this frame. What else has a new place
 * when that has one belongs to it, and must not come after it.
 */
export function motionIn(
  host: Element,
  {
    off = false,
    frame,
    hand,
  }: {
    readonly off?: boolean;
    readonly frame?: object;
    readonly hand?: readonly [before: ViewItem, now: ViewItem];
  } = {}
): Motion {
  const all = sceneOf(host);
  const { moving, stopped, alone } = all;
  const sent = all.sent && !isEarly(all, frame);
  const moved = !!hand && !samePlace(...hand);
  const waits = !sent && !!all.held && stopped.has(all.held);
  const dragged = sent || (moved && !waits);
  // An answer that left the held item as it was tells nothing about the
  // others, unless that never changes.
  const changed = !!hand && JSON.stringify(hand[0]) !== JSON.stringify(hand[1]);
  if (sent && changed && !all.own)
    Object.assign(all, { own: true, answers: 0, along: new WeakMap() });
  const counts = dragged && (changed || !all.own);
  const { answers, along } = all;
  if (counts) all.answers++;
  /**
   * Whether the new place of a shape comes from the hand. A tick of a clock
   * can be in the same frame. What a clock moves has moved without the hand,
   * and has stood still when only that moved.
   */
  function follows(shape: Shape) {
    const times = along.get(shape) ?? 0;
    if (counts) along.set(shape, times + 1);
    else if (!dragged && all.answers) alone.add(shape);
    return dragged && !(alone.has(shape) && times < answers);
  }
  const quiet = off || isQuiet(host);
  let begun = false;
  /** The first change of a render. All that moves goes on from where it is. */
  function begin() {
    if (begun) return;
    begun = true;
    const time = performance.now();
    // As long as the time between two steps, a clock looks like a movement.
    const gap = Math.max(16, time - all.changed);
    all.series = gap < STEADY && all.span < STEADY;
    all.span = gap < STEADY ? gap : SPAN;
    all.changed = time;
    for (const shape of moving) start(shape);
  }
  function start(shape: Shape) {
    shape.from = shape.now;
    shape.start = all.changed;
    shape.span = all.span;
  }
  return {
    move(key, to, draw, { jump = false, far = Infinity } = {}) {
      const known = shapes.get(key);
      const fresh = { from: to, now: to, to, changed: 0, start: 0, span: SPAN };
      const shape = known ?? { ...fresh, draw };
      shape.draw = draw;
      shapes.set(key, shape);
      const held = shape === all.held;
      const other = jump || shape.to.length !== to.length;
      const same =
        shape.to.length === to.length && shape.to.every((n, i) => n === to[i]);
      // In the hand it stays until the answer has heard where that is, and so
      // does what the same frame would move away from it.
      if (!other && (same ? stopped.has(shape) : waits && moved)) {
        stopped.add(shape);
        moving.delete(shape);
        shape.to = to;
        draw(shape.now);
        return;
      }
      stopped.delete(shape);
      const tied = held || (!same && follows(shape));
      if (!same && !tied) begin();
      if (
        quiet ||
        other ||
        (tied && !same) ||
        (all.series && to.some((n, i) => Math.abs(n - shape.now[i]) > far))
      ) {
        shape.now = to;
        moving.delete(shape);
      } else if (!same) {
        start(shape);
        moving.add(shape);
      }
      if (!same) shape.changed = tied ? performance.now() : all.changed;
      shape.to = to;
      draw(shape.now);
      run(host, all);
    },
  };
}

/** Let what was stopped go on to the place the answer has for it. */
function resume(host: Element, scene: Scene) {
  const quiet = isQuiet(host);
  for (const shape of scene.stopped) {
    const { now, to } = shape;
    if (now.every((n, i) => n === to[i])) continue;
    if (quiet) shape.draw((shape.now = to));
    else {
      Object.assign(shape, { from: now, start: performance.now(), span: SPAN });
      scene.moving.add(shape);
    }
  }
  scene.stopped.clear();
  run(host, scene);
}
/**
 * A person takes hold of a shape. It stops where it is drawn, and so does all
 * that set out with it, such as its name. What else moves goes on.
 */
export function holdShape(host: Element, el: Element) {
  const scene = sceneOf(host);
  const { moving, stopped } = scene;
  const shape = shapes.get(el);
  scene.held = shape;
  Object.assign(scene, newHold());
  if (!shape) return;
  if (moving.has(shape))
    for (const other of moving)
      if (other.changed === shape.changed) stopped.add(other);
  stopped.add(shape);
  for (const other of stopped) moving.delete(other);
}
/** What the person did with it goes to the answer, and a frame will follow. */
export function tellHold(host: Element, send: () => unknown) {
  const scene = sceneOf(host);
  scene.sent = true;
  // Its answer may be there and drawn when this returns.
  const latest = send();
  scene.first ??= latest;
  scene.latest = latest;
}
/** They let go. Without news for the answer, the shape is where that has it. */
export function endHold(host: Element) {
  const scene = sceneOf(host);
  scene.held = undefined;
  if (!scene.sent) resume(host, scene);
}
/** An answer is drawn. What it did not move is not where the person put it. */
export function answerHold(host: Element, frame?: object) {
  const scene = scenes.get(host);
  if (!scene?.sent || isEarly(scene, frame)) return;
  // It may be from between two moves. Then it is no answer to the last one.
  scene.sent = !!frame && frame === scene.latest;
  scene.first = scene.sent ? frame : undefined;
  resume(host, scene);
}

const point = (cx: number, cy: number, r: number, angle: number) => {
  const turn = (angle * Math.PI) / 180;
  return [cx + r * Math.sin(turn), cy - r * Math.cos(turn)]
    .map((n) => Number(n.toFixed(3)))
    .join(' ');
};
/** The outline of a sector, or of a part of a ring. Angles go clockwise from the top. */
function sectorPath([cx, cy, r, inner, from, to]: Values) {
  const hole = Math.min(inner, r);
  // Two halves, because one arc cannot go all the way round.
  const middle = (from + to) / 2;
  const arc = (size: number, way: 0 | 1, ...angles: number[]) =>
    angles
      .map((a) => `A${size} ${size} 0 0 ${way} ${point(cx, cy, size, a)}`)
      .join('');
  const outer = 'M' + point(cx, cy, r, from) + arc(r, 1, middle, to);
  const whole = to - from >= 360 - 1e-6;
  if (!(hole > 0)) return outer + (whole ? 'Z' : `L${cx} ${cy}Z`);
  return (
    outer +
    (whole ? 'ZM' : 'L') +
    point(cx, cy, hole, to) +
    arc(hole, 0, middle, from) +
    'Z'
  );
}

const places = [
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'width',
  'height',
  'cx',
  'cy',
  'rx',
  'ry',
  'r',
] as const;
/** Whether two items are in the same place. */
export const samePlace = (a: ViewItem, b: ViewItem) =>
  places.every((name) => a[name] === b[name]);
/** A shape of the answer where the page has it now, which may be on its way. */
export function drawnItem(el: Element, p: ViewItem): ViewItem {
  const now = shapes.get(el)?.now;
  if (!now) return p;
  const own = places.flatMap((name, i) =>
    p[name] === undefined ? [] : [[name, now[i]] as const]
  );
  return { ...p, ...Object.fromEntries(own) };
}
/** Put a shape where the answer has it. The last one may still be on its way. */
export function placeShape(
  el: Element,
  p: ViewItem,
  motion: Motion,
  options: { jump: boolean; far: number }
) {
  if (p.points) {
    motion.move(
      el,
      p.points.flat(),
      (all) =>
        el.setAttribute(
          'points',
          all.map((n, i) => (i ? (i % 2 ? ',' : ' ') : '') + n).join('')
        ),
      options
    );
    return;
  }
  if (p.tag === 'sector') {
    const { cx = 0, cy = 0, r = 0, inner = 0, from = 0, to = 0 } = p;
    // The short way round to its next angle.
    const turn = 360 * Math.round(((shapes.get(el)?.to[4] ?? from) - from) / 360);
    motion.move(
      el,
      [cx, cy, r, inner, from + turn, to + turn],
      (all) => el.setAttribute('d', sectorPath(all)),
      options
    );
    return;
  }
  const own = places.filter((name) => p[name] !== undefined);
  for (const name of places) if (!own.includes(name)) el.removeAttribute(name);
  motion.move(
    el,
    places.map((name) => p[name] ?? 0),
    (all) => {
      for (const name of own)
        el.setAttribute(name, String(all[places.indexOf(name)]));
    },
    options
  );
}
/** The size of a drawing and what it is made of, in order. */
export function makeup(items: readonly ViewItem[], at: number) {
  const { width, height, depth } = items[at];
  const end = items.findIndex((p, i) => i > at && p.depth <= depth);
  const parts = items.slice(at + 1, end < 0 ? undefined : end);
  return [width, height, ...parts.map((p) => p.tag)].join();
}
