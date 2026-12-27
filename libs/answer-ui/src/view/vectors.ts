import type { Paint } from '../api.js';
import {
  awayFrom,
  bearingTo,
  boxAt,
  covers,
  crosses,
  near,
  nearestOn,
  sizer,
  three,
  tied,
  toward,
  turnBetween,
  wrap,
  type Box,
  type Stroke,
} from './bearing.js';
import { fitTogether, several, type Turns } from './label-room.js';

/** Arrows to one scale. Bearings are degrees clockwise from the top, from 0 up to 360. */
export interface VectorsItem {
  readonly label: string;
  /** What the lengths count, such as `kt`. */
  readonly unit?: string;
  /**
   * What an arrow says, its bearing, its length, its color, and whether the
   * bearing is where it points or where it comes from, as that of a wind is.
   */
  readonly arrows: readonly (readonly [text: string, bearing: number, length: number, paint: Paint, sense: 'to' | 'from'])[];
  /** The arrows follow each other, tail to head. This is said of the arrow from the first tail to the last head. */
  readonly sum?: string;
  /** The first arrow is split along this bearing and across it. */
  readonly resolve?: number;
  /** What is said of the part along and of the part across. */
  readonly parts?: readonly [along: string, across: string];
  /** Whole degrees between the first two arrows, or between the first arrow and the sum. */
  readonly angle?: number;
  /** Up is only up: bearings are not those of a compass, and north is not marked. */
  readonly north?: false;
  /** The person can move the head of the first arrow, in steps of `step` degrees and of `lengthStep`. */
  readonly drag?: true;
  readonly step?: number;
  readonly lengthStep?: number;
  readonly disabled?: true;
}
export interface VectorsAct {
  /** The person moved the head of the first arrow: its bearing as the answer wrote it, and its length. */
  change?(bearing: number, length: number): void;
}
/** The most steps of length a person can drag an arrow to. */
export const vectorsReach = 9999;

type Arrow = VectorsItem['arrows'][number];
/** How far around a head the ring to take hold of it is. */
const halo = 17;
const named = ['ink', 'muted', 'signal', 'tint', 'paper', 'good', 'warn', 'bad', 'info'];

// Only the host creates markup and geometry. Names are text.
function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '') {
  const el = document.createElement(tag);
  el.className = className;
  return el;
}
function drawn<K extends keyof SVGElementTagNameMap>(tag: K, className = '') {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  if (className) el.setAttribute('class', className);
  return el;
}
const attribute = (el: Element, name: string, value?: string | false) =>
  value === undefined || value === false ? el.removeAttribute(name) : el.setAttribute(name, value);
function paintOn(el: HTMLElement | SVGElement, paint: Paint | '') {
  const own = !!paint && !named.includes(paint);
  attribute(el, 'data-paint', !!paint && (own ? 'own' : paint));
  if (own) el.style.setProperty('--own', paint);
  else el.style.removeProperty('--own');
}

const fine = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });
/** A sign such as % or ° stands against its number. */
const unitOf = ({ unit }: VectorsItem) => (!unit ? '' : /^[%°′″'"]/.test(unit) ? unit : ' ' + unit);
/** Where an arrow points as it is drawn. A wind is written by where it comes from. */
const wayOf = ([, bearing, , , sense]: Arrow) => (sense === 'from' ? bearing + 180 : bearing);
/** An arrow by its name alone: "Heading 075°, 120 kt" is Heading. */
const bare = (text: string) =>
  text
    .split(/\s*[\d(−]/)[0]
    .replace(/[\s,:]+$/, '')
    .replace(/(^|\s+)(from|at|on|of|to)$/i, '') || text;
/** Two arrows by their names alone. "Leg 1 090°, 20 NM" and "Leg 2 180°, 9 NM" are not both Leg. */
function bareOf(...texts: [string, string]) {
  const [a, b] = texts.map(bare);
  if (a !== b) return [a, b];
  return texts.map((text) => text.replace(/\s+(?:from )?(?:\d{3}°, )?[\d,.]+(?: [^\d\s]\S*)?(?:, [^,]*(?:°|up|down|left|right))?$/, '') || text);
}
/** A direction where up is only up. */
function wayWords(bearing: number) {
  const at = Math.round(wrap(bearing)) % 360;
  const round: Record<number, string> = { 0: 'up', 90: 'to the right', 180: 'down', 270: 'to the left' };
  return round[at] ?? (at < 180 ? `${at}° right of up` : `${360 - at}° left of up`);
}

/** Every arrow from its tail to its head in the units of the answer, with the sum and the two parts. */
function shapeOf(p: VectorsItem) {
  let [x, y] = [0, 0];
  const arrows = p.arrows.map((arrow): Stroke => {
    const [dx, dy] = toward(wayOf(arrow), arrow[2]);
    const tail = [x, y];
    // With a sum, each starts where the one before it ends.
    if (p.sum !== undefined) [x, y] = [x + dx, y + dy];
    return [tail[0], tail[1], tail[0] + dx, tail[1] + dy];
  });
  const sum: Stroke | undefined = p.sum === undefined ? undefined : [0, 0, x, y];
  const [tx, ty, hx, hy] = arrows[0];
  const [ex, ey] = toward(p.resolve ?? 0, 1);
  // Along the bearing first, then across it to the head: a right angle between them.
  const far = (hx - tx) * ex + (hy - ty) * ey;
  const corner = [tx + far * ex, ty + far * ey];
  const parts: Stroke[] = p.resolve === undefined ? [] : [[tx, ty, corner[0], corner[1]], [corner[0], corner[1], hx, hy]];
  return { arrows, sum, parts };
}
/** The two directions an angle is marked between, where both arrows have a length. */
function armsOf(p: VectorsItem, shape: ReturnType<typeof shapeOf>) {
  if (p.angle === undefined) return undefined;
  const other = shape.sum ?? shape.arrows[1];
  const [first] = shape.arrows;
  if (!other || !p.arrows[0][2] || (other[0] === other[2] && other[1] === other[3])) return undefined;
  const from = wayOf(p.arrows[0]);
  return { from, turn: turnBetween(from, bearingTo(other[2] - other[0], other[3] - other[1])), at: [first[0], first[1]] };
}

/** An arrow the other way round. */
const flipped = ([x1, y1, x2, y2]: Stroke): Stroke => [x2, y2, x1, y1];

/** One sentence for each arrow, then what they come to. */
function wordsOf(p: VectorsItem) {
  const north = p.north !== false;
  const second = p.sum ?? p.arrows[1]?.[0];
  return [
    ...p.arrows.map(([text, bearing, length, , sense]) => {
      if (!length) return text;
      if (!north) {
        const way = `, ${sense === 'from' ? 'from ' : ''}${wayWords(bearing)}`;
        return text.endsWith(way) ? text : text + way;
      }
      // Its bearing, unless its name says it already.
      const said = new RegExp(`(^|\\D)0*${Math.round(bearing) % 360 || '(0|360)'}\\s*°`).test(text);
      return said ? text : `${text}, ${sense === 'from' ? 'from' : 'on'} ${three(bearing)}`;
    }),
    ...(p.sum === undefined ? [] : ['Sum: ' + p.sum]),
    ...(p.parts && p.resolve !== undefined
      ? [`Along ${north ? three(p.resolve) : wayWords(p.resolve)} and across it: ${p.parts[0]}, ${p.parts[1]}`]
      : []),
    ...(p.angle !== undefined && second ? [`${p.angle}° between ${bareOf(p.arrows[0][0], second).join(' and ')}`] : []),
  ];
}
/** The text equivalent of the arrows, in plain words. */
export const describeVectors = (p: VectorsItem) => [p.label, ...wordsOf(p)].join('. ') + '.';

/** How the units of the answer lie on the page: pixels for one unit, and where the first tail is. */
interface Lay {
  scale: number;
  x: number;
  y: number;
}
interface State {
  p: VectorsItem;
  act: VectorsAct;
  off: boolean;
  lay: Lay;
  /** The width the picture is laid out for, and where its top is in the drawing. */
  room: number;
  top: number;
  height: number;
  /** The pointer that drags, how far from the head it took hold, and what was asked last. */
  held?: { id: number; dx: number; dy: number };
  sent?: string;
  el: HTMLElement;
  title: HTMLElement;
  box: HTMLElement;
  svg: SVGSVGElement;
  axis: SVGPathElement;
  corner: SVGPathElement;
  arc: SVGPathElement;
  lines: SVGGElement;
  leaders: SVGGElement;
  handle: SVGGElement;
  names: HTMLElement;
  foot: HTMLElement;
  words: HTMLElement;
}
const states = new WeakMap<HTMLElement, State>();

function build(el: HTMLElement): State {
  const title = element('span');
  // The group says its name itself.
  title.setAttribute('aria-hidden', 'true');
  const head = element('div', 'vectors-head');
  head.append(title, element('span', 'vectors-unit'));
  head.children[1].setAttribute('aria-hidden', 'true');
  const svg = drawn('svg', 'vectors-pic');
  const pic = drawn('g', 'vectors-drawn');
  // The picture is for the eye. The words under it say the same.
  pic.setAttribute('aria-hidden', 'true');
  const [axis, corner, arc] = ['axis', 'corner', 'angle'].map((name) => drawn('path', 'vectors-' + name));
  const [lines, leaders, handle] = ['lines', 'leaders', 'handle'].map((name) => drawn('g', 'vectors-' + name));
  pic.append(axis, lines, corner, arc, leaders);
  handle.append(drawn('circle', 'vectors-reach'), drawn('circle', 'vectors-ring'));
  // The ring is under the arrows, so that no head is hidden by it. What it catches is not: the picture lets a finger through.
  svg.append(handle, pic);
  const names = element('div', 'vectors-names');
  const box = element('div', 'vectors-box');
  // A bearing is clockwise on every page.
  box.dir = 'ltr';
  box.append(svg, names);
  const foot = element('div', 'vectors-foot');
  const north = element('span', 'vectors-north');
  const up = drawn('svg');
  up.setAttribute('viewBox', '0 0 10 16');
  const mark = drawn('path');
  mark.setAttribute('d', 'M5 15V4M1.5 6.5L5 1L8.5 6.5Z');
  up.append(mark);
  north.append(up, 'N');
  foot.append(element('span', 'vectors-rule'), element('span', 'vectors-scale'), north);
  for (const part of [names, foot]) part.setAttribute('aria-hidden', 'true');
  const words = element('p', 'vectors-words');
  el.replaceChildren(head, box, foot, words);
  const s: State = {
    p: { label: '', arrows: [['', 0, 0, 'ink', 'to']] },
    act: {},
    off: false,
    lay: { scale: 1, x: 0, y: 0 },
    room: 320,
    top: 0,
    height: 0,
    el,
    title,
    box,
    svg,
    axis,
    corner,
    arc,
    lines,
    leaders,
    handle,
    names,
    foot,
    words,
  };
  bind(s);
  return s;
}

/** Ask for the head of the first arrow at a bearing and a length, on their steps, unless that was asked last. */
function ask(s: State, bearing: number, length: number) {
  const { step = 1, lengthStep = 1 } = s.p;
  const turn = wrap(Number((Math.round(bearing / step) * step).toFixed(3)));
  const steps = Math.min(vectorsReach, Math.max(1, Math.round(length / lengthStep)));
  const far = Number((steps * lengthStep).toPrecision(12));
  const asked = turn + ' ' + far;
  if (asked === (s.sent ?? `${s.p.arrows[0][1]} ${s.p.arrows[0][2]}`)) return;
  s.sent = asked;
  s.act.change?.(turn, far);
}

function bind(s: State) {
  const { svg, handle } = s;
  const live = () => !!s.p.drag && !s.off;
  /** Where the pointer is in the drawing. */
  const where = (e: PointerEvent) => {
    const { left, top, width } = svg.getBoundingClientRect();
    const each = width ? s.room / width : 1;
    return [(e.clientX - left) * each, (e.clientY - top) * each + s.top];
  };
  const headOf = () => {
    const [, , x, y] = shapeOf(s.p).arrows[0];
    return [s.lay.x + x * s.lay.scale, s.lay.y + y * s.lay.scale];
  };
  handle.onpointerdown = (e) => {
    if (!live() || s.held || !e.isPrimary || e.button) return;
    handle.setPointerCapture?.(e.pointerId);
    // Keep the focus where the keys work, and select no text.
    e.preventDefault();
    handle.focus({ preventScroll: true });
    const [x, y] = where(e);
    const [hx, hy] = headOf();
    // The head keeps its distance from the pointer, and the picture keeps its scale.
    s.held = { id: e.pointerId, dx: x - hx, dy: y - hy };
    s.sent = undefined;
    s.el.setAttribute('data-held', '');
  };
  handle.onpointermove = (e) => {
    if (s.held?.id !== e.pointerId || !live()) return;
    const [x, y] = where(e);
    // The head stays in the picture.
    const hx = Math.max(8, Math.min(s.room - 8, x - s.held.dx));
    const hy = Math.max(s.top + 8, Math.min(s.top + s.height - 8, y - s.held.dy));
    const [dx, dy] = [hx - s.lay.x, hy - s.lay.y];
    if (Math.hypot(dx, dy) < 4) return;
    ask(s, bearingTo(dx, dy) + (s.p.arrows[0][4] === 'from' ? 180 : 0), Math.hypot(dx, dy) / s.lay.scale);
  };
  handle.onpointerup = handle.onpointercancel = handle.onlostpointercapture = (e) => {
    if (s.held?.id !== e.pointerId) return;
    s.held = undefined;
    s.el.removeAttribute('data-held');
    // Now the picture may take the scale that fits it.
    paint(s);
  };
  // No style keeps the page from scrolling under a finger on a shape.
  handle.addEventListener(
    'touchstart',
    (e) => {
      if (live() && e.touches.length === 1 && e.cancelable) e.preventDefault();
    },
    { passive: false }
  );
  handle.onkeydown = (e) => {
    if (!live() || e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey) return;
    const { step = 1, lengthStep = 1 } = s.p;
    const [, bearing, length] = s.p.arrows[0];
    const to: Record<string, [number, number]> = {
      ArrowLeft: [bearing - step, length],
      ArrowRight: [bearing + step, length],
      ArrowDown: [bearing, length - lengthStep],
      ArrowUp: [bearing, length + lengthStep],
      PageDown: [bearing, length - 10 * lengthStep],
      PageUp: [bearing, length + 10 * lengthStep],
    };
    if (!Object.hasOwn(to, e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    s.sent = undefined;
    ask(s, ...to[e.key]);
  };
}

function paint(s: State) {
  const { p, el } = s;
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', p.label);
  s.title.textContent = p.label;
  (s.title.nextSibling as HTMLElement).textContent = p.unit ?? '';
  s.words.textContent = wordsOf(p).join('. ') + '.';
  const shape = shapeOf(p);
  // The sum is one more arrow, and each part one in the color of what it is a part of.
  const strokes: [kind: string, text: string, color: Paint][] = [
    ...shape.parts.map((_, i) => ['part', p.parts?.[i] ?? '', p.arrows[0][3]] as [string, string, Paint]),
    ...(shape.sum ? [['sum', p.sum ?? '', 'ink'] as [string, string, Paint]] : []),
    ...p.arrows.map(([text, , , color]) => ['arrow', text, color] as [string, string, Paint]),
  ];
  const lines = several(s.lines, strokes.length, () => {
    const g = drawn('g', 'vectors-arrow');
    g.append(drawn('path', 'vectors-halo'), drawn('path', 'vectors-shaft'), drawn('path', 'vectors-tip'));
    return g;
  });
  const said = [...strokes.map(([, text]) => text), ...(armsOf(p, shape) ? [p.angle + '°'] : [])];
  const names = several(s.names, said.length, () => element('span', 'vectors-name'));
  said.forEach((text, i) => {
    const [kind, , color] = strokes[i] ?? ['angle', '', ''];
    if (lines[i]) {
      lines[i].setAttribute('data-kind', kind);
      paintOn(lines[i], color);
    }
    names[i].setAttribute('data-kind', kind);
    names[i].textContent = tied(text);
    paintOn(names[i], color);
  });
  attribute(s.foot, 'data-north', p.north !== false && '');

  const slider: Record<string, string | false> = p.drag
    ? {
        role: 'slider',
        tabindex: '0',
        'aria-roledescription': '2D slider',
        'aria-label': p.label,
        'aria-valuemin': '0',
        'aria-valuemax': '359',
        'aria-valuenow': String(near(p.arrows[0][1])),
        // With its bearing, also where the name on the picture says only a number of its own.
        'aria-valuetext': wordsOf(p)[0],
        'aria-disabled': s.off && 'true',
        'data-move': !s.off && '',
      }
    : { hidden: '' };
  for (const name of ['role', 'tabindex', 'aria-roledescription', 'aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext', 'aria-disabled', 'data-move', 'hidden'])
    attribute(s.handle, name, slider[name] ?? false);
  fitTogether(s.box, (room) => place(s, room));
}

/** The arrows in the column, as large as leaves every name room by its own arrow. */
function* place(s: State, room: number): Turns {
  const sizes = sizer(Array.from(s.names.children) as HTMLElement[]);
  const tied = yield* arrange(s, room, 0.13, sizes);
  if (!tied || s.held) return;
  // A little smaller, where that saves a name from being off its arrow on a line.
  for (const margin of [0.17, 0.21]) if ((yield* arrange(s, room, margin, sizes)) < tied) return;
  yield* arrange(s, room, 0.13, sizes);
}

/**
 * The arrows to one scale that leaves a part of the width free at each side,
 * every name where it has room, and the box as high as that takes. It gives
 * how many names are tied to their arrow with a line.
 */
function* arrange(s: State, room: number, margin: number, sizes: ReturnType<typeof sizer>): Generator<undefined, number, void> {
  const { p } = s;
  const shape = shapeOf(p);
  const all = [...shape.parts, ...(shape.sum ? [shape.sum] : []), ...shape.arrows];
  const [xs, ys] = [0, 1].map((at) => all.flatMap((stroke) => [stroke[at], stroke[at + 2]]));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // Under a finger the picture stays as it is, so that the head follows the finger.
  if (!s.held || s.room !== room) {
    const [across, down] = [room - 2 * Math.max(30, room * margin), Math.min(230, room * 0.62)];
    const scale = Math.min(x1 > x0 ? across / (x1 - x0) : Infinity, y1 > y0 ? down / (y1 - y0) : Infinity);
    // Arrows without a length have no scale.
    s.lay = scale < Infinity ? { scale, x: room / 2 - (scale * (x0 + x1)) / 2, y: -scale * y0 } : { scale: 0, x: room / 2, y: 0 };
    s.room = room;
  }
  const { scale, x, y } = s.lay;
  const px = (stroke: Stroke): Stroke => [x + stroke[0] * scale, y + stroke[1] * scale, x + stroke[2] * scale, y + stroke[3] * scale];
  const drawnAt = all.map(px);
  const [midX, midY] = [x + (scale * (x0 + x1)) / 2, y + (scale * (y0 + y1)) / 2];

  /**
   * How far from one of its ends an arrow is clear of every other that starts
   * or ends in the same place. Two that leave together at 8 degrees are apart
   * only after some 40 pixels. One that lies on it all the way is never clear,
   * and can be left out.
   */
  const apart = (i: number, atHead: boolean, lying = true) => {
    const [x1, y1, x2, y2] = atHead ? flipped(drawnAt[i]) : drawnAt[i];
    const far = drawnAt.flatMap((stroke, k) =>
      [stroke, flipped(stroke)].map(([ax, ay, bx, by], ends) => {
        if (k === i || Math.hypot(bx - ax, by - ay) < 2.5 || Math.hypot(ax - x1, ay - y1) > 0.5) return 0;
        const turn = Math.abs(turnBetween(bearingTo(x2 - x1, y2 - y1), bearingTo(bx - ax, by - ay)));
        if (!lying && turn < 0.5) return 0;
        // Half of its line and half of the other's edge, or of the head of one that ends there.
        return turn < 90 ? (ends ? 8 : 5.5) / Math.sin((Math.max(0.5, turn) * Math.PI) / 180) : 0;
      })
    );
    // One that never gets clear is still seen at its other end.
    return Math.min(Math.hypot(x2 - x1, y2 - y1) * (atHead ? 0.25 : 0.7), Math.max(0, ...far));
  };

  // Each arrow: a line that ends under its head, so that the tip of the head is the end and is sharp.
  Array.from(s.lines.children).forEach((g, i) => {
    const [x1, y1, x2, y2] = drawnAt[i];
    const long = Math.hypot(x2 - x1, y2 - y1);
    const [ux, uy] = long ? [(x2 - x1) / long, (y2 - y1) / long] : [0, 0];
    const head = Math.min(11, long * 0.55);
    const [bx, by] = [x2 - ux * head, y2 - uy * head];
    const [edge, shaft, tip] = Array.from(g.children);
    // Too short to see is a dot where it starts.
    const dot = long < 2.5;
    const dash = { sum: [7, 5], part: [4, 4] }[g.getAttribute('data-kind') ?? ''];
    // A sum that lies on a part of the first arrow covers it, and is not cut short for it.
    const rest = apart(i, false, !dash);
    const last = Math.max(head, apart(i, true, !dash));
    const from = (far: number) => `M${near(x1 + ux * far)} ${near(y1 + uy * far)}`;
    const end = `L${near(bx)} ${near(by)}`;
    // The edge of paper starts after the tail, where the head of the arrow before it may be, and where it cuts no slivers off another.
    attribute(edge, 'd', !dot && from(Math.max(Math.min(8, long / 3), rest)) + `L${near(x2 - ux * last)} ${near(y2 - uy * last)}`);
    // The path begins at the tail. A dashed line is drawn from where all of a dash can be seen, and ends with a whole dash.
    const start = dash ? rest : 0;
    attribute(shaft, 'd', !dot && from(0) + (start ? from(start) : '') + end);
    const count = dash && Math.max(1, Math.round((long - head - start + dash[1]) / (dash[0] + dash[1])));
    attribute(shaft, 'pathLength', !!count && !dot && String(count * (dash[0] + dash[1]) - dash[1]));
    tip.setAttribute(
      'd',
      dot
        ? `M${near(x1 - 3)} ${near(y1)}a3 3 0 1 0 6 0a3 3 0 1 0 -6 0Z`
        : `M${near(x2)} ${near(y2)}L${near(bx - uy * head * 0.42)} ${near(by + ux * head * 0.42)}L${near(bx + uy * head * 0.42)} ${near(by - ux * head * 0.42)}Z`
    );
  });

  // The bearing the first arrow is split along, as a line through its tail across the picture.
  const [tx, ty, hx, hy] = drawnAt[shape.parts.length + (shape.sum ? 1 : 0)];
  let axis: string | false = false;
  if (shape.parts.length) {
    const [ex, ey] = toward(p.resolve ?? 0, 1);
    const reach = drawnAt.flatMap(([ax, ay, bx, by]) => [(ax - tx) * ex + (ay - ty) * ey, (bx - tx) * ex + (by - ty) * ey]);
    const [low, high] = [Math.min(...reach) - 14, Math.max(...reach) + 14];
    axis = `M${near(tx + low * ex)} ${near(ty + low * ey)}L${near(tx + high * ex)} ${near(ty + high * ey)}`;
  }
  attribute(s.axis, 'd', axis);
  // A right angle where the part along meets the part across, where both can be seen.
  let corner: string | false = false;
  if (shape.parts.length) {
    const [[ax, ay, cx, cy], [, , bx, by]] = drawnAt;
    const [along, across] = [Math.hypot(cx - ax, cy - ay), Math.hypot(bx - cx, by - cy)];
    if (along > 14 && across > 14) {
      const [ux, uy, vx, vy] = [((ax - cx) / along) * 7, ((ay - cy) / along) * 7, ((bx - cx) / across) * 7, ((by - cy) / across) * 7];
      corner = `M${near(cx + ux)} ${near(cy + uy)}L${near(cx + ux + vx)} ${near(cy + uy + vy)}L${near(cx + vx)} ${near(cy + vy)}`;
    }
  }
  attribute(s.corner, 'd', corner);

  const names = Array.from(s.names.children) as HTMLElement[];
  const most = Math.min(150, room * 0.48);
  const taken: Box[] = p.drag ? [boxAt(hx, hy, 2 * halo, 2 * halo)] : [];
  const boxes: Box[] = [];
  const leaders: [Stroke, number][] = [];
  const free = (box: Box) =>
    box[0] >= 0 &&
    box[2] <= room &&
    !taken.some((other) => covers(box, other, 4)) &&
    !drawnAt.some((stroke) => crosses(box, stroke, 3)) &&
    !leaders.some(([tie]) => crosses(box, tie, 2));

  // The angle is written by its arc, between its two arrows or past one of them.
  const arms = armsOf(p, shape);
  let arc: string | false = false;
  if (arms) {
    const at = names.length - 1;
    const second = drawnAt[shape.parts.length + (shape.sum ? 0 : 1)];
    const least = Math.min(Math.hypot(hx - tx, hy - ty), Math.hypot(second[2] - second[0], second[3] - second[1]));
    // A small angle is marked farther out, where its arc is long enough to be seen between the two lines.
    const open = 14 / Math.max(0.01, (Math.abs(arms.turn) * Math.PI) / 180);
    const far = Math.max(16, Math.min(34, 0.4 * least), Math.min(open, 0.7 * least));
    const [[ax, ay], [bx, by]] = [toward(arms.from, far), toward(arms.from + arms.turn, far)];
    arc = `M${near(tx + ax)} ${near(ty + ay)}A${near(far)} ${near(far)} 0 0 ${arms.turn < 0 ? 0 : 1} ${near(tx + bx)} ${near(ty + by)}`;
    const [[width, height]] = yield* sizes([[at, 60]]);
    const mid = arms.from + arms.turn / 2;
    const aside = Math.abs(arms.turn) / 2 + (Math.asin(Math.min(1, (width / 2 + 7) / (far + 12))) * 180) / Math.PI;
    const tries = [[mid, far + 13], [mid + aside, far + 12], [mid - aside, far + 12], [mid + 180, 14]].map(([bearing, out]) => {
      const [dx, dy] = toward(bearing, out);
      return boxAt(tx + dx, ty + dy, width, height);
    });
    boxes[at] = tries.find(free) ?? tries[1];
    taken.push(boxes[at]);
  }
  attribute(s.arc, 'd', arc);

  /** How far the words in a box are from an arrow, on the whole. A wide name can touch its own and still lie by the next. */
  const from = ([left, top, right, bottom]: Box, stroke: Stroke) =>
    [0.1, 0.3, 0.5, 0.7, 0.9].reduce((sum, part) => sum + awayFrom(left + (right - left) * part, (top + bottom) / 2, stroke), 0) / 5;
  /** How much nearer its own arrow is to a name than any other is, as a part of the way to that one. */
  const nearness = (box: Box, i: number) =>
    from(box, drawnAt[i]) / Math.max(1, Math.min(...drawnAt.filter((_, k) => k !== i).map((stroke) => from(box, stroke))));
  /** How far a box of a size reaches toward a direction. */
  const reach = (width: number, height: number, dx: number, dy: number) => (Math.abs(dx) * width) / 2 + (Math.abs(dy) * height) / 2;
  /** The place on an arrow that is nearest to a box, and how far that is. */
  const meet = (box: Box, [x1, y1, x2, y2]: Stroke) =>
    Array.from({ length: 21 }, (_, n) => {
      const [ax, ay] = [x1 + ((x2 - x1) * n) / 20, y1 + ((y2 - y1) * n) / 20];
      const [bx, by] = nearestOn(box, ax, ay);
      return { far: Math.hypot(bx - ax, by - ay), tie: [ax, ay, bx, by] as Stroke };
    }).reduce((least, one) => (one.far < least.far ? one : least));
  // Each name by its arrow: beside the middle of it, past its head, or beside another part of it.
  const wholes = yield* sizes(drawnAt.map((_, i) => [i, most] as const));
  for (const [i, [x1, y1, x2, y2]] of drawnAt.entries()) {
    const long = Math.hypot(x2 - x1, y2 - y1);
    const [ux, uy] = long > 2.5 ? [(x2 - x1) / long, (y2 - y1) / long] : [0, -1];
    const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
    // The side away from the other arrows first. By itself, away from the middle of the picture.
    const rest = drawnAt.filter((_, k) => k !== i);
    const [cx, cy] = rest.length
      ? [0, 1].map((at) => rest.reduce((sum, stroke) => sum + stroke[at] + stroke[at + 2], 0) / rest.length / 2)
      : [midX, midY];
    const out = (mx - cx) * -uy + (my - cy) * ux >= -0.01 ? 1 : -1;
    /** The places by the arrow that are free for a name of this size. */
    const by = ([width, height]: readonly [number, number]) => {
      const beside = (part: number, side: number) => {
        const far = side * (7 + reach(width, height, -uy, ux));
        return boxAt(x1 + (x2 - x1) * part - uy * far, y1 + (y2 - y1) * part + ux * far, width, height);
      };
      const far = 9 + reach(width, height, ux, uy);
      return [
        beside(0.5, out), boxAt(x2 + ux * far, y2 + uy * far, width, height), beside(0.5, -out), beside(0.75, out),
        beside(0.75, -out), beside(0.3, out), beside(0.3, -out), beside(0.95, out), beside(0.95, -out),
      ].filter(free);
    };
    // Clearly nearest to its own arrow, on more lines if it takes that. Or else as near to it as to one it meets:
    // nearer to another it would name that one.
    const own = (box: Box) => nearness(box, i) < 0.85;
    const tries = by(wholes[i]);
    let box = tries.find(own);
    if (!box) {
      const narrow = by((yield* sizes([[i, most * 0.62]]))[0]);
      box = narrow.find(own) ?? [...tries, ...narrow].find((one) => nearness(one, i) <= 1.01);
    }
    if (box) names[i].style.width = box[2] - box[0] + 'px';
    else {
      // No room by its arrow: above or below the picture, tied to the arrow with a line.
      const [width, height] = wholes[i];
      names[i].style.width = width + 'px';
      const nx = Math.max(width / 2, Math.min(room - width / 2, mx - uy * out * (7 + reach(width, height, -uy, ux))));
      const way = my + ux * out >= midY ? 4 : -4;
      let cy = my + ux * out * (7 + reach(width, height, -uy, ux));
      const first = cy;
      // The line that ties it to its arrow goes through no other name, where there is such a place.
      let [ax, ay] = [mx, my];
      const tie = (to: Box): Stroke => [ax, ay, ...nearestOn(to, ax, ay)];
      const open = (to: Box) => !taken.some((other) => crosses(other, tie(to), 2));
      box = boxAt(nx, cy, width, height);
      for (let n = 0; n < 60 && !(free(box) && open(box)); n++) box = boxAt(nx, (cy += way), width, height);
      if (!(free(box) && open(box))) {
        // Or to a side of there, from another place on the arrow: the nearest of all that are clear.
        let least = Infinity;
        for (const part of [0.5, 0.75, 0.95, 0.3]) {
          const [px, py] = [x1 + (x2 - x1) * part, y1 + (y2 - y1) * part];
          for (const at of [nx, width / 2, room / 2, room - width / 2])
            for (let n = -60; n <= 60; n++) {
              const one = boxAt(at, first + 4 * n, width, height);
              const [tx, ty] = nearestOn(one, px, py);
              const long = Math.hypot(tx - px, ty - py);
              if (long >= least || !free(one) || taken.some((other) => crosses(other, [px, py, tx, ty], 2))) continue;
              [least, box, ax, ay] = [long, one, px, py];
            }
        }
      }
      if (!(free(box) && open(box))) {
        box = boxAt(nx, (cy = first), width, height);
        for (let n = 0; n < 120 && !free(box); n++) box = boxAt(nx, (cy += way), width, height);
      }
      if (meet(box, drawnAt[i]).far > 12) leaders.push([tie(box), i]);
      boxes[i] = box;
      taken.push(box);
      continue;
    }
    // Past its head it can be nearer to the head of another. A line says which one it names.
    const { far, tie } = meet(box, drawnAt[i]);
    if (far > 12 && rest.some((stroke) => meet(box, stroke).far < far)) leaders.push([tie, i]);
    boxes[i] = box;
    taken.push(box);
  }

  const ends = drawnAt.flatMap(([, y1, , y2]) => [y1, y2]);
  // Under a finger the top stays where it is, so that nothing moves away from the finger.
  const top = s.held ? s.top : Math.floor(Math.min(...ends, ...boxes.map((box) => box[1])) - 8);
  const height = Math.max(s.held ? s.height : 0, Math.ceil(Math.max(...ends, ...boxes.map((box) => box[3])) + 8) - top);
  s.top = top;
  s.height = height;
  s.box.style.height = height + 'px';
  s.svg.setAttribute('viewBox', `0 ${top} ${near(room)} ${height}`);
  names.forEach((el, i) => {
    el.style.left = near(boxes[i][0]) + 'px';
    el.style.top = near(boxes[i][1] - top) + 'px';
  });
  const ties = several(s.leaders, leaders.length, () => drawn('path'));
  leaders.forEach(([leader, name], i) => {
    ties[i].setAttribute('d', `M${leader.slice(0, 2).map(near).join(' ')}L${leader.slice(2).map(near).join(' ')}`);
    // In the color of its name, which is that of its arrow.
    attribute(ties[i], 'data-paint', names[name].getAttribute('data-paint') ?? false);
    ties[i].style.setProperty('--own', names[name].style.getPropertyValue('--own'));
  });

  // The ring to take hold of is a halo around the head of the first arrow, wide enough to leave the head and what starts there to be seen.
  const long = Math.hypot(hx - tx, hy - ty);
  const back = long > 2.5 ? Math.min(5.5, long * 0.28) / long : 0;
  for (const circle of Array.from(s.handle.children)) {
    circle.setAttribute('cx', String(near(hx - (hx - tx) * back)));
    circle.setAttribute('cy', String(near(hy - (hy - ty) * back)));
    circle.setAttribute('r', circle === s.handle.firstChild ? '24' : String(halo));
  }

  // The scale: a round length that is drawn 29 to 72 pixels long.
  const [rule, text] = Array.from(s.foot.children) as HTMLElement[];
  attribute(s.foot, 'data-scale', scale > 0 && '');
  if (scale > 0) {
    const power = 10 ** Math.floor(Math.log10(72 / scale));
    const round = [5, 2, 1].map((n) => n * power).find((n) => n * scale <= 72) ?? power;
    rule.style.width = near(round * scale) + 'px';
    text.textContent = fine.format(round) + unitOf(p);
  }
  return leaders.length;
}

/**
 * Draw arrows into an element the caller made. It is called for every frame
 * with the same element: the arrows and their names stay and take the new
 * values, and the focus stays on the head a person moves. `act.change` gets
 * the bearing and the length the person moved the first arrow to.
 */
export function drawVectors(
  el: HTMLElement,
  p: VectorsItem,
  act: VectorsAct = {},
  options: { disabled?: boolean } = {}
): void {
  el.classList.add('vectors');
  let s = states.get(el);
  if (!s || s.box.parentElement !== el) states.set(el, (s = build(el)));
  s.p = p;
  s.act = act;
  s.off = !!options.disabled || !!p.disabled;
  paint(s);
}
