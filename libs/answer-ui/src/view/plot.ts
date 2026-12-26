// A plot: lines, regions and points on two numeric axes. The guest has
// already chosen the axes and every step a reader can take, so this file only
// draws. It builds its elements once and moves them afterwards: the slider,
// the handle and the picture are the same ones from frame to frame.

import { vast } from './vast.js';

/** A color of the page's theme by name, or a color of its own as `#rrggbb`. */
export type PlotPaint =
  | 'ink'
  | 'muted'
  | 'signal'
  | 'tint'
  | 'paper'
  | 'good'
  | 'warn'
  | 'bad'
  | 'info'
  | `#${string}`;
type Point = readonly [x: number, y: number];
/** A line or a region: its name, its points and the paint the answer chose. */
export type PlotSeries = readonly [
  name: string,
  points: readonly Point[],
  paint?: PlotPaint
];
export interface PlotItem {
  readonly label: string;
  /** What the axes measure, with the unit in brackets at the end. */
  readonly xTitle?: string;
  readonly yTitle?: string;
  /** Up to 6, of 1 to 256 points each. One point is drawn as a dot. */
  readonly lines?: readonly PlotSeries[];
  /**
   * Up to 6 regions of 3 to 256 corners. One whose points go steadily from
   * left to right is the ground under a profile: it is filled down to the
   * bottom of the plot. Any other is a closed shape.
   */
  readonly areas?: readonly PlotSeries[];
  /** Up to 12 points with a name, which do not move. */
  readonly dots?: readonly (readonly [
    name: string,
    x: number,
    y: number,
    paint?: PlotPaint
  ])[];
  /** Up to 8 dashed lines across the plot, at a value of one axis. */
  readonly rules?: readonly (readonly [
    name: string,
    axis: 'x' | 'y',
    value: number,
    paint?: PlotPaint
  ])[];
  /** A point the reader can take hold of. */
  readonly handle?: Point;
  /** An x value to point out, with what every line is there. */
  readonly mark?: number;
  /** Where the axes begin and end. On a log axis both are above zero. */
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
  readonly logX?: true;
  readonly logY?: true;
  /** The reader can slide the mark. */
  readonly scrub?: true;
  /** Where it goes: its first place, its last, and the steps between them. */
  readonly slide?: readonly [from: number, to: number, steps: number];
  /** The reader can drag the handle. */
  readonly drag?: true;
  /** Where it goes, as for the mark: across, then up. */
  readonly grid?: readonly [
    fromX: number,
    toX: number,
    stepsX: number,
    fromY: number,
    toY: number,
    stepsY: number
  ];
  readonly disabled?: boolean;
}
/** What the reader did, in steps. See `plotPlace` for the amount of a step. */
export interface PlotAct {
  /** The mark went to step `n` of `slide`. */
  mark?(n: number): void;
  /** The handle went to step `nx` across and `ny` up of `grid`. */
  drag?(nx: number, ny: number): void;
}

const NS = 'http://www.w3.org/2000/svg';
const tidy = (value: number) => Number(value.toPrecision(12));

/** How far along an axis an amount is, from 0 to 1. */
function along(value: number, low: number, high: number, log?: boolean) {
  const part = log
    ? Math.log(Math.max(value, Number.MIN_VALUE) / low) / Math.log(high / low)
    : (value - low) / (high - low);
  return Number.isFinite(part) ? part : 0;
}
/** The amount at step `n` of `count` between two ends. The guest has the same. */
export function plotPlace(
  from: number,
  to: number,
  count: number,
  n: number,
  log?: boolean
) {
  n = Math.round(n);
  if (!(n > 0) || count < 1) return from;
  if (n >= count) return to;
  return log
    ? Number((from * (to / from) ** (n / count)).toPrecision(4))
    : tidy(from + ((to - from) * n) / count);
}
/** The step nearest to an amount. `held` wins where it is as near. */
function nearest(
  [from, to, count]: readonly number[],
  value: number,
  log?: boolean,
  held?: number
) {
  if (held !== undefined && plotPlace(from, to, count, held, log) === value)
    return held;
  if (count < 1 || !(to > from)) return 0;
  const n = Math.round(along(value, from, to, log) * count);
  return Math.min(count, Math.max(0, n));
}

/**
 * The step between the round numbers of an axis: one that has both ends
 * among three to six of them, as the guest leaves an axis it chose itself, or
 * else the smallest that leaves six at most.
 */
function stride(low: number, high: number) {
  let least: number | undefined;
  for (let k = Math.floor(Math.log10((high - low) / 8)); ; k++)
    for (const m of [1, 2, 2.5, 5]) {
      const step = m * Number('1e' + k);
      if (step > high - low) return least ?? step;
      const count = Math.floor(high / step + 1e-9) - Math.ceil(low / step - 1e-9) + 1;
      if (count > 6) continue;
      least ??= step;
      const whole = (value: number) =>
        Math.abs(value / step - Math.round(value / step)) < 1e-9;
      if (count > 2 && whole(low) && whole(high)) return step;
    }
}
/** Round values along an axis, lowest first, and how far apart they are. */
export function plotTicks(
  low: number,
  high: number,
  log?: boolean
): { values: number[]; step: number } {
  if (!(high > low) || (log && !(low > 0))) return { values: [low], step: 1 };
  if (!log) {
    const step = stride(low, high);
    const first = Math.ceil(low / step - 1e-9);
    const last = Math.floor(high / step + 1e-9);
    const values = Array.from(
      { length: last - first + 1 },
      (_, i) => tidy((first + i) * step) || 0
    );
    return { values, step };
  }
  // Whole powers of ten. Few of them leave room for 2 and 5, or for 3.
  const first = Math.ceil(Math.log10(low) - 1e-9);
  const last = Math.floor(Math.log10(high) + 1e-9);
  const every = Math.max(1, Math.ceil((last - first + 1) / 6));
  const decades = Math.log10(high / low);
  const between = decades > 2.5 ? [1] : decades > 1.5 ? [1, 3] : [1, 2, 5];
  const values: number[] = [];
  for (let k = first - 1; k <= last; k++)
    for (const m of between) {
      const value = tidy(m * Number('1e' + k));
      if (value < low * (1 - 1e-9) || value > high * (1 + 1e-9)) continue;
      if (m === 1 && (k - first) % every) continue;
      values.push(value);
    }
  // An axis much shorter than a power of ten has the numbers of a linear one.
  return { values: values.length > 2 ? values : plotTicks(low, high).values, step: 0 };
}

const formats = new Map<string, Intl.NumberFormat>();
function written(value: number, least: number, most = least) {
  const key = least + ' ' + most;
  let format = formats.get(key);
  if (!format)
    formats.set(
      key,
      (format = new Intl.NumberFormat('en-US', {
        minimumFractionDigits: least,
        maximumFractionDigits: most,
      }))
    );
  const much = vast(value);
  if (much) return much;
  // Rounded to nothing, it has no sign.
  return format.format(value).replace(/^-(?=[0.]*$)/, '');
}
const tails = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'k'],
] as const;
/** A long number in few letters: 1.5k, 2M. */
function short(value: number, figures: number) {
  const much = vast(value, figures);
  if (much) return much;
  const size = Math.abs(value);
  for (const [unit, tail] of tails)
    if (size >= unit) return Number((value / unit).toPrecision(figures)) + tail;
  return String(Number(value.toPrecision(figures)));
}
/** The decimals that write a step exactly, up to six. */
function decimals(step: number) {
  for (let d = 0; d < 6; d++) {
    const scaled = step * 10 ** d;
    if (Math.abs(scaled - Math.round(scaled)) < 1e-9 * Math.max(1, scaled))
      return d;
  }
  return 6;
}
/** What the ticks of one axis say. All of them are written the same way. */
export function plotTickTexts(values: readonly number[], step: number) {
  if (!step) return values.map((value) => short(value, 3));
  if (values.some((value) => Math.abs(value) >= 1e4)) {
    const texts = values.map((value) => short(value, 3));
    if (new Set(texts).size === texts.length) return texts;
  }
  const d = decimals(step);
  return values.map((value) => (value ? written(value, d) : '0'));
}

interface Axis {
  /** What it measures, without the unit. */
  readonly name: string;
  readonly unit: string;
  readonly low: number;
  readonly high: number;
  readonly log: boolean;
  /**
   * An amount read off it, with the unit: a digit finer than its ticks, or as
   * fine as `grain`, the step of what the reader moves.
   */
  full(value: number, grain?: number): string;
  /**
   * What a line is at the mark, with the unit. A line with written amounts,
   * of up to three decimals, keeps them all. One that was worked out has as
   * many as leave three figures, so 73.4871 is 73.5 as it is beside the plot.
   */
  onLine(value: number, points: readonly Point[], mark: number): string;
  /** An amount the answer gave, with the unit: as given, to four figures. */
  given(value: number): string;
}
/** How many decimals leave this many figures of an amount. */
const figures = (value: number, count: number) =>
  value ? Math.min(6, Math.max(0, count - 1 - Math.floor(Math.log10(Math.abs(value))))) : 0;
function axisOf(p: PlotItem, side: 'x' | 'y'): Axis {
  const title = (side === 'x' ? p.xTitle : p.yTitle) ?? '';
  const [low, high, log] =
    side === 'x' ? [p.xMin, p.xMax, !!p.logX] : [p.yMin, p.yMax, !!p.logY];
  // The unit is in brackets at the end. One letter there is the symbol of the
  // quantity, as in "Items (n)", unless it is a unit of one letter.
  const found = /\s\(([^()]+)\)\s*$/.exec(title)?.[1].trim() ?? '';
  const unit = /^[a-zA-Z]$/.test(found) && !'msgKVAWNJhLCF'.includes(found) ? '' : found;
  const name = unit ? title.replace(/\s*\([^()]+\)\s*$/, '').trim() : title.trim();
  const { step } = plotTicks(low, high, log);
  // A unit that is a word stands apart: 57 kt, but 45° and 30%.
  const tail = (unit && /^\p{L}/u.test(unit) ? ' ' : '') + unit;
  const full = (value: number, grain = 0) => {
    if (Math.abs(value) >= 1e6) return short(value, 4) + tail;
    // On a log axis the ticks have one figure.
    if (log) return written(Number(value.toPrecision(3)), 0, figures(value, 3)) + tail;
    const fine = Math.ceil(-Math.log10(step / 10) - 1e-9);
    const most = Math.max(fine, grain ? decimals(grain) : 0);
    return written(value, 0, Math.min(6, Math.max(0, most))) + tail;
  };
  const given = (value: number) =>
    (Math.abs(value) >= 1e6 ? short(value, 4) : written(value, 0, figures(value, 4))) + tail;
  const onLine = (value: number, points: readonly Point[], mark: number) => {
    if (Math.abs(value) >= 1e6) return full(value);
    const near = 1e-9 * Math.abs(points[points.length - 1][0] - points[0][0]);
    // At one of its points the amount is the one that was written there.
    const at = points.find(([px]) => Math.abs(px - mark) <= near);
    const own = decimals(at ? at[1] : 0);
    if (at && own <= 3) return written(at[1], 0, own) + tail;
    if (log) return full(value);
    const all = Math.max(...points.map(([, py]) => decimals(py)));
    const fine = Math.min(6, Math.max(0, Math.ceil(-Math.log10(step / 10) - 1e-9)));
    // Under a thousand a worked-out amount has a decimal, as people round it.
    const most = all <= 3 ? all : Math.max(figures(value, 3), Math.abs(value) < 1000 ? 1 : 0);
    return written(value, 0, Math.max(fine, most)) + tail;
  };
  return { name, unit, low, high, log, full, onLine, given };
}

/** What a line is at `x`: between two of its points, straight on the page. */
function valueAt(points: readonly Point[], x: number, p: PlotItem) {
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x1 === x) return y1;
    const next = points[i + 1];
    if (!next || (x1 - x) * (next[0] - x) > 0) continue;
    const [x2, y2] = next;
    const part = p.logX ? Math.log(x / x1) / Math.log(x2 / x1) : (x - x1) / (x2 - x1);
    return p.logY ? y1 * (y2 / y1) ** part : y1 + (y2 - y1) * part;
  }
  return undefined;
}
/** The corners of a region, as parts of the plot from its left and its top. */
function outline(points: readonly Point[], p: PlotItem): [number, number][] {
  const place = ([x, y]: Point): [number, number] => [
    along(x, p.xMin, p.xMax, p.logX),
    1 - along(y, p.yMin, p.yMax, p.logY),
  ];
  const steady = (way: number) =>
    points.every((at, i) => !i || (at[0] - points[i - 1][0]) * way > 0);
  const corners = points.map(place);
  if (steady(1) || steady(-1))
    corners.push([corners[corners.length - 1][0], 1], [corners[0][0], 1]);
  return corners;
}
function inside([x, y]: readonly number[], corners: readonly number[][]) {
  let within = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const [x1, y1] = corners[i];
    const [x2, y2] = corners[j];
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1)
      within = !within;
  }
  return within;
}
/** Which regions a point is in, in words. */
function whereIs(p: PlotItem, [x, y]: Point) {
  const { areas = [] } = p;
  if (!areas.length) return '';
  const at = [along(x, p.xMin, p.xMax, p.logX), 1 - along(y, p.yMin, p.yMax, p.logY)];
  const names = areas.flatMap(([name, points], i) =>
    inside(at, outline(points, p)) ? [name || 'area ' + (i + 1)] : []
  );
  if (names.length) return 'inside ' + names.join(' and ');
  return 'outside ' + (areas.length > 1 ? 'every area' : areas[0][0] || 'the area');
}
const nameOf = (name: string, what: string, i: number) => name || what + ' ' + (i + 1);
/** Each line at the mark, as far as it reaches there. */
function marked(p: PlotItem, y: Axis) {
  const { lines = [], mark } = p;
  if (mark === undefined) return [];
  return lines.map(([name, points], i) => {
    const value = valueAt(points, mark, p);
    const said = name || (lines.length > 1 ? 'Line ' + (i + 1) : y.name);
    return { name: said, value, text: value === undefined ? 'no value' : y.onLine(value, points, mark) };
  });
}
const markGrain = ({ slide, logX }: PlotItem) =>
  slide && slide[2] && !logX ? (slide[1] - slide[0]) / slide[2] : 0;
const sayMark = (p: PlotItem, x: Axis) => x.full(p.mark ?? 0, markGrain(p));
const said = (name: string, text: string) => (name ? name + ' ' : '') + text;

/** All that the plot shows, in plain words. */
export function describePlot(p: PlotItem): string {
  const { lines = [], areas = [], dots = [], rules = [], handle } = p;
  const x = axisOf(p, 'x');
  const y = axisOf(p, 'y');
  const out = [p.label + '.'];
  for (const [axis, word] of [
    [x, 'Across'],
    [y, 'Up'],
  ] as const)
    out.push(
      `${axis.name || word} from ${axis.given(axis.low)} to ${axis.given(axis.high)}${
        axis.log ? ', on a log scale' : ''
      }.`
    );
  const at = ([px, py]: Point) => `${y.given(py)} at ${x.given(px)}`;
  lines.forEach(([name, points], i) => {
    const title = 'Line ' + nameOf(name, 'number', i);
    const byHeight = [...points].sort((a, b) => a[1] - b[1]);
    out.push(
      points.length < 2
        ? `${title}: one point, ${at(points[0])}.`
        : `${title}: starts at ${at(points[0])}, ends at ${at(points[points.length - 1])}, lowest ${at(
            byHeight[0]
          )}, highest ${at(byHeight[byHeight.length - 1])}.`
    );
  });
  areas.forEach(([name, points], i) => {
    const xs = points.map((point) => point[0]);
    const ys = points.map((point) => point[1]);
    out.push(
      `Area ${nameOf(name, 'number', i)}: ${said(x.name, x.given(Math.min(...xs)))} to ${x.given(
        Math.max(...xs)
      )}, ${said(y.name, y.given(Math.min(...ys)))} to ${y.given(Math.max(...ys))}.`
    );
  });
  const place = (point: Point) =>
    `${said(x.name, x.given(point[0]))}, ${said(y.name, y.given(point[1]))}`;
  dots.forEach(([name, px, py], i) => {
    const where = whereIs(p, [px, py]);
    out.push(
      `Point ${nameOf(name, 'number', i)}: ${place([px, py])}${where && ', ' + where}.`
    );
  });
  rules.forEach(([name, side, value], i) => {
    const axis = side === 'x' ? x : y;
    out.push(
      `Line across ${nameOf(name, 'number', i)}: ${said(axis.name, axis.given(value))}.`
    );
  });
  if (handle) {
    const where = whereIs(p, handle);
    out.push(
      `${p.drag ? 'A handle to move' : 'A handle'}: ${place(handle)}${where && ', ' + where}.`
    );
  }
  if (p.mark !== undefined) {
    const values = marked(p, y).map(({ name, text }) => said(name, text));
    out.push(
      `Marked: ${said(x.name, sayMark(p, x))}${values.length ? ': ' + values.join(', ') : ''}.`
    );
  }
  return out.join(' ');
}

function shape<K extends keyof SVGElementTagNameMap>(tag: K, name = '') {
  const el = document.createElementNS(NS, tag);
  if (name) el.setAttribute('class', name);
  return el;
}
function part<K extends keyof HTMLElementTagNameMap>(tag: K, name: string) {
  const el = document.createElement(tag);
  el.className = name;
  return el;
}
/** Geometry is numbers of the host, to a tenth of a pixel. */
const px = (n: number) => String(Math.round(n * 10) / 10 || 0);
function place(el: Element, numbers: Record<string, number>) {
  for (const [key, value] of Object.entries(numbers)) el.setAttribute(key, px(value));
}
function attribute(el: Element, key: string, value?: string) {
  if (value === undefined) el.removeAttribute(key);
  else el.setAttribute(key, value);
}
/**
 * As many children of one kind as there is to draw. Those that stay are the
 * elements they were.
 */
function fit<E extends Element>(
  group: Element,
  count: number,
  make: (i: number) => E,
  same: (el: Element, i: number) => boolean = () => true
): E[] {
  while (group.children.length > count) group.lastElementChild?.remove();
  for (let i = 0; i < count; i++) {
    const old = group.children[i];
    if (old && same(old, i)) continue;
    const el = make(i);
    if (old) old.replaceWith(el);
    else group.append(el);
  }
  return Array.from(group.children) as E[];
}
/** The paint the answer chose, or the color of this place among the series. */
function color(el: HTMLElement | SVGElement, paint: PlotPaint | undefined, series?: number) {
  const own = paint?.startsWith('#');
  attribute(el, 'data-paint', own ? 'own' : paint);
  attribute(el, 'data-series', paint || series === undefined ? undefined : String(series));
  if (own && paint) el.style.setProperty('--own', paint);
  else el.style.removeProperty('--own');
}

type Box = [left: number, top: number, right: number, bottom: number];
const hits = (a: Box, boxes: readonly Box[]) =>
  boxes.some((b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]);
/** Whether a stretch of a line runs through a box. */
function crosses([left, top, right, bottom]: Box, [x1, y1, x2, y2]: readonly number[]) {
  let from = 0;
  let to = 1;
  for (const [far, low, high] of [
    [x2 - x1, left - x1, right - x1],
    [y2 - y1, top - y1, bottom - y1],
  ]) {
    if (!far) {
      if (low > 0 || high < 0) return false;
      continue;
    }
    from = Math.max(from, Math.min(low / far, high / far));
    to = Math.min(to, Math.max(low / far, high / far));
  }
  return from <= to;
}
/** Heights that keep their order and a gap between them, within two limits. */
function spread(wanted: readonly number[], gap: number, low: number, high: number) {
  const order = wanted.map((_, i) => i).sort((a, b) => wanted[a] - wanted[b]);
  const out = [...wanted];
  let next = low;
  for (const i of order) next = (out[i] = Math.max(out[i], next)) + gap;
  next = high;
  for (const i of order.reverse()) next = (out[i] = Math.min(out[i], next)) - gap;
  return out;
}

interface Name {
  text: string;
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
  kind: 'line' | 'area' | 'dot' | 'rule';
  paint?: PlotPaint;
  series?: number;
}
interface State {
  p: PlotItem;
  act: PlotAct;
  off: boolean;
  width: number;
  /** The plot on the page: its size, and the box the axes enclose. */
  frame: { width: number; left: number; top: number; across: number; down: number };
  /** The side of its point that the name of each dot is on. It keeps to it for as long as it is as good as any. */
  readonly sides: Map<string, number>;
  /** The steps the reader last asked for. An answer may round them away. */
  sent: { mark?: number; x?: number; y?: number };
  /**
   * The pointer that is down: how far from the handle it took hold, and the
   * steps it has asked for, which are ahead of the answer while it moves.
   */
  held?: { id: number; handle?: [dx: number, dy: number]; last: readonly number[] };
  readonly parts: ReturnType<typeof build>;
  measure(text: string, kind: string): number;
}
const states = new WeakMap<HTMLElement, State>();

function build(el: HTMLElement) {
  const figure = el.tagName === 'FIGURE';
  const title = part(figure ? 'figcaption' : 'div', 'xy-title');
  const yTitle = part('div', 'xy-y');
  const xTitle = part('div', 'xy-x');
  const pic = part('div', 'xy-pic');
  // Lines go from left to right on every page, and so do the arrow keys.
  pic.dir = 'ltr';
  const input = part('input', 'xy-slide');
  input.type = 'range';
  input.min = '0';
  input.step = '1';
  const svg = shape('svg', 'xy-svg');
  const drawn = shape('g');
  drawn.setAttribute('aria-hidden', 'true');
  const group = (name: string, parent: Element = drawn) =>
    parent.appendChild(shape('g', name));
  const grid = group('xy-grid');
  const field = drawn.appendChild(shape('svg', 'xy-field'));
  const areas = group('xy-areas', field);
  const lines = group('xy-lines', field);
  const rules = group('xy-rules');
  const ticks = group('xy-ticks');
  const dots = group('xy-dots');
  // The pole of the mark is under the names, which it would strike through.
  const mark = group('xy-mark');
  const pole = mark.appendChild(shape('line', 'xy-pole'));
  const points = group('xy-at', mark);
  const names = group('xy-names');
  const ends = group('xy-ends');
  const flag = group('xy-flag', ends);
  const flagBox = flag.appendChild(shape('rect'));
  const flagText = flag.appendChild(shape('text'));
  const knob = group('xy-knob', ends);
  knob.append(shape('circle', 'xy-ring'), shape('circle', 'xy-thumb'));
  // What a hand takes hold of is larger than what one sees.
  const handle = shape('g', 'xy-handle');
  handle.append(shape('circle', 'xy-reach'), shape('circle', 'xy-ring'), shape('circle', 'xy-grip'));
  // It measures words, so that names find room. No one sees or hears it.
  const probe = drawn.appendChild(shape('text'));
  probe.setAttribute('visibility', 'hidden');
  svg.append(drawn, handle);
  pic.append(input, svg);
  const key = part('div', 'xy-key');
  const read = part('div', 'xy-read');
  read.setAttribute('aria-hidden', 'true');
  const text = part('p', 'xy-said');
  el.classList.add('xy');
  el.replaceChildren(title, yTitle, pic, xTitle, key, read, text);
  return {
    title, yTitle, xTitle, pic, input, svg, grid, field, areas, lines, rules, ticks,
    dots, names, mark, ends, pole, points, flag, flagBox, flagText, knob, handle, probe,
    key, read, text,
  };
}

/** How wide words are on the page. Where nothing is laid out, about as wide. */
function measurer(probe: SVGTextElement) {
  const known = new Map<string, number>();
  return (text: string, kind: string) => {
    const key = kind + '\n' + text;
    const guess = text.length * (kind === 'xy-tick' ? 6.3 : 6.7);
    let width = known.get(key);
    if (width !== undefined) return width;
    probe.setAttribute('class', kind);
    probe.textContent = text;
    width =
      typeof probe.getComputedTextLength === 'function'
        ? probe.getComputedTextLength()
        : 0;
    probe.textContent = '';
    probe.removeAttribute('class');
    if (!(width > 0)) return guess;
    if (known.size > 400) known.clear();
    known.set(key, width);
    return width;
  };
}

/** Where a pointer is in the plot, as parts of its width and height. */
function reach(s: State, e: { clientX: number; clientY: number }) {
  const { width, left, top, across, down } = s.frame;
  const box = s.parts.svg.getBoundingClientRect();
  const scale = box.width ? width / box.width : 1;
  return [
    ((e.clientX - box.left) * scale - left) / across,
    1 - ((e.clientY - box.top) * scale - top) / down,
  ];
}
/** The step nearest to a part of the way along an axis. */
const stepAt = (part: number, count: number) =>
  Math.min(count, Math.max(0, Math.round(part * count)));
/** Parts of the way along the axis to parts of the way along the steps. */
function within(part: number, steps: readonly number[], low: number, high: number, log?: boolean) {
  const from = along(steps[0], low, high, log);
  const to = along(steps[1], low, high, log);
  return to > from ? (part - from) / (to - from) : 0;
}
function handleSteps(s: State): [number, number] {
  const { handle = [0, 0], grid = [0, 0, 0, 0, 0, 0] } = s.p;
  return [
    nearest(grid.slice(0, 3), handle[0], s.p.logX, s.sent.x),
    nearest(grid.slice(3), handle[1], s.p.logY, s.sent.y),
  ];
}
/** Ask for the handle at a step, unless it was `from` there. */
function moveHandle(s: State, nx: number, ny: number, from: readonly number[]) {
  const { grid } = s.p;
  if (!grid) return from;
  nx = Math.min(grid[2], Math.max(0, nx));
  ny = Math.min(grid[5], Math.max(0, ny));
  if (nx === from[0] && ny === from[1]) return from;
  s.sent.x = nx;
  s.sent.y = ny;
  s.act.drag?.(nx, ny);
  return [nx, ny];
}
function moveMark(s: State, n: number, from?: number) {
  if (n === from) return [n];
  s.sent.mark = n;
  s.act.mark?.(n);
  return [n];
}

function bind(s: State) {
  const { svg, input, handle } = s.parts;
  input.oninput = () => {
    if (!s.off && s.p.scrub) moveMark(s, input.valueAsNumber);
  };
  const follow = (e: PointerEvent) => {
    const { p, held } = s;
    if (!held || held.id !== e.pointerId) return;
    const [x, y] = reach(s, e);
    if (held.handle && p.grid) {
      const [dx, dy] = held.handle;
      held.last = moveHandle(
        s,
        stepAt(within(x - dx, p.grid, p.xMin, p.xMax, p.logX), p.grid[2]),
        stepAt(within(y - dy, p.grid.slice(3), p.yMin, p.yMax, p.logY), p.grid[5]),
        held.last
      );
    } else if (!held.handle && p.slide)
      held.last = moveMark(
        s,
        stepAt(within(x, p.slide, p.xMin, p.xMax, p.logX), p.slide[2]),
        held.last[0]
      );
  };
  svg.onpointerdown = (e) => {
    const { p } = s;
    if (s.off || s.held || !e.isPrimary || e.button) return;
    const grip = p.drag && e.target instanceof Element && handle.contains(e.target);
    if (!grip && !p.scrub) return;
    svg.setPointerCapture?.(e.pointerId);
    // Keep the focus where the keys work, and select no text.
    e.preventDefault();
    if (grip && p.handle) {
      const [x, y] = reach(s, e);
      // The handle keeps its distance from the pointer.
      s.held = {
        id: e.pointerId,
        handle: [
          x - along(p.handle[0], p.xMin, p.xMax, p.logX),
          y - along(p.handle[1], p.yMin, p.yMax, p.logY),
        ],
        last: handleSteps(s),
      };
      handle.focus({ preventScroll: true });
      return;
    }
    s.held = {
      id: e.pointerId,
      last: p.slide && p.mark !== undefined ? [nearest(p.slide, p.mark, p.logX, s.sent.mark)] : [],
    };
    input.focus({ preventScroll: true });
    follow(e);
  };
  svg.onpointermove = follow;
  svg.onpointerup = svg.onpointercancel = svg.onlostpointercapture = (e) => {
    if (s.held?.id === e.pointerId) s.held = undefined;
  };
  // No style keeps the page from scrolling under a finger on a shape.
  handle.addEventListener(
    'touchstart',
    (e) => {
      if (s.p.drag && !s.off && e.touches.length === 1 && e.cancelable) e.preventDefault();
    },
    { passive: false }
  );
  handle.onkeydown = (e) => {
    const { p } = s;
    if (s.off || !p.grid || e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey) return;
    const far = e.shiftKey ? 10 : 1;
    const [x, y] = handleSteps(s);
    const to: Record<string, [number, number]> = {
      ArrowLeft: [x - far, y],
      ArrowRight: [x + far, y],
      ArrowDown: [x, y - far],
      ArrowUp: [x, y + far],
      PageDown: [x, y - 10],
      PageUp: [x, y + 10],
      Home: [0, y],
      End: [p.grid[2], y],
    };
    if (!Object.hasOwn(to, e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    moveHandle(s, ...to[e.key], [x, y]);
  };
}

/**
 * Somewhere in a region where its name has room, clear of the other names:
 * as near as that allows to the middle of the part no other region shares.
 */
function roomIn(
  corners: readonly number[][],
  others: readonly (readonly number[][])[],
  size: readonly [number, number],
  boxes: readonly Box[],
  stretches: readonly (readonly number[])[],
  frame: State['frame']
): [number, number] | undefined {
  const { left, top, across, down } = frame;
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const [x1, x2, y1, y2] = [
    Math.max(0, Math.min(...xs)),
    Math.min(1, Math.max(...xs)),
    Math.max(0, Math.min(...ys)),
    Math.min(1, Math.max(...ys)),
  ];
  const [w, h] = [(size[0] + 8) / across / 2, (size[1] + 6) / down / 2];
  const places: { at: [number, number]; shared: number; fits: boolean; struck: boolean }[] = [];
  for (let i = 1; i < 16; i++)
    for (let j = 1; j < 12; j++) {
      const at: [number, number] = [x1 + ((x2 - x1) * i) / 16, y1 + ((y2 - y1) * j) / 12];
      if (!inside(at, corners)) continue;
      const [x, y] = at;
      const room = [
        [x - w, y - h],
        [x + w, y - h],
        [x - w, y + h],
        [x + w, y + h],
        [x, y - h],
        [x, y + h],
      ];
      const [cx, cy] = [left + x * across, top + y * down];
      // Well clear of the other names, so that each reads by itself.
      const box: Box = [cx - size[0] / 2 - 10, cy - size[1] / 2 - 7, cx + size[0] / 2 + 10, cy + size[1] / 2 + 7];
      const words: Box = [cx - size[0] / 2 - 2, cy - size[1] / 2, cx + size[0] / 2 + 2, cy + size[1] / 2];
      places.push({
        at,
        struck: stretches.some((stretch) => crosses(words, stretch)),
        shared: others.filter((other) => inside(at, other)).length,
        fits:
          !hits(box, boxes) &&
          room.every((c) => c[0] >= 0 && c[0] <= 1 && c[1] >= 0 && c[1] <= 1 && inside(c, corners)),
      });
    }
  const open = places.filter((place) => place.fits);
  if (!open.length) return undefined;
  const least = Math.min(...open.map((place) => place.shared));
  const own = places.filter((place) => place.shared === least);
  const middle = [0, 1].map((k) => own.reduce((sum, { at }) => sum + at[k], 0) / own.length);
  const far = ({ at }: (typeof open)[number]) =>
    Math.hypot((at[0] - middle[0]) * across, (at[1] - middle[1]) * down);
  // Where no line runs through the name, if there is such a place.
  const [best] = open
    .filter((place) => place.shared === least)
    .sort((a, b) => Number(a.struck) - Number(b.struck) || far(a) - far(b));
  return [left + best.at[0] * across, top + best.at[1] * down];
}

function paint(el: HTMLElement, s: State) {
  const { p, parts, measure } = s;
  const { lines = [], areas = [], dots = [], rules = [], handle, mark } = p;
  const x = axisOf(p, 'x');
  const y = axisOf(p, 'y');
  const off = s.off;

  parts.title.textContent = p.label;
  parts.yTitle.textContent = p.yTitle ?? '';
  parts.yTitle.hidden = !p.yTitle;
  parts.xTitle.textContent = p.xTitle ?? '';
  parts.xTitle.hidden = !p.xTitle;
  if (el.tagName !== 'FIGURE') {
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', p.label);
  }

  // The plot is as wide as its column, and its words keep their size.
  const width = Math.max(260, Math.round(s.width) || 360);
  const height = Math.round(Math.min(380, Math.max(220, width * 0.75)));
  const yTicks = plotTicks(p.yMin, p.yMax, p.logY);
  const yTexts = plotTickTexts(yTicks.values, yTicks.step);
  const xTicks = plotTicks(p.xMin, p.xMax, p.logX);
  const xTexts = plotTickTexts(xTicks.values, xTicks.step);
  const left = Math.ceil(Math.max(18, ...yTexts.map((text) => measure(text, 'xy-tick'))) + 9);
  // One line needs no name where the titles already say it.
  const alone =
    lines.length === 1 &&
    !areas.length &&
    (!lines[0][0] ||
      (p.label + ' ' + (p.yTitle ?? '')).toLowerCase().includes(lines[0][0].toLowerCase()));
  const named = alone ? [] : lines.map(([name], i) => [name, i] as const).filter(([name]) => name);
  const widest = Math.max(0, ...named.map(([name]) => measure(name, 'xy-name')));
  // Names at the ends of the lines, where they fit beside the plot.
  const direct = widest <= width * 0.3 && named.length * 15 <= height * 0.6;
  // Lines that only a key names also differ in dash, whatever their colors.
  const dash = (i: number) => (direct || !named.length || !i ? undefined : String(i));
  const last = xTexts[xTexts.length - 1] ?? '';
  const right = Math.ceil(
    Math.max(direct && named.length ? widest + 12 : 0, measure(last, 'xy-tick') / 2 + 2, 12)
  );
  // Room above for the flag of the mark, or for the name of a point at the top.
  const high = [...dots.map((dot) => dot[2]), ...(handle ? [handle[1]] : [])].some(
    (value) => along(value, p.yMin, p.yMax, p.logY) > 0.92
  );
  const top = mark !== undefined ? 32 : high ? 22 : 10;
  const bottom = 24;
  const across = width - left - right;
  const down = height - top - bottom;
  s.frame = { width, left, top, across, down };
  const X = (value: number) => left + along(value, p.xMin, p.xMax, p.logX) * across;
  const Y = (value: number) => top + (1 - along(value, p.yMin, p.yMax, p.logY)) * down;
  const shown = (value: number, axis: Axis) => {
    const part = along(value, axis.low, axis.high, axis.log);
    return part >= -1e-9 && part <= 1 + 1e-9;
  };

  parts.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  el.style.setProperty('--xy-left', left + 'px');
  el.style.setProperty('--xy-right', right + 'px');
  attribute(parts.svg, 'data-scrub', p.scrub && !off ? '' : undefined);
  // A line along the edge of the plot keeps its whole width.
  place(parts.field, { x: left - 2, y: top - 2, width: across + 4, height: down + 4 });
  parts.field.setAttribute('viewBox', `-2 -2 ${px(across + 4)} ${px(down + 4)}`);

  // The grid: a line for every tick, a darker one at the foot and at zero.
  const gridLines = fit(parts.grid, yTicks.values.length + xTicks.values.length + 1, () => shape('line'));
  yTicks.values.forEach((value, i) => {
    place(gridLines[i], { x1: left, x2: left + across, y1: Y(value), y2: Y(value) });
    attribute(gridLines[i], 'class', value === 0 && p.yMin < 0 ? 'xy-zero' : undefined);
  });
  xTicks.values.forEach((value, i) => {
    const line = gridLines[yTicks.values.length + i];
    place(line, { x1: X(value), x2: X(value), y1: top, y2: top + down + 4 });
    attribute(line, 'class', value === 0 && p.xMin < 0 ? 'xy-zero' : 'xy-up');
  });
  const foot = gridLines[gridLines.length - 1];
  place(foot, { x1: left, x2: left + across, y1: top + down, y2: top + down });
  foot.setAttribute('class', 'xy-foot');

  const tickTexts = fit(parts.ticks, yTexts.length + xTexts.length, () => shape('text', 'xy-tick'));
  yTexts.forEach((text, i) => {
    tickTexts[i].textContent = text;
    place(tickTexts[i], { x: left - 7, y: Y(yTicks.values[i]) + 4 });
    tickTexts[i].setAttribute('text-anchor', 'end');
  });
  // A name that would run into the one before it is left out.
  let free = -Infinity;
  xTexts.forEach((text, i) => {
    const el = tickTexts[yTexts.length + i];
    const half = measure(text, 'xy-tick') / 2;
    const at = Math.min(width - half - 1, Math.max(half + 1, X(xTicks.values[i])));
    const fits = at - half >= free;
    el.textContent = fits ? text : '';
    place(el, { x: at, y: top + down + 17 });
    el.setAttribute('text-anchor', 'middle');
    if (fits) free = at + half + 6;
  });

  // Regions and lines are cut off at the axes. Their numbers start there.
  const fx = (value: number) => along(value, p.xMin, p.xMax, p.logX) * across;
  const fy = (value: number) => (1 - along(value, p.yMin, p.yMax, p.logY)) * down;
  const outlines = areas.map(([, points]) => outline(points, p));
  fit(parts.areas, areas.length, () => shape('polygon')).forEach((el, i) => {
    el.setAttribute(
      'points',
      outlines[i].map(([ax, ay]) => px(ax * across) + ',' + px(ay * down)).join(' ')
    );
    color(el, areas[i][2]);
  });
  fit(
    parts.lines,
    lines.length,
    (i) => shape(lines[i][1].length > 1 ? 'polyline' : 'circle'),
    (el, i) => (el.localName === 'polyline') === lines[i][1].length > 1
  ).forEach((el, i) => {
    const [, points, tone] = lines[i];
    if (points.length > 1)
      el.setAttribute('points', points.map(([lx, ly]) => px(fx(lx)) + ',' + px(fy(ly))).join(' '));
    else place(el, { cx: fx(points[0][0]), cy: fy(points[0][1]), r: 3.5 });
    color(el, tone, i);
    attribute(el, 'data-dash', dash(i));
  });

  // Names go where they cover neither another name nor a line.
  const boxes: Box[] = [];
  const texts: Name[] = [];
  const stretches = lines.flatMap(([, points]) =>
    points.slice(1).map((to, i) => [X(points[i][0]), Y(points[i][1]), X(to[0]), Y(to[1])])
  );
  const flagText = mark === undefined ? '' : sayMark(p, x);
  const flagWide = measure(flagText, 'xy-flag') + 14;
  const flagAt = (at: number) => Math.min(width - flagWide - 1, Math.max(1, at - flagWide / 2));
  const box = (name: Name): Box => {
    const wide = measure(name.text, 'xy-name');
    const from = name.anchor === 'start' ? name.x : name.anchor === 'end' ? name.x - wide : name.x - wide / 2;
    return [from - 2, name.y - 11, from + wide + 2, name.y + 4];
  };
  const put = (name: Name) => {
    texts.push(name);
    boxes.push(box(name));
  };
  const fits = (name: Name) => {
    const b = box(name);
    // Not on the numbers of the axes.
    return b[0] >= left && b[2] <= width - 1 && b[1] >= 0 && b[3] <= top + down + 3 && !hits(b, boxes);
  };
  const clear = (name: Name) => fits(name) && !stretches.some((stretch) => crosses(box(name), stretch));
  // Nor, where there is a choice, on the edge of a region.
  const edges = outlines.flatMap((corners) =>
    corners.map(([ax, ay], i) => {
      const [bx, by] = corners[(i + 1) % corners.length];
      return [left + ax * across, top + ay * down, left + bx * across, top + by * down];
    })
  );
  const open = (name: Name) => clear(name) && !edges.some((edge) => crosses(box(name), edge));
  const best = (places: readonly Name[]) =>
    places.find(open) ?? places.find(clear) ?? places.find(fits) ?? places[0];

  // No name lies on a point or on the handle.
  const dotted = dots.filter(([, dx, dy]) => shown(dx, x) && shown(dy, y));
  for (const [, dx, dy] of dotted) boxes.push([X(dx) - 5, Y(dy) - 5, X(dx) + 5, Y(dy) + 5]);
  if (handle) boxes.push([X(handle[0]) - 12, Y(handle[1]) - 12, X(handle[0]) + 12, Y(handle[1]) + 12]);

  // A line across, with its name at its end.
  const ruled = rules.filter(([, side, value]) => shown(value, side === 'x' ? x : y));
  fit(parts.rules, ruled.length, () => shape('line')).forEach((el, i) => {
    const [name, side, value, tone] = ruled[i];
    const flat = side === 'y';
    const ends = flat
      ? { x1: left, x2: left + across, y1: Y(value), y2: Y(value) }
      : { x1: X(value), x2: X(value), y1: top, y2: top + down };
    place(el, ends);
    color(el, tone);
    // The names that follow keep off it. Its own is beside it.
    const span = [ends.x1, ends.y1, ends.x2, ends.y2];
    if (!name) return void stretches.push(span);
    const base = { text: name, kind: 'rule', paint: tone } as const;
    const [end, start] = [left + across - 3, left + 3];
    const [over, under] = [Y(value) - 5, Y(value) + 14];
    const beside = X(value) + 5 + measure(name, 'xy-name') <= left + across;
    const places: Name[] = flat
      ? [
          { ...base, x: end, y: over, anchor: 'end' },
          { ...base, x: end, y: under, anchor: 'end' },
          { ...base, x: start, y: over, anchor: 'start' },
          { ...base, x: start, y: under, anchor: 'start' },
        ]
      : // At the top, on the side with more room, or further down, or on the other side.
        [
          [0, beside],
          [15, beside],
          [30, beside],
          [0, !beside],
          [15, !beside],
          [30, !beside],
          [45, beside],
          [60, beside],
        ].map(([drop, after]) => ({
          ...base,
          x: X(value) + (after ? 5 : -5),
          y: top + 12 + Number(drop),
          anchor: after ? 'start' : 'end',
        }));
    put(best(places));
    stretches.push(span);
  });

  // The name of a line at its end, clear of the other names.
  if (direct && named.length) {
    const ends = named.map(([, i]) => {
      const points = lines[i][1];
      return points[points.length - 1];
    });
    const heights = spread(
      ends.map(([, ly]) => Math.min(top + down, Math.max(top, Y(ly))) + 4),
      14,
      top + 9,
      top + down + 3
    );
    named.forEach(([name, i], k) => {
      const wide = measure(name, 'xy-name');
      const from = Math.min(Math.max(left, X(ends[k][0])) + 7, width - wide - 1);
      put({ text: name, x: from, y: heights[k], anchor: 'start', kind: 'line', paint: lines[i][2], series: i });
    });
  }

  // Points, each with its name beside it where there is room. A name keeps off
  // the pole of the mark, which is nearly always at one of them, and off its
  // flag and its knob.
  const pole = mark === undefined ? undefined : [X(mark), top - 8, X(mark), top + down];
  const flags: Box[] = [];
  if (pole) {
    const [at, , , floor] = pole;
    const from = flagAt(at);
    flags.push([from, 2, from + flagWide, 24]);
    if (p.scrub) flags.push([at - 9, floor - 9, at + 9, floor + 9]);
  }
  /** How good a place is. A name that is already there needs a little less room, so that it does not go to and fro. */
  const worth = (name: Name, held: boolean): number => {
    const b = box(name);
    const slack = held ? 1.5 : 0;
    const words: Box = [b[0] + slack, b[1] + slack, b[2] - slack, b[3] - slack];
    const inPlot = b[0] >= left && b[2] <= width - 1 && b[1] >= 0 && b[3] <= top + down;
    if (!inPlot || hits(words, boxes) || hits(words, flags)) return 0;
    if (stretches.some((stretch) => crosses(words, stretch))) return pole && crosses(words, pole) ? 1 : 2;
    if (pole && crosses(words, pole)) return 3;
    return edges.some((edge) => crosses(words, edge)) ? 4 : 5;
  };
  const known = new Set<string>();
  fit(parts.dots, dotted.length, () => shape('circle')).forEach((el, i) => {
    const [name, dx, dy, tone] = dotted[i];
    place(el, { cx: X(dx), cy: Y(dy), r: 4.5 });
    color(el, tone);
    if (!name) return;
    const base = { text: name, kind: 'dot', paint: tone } as const;
    const beside = (x: number, y: number): Name => ({
      ...base,
      x: X(dx) + x,
      y: Y(dy) + y,
      anchor: x > 0 ? 'start' : x < 0 ? 'end' : 'middle',
    });
    // At its side, above and below it, by its corners, then a little further up or down.
    const places = [
      beside(8, 4), beside(-8, 4), beside(0, -9), beside(0, 18),
      beside(7, -7), beside(-7, -7), beside(7, 16), beside(-7, 16),
      beside(0, -15), beside(0, 24), beside(7, -15), beside(-7, -15), beside(7, 24), beside(-7, 24),
    ];
    let key = name;
    while (known.has(key)) key += ' ';
    known.add(key);
    const held = s.sides.get(key);
    const worths = places.map((place, k) => worth(place, k === held));
    const most = Math.max(...worths);
    const side = held !== undefined && worths[held] === most ? held : worths.indexOf(most);
    s.sides.set(key, side);
    put(places[side]);
  });
  for (const key of s.sides.keys()) if (!known.has(key)) s.sides.delete(key);

  // The name of a region inside it. One with no room goes into the key.
  // The row of values at the mark names the lines as well.
  const keyed: [name: string, kind: 'line' | 'area', paint: PlotPaint | undefined, series?: number][] =
    direct || mark !== undefined ? [] : named.map(([name, i]) => [name, 'line', lines[i][2], i]);
  areas.forEach(([name, , tone], i) => {
    if (!name) return;
    const at = roomIn(
      outlines[i],
      outlines.filter((_, k) => k !== i),
      [measure(name, 'xy-name'), 13],
      boxes,
      stretches,
      s.frame
    );
    if (at) put({ text: name, x: at[0], y: at[1] + 4, anchor: 'middle', kind: 'area', paint: tone });
    else keyed.push([name, 'area', tone]);
  });

  fit(parts.names, texts.length, () => shape('text', 'xy-name')).forEach((el, i) => {
    const name = texts[i];
    el.textContent = name.text;
    place(el, { x: name.x, y: name.y });
    el.setAttribute('text-anchor', name.anchor);
    el.setAttribute('data-kind', name.kind);
    color(el, name.paint, name.series);
  });

  // The mark: a pole with its place on a flag, and a point on every line.
  const values = marked(p, y);
  for (const group of [parts.mark, parts.ends])
    attribute(group, 'display', mark === undefined ? 'none' : undefined);
  if (mark !== undefined) {
    const at = X(mark);
    place(parts.pole, { x1: at, x2: at, y1: top - 8, y2: top + down });
    const from = flagAt(at);
    parts.flagText.textContent = flagText;
    place(parts.flagBox, { x: from, y: 2, width: flagWide, height: 22, rx: 6 });
    place(parts.flagText, { x: from + flagWide / 2, y: 17 });
    parts.flagText.setAttribute('text-anchor', 'middle');
    const on = values
      .map(({ value }, i) => [value, i] as const)
      .filter((pair): pair is readonly [number, number] => pair[0] !== undefined && shown(pair[0], y));
    fit(parts.points, on.length, () => shape('circle')).forEach((el, k) => {
      place(el, { cx: at, cy: Y(on[k][0]), r: 4.5 });
      color(el, lines[on[k][1]][2], on[k][1]);
    });
    attribute(parts.knob, 'display', p.scrub && !off ? undefined : 'none');
    for (const [circle, r] of [
      [parts.knob.children[0], 11],
      [parts.knob.children[1], 6.5],
    ] as const)
      place(circle, { cx: at, cy: top + down, r });
  }

  // The handle is a slider both ways, for a hand and for the arrow keys.
  const { handle: grip, input } = parts;
  attribute(grip, 'display', handle ? undefined : 'none');
  const movable = !!handle && !!p.drag && !off;
  attribute(grip, 'tabindex', movable ? '0' : undefined);
  attribute(grip, 'data-move', movable ? '' : undefined);
  if (handle) {
    for (const [circle, r] of [
      [grip.children[0], 18],
      [grip.children[1], 13],
      [grip.children[2], 8],
    ] as const)
      place(circle, { cx: X(handle[0]), cy: Y(handle[1]), r });
    const grain = (at: number) =>
      p.grid && p.grid[at + 2] && !(at ? p.logY : p.logX)
        ? (p.grid[at + 1] - p.grid[at]) / p.grid[at + 2]
        : 0;
    const where = whereIs(p, handle);
    const words: Record<string, string | undefined> = p.drag
      ? {
          role: 'slider',
          'aria-roledescription': '2D slider',
          'aria-label': p.label,
          'aria-valuemin': '0',
          'aria-valuemax': String(p.grid?.[2] ?? 0),
          'aria-valuenow': String(handleSteps(s)[0]),
          'aria-valuetext':
            said(x.name, x.full(handle[0], grain(0))) +
            ', ' +
            said(y.name, y.full(handle[1], grain(3))) +
            (where && ', ' + where),
          'aria-disabled': off ? 'true' : undefined,
        }
      : {};
    for (const key of [
      'role',
      'aria-roledescription',
      'aria-label',
      'aria-valuemin',
      'aria-valuemax',
      'aria-valuenow',
      'aria-valuetext',
      'aria-disabled',
    ])
      attribute(grip, key, words[key]);
  }

  // A range input, out of sight, answers the keys and assistive technology.
  input.hidden = !p.scrub;
  input.disabled = off || !p.scrub;
  if (p.scrub && p.slide && mark !== undefined) {
    input.max = String(p.slide[2]);
    input.value = String(nearest(p.slide, mark, p.logX, s.sent.mark));
    input.setAttribute('aria-label', said(x.name && x.name + ',', p.label));
    input.setAttribute(
      'aria-valuetext',
      [sayMark(p, x), ...values.map(({ name, text }) => said(name, text))].join(', ')
    );
  }

  // A key for what has no name in the plot.
  parts.key.hidden = !keyed.length;
  fit(parts.key, keyed.length, () => part('span', '')).forEach((el, i) => {
    const [name, kind, tone, series] = keyed[i];
    el.textContent = name;
    el.setAttribute('data-kind', kind);
    color(el, tone, series);
    attribute(el, 'data-dash', series === undefined ? undefined : dash(series));
  });

  // What the lines are at the mark, in a row below.
  parts.read.hidden = mark === undefined;
  if (mark !== undefined) {
    const cells = fit(parts.read, values.length + 1, () => {
      const cell = part('span', '');
      cell.append(part('span', ''), part('b', ''));
      return cell;
    });
    const write = (cell: HTMLElement, name: string, value: string) => {
      cell.children[0].textContent = name;
      cell.children[1].textContent = value;
    };
    write(cells[0], x.name, sayMark(p, x));
    cells[0].className = 'xy-where';
    values.forEach(({ name, value, text }, i) => {
      write(cells[i + 1], name, value === undefined ? '–' : text);
      color(cells[i + 1], lines[i][2], i);
      attribute(cells[i + 1], 'data-dash', dash(i));
    });
  }
  parts.text.textContent = describePlot(p);
}

/**
 * Draw a plot into an element the caller owns, a `figure` or a `div`, and
 * draw it again there whenever the answer changes. `act` hears what the
 * reader did, in steps of `slide` and `grid`.
 */
export function drawPlot(
  el: HTMLElement,
  p: PlotItem,
  act: PlotAct = {},
  options: { readonly disabled?: boolean } = {}
): void {
  let s = states.get(el);
  if (!s || s.parts.pic.parentElement !== el) {
    const parts = build(el);
    const state: State = (s = {
      p,
      act,
      off: false,
      width: parts.pic.clientWidth,
      frame: { width: 360, left: 0, top: 0, across: 1, down: 1 },
      sides: new Map(),
      sent: {},
      parts,
      measure: measurer(parts.probe),
    });
    states.set(el, state);
    bind(state);
    if (typeof ResizeObserver !== 'undefined' && typeof WeakRef !== 'undefined') {
      // It is drawn again when its column changes, also one it was put in
      // after it was drawn. The watcher holds on to nothing, so that a plot
      // which left the page for good can go.
      const ref = new WeakRef(el);
      new ResizeObserver(() => {
        const el = ref.deref();
        const state = el && states.get(el);
        const width = state?.parts.pic.clientWidth;
        if (!el || !state || !width || width === state.width) return;
        state.width = width;
        paint(el, state);
      }).observe(parts.pic);
    }
  }
  s.p = p;
  s.act = act;
  s.off = !!options.disabled || !!p.disabled;
  s.width = s.parts.pic.clientWidth || s.width;
  paint(el, s);
}
