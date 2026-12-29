// A plot: lines, regions and points on two numeric axes. The guest has
// already chosen the axes and every step a reader can take, so this file only
// draws. It builds its elements once and moves them afterwards: the slider,
// the handle and the picture are the same ones from frame to frame.

import { moneyIn } from './money.js';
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
/** A point of a line, or a place between two of them where it has no value. */
type Sample = readonly [x: number, y: number | null];
/** A line or a region: its name, its points and the paint the answer chose. */
export type PlotSeries<P extends Sample = Point> = readonly [
  name: string,
  points: readonly P[],
  paint?: PlotPaint
];
/** A number of an axis to write there, or one with the words to write instead. */
type Tick = number | readonly [at: number, text: string];
type Way = readonly [from: number, to: number, steps: number, step?: number];
export interface PlotItem {
  readonly label: string;
  /** What the axes measure, with the unit in brackets at the end. */
  readonly xTitle?: string;
  readonly yTitle?: string;
  /**
   * Up to 12 lines of 1 to 256 points each, with 1,536 points in total.
   * One point is drawn as a dot. A null y leaves a gap in the line.
   */
  readonly lines?: readonly PlotSeries<Sample>[];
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
  /**
   * A bracket at the mark, from one line to another, with the second less the
   * first in its name. Each is a place in `lines` or, counted on after the
   * last of them, in `rules`.
   */
  readonly gap?: readonly [from: number, to: number, name: string];
  /** Where the axes begin and end. On a log axis both are above zero. */
  readonly xMin: number;
  readonly xMax: number;
  readonly yMin: number;
  readonly yMax: number;
  /** The ticks of an axis where the answer chose them, in order. */
  readonly xTicks?: readonly Tick[];
  readonly yTicks?: readonly Tick[];
  readonly logX?: true;
  readonly logY?: true;
  /** The reader can slide the mark. */
  readonly scrub?: true;
  /**
   * Where it goes: its first place, its last, and the steps between them.
   * They are evenly apart, or with a `step` on the whole numbers of it that
   * are between the two ends.
   */
  readonly slide?: Way;
  /** The reader can drag the handle. */
  readonly drag?: true;
  /** Where it goes, as for the mark: across, then up. A step of zero is none. */
  readonly grid?: readonly [
    fromX: number,
    toX: number,
    stepsX: number,
    fromY: number,
    toY: number,
    stepsY: number,
    stepX?: number,
    stepY?: number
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

/** As far off an axis as a place is taken to be. Past this, sums of places overflow. */
const farthest = 1e100;
/** How far along an axis an amount is, from 0 to 1. One far off the axis is far off it on its own side. */
function along(value: number, low: number, high: number, log?: boolean) {
  const from = log ? Math.log(low) : low;
  const part = ((log ? Math.log(Math.max(value, Number.MIN_VALUE)) : value) - from) / ((log ? Math.log(high) : high) - from);
  return Number.isNaN(part) ? 0 : Math.min(farthest, Math.max(-farthest, part));
}
/** The places of a handle across, or up. */
const wayAcross = ([from, to, count, , , , step]: NonNullable<PlotItem['grid']>): Way => [from, to, count, step];
const wayUp = ([, , , from, to, count, , step]: NonNullable<PlotItem['grid']>): Way => [from, to, count, step];
/**
 * The amount at step `n` of `count` between two ends: evenly apart, or on the
 * whole numbers of a `step`. The guest has the same.
 */
export function plotPlace(from: number, to: number, count: number, n: number, log?: boolean, step?: number) {
  n = Math.round(n);
  if (!(n > 0) || count < 1) return from;
  if (n >= count) return to;
  if (step) return Math.min(to, Math.max(from, tidy((Math.floor(from / step + 1e-9) + n) * step)));
  return log
    ? Number((from * (to / from) ** (n / count)).toPrecision(4))
    : tidy(from + ((to - from) * n) / count);
}
/** The step nearest to an amount. `held` wins where it is as near. */
function nearest(way: Way, value: number, log?: boolean, held?: number) {
  const [from, to, count, step] = way;
  if (held !== undefined && plotPlace(from, to, count, held, log, step) === value) return held;
  if (count < 1 || !(to > from)) return 0;
  const n = Math.min(count, Math.max(0, Math.round(step ? value / step - Math.floor(from / step + 1e-9) : along(value, from, to, log) * count)));
  if (!step) return n;
  // An end is less than a step from the place next to it.
  const off = (n: number) => Math.abs(plotPlace(from, to, count, n, log, step) - value);
  return [n - 1, n + 1].reduce((best, k) => (k >= 0 && k <= count && off(k) < off(best) ? k : best), n);
}
/** The step nearest to a part of the way along an axis. */
function stepAt(way: Way, part: number, low: number, high: number, log?: boolean) {
  const [from, to, count, step] = way;
  if (step) return nearest(way, low + part * (high - low));
  const [start, end] = [from, to].map((value) => along(value, low, high, log));
  return Math.min(count, Math.max(0, Math.round((end > start ? (part - start) / (end - start) : 0) * count)));
}

/**
 * The step between the round numbers of an axis: one that has both ends
 * among three to six of them, as the guest leaves an axis it chose itself, or
 * among seven, or else the smallest that leaves six at most.
 */
function stride(low: number, high: number) {
  let least: number | undefined;
  let seven: number | undefined;
  // An eighth of the smallest numbers is zero. This ends for any two that are apart, at a step longer than the axis.
  for (let k = Math.max(-323, Math.floor(Math.log10((high - low) / 8))); ; k++)
    for (const m of [1, 2, 2.5, 5]) {
      const step = m * Number('1e' + k);
      if (step > high - low) return seven ?? least ?? step;
      const count = Math.floor(high / step + 1e-9) - Math.ceil(low / step - 1e-9) + 1;
      if (count > 7) continue;
      const whole = (value: number) =>
        Math.abs(value / step - Math.round(value / step)) < 1e-9;
      const both = whole(low) && whole(high);
      if (count > 6) {
        if (both) seven ??= step;
        continue;
      }
      least ??= step;
      if (count > 2 && both) return step;
    }
}
/**
 * Round values along an axis, lowest first, and how far apart they are. An
 * axis whose ends are a rounding error apart has one value, and no step.
 */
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
    const apart = values.length > 0 && values.every((value, i) => !i || value > values[i - 1]);
    return apart ? { values, step } : { values: [low], step: 0 };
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
/** An amount with its thousands apart. A year, `years`, has none: 2005. */
function written(value: number, least: number, most = least, years = false) {
  const plain = years && Math.abs(value) < 1e4;
  const key = least + ' ' + most + (plain ? ' year' : '');
  let format = formats.get(key);
  if (!format)
    formats.set(
      key,
      (format = new Intl.NumberFormat('en-US', {
        minimumFractionDigits: least,
        maximumFractionDigits: most,
        useGrouping: !plain,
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
export function plotTickTexts(values: readonly number[], step: number, years = false) {
  if (!step) return values.map((value) => short(value, 3));
  if (values.some((value) => Math.abs(value) >= 1e4)) {
    const texts = values.map((value) => short(value, 3));
    if (new Set(texts).size === texts.length) return texts;
  }
  const d = decimals(step);
  return values.map((value) => (value ? written(value, d, d, years) : '0'));
}

const placeOf = (tick: Tick) => (typeof tick === 'number' ? tick : tick[0]);
/** A number with every decimal it was written with, up to six. */
const plain = (value: number, years = false) => (value ? written(value, 0, 6, years) : '0');
/** The ticks the answer chose, each as it wrote it. */
function chosenTicks(ticks: readonly Tick[], wide = Infinity, measure = (text: string) => text.length, years = false) {
  const values = ticks.map(placeOf);
  let texts = values.map((value) => plain(value, years));
  if (values.some((value) => Math.abs(value) >= 1e4)) {
    const few = values.map((value) => short(value, 3));
    if (values.every((value) => Number(value.toPrecision(3)) === value)) texts = few;
  }
  // Words with no room beside the plot give way to the number.
  return {
    values,
    texts: texts.map((text, i) => {
      const tick = ticks[i];
      return typeof tick !== 'number' && measure(tick[1]) <= wide ? tick[1] : text;
    }),
  };
}
/**
 * What the ticks of an axis say at an end that none of them is on. An end
 * that was worked out, with more decimals than one would read, says nothing.
 */
function endText(value: number, values: readonly number[], step: number, years: boolean) {
  if (!step || Math.max(...values.map(Math.abs), Math.abs(value)) >= 1e4)
    return Number(value.toPrecision(3)) === value ? short(value, 3) : '';
  const [own, theirs] = [decimals(value), decimals(step)];
  if (own > theirs + 1 || tidy(Number(value.toFixed(own))) !== tidy(value)) return '';
  const digits = Math.max(own, theirs);
  return value ? written(value, digits, digits, years) : '0';
}
/** What makes "year" a part of an amount: "Cost per year", "Income by year", "Year-end balance", "Year 1 sales". */
const yearly = /(?:\b(?:per|by|an?|each|every|this|last|next|first|of|over|the|in)\s*|[/-])year\b|\byear(?:-|\s+(?:\d|to\b|on\b|over\b|end\b))/i;
/**
 * Whether an axis holds years: its name says so, or it has no unit and every
 * tick is a whole number that is a year of our time. An amount of something
 * else in that range is told by its unit.
 */
function holdsYears(p: PlotItem, side: 'x' | 'y') {
  const [title = '', low, high, log, chosen] =
    side === 'x' ? [p.xTitle, p.xMin, p.xMax, p.logX, p.xTicks] : [p.yTitle, p.yMin, p.yMax, p.logY, p.yTicks];
  if (log) return false;
  // Years are no unit here: they may be counted from any start, as in "Age (years)", so there the ticks tell.
  const said = title.replace(/\s*\((?:years?|yrs?|ad|ce)\)\s*$/i, '');
  if (/\([^()]*\)\s*$/.test(said)) return false;
  // "Year", "Year built", "Model year".
  if (/\byear\b/i.test(said) && !yearly.test(said)) return true;
  // A unit can also be after a comma or "in".
  if (/,|\bin\s+\S+\s*$/.test(said) || yearly.test(said)) return false;
  const ticks = chosen?.length ? chosen.map(placeOf) : plotTicks(low, high).values;
  return ticks.length > 1 && ticks.every((at) => Number.isInteger(at) && at >= 1500 && at <= 2200);
}

/**
 * The ticks of an axis and what they say: those the answer chose, or round
 * ones. An end the answer gave that is not round has its figure as well, where
 * `room` finds enough between it and the tick next to it.
 */
function ticksOf(
  [low, high, log]: readonly [low: number, high: number, log?: boolean],
  chosen: readonly Tick[] | undefined,
  years: boolean,
  room: (part: number, near: number, text: string, other: string) => boolean = () => true,
  wide?: number,
  measure?: (text: string) => number
) {
  if (chosen?.length) return chosenTicks(chosen, wide, measure, years);
  const { values, step } = plotTicks(low, high, log);
  const texts = plotTickTexts(values, step, years);
  for (const [end, at] of [
    [low, 0],
    [high, 1],
  ] as const) {
    const next = at ? values.length - 1 : 0;
    const near = along(values[next], low, high, log);
    if (Math.abs(near - at) < 1e-6) continue;
    const text = endText(end, values, step, years);
    if (!text || !room(at, near, text, texts[next])) continue;
    values.splice(at ? values.length : 0, 0, end);
    texts.splice(at ? texts.length : 0, 0, text);
  }
  return { values, texts };
}

/**
 * An amount in words. One as far off as the guest lets a place be may be more
 * than that: e^300 is cut off there.
 */
const past = (value: number, text: string) =>
  Math.abs(value) < farthest * (1 - 1e-9) ? text : (value < 0 ? 'under ' : 'over ') + text;

interface Axis {
  /** What it measures, without the unit. */
  readonly name: string;
  readonly unit: string;
  readonly low: number;
  readonly high: number;
  readonly log: boolean;
  /** Its amounts are money. */
  readonly money?: boolean;
  /** Its amounts are years. */
  readonly years: boolean;
  /**
   * An amount read off it, with the unit: a digit finer than its ticks, or as
   * fine as `grain`, the step of what the reader moves. Money keeps every
   * decimal where the reader sets it, `own`.
   */
  full(value: number, grain?: number, own?: boolean): string;
  /**
   * What a line is at the mark, with the unit. A line with written amounts,
   * of up to three decimals, keeps them all. One that was worked out has as
   * many as leave three figures, so 73.4871 is 73.5 as it is beside the plot.
   */
  onLine(value: number, points: readonly Point[], mark: number): string;
  /** How far one amount is from another, with the unit and so many decimals. */
  apart(value: number, fine: number): string;
  /** An amount the answer gave, with the unit: as given, to four figures. */
  given(value: number, own?: boolean): string;
}
// Words that say how an amount was come by, or how to read it.
const remarks =
  /^(typical|average|avg|mean|median|estimated?|est|approx\w*|roughly|about|actual|measured|expected|assumed|projected|predicted|illustrative|simplified|example|relative|normali[sz]ed|adjusted|smoothed|log|logarithmic|linear|higher|lower|worst|best|only|optional|not)\.?$/i;
/** Whether what is in brackets after a name can be a unit, read after an amount. */
function measures(text: string) {
  // One letter is the symbol of the quantity, as in "Items (n)", unless it is a unit of one letter.
  if (/^[a-zA-Z]$/.test(text)) return 'msgKVAWNJhLCF'.includes(text);
  // A number, a range, a condition or a list, but not "1/s".
  if (/[=<>≈~,;:?]|\d\s*(?:–|-|to)\s*\d/.test(text) || /^(?![1]\/\p{L})[×x+-]?\d/u.test(text) || /^p\d+$/i.test(text)) return false;
  const words = text.split(/\s+/);
  if (words.length > 5 || remarks.test(words[0])) return false;
  // One word alone that tells what kind, such as "calibrated" or "seasonal".
  return !/^(?!.*(?:pascal|hundred)$)\p{L}{4,}(?:ed|al|ive|ly|ic|est|ous)$/iu.test(text);
}
/** How many decimals leave this many figures of an amount. */
const figures = (value: number, count: number) =>
  value ? Math.min(6, Math.max(0, count - 1 - Math.floor(Math.log10(Math.abs(value))))) : 0;
function axisOf(p: PlotItem, side: 'x' | 'y'): Axis {
  const title = (side === 'x' ? p.xTitle : p.yTitle) ?? '';
  const [low, high, log] =
    side === 'x' ? [p.xMin, p.xMax, !!p.logX] : [p.yMin, p.yMax, !!p.logY];
  // The unit is in brackets at the end, unless what is there is something else.
  // A currency alone is a unit without a name.
  const alone = /^\S+$/.test(title.trim()) && moneyIn(title, String);
  const found = alone ? title.trim() : /\s\(([^()]+)\)\s*$/.exec(title)?.[1].trim() ?? '';
  const years = holdsYears(p, side);
  const measured = measures(found);
  // 2005 is a year, and not 2005 years.
  const unit = measured && !(years && /^y(?:ea)?rs?$/i.test(found)) ? found : '';
  const name = alone ? '' : measured ? title.replace(/\s*\([^()]+\)\s*$/, '').trim() : title.trim();
  const { step } = plotTicks(low, high, log);
  // A unit that is a word stands apart: 57 kt, but 45° and 30%.
  const tail = (unit && /^\p{L}/u.test(unit) ? ' ' : '') + unit;
  // The sign of a currency is before the number, wherever that comes from.
  const money = moneyIn(unit, (size) => (size >= 1e6 ? short(size, 4) : written(size, 0, figures(size, 4))), 1e6);
  if (money) {
    const cost = (value: number, own?: boolean) => past(value, money.write(value, own) + money.after);
    return {
      name, unit, low, high, log, years, money: true,
      given: cost,
      full: (value, _, own) => cost(value, own),
      onLine: (value) => cost(value),
      // Beside whole amounts the difference is one too.
      apart: (value, fine) => cost(fine ? value : Math.round(value)),
    };
  }
  const full = (value: number, grain = 0) => {
    if (Math.abs(value) >= 1e6) return past(value, short(value, 4) + tail);
    // On a log axis the ticks have one figure.
    if (log) return written(Number(value.toPrecision(3)), 0, figures(value, 3)) + tail;
    const fine = Math.ceil(-Math.log10(step / 10) - 1e-9);
    const most = Math.max(fine, grain ? decimals(grain) : 0);
    return written(value, 0, Math.min(6, Math.max(0, most)), years) + tail;
  };
  const given = (value: number) =>
    past(value, (Math.abs(value) >= 1e6 ? short(value, 4) : written(value, 0, figures(value, 4), years)) + tail);
  const onLine = (value: number, points: readonly Point[], mark: number) => {
    if (Math.abs(value) >= 1e6) return full(value);
    const near = 1e-9 * Math.abs(points[points.length - 1][0] - points[0][0]);
    // At one of its points the amount is the one that was written there.
    const at = points.find(([px]) => Math.abs(px - mark) <= near);
    const own = decimals(at ? at[1] : 0);
    if (at && own <= 3) return written(at[1], 0, own, years) + tail;
    if (log) return full(value);
    const all = Math.max(...points.map(([, py]) => decimals(py)));
    const fine = Math.min(6, Math.max(0, Math.ceil(-Math.log10(step / 10) - 1e-9)));
    // Under a thousand a worked-out amount has a decimal, as people round it.
    const most = all <= 3 ? all : Math.max(figures(value, 3), Math.abs(value) < 1000 ? 1 : 0);
    return written(value, 0, Math.max(fine, most), years) + tail;
  };
  const apart = (value: number, fine: number) =>
    past(value, (Math.abs(value) >= 1e6 ? short(value, 4) : written(value, 0, fine)) + tail);
  return { name, unit, low, high, log, years, full, onLine, given, apart };
}

/** The points of a line that have a value. */
const known = (points: readonly Sample[]) => points.filter((point): point is Point => point[1] !== null);
/** A line in as many pieces as its gaps leave. */
function pieces(points: readonly Sample[]) {
  const out: Point[][] = [[]];
  for (const [x, y] of points)
    if (y !== null) out[out.length - 1].push([x, y]);
    else if (out[out.length - 1].length) out.push([]);
  return out.filter((piece) => piece.length);
}
/** What a line is at `x`: between two of its points, straight on the page. In a gap it is nothing. */
const valueAt = (points: readonly Sample[], x: number, p: PlotItem) =>
  pieces(points)
    .map((piece) => valueOn(piece, x, p))
    .find((value) => value !== undefined);
function valueOn(points: readonly Point[], x: number, p: PlotItem) {
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    if (x1 === x) return y1;
    const next = points[i + 1];
    // At a point it is what the point says, also after one so far off that a sum with it would round this one away.
    if (next?.[0] === x) return next[1];
    if (!next || (x1 - x) * (next[0] - x) > 0) continue;
    const [x2, y2] = next;
    const part = p.logX ? Math.log(x / x1) / Math.log(x2 / x1) : (x - x1) / (x2 - x1);
    return p.logY ? y1 * (y2 / y1) ** part : y1 + (y2 - y1) * part;
  }
  return undefined;
}
/** The points of a line, as parts of the plot from its left and its top. */
const placed = (points: readonly Point[], p: PlotItem) =>
  points.map(([x, y]): [number, number] => [along(x, p.xMin, p.xMax, p.logX), 1 - along(y, p.yMin, p.yMax, p.logY)]);
/** The corners of a region, in the same way. */
function outline(points: readonly Point[], p: PlotItem): [number, number][] {
  const steady = (way: number) =>
    points.every((at, i) => !i || (at[0] - points[i - 1][0]) * way > 0);
  const corners = placed(points, p);
  if (steady(1) || steady(-1))
    corners.push([corners[corners.length - 1][0], 1], [corners[0][0], 1]);
  return corners;
}
function inside([x, y]: readonly number[], corners: readonly (readonly number[])[]) {
  let within = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const [x1, y1] = corners[i];
    const [x2, y2] = corners[j];
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1)
      within = !within;
  }
  return within;
}
/** The crossing test treats opposite edges differently. Name the boundary first. */
function onBoundary([x, y]: Point, corners: readonly Point[]) {
  // Allow for roundoff in fractions of the axes, including on a log scale.
  const epsilon = 8 * Number.EPSILON;
  return corners.some(([ax, ay], i) => {
    const [bx, by] = corners[(i + 1) % corners.length];
    // Stay on the segment, even when its two ends coincide.
    if (x < Math.min(ax, bx) - epsilon || x > Math.max(ax, bx) + epsilon) return false;
    if (y < Math.min(ay, by) - epsilon || y > Math.max(ay, by) + epsilon) return false;
    const dx = bx - ax;
    const dy = by - ay;
    return Math.abs((x - ax) * dy - (y - ay) * dx) <= epsilon * (Math.abs(dx) + Math.abs(dy));
  });
}
/** Which regions a point is in, in words. */
function whereIs(p: PlotItem, [x, y]: Point) {
  const { areas = [] } = p;
  if (!areas.length) return '';
  const at: Point = [along(x, p.xMin, p.xMax, p.logX), 1 - along(y, p.yMin, p.yMax, p.logY)];
  const names: string[] = [];
  const edges: string[] = [];
  areas.forEach(([name, points], i) => {
    const corners = outline(points, p);
    const title = name || 'area ' + (i + 1);
    if (onBoundary(at, corners)) edges.push(title);
    else if (inside(at, corners)) names.push(title);
  });
  const places: string[] = [];
  if (names.length) places.push('inside ' + names.join(' and '));
  if (edges.length) places.push('on the boundary of ' + edges.join(' and '));
  if (places.length) return places.join(', ');
  return 'outside ' + (areas.length > 1 ? 'every area' : areas[0][0] || 'the area');
}
const nameOf = (name: string, what: string, i: number) => name || what + ' ' + (i + 1);
/** Whether a line goes straight up. It has a stretch of values at one x and none anywhere else, so it says nothing at the mark. */
const upright = (points: readonly Sample[]) =>
  points.length > 1 && points.every((point) => point[0] === points[0][0]);
/** What a line is at the mark, in words. On its way to a point that is cut off it is more than the line there says. */
function lineText(y: Axis, value: number, points: readonly Point[], mark: number) {
  const text = y.onLine(value, points, mark);
  const cut = points.some(
    ([px, py], i) => past(py, '') && [points[i - 1], points[i + 1]].some((other) => other && (other[0] - mark) * (px - mark) < 0)
  );
  return !cut || past(value, '') ? text : (value < 0 ? 'under ' : 'over ') + text;
}
/** Each line at the mark, as far as it reaches there, with its place among the lines. */
function marked(p: PlotItem, y: Axis) {
  const { lines = [], mark } = p;
  if (mark === undefined) return [];
  return lines.flatMap(([name, points], i) => {
    if (upright(points)) return [];
    const value = valueAt(points, mark, p);
    const said = name || (lines.length > 1 ? 'Line ' + (i + 1) : y.name);
    return [{ i, name: said, value, text: value === undefined ? 'no value' : lineText(y, value, known(points), mark) }];
  });
}
/**
 * The bracket at the mark: where it goes from and to, and the second less the
 * first as words, as fine as the two are written beside it. There is none
 * where one of the two has no value or is cut off as too far away.
 */
function gapAt(p: PlotItem, y: Axis) {
  const { lines = [], rules = [], gap, mark } = p;
  if (!gap || mark === undefined) return undefined;
  const ends = gap.slice(0, 2).map((at) => {
    const line = lines[Number(at)];
    const rule = rules[Number(at) - lines.length];
    const value = line ? valueAt(line[1], mark, p) : rule?.[1] === 'y' ? rule[2] : undefined;
    if (value === undefined) return undefined;
    const text = line ? lineText(y, value, known(line[1]), mark) : y.given(value);
    // The decimals it is written with. A large amount is cut to a few figures.
    const fine = y.money ? (text.includes('.') ? 2 : 0) : /^-?[\d,]+\.(\d+)(?![\d.]*[kMBT])/.exec(text)?.[1].length ?? 0;
    return { value, fine, name: (line ?? rule)[0], more: /^(over|under) /.test(text) };
  });
  const [from, to] = ends;
  if (!from || !to) return undefined;
  // How far apart two are is not known where one of them is more than it says.
  if (from.more || to.more) return undefined;
  const amount = y.apart(to.value - from.value, Math.max(from.fine, to.fine));
  return { from, to, amount, text: said(gap[2], amount) };
}
/** How fine an amount is that a person sets. An end that is no whole step has its own decimals, up to three, or as many as leave four figures. */
function grainOf([from, to, count, step]: Way, value: number, log?: boolean) {
  if (!count || log) return 0;
  if (!step) return (to - from) / count;
  const every = value === from || value === to ? decimals(value) : 0;
  const own = every > 3 ? figures(value, 4) : every;
  return Math.min(step, 10 ** -own);
}
const sayMark = (p: PlotItem, x: Axis) => x.full(p.mark ?? 0, p.slide && grainOf(p.slide, p.mark ?? 0, p.logX), p.scrub);
const said = (name: string, text: string) => (name ? name + ' ' : '') + text;

function tickName(p: PlotItem, at: number) {
  const tick = p.xTicks?.find((t) => typeof t !== 'number' && t[0] === at);
  return tick && typeof tick !== 'number' ? tick[1] : '';
}

// A small flag has room for the coordinate alone. The readout and keyboard
// feedback can name its tick even where the plot is too narrow to draw it.
function readMark(p: PlotItem, x: Axis) {
  const value = sayMark(p, x);
  const name = tickName(p, p.mark ?? 0);
  return name && name !== value ? name + ' (' + value + ')' : value;
}

// A named tick alone does not imply an observation. Only identify a break
// explicitly placed there, with no other piece of this line crossing it.
function namedGaps(p: PlotItem, samples: readonly Sample[]) {
  if (!p.xTicks?.length) return '';
  const names = samples.flatMap(([at, y], i) => {
    if (y !== null || !i || i === samples.length - 1) return [];
    const name = tickName(p, at);
    const left = samples[i - 1][0], right = samples[i + 1][0];
    if (!name || at <= Math.min(left, right) || at >= Math.max(left, right)) return [];
    return valueAt(samples, at, p) === undefined ? [name] : [];
  });
  if (!names.length) return '';
  return names.length > 3 ? names.length + ' named gaps' : 'Gap at ' + names.join(', ');
}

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
  // Only the ticks that say more than their number.
  for (const [axis, word, ticks = []] of [
    [x, 'Across', p.xTicks],
    [y, 'Up', p.yTicks],
  ] as const) {
    const named = ticks.flatMap((tick) => (typeof tick === 'number' ? [] : [`${tick[1]} at ${axis.given(tick[0])}`]));
    if (named.length) out.push(`On ${axis.name || word}: ${named.join(', ')}.`);
  }
  const at = ([px, py]: Point) => `${y.given(py)} at ${x.given(px)}`;
  lines.forEach(([name, samples], i) => {
    const title = 'Line ' + nameOf(name, 'number', i);
    const points = known(samples);
    const parts = pieces(samples);
    const gaps = parts.slice(1).map((part, k) => `${x.given(parts[k][parts[k].length - 1][0])} and ${x.given(part[0][0])}`);
    const byHeight = [...points].sort((a, b) => a[1] - b[1]);
    out.push(
      points.length < 2
        ? `${title}: one point, ${at(points[0])}.`
        : `${title}: starts at ${at(points[0])}, ends at ${at(points[points.length - 1])}, lowest ${at(
            byHeight[0]
          )}, highest ${at(byHeight[byHeight.length - 1])}${
            gaps.length > 3 ? `, with ${gaps.length} gaps` : gaps.length ? ', with no value between ' + gaps.join(', or ') : ''
          }.`
    );
    const named = namedGaps(p, samples);
    if (named) out.push(named + '.');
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
  const place = (point: Point, own?: boolean) =>
    `${said(x.name, x.given(point[0], own))}, ${said(y.name, y.given(point[1], own))}`;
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
      `${p.drag ? 'A handle to move' : 'A handle'}: ${place(handle, p.drag)}${where && ', ' + where}.`
    );
  }
  if (p.mark !== undefined) {
    const values = marked(p, y).map(({ name, text }) => said(name, text));
    const gap = gapAt(p, y);
    if (gap) values.push(`${gap.text} from ${gap.from.name} to ${gap.to.name}`);
    out.push(
      `Marked: ${said(x.name, readMark(p, x))}${values.length ? ': ' + values.join(', ') : ''}.`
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
const palette = 6;
/** The paint the answer chose, or the color of this place among the series. */
function color(el: HTMLElement | SVGElement, paint: PlotPaint | undefined, series?: number) {
  const own = paint?.startsWith('#');
  attribute(el, 'data-paint', own ? 'own' : paint);
  attribute(el, 'data-series', paint || series === undefined ? undefined : String(series % palette));
  if (own && paint) el.style.setProperty('--own', paint);
  else el.style.removeProperty('--own');
}

type Box = [left: number, top: number, right: number, bottom: number];
const holds = (b: Box, x: number, y: number) => b[0] < x && x < b[2] && b[1] < y && y < b[3];
const hits = (a: Box, boxes: readonly Box[]) =>
  boxes.some((b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]);
/** The part of a stretch of a line that is in a box, from 0 to 1 along it, or nothing. */
function through(
  [left, top, right, bottom]: Box,
  [x1, y1, x2, y2]: readonly number[]
): [from: number, to: number] | undefined {
  // Nearly all are far off.
  if (Math.max(x1, x2) < left || Math.min(x1, x2) > right || Math.max(y1, y2) < top || Math.min(y1, y2) > bottom)
    return undefined;
  let from = 0;
  let to = 1;
  for (const [far, low, high] of [
    [x2 - x1, left - x1, right - x1],
    [y2 - y1, top - y1, bottom - y1],
  ]) {
    if (!far) continue;
    from = Math.max(from, Math.min(low / far, high / far));
    to = Math.min(to, Math.max(low / far, high / far));
  }
  return from <= to ? [from, to] : undefined;
}
/**
 * A line in parts of the plot, as one that a browser can draw and that names
 * can keep off. A browser counts in seven digits and the page in sixteen, so
 * what is near the end of a line from a million times further off would come
 * out at another place. What is far outside goes along a border far outside
 * instead. All the rest stays where it is, and what a region covers stays
 * covered.
 */
function drawable(points: readonly (readonly [number, number])[]): (readonly [number, number])[] {
  const ends = [-9, 10];
  const keep = (point: readonly number[]) =>
    point.map((n) => Math.min(ends[1], Math.max(ends[0], n))) as [number, number];
  if (points.every((point) => point.every((n) => n >= ends[0] && n <= ends[1]))) return [...points];
  return points.flatMap((to, i) => {
    const from = points[i - 1];
    if (!from) return [keep(to)];
    // A corner wherever it crosses the border, or goes on from one side of it to the next.
    const turns = [0, 1].flatMap((k) =>
      ends.flatMap((end) => {
        if (from[k] < end === to[k] < end) return [];
        // Counted from the nearer of the two. From one far off there would be no digits left for it.
        const late = Math.abs(to[k] - end) < Math.abs(from[k] - end);
        const [near, far] = late ? [to, from] : [from, to];
        const part = (end - near[k]) / (far[k] - near[k]);
        const other = near[1 - k] + (far[1 - k] - near[1 - k]) * part;
        return [{ late, part, at: keep(k ? [other, end] : [end, other]) }];
      })
    );
    turns.sort((a, b) => Number(a.late) - Number(b.late) || (a.late ? b.part - a.part : a.part - b.part));
    return [...turns.map(({ at }) => at), keep(to)];
  });
}
/** A box that is so much smaller on every side. */
const less = ([left, top, right, bottom]: Box, by: number): Box => [left + by, top + by, right - by, bottom - by];
const crosses = (box: Box, stretch: readonly number[]) => !!through(box, stretch);
/** From how far off a name has a line to its point. */
const leadFrom = 14;
/** Where a line that can be drawn is last seen on its way: its last point, or where it leaves the axes. */
function lastSeen(pieces: readonly (readonly (readonly [number, number])[])[]): [number, number] {
  const edge = 1e-9;
  const steps = pieces.flatMap((at) => at.map((to, i) => [at[Math.max(0, i - 1)], to] as const));
  for (let i = steps.length - 1; i >= 0; i--) {
    const [a, b] = steps[i];
    const part = through([-edge, -edge, 1 + edge, 1 + edge], [...a, ...b]);
    if (part) return [a[0] + (b[0] - a[0]) * part[1], a[1] + (b[1] - a[1]) * part[1]];
  }
  const keep = (part: number) => Math.min(1, Math.max(0, part));
  const [, [x, y]] = steps[steps.length - 1];
  return [keep(x), keep(y)];
}
/** Heights that keep their order and a gap between them, within two limits, each as near to its own as the others let it. */
function spread(wanted: readonly number[], gap: number, low: number, high: number) {
  const order = wanted.map((_, i) => i).sort((a, b) => wanted[a] - wanted[b]);
  // Those that are too close stand as one block, in the middle of theirs.
  const blocks: { sum: number; count: number }[] = [];
  const middle = ({ sum, count }: (typeof blocks)[number]) => sum / count;
  order.forEach((i, n) => {
    let block = { sum: wanted[i] - n * gap, count: 1 };
    for (let last = blocks[blocks.length - 1]; last && middle(last) > middle(block); last = blocks[blocks.length - 1]) {
      block = { sum: last.sum + block.sum, count: last.count + block.count };
      blocks.pop();
    }
    blocks.push(block);
  });
  const starts = blocks.flatMap((block) => Array(block.count).fill(middle(block)) as number[]);
  const out: number[] = [];
  order.forEach((i, n) => {
    out[i] = n * gap + Math.max(low, Math.min(high - (order.length - 1) * gap, starts[n]));
  });
  return out;
}

interface Name {
  text: string;
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
  kind: 'line' | 'area' | 'dot' | 'rule' | 'gap';
  /** The point on the page that has the name. */
  of?: readonly [x: number, y: number];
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
  /** Which of its places each name is in. It keeps to it for as long as it is as good as any. */
  readonly sides: Map<string, number>;
  /** Where each point was, and whether it is the point of the mark. */
  readonly points: Map<string, { x: number; mark?: number; own: boolean }>;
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
  const leads = group('xy-leads');
  // The pole of the mark is under the names, which it would strike through.
  const mark = group('xy-mark');
  const pole = mark.appendChild(shape('line', 'xy-pole'));
  const gap = mark.appendChild(shape('polyline', 'xy-gap'));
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
    dots, leads, names, mark, ends, pole, gap, points, flag, flagBox, flagText, knob, handle, probe,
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
function handleSteps(s: State): [number, number] {
  const { handle = [0, 0], grid = [0, 0, 0, 0, 0, 0] } = s.p;
  return [
    nearest(wayAcross(grid), handle[0], s.p.logX, s.sent.x),
    nearest(wayUp(grid), handle[1], s.p.logY, s.sent.y),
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
        stepAt(wayAcross(p.grid), x - dx, p.xMin, p.xMax, p.logX),
        stepAt(wayUp(p.grid), y - dy, p.yMin, p.yMax, p.logY),
        held.last
      );
    } else if (!held.handle && p.slide)
      held.last = moveMark(
        s,
        stepAt(p.slide, x, p.xMin, p.xMax, p.logX),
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
 * With the pole of the mark through the region, it is on the side with more
 * room. A name that is already in one of these places stays there for as long
 * as it can, so it goes to the other side once and not with every step.
 */
function roomIn(
  corners: readonly (readonly number[])[],
  others: readonly (readonly (readonly number[])[])[],
  size: readonly [number, number],
  boxes: readonly Box[],
  stretches: readonly (readonly number[])[],
  frame: State['frame'],
  pole?: number,
  moves?: boolean,
  held?: number
): { x: number; y: number; side: number } | undefined {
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
  const edges = others.flatMap((other) =>
    other.map(([ax, ay], i) => {
      const [bx, by] = other[(i + 1) % other.length];
      return [left + ax * across, top + ay * down, left + bx * across, top + by * down];
    })
  );
  const places: {
    at: [number, number];
    side: number;
    shared: number;
    fits: boolean;
    /** What runs through it: a line, the edge of another region, or nothing. */
    struck: number;
    /** Left or right of the pole, or under it. */
    way: number;
  }[] = [];
  for (let i = 1; i < 24; i++)
    for (let j = 1; j < 12; j++) {
      const at: [number, number] = [x1 + ((x2 - x1) * i) / 24, y1 + ((y2 - y1) * j) / 12];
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
      const side = i * 100 + j;
      const slack = side === held ? 1.5 : 0;
      const [dx, dy] = [size[0] / 2 + 10 - slack, size[1] / 2 + 7 - slack];
      const box: Box = [cx - dx, cy - dy, cx + dx, cy + dy];
      const clear = size[0] / 2 + 5 - slack;
      const words: Box = [cx - size[0] / 2 - 2, cy - size[1] / 2, cx + size[0] / 2 + 2, cy + size[1] / 2];
      places.push({
        at,
        side,
        way: pole === undefined || cx + clear <= pole ? -1 : cx - clear >= pole ? 1 : 0,
        struck: stretches.some((stretch) => crosses(words, stretch))
          ? 2
          : Number(edges.some((edge) => crosses(words, edge))),
        shared: others.filter((other) => inside(at, other)).length,
        fits:
          !hits(box, boxes) &&
          room.every((c) => c[0] >= 0 && c[0] <= 1 && c[1] >= 0 && c[1] <= 1 && inside(c, corners)),
      });
    }
  const fitting = places.filter((place) => place.fits);
  const free = fitting.filter((place) => place.way);
  // One with no room beside a pole that moves is over it for a few steps. In
  // and out of the key it would move the page.
  const open = free.length || !moves ? free : fitting;
  if (!open.length) return undefined;
  const least = Math.min(...open.map((place) => place.shared));
  const lone = open.filter((place) => place.shared === least);
  const calm = Math.min(...lone.map((place) => place.struck));
  let best = lone.find((place) => place.side === held && place.struck === calm);
  if (!best) {
    const count = (way: number) => lone.filter((place) => place.way === way).length;
    const way = count(1) > count(-1) ? 1 : count(-1) ? -1 : 0;
    const own = places.filter((place) => place.shared === least && place.way === way);
    const middle = [0, 1].map((k) => own.reduce((sum, { at }) => sum + at[k], 0) / own.length);
    const far = ({ at }: (typeof open)[number]) =>
      Math.hypot((at[0] - middle[0]) * across, (at[1] - middle[1]) * down);
    // Where no line runs through the name, if there is such a place.
    [best] = lone
      .filter((place) => place.way === way)
      .sort((a, b) => a.struck - b.struck || far(a) - far(b));
  }
  return { x: left + best.at[0] * across, y: top + best.at[1] * down, side: best.side };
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
  // Room above for the flag of the mark, or for the name of a point at the top.
  const high = [...dots.map((dot) => dot[2]), ...(handle ? [handle[1]] : [])].some(
    (value) => along(value, p.yMin, p.yMax, p.logY) > 0.92
  );
  const top = mark !== undefined ? 32 : high ? 22 : 10;
  const bottom = 24;
  const down = height - top - bottom;
  const wordy = (text: string) => measure(text, 'xy-tick');
  const { values: yValues, texts: yTexts } = ticksOf(
    [p.yMin, p.yMax, p.logY],
    p.yTicks,
    y.years,
    (part, near) => Math.abs(part - near) * down >= 15,
    width * 0.25,
    wordy
  );
  const left = Math.ceil(Math.max(18, ...yTexts.map((text) => measure(text, 'xy-tick'))) + 9);
  // One line needs no name where the titles already say it.
  const alone =
    lines.length === 1 &&
    !areas.length &&
    (!lines[0][0] ||
      (p.label + ' ' + (p.yTitle ?? '')).toLowerCase().includes(lines[0][0].toLowerCase()));
  const named = alone ? [] : lines.map(([name], i) => [name, i] as const).filter(([name]) => name);
  const widest = Math.max(0, ...named.map(([name]) => measure(name, 'xy-name')));
  // Names at the ends of the lines, where they fit beside them.
  const direct = widest <= width * 0.3 && named.length * 15 <= height * 0.6;
  // Shift the dash pattern on the second pass through the palette. The line,
  // its key and its value at the mark all use this same combination.
  const dash = (i: number) => {
    if (direct || !named.length) return undefined;
    const pattern = i < palette ? i : (i + palette / 2) % palette;
    return pattern ? String(pattern) : undefined;
  };
  const drawn = lines.map(([, points]) => pieces(points).map((piece) => drawable(placed(piece, p))));
  const seen = drawn.map(lastSeen);
  // Beside the plot there is as much room as the names need that begin near
  // its end, and none for those that begin well inside it.
  const beside = named.map(([name, i]) => {
    const [part] = seen[i];
    const wide = measure(name, 'xy-name') + 12;
    return direct && part > 0 ? Math.min(wide, width - left - (width - left - wide) / part) : 0;
  });
  const lastText = ticksOf([p.xMin, p.xMax, p.logX], p.xTicks, x.years).texts.slice(-1)[0] ?? '';
  const right = Math.ceil(Math.max(...beside, wordy(lastText) / 2 + 2, 12));
  const across = width - left - right;
  const { values: xValues, texts: xTexts } = ticksOf(
    [p.xMin, p.xMax, p.logX],
    p.xTicks,
    x.years,
    (part, near, text, other) =>
      Math.abs(part - near) * across >= (wordy(text) + wordy(other)) / 2 + 8
  );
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
  const gridLines = fit(parts.grid, yValues.length + xValues.length + 1, () => shape('line'));
  yValues.forEach((value, i) => {
    place(gridLines[i], { x1: left, x2: left + across, y1: Y(value), y2: Y(value) });
    attribute(gridLines[i], 'class', value === 0 && p.yMin < 0 ? 'xy-zero' : undefined);
  });
  xValues.forEach((value, i) => {
    const line = gridLines[yValues.length + i];
    place(line, { x1: X(value), x2: X(value), y1: top, y2: top + down + 4 });
    attribute(line, 'class', value === 0 && p.xMin < 0 ? 'xy-zero' : 'xy-up');
  });
  const foot = gridLines[gridLines.length - 1];
  place(foot, { x1: left, x2: left + across, y1: top + down, y2: top + down });
  foot.setAttribute('class', 'xy-foot');

  const tickTexts = fit(parts.ticks, yTexts.length + xTexts.length, () => shape('text', 'xy-tick'));
  // A number that would run into the one before it is left out.
  let under = Infinity;
  yTexts.forEach((text, i) => {
    const fits = under - Y(yValues[i]) >= 12;
    if (fits) under = Y(yValues[i]);
    tickTexts[i].textContent = fits ? text : '';
    place(tickTexts[i], { x: left - 7, y: Y(yValues[i]) + 4 });
    tickTexts[i].setAttribute('text-anchor', 'end');
  });
  let free = -Infinity;
  xTexts.forEach((text, i) => {
    const el = tickTexts[yTexts.length + i];
    const half = measure(text, 'xy-tick') / 2;
    const at = Math.min(width - half - 1, Math.max(half + 1, X(xValues[i])));
    const fits = at - half >= free;
    el.textContent = fits ? text : '';
    place(el, { x: at, y: top + down + 17 });
    el.setAttribute('text-anchor', 'middle');
    if (fits) free = at + half + 6;
  });

  // Regions and lines are cut off at the axes. Their numbers start there.
  const inField = (points: readonly (readonly [number, number])[]) =>
    points.map(([ax, ay]) => px(ax * across) + ',' + px(ay * down)).join(' ');
  // A region ends where it began.
  const outlines = areas.map(([, points]) => {
    const corners = outline(points, p);
    return drawable([...corners, corners[0]]).slice(0, -1);
  });
  fit(parts.areas, areas.length, () => shape('polygon')).forEach((el, i) => {
    el.setAttribute('points', inField(outlines[i]));
    color(el, areas[i][2]);
  });
  // A line is one element, a point of it alone a dot, and one with gaps a group of both.
  const kindOf = (piece: readonly unknown[]) => (piece.length > 1 ? 'polyline' : 'circle');
  const drawPiece = (el: Element, piece: (typeof drawn)[number][number], r: number) => {
    if (piece.length > 1) el.setAttribute('points', inField(piece));
    else place(el, { cx: piece[0][0] * across, cy: piece[0][1] * down, r });
  };
  const lineKind = (i: number) => (drawn[i].length > 1 ? 'g' : kindOf(drawn[i][0]));
  fit(
    parts.lines,
    lines.length,
    (i) => shape(lineKind(i)),
    (el, i) => el.localName === lineKind(i)
  ).forEach((el, i) => {
    if (drawn[i].length < 2) drawPiece(el, drawn[i][0], 3.5);
    else
      fit(
        el,
        drawn[i].length,
        (k) => shape(kindOf(drawn[i][k])),
        (part, k) => part.localName === kindOf(drawn[i][k])
      ).forEach((part, k) => {
        drawPiece(part, drawn[i][k], 3);
        attribute(part, 'data-dash', dash(i));
      });
    color(el, lines[i][2], i);
    attribute(el, 'data-dash', dash(i));
  });

  // Names go where they cover neither another name nor anything drawn.
  const boxes: Box[] = [];
  const texts: Name[] = [];
  const floor = top + down;
  const curves = drawn.flat().flatMap((points) =>
    points.slice(1).map(([bx, by], i) => {
      const [ax, ay] = points[i];
      return [left + ax * across, top + ay * down, left + bx * across, top + by * down];
    })
  );
  const ruled = rules.filter(([, side, value]) => shown(value, side === 'x' ? x : y));
  const spans = ruled.map(([, side, value]) =>
    side === 'y' ? [left, Y(value), left + across, Y(value)] : [X(value), top, X(value), floor]
  );
  // The foot of the plot, and zero where it is somewhere else.
  const axes = [[left, floor + 0.5, left + across, floor + 0.5]];
  if (p.yMin < 0 && p.yMax > 0) axes.push([left, Y(0), left + across, Y(0)]);
  if (p.xMin < 0 && p.xMax > 0) axes.push([X(0), top, X(0), floor]);
  const stretches = [...curves, ...spans];
  // From a point to its name, where that stands away.
  const leads: { line: [number, number, number, number]; paint?: PlotPaint }[] = [];
  const borders = outlines.map((corners) =>
    corners.map(([ax, ay], i) => {
      const [bx, by] = corners[(i + 1) % corners.length];
      return [left + ax * across, top + ay * down, left + bx * across, top + by * down];
    })
  );
  const edges = borders.flat();
  // The pole of the mark, its flag and its knob.
  const flagText = mark === undefined ? '' : sayMark(p, x);
  const flagWide = measure(flagText, 'xy-flag') + 14;
  const flagAt = (at: number) => Math.min(width - flagWide - 1, Math.max(1, at - flagWide / 2));
  const pole = mark === undefined ? undefined : [X(mark), top - 8, X(mark), floor];
  const flags: Box[] = [];
  if (pole) {
    const [at] = pole;
    const from = flagAt(at);
    flags.push([from, 2, from + flagWide, 24]);
    if (p.scrub) flags.push([at - 9, floor - 9, at + 9, floor + 9]);
  }
  const box = (name: Name): Box => {
    const wide = measure(name.text, 'xy-name');
    const from = name.anchor === 'start' ? name.x : name.anchor === 'end' ? name.x - wide : name.x - wide / 2;
    return [from - 2, name.y - 11, from + wide + 2, name.y + 4];
  };
  // One longer than the plot is wide is cut short. The words for a screen reader have all of it.
  const cut = (text: string) => {
    const room = width - left - 5;
    const wide = measure(text, 'xy-name');
    if (wide <= room) return text;
    const letters = [...text].slice(0, Math.floor((text.length * room) / wide));
    const kept = () => letters.join('').trimEnd() + '…';
    while (letters.length && measure(kept(), 'xy-name') > room) letters.pop();
    return kept();
  };
  /** The same place, moved over as far as the whole name needs to be on the plot. */
  const whole = (name: Name): Name => {
    const [from] = box(name);
    const most = width - 3 - measure(name.text, 'xy-name');
    return { ...name, x: Math.max(left, Math.min(most, from + 2)), anchor: 'start' };
  };
  const put = (name: Name) => {
    texts.push(name);
    boxes.push(box(name));
  };
  /**
   * What is wrong with a place, worst first: outside or on another name, on
   * a line, on a rule, on an axis, on the mark, on the edge of a region.
   * With `slack` it needs that much less room on every side. The lines are
   * many, so they are left out for a place that is worse than `most` already.
   */
  const trouble = (name: Name, slack = 0, most = Infinity) => {
    const b = box(name);
    const words = less(b, slack);
    const on = (list: readonly (readonly number[])[]) => list.some((stretch) => crosses(words, stretch));
    let sum = 0;
    // Not on the numbers of the axes.
    if (b[0] < left - 2 || b[2] > width - 1 || b[1] < 0 || b[3] > floor + 3) sum += 1000;
    // Past the column it would be cut off, or make the page wider.
    if (b[0] < 0 || b[2] > width + 1) sum += 500;
    // Its own point is always near, so that one needs no room to spare.
    const { of } = name;
    if (hits(words, of ? boxes.filter((o) => !holds(o, ...of)) : boxes) || hits(words, flags)) sum += 1000;
    if (of && hits(slack > 0 ? words : b, boxes.filter((o) => holds(o, ...of)))) sum += 1000;
    if (sum > most) return sum;
    if (on(curves) || leads.some(({ line }) => crosses(words, line))) sum += 140;
    // A dashed line that goes on behind a name still reads.
    if (on(spans)) sum += 70;
    if (on(axes)) sum += 60;
    if (pole && crosses(words, pole)) sum += 40;
    if (on(edges)) sum += 10;
    return sum;
  };
  const taken = new Set<string>();
  /** A name whose number changes as the reader moves something is the same name. */
  const keyOf = (kind: Name['kind'], text: string) => {
    let key = kind + ' ' + text.replace(/-?\d[\d.,]*/g, '0');
    while (taken.has(key)) key += ' ';
    taken.add(key);
    return key;
  };
  /**
   * The best of some places for a name, and the first of those as good. It
   * stays in the one it is in for as long as none is better, and there it
   * needs a little less room, so that it does not go to and fro. Those from
   * `far` on are for a name that has no room near its thing. It comes back
   * from there once there is room to spare. `more` is what else is wrong with
   * a place, and `away` what counts against going there.
   */
  const choose = (
    key: string,
    places: readonly Name[],
    far = places.length,
    more: (name: Name, slack: number) => number = () => 0,
    away: (name: Name, held?: Name) => number = () => 0
  ) => {
    const cost = (k: number, slack = 0) => {
      const sum = trouble(places[k], slack, least + 50);
      // The rest can take a little off.
      return sum > least + 50 ? sum : sum + more(places[k], slack);
    };
    const held = s.sides.get(key) ?? -1;
    let side = held;
    let least = Infinity;
    if (places[side]) least = cost(side, 1.5);
    for (let k = 0; k < places.length && (least || (side >= far && k < far)); k++) {
      const extra = away(places[k], places[held]);
      if (extra >= least && least) continue;
      const now = cost(k);
      if (now + extra < least) [side, least] = [k, now + extra];
      else if (!now && side >= far && k < far && !cost(k, -4)) side = k;
    }
    return side;
  };
  const settle = (
    kind: Name['kind'],
    places: readonly Name[],
    far?: number,
    more?: (name: Name) => number
  ) => {
    const key = keyOf(kind, places[0].text);
    const side = choose(key, places, far, more);
    s.sides.set(key, side);
    put(places[side]);
  };

  // No name lies on a point or on the handle.
  const dotted = dots.filter(([, dx, dy]) => shown(dx, x) && shown(dy, y));
  for (const [, dx, dy] of dotted) boxes.push([X(dx) - 5, Y(dy) - 5, X(dx) + 5, Y(dy) + 5]);
  // Nor on a line that is only one point, or on one between two gaps.
  for (const [[lx, ly], next] of lines.flatMap(([, points]) => pieces(points)))
    if (!next && shown(lx, x) && shown(ly, y)) boxes.push([X(lx) - 4, Y(ly) - 4, X(lx) + 4, Y(ly) + 4]);
  if (handle) boxes.push([X(handle[0]) - 12, Y(handle[1]) - 12, X(handle[0]) + 12, Y(handle[1]) + 12]);

  // A line across, with its name at its end. Of two ends as good, it takes the
  // one that leaves the names of the points their room.
  const besides = dotted
    .filter(([name]) => name)
    .map(([text, dx, dy]) => box({ text, x: X(dx) + 8, y: Y(dy) + 4, anchor: 'start', kind: 'dot' }));
  const crowding = (name: Name) => (hits(box(name), besides) ? 5 : 0);
  fit(parts.rules, ruled.length, () => shape('line')).forEach((el, i) => {
    const [name, side, , tone] = ruled[i];
    const [x1, y1, x2, y2] = spans[i];
    place(el, { x1, y1, x2, y2 });
    color(el, tone);
    if (!name) return;
    const base = { text: cut(name), kind: 'rule', paint: tone } as const;
    const [end, start] = [left + across - 3, left + 3];
    const [over, under] = [y1 - 5, y1 + 14];
    const after = x1 + 5 + measure(name, 'xy-name') <= left + across;
    const places: Name[] =
      side === 'y'
        ? [
            { ...base, x: end, y: over, anchor: 'end' },
            { ...base, x: end, y: under, anchor: 'end' },
            { ...base, x: start, y: over, anchor: 'start' },
            { ...base, x: start, y: under, anchor: 'start' },
            // Somewhere between, for one that lines or the mark cross at both ends.
            ...[0.7, 0.5, 0.3].flatMap((part) =>
              [over, under].map((y) => ({ ...base, x: left + across * part, y, anchor: 'middle' as const }))
            ),
          ]
        : // At the top, on the side with more room, or further down, or on the other side.
          [
            [0, after],
            [15, after],
            [30, after],
            [0, !after],
            [15, !after],
            [30, !after],
            ...[45, 60, 80, 100, 130].flatMap((drop) => [[drop, after], [drop, !after]] as const),
          ].map(([drop, after]) => ({
            ...base,
            x: x1 + (after ? 5 : -5),
            y: top + 12 + Number(drop),
            anchor: after ? 'start' : 'end',
          }));
    // Then over the line itself, for one with too little room on either side.
    places.push(...(side === 'y' ? [2, 3] : [0, 1, 2]).map((k) => whole(places[k])));
    settle('rule', places, side === 'y' ? 4 : 16, crowding);
  });

  // The name of a line at its end, clear of the other names. Without room
  // there it is above, below or on the other side of the end, or else beside
  // the line on its way there.
  if (direct && named.length) {
    const ends = named.map(([name, i]) => {
      const [ex, ey] = [left + seen[i][0] * across, top + seen[i][1] * down];
      return { ex, ey, from: Math.min(ex + 7, width - measure(name, 'xy-name') - 1) };
    });
    // Those that end together stand in a list, in the order of the ends.
    const heights: number[] = [];
    const order = named.map((_, k) => k).sort((a, b) => ends[a].ex - ends[b].ex);
    for (let k = 0; k < order.length; ) {
      const group = [order[k++]];
      while (k < order.length && ends[order[k]].ex - ends[group[group.length - 1]].ex < 12) group.push(order[k++]);
      // Beside the plot there is no axis to keep off.
      const clear = group.every((k) => ends[k].from > left + across + 2);
      spread(group.map((k) => ends[k].ey + 4), 16, top + 9, floor + (clear ? 3 : -5)).forEach(
        (height, n) => (heights[group[n]] = height)
      );
    }
    const places = named.map(([name, i], k) => {
      const base = { text: name, kind: 'line', paint: lines[i][2], series: i } as const;
      const { ex, ey, from } = ends[k];
      const beside = (px: number, py: number, x: number, y: number): Name => ({
        ...base,
        x: px + x,
        y: py + y,
        anchor: x > 0 ? 'start' : x < 0 ? 'end' : 'middle',
      });
      const near = [
        { ...base, x: from, y: heights[k], anchor: 'start' as const },
        ...[-5, 14, -11, 20].map((y) => ({ ...base, x: from, y: ey + y, anchor: 'start' as const })),
        beside(ex, ey, 0, -9), beside(ex, ey, 0, 18),
        beside(ex, ey, -7, -7), beside(ex, ey, -7, 16), beside(ex, ey, -9, 4),
      ];
      const far: Name[] = [];
      // Every so many pixels back along the line, on either side of it, where it is on the plot.
      let walked = 0;
      const legs = drawn[i].flatMap((points) => points.slice(1).map((to, n) => [to, points[n]]));
      for (let n = legs.length - 1; n >= 0 && far.length < 64; n--) {
        const [ax, ay, bx, by] = legs[n].flatMap(([lx, ly]) => [left + lx * across, top + ly * down]);
        const long = Math.hypot(bx - ax, by - ay);
        const [from, to] = through([left, top, ex, floor], [ax, ay, bx, by]) ?? [1, 0];
        const next = 24 - (walked % 24);
        for (let at = next + 24 * Math.max(0, Math.ceil((from * long - next) / 24)); at <= to * long && far.length < 64; at += 24) {
          const [px, py] = [ax + ((bx - ax) * at) / long, ay + ((by - ay) * at) / long];
          far.push(
            beside(px, py, 8, 4), beside(px, py, -8, 4), beside(px, py, 6, 14), beside(px, py, -6, 14),
            beside(px, py, 6, -6), beside(px, py, -6, -6), beside(px, py, 0, -9), beside(px, py, 0, 18)
          );
        }
        walked += long;
      }
      return { near, far };
    });
    // Those with room at the end of their line come first. The others go around them.
    const first = texts.length;
    const crowded = (k: number) => Number(trouble(places[k].near[0]) > 0);
    named
      .map((_, k) => [k, crowded(k)])
      .sort((a, b) => a[1] - b[1])
      .forEach(([k]) => settle('line', [...places[k].near, ...places[k].far], places[k].near.length));
    // Each keeps its element, whichever came first.
    texts.push(...texts.splice(first).sort((a, b) => (a.series ?? 0) - (b.series ?? 0)));
  }

  // The bracket at the mark, on the side where its name has room, from the
  // height of one line to that of the other. It ends at the edge of the plot
  // where a line is outside.
  const gap = gapAt(p, y);
  attribute(parts.gap, 'display', gap ? undefined : 'none');
  if (gap && pole) {
    const [at] = pole;
    const ends = [gap.from.value, gap.to.value];
    const [high, low] = ends
      .map((value) => Math.min(floor, Math.max(top, Y(value))))
      .sort((a, b) => a - b);
    // Without room for its name on either side, the difference stands alone.
    const roomy = measure(gap.text, 'xy-name') + 22 <= Math.max(at - left, width - at);
    const base = { text: roomy ? gap.text : gap.amount, kind: 'gap' } as const;
    const beside = (way: number, y: number): Name => ({ ...base, x: at + way * 18, y, anchor: way > 0 ? 'start' : 'end' });
    const middle = (high + low) / 2 + 4;
    const places = [middle, high - 7, low + 16, high + 13, low - 6].flatMap((y) => [beside(1, y), beside(-1, y)]);
    const bracket = (way: number): Box => [at + (way > 0 ? 7 : -12), high - 1, at + (way > 0 ? 12 : -7), low + 1];
    const wayOf = (name: Name) => (name.anchor === 'start' ? 1 : -1);
    // Nor does the bracket run through a name that is already there.
    settle('gap', places, places.length, (name) => (hits(bracket(wayOf(name)), boxes) ? 50 : 0));
    const way = wayOf(texts[texts.length - 1]);
    const [near, far] = [at + way * 7, at + way * 12];
    const open = ends.map((value) => shown(value, y));
    if (ends[0] < ends[1]) open.reverse();
    // An end that is outside has no arm.
    const corners = [[near, high], [far, high], [far, low], [near, low]].slice(open[0] ? 0 : 1, open[1] ? 4 : 3);
    parts.gap.setAttribute('points', corners.map(([cx, cy]) => px(cx) + ',' + px(cy)).join(' '));
    boxes.push(bracket(way));
  }

  // Points, each with its name beside it where there is room.
  const values = marked(p, y);
  fit(parts.dots, dotted.length, () => shape('circle')).forEach((el, i) => {
    const [, dx, dy, tone] = dotted[i];
    place(el, { cx: X(dx), cy: Y(dy), r: 4.5 });
    color(el, tone);
  });
  // What each name needs to find its place.
  const pointed = dotted.flatMap(([name, dx, dy, tone], i) => {
    if (!name) return [];
    const [cx, cy] = [X(dx), Y(dy)];
    const key = keyOf('dot', name);
    const base = { text: cut(name), kind: 'dot', paint: tone, of: [cx, cy] } as const;
    const beside = (x: number, y: number): Name => ({
      ...base,
      x: cx + x,
      y: cy + y,
      anchor: x > 0 ? 'start' : x < 0 ? 'end' : 'middle',
    });
    /** From the point to the nearest of a name, but for the point itself. */
    const lead = (name: Name) => {
      const b = box(name);
      const [ex, ey] = [Math.max(b[0], Math.min(b[2], cx)), Math.max(b[1], Math.min(b[3], cy))];
      const long = Math.hypot(ex - cx, ey - cy);
      const part = 6 / Math.max(6, long);
      return { long, line: [cx + (ex - cx) * part, cy + (ey - cy) * part, ex, ey] as [number, number, number, number] };
    };
    // The point of the mark is there when first drawn, or comes there with it.
    // Its place may be rounded, so it is a little off at times and stays for a
    // few steps. One that the mark leaves behind or passes is another point.
    const was = s.points.get(key);
    const apart = pole ? Math.abs(cx - pole[0]) : Infinity;
    const own =
      !was || (was.x !== dx && was.mark !== mark)
        ? apart < (was ? 3 : 0.75)
        : was.own && apart < (was.x === dx ? 6 : 3);
    s.points.set(key, { x: dx, mark, own });
    // The values at the mark have those of its lines. A point there on one of them is told by its line.
    const told =
      own &&
      values.some(({ i, name, value }) => {
        const on = value === undefined ? undefined : valueAt(lines[i][1], dx, p);
        return on !== undefined && (lines[i][0] || (lines.length < 2 && name)) && Math.abs(Y(on) - cy) < 1;
      });
    // At its side, above and below it, by its corners, then a little further
    // up or down. Those further off have a line to the point.
    const near = [
      beside(8, 4), beside(-8, 4), beside(0, -9), beside(0, 18),
      beside(7, -7), beside(-7, -7), beside(7, 16), beside(-7, 16),
      beside(8, 9), beside(-8, 9), beside(8, -1), beside(-8, -1), beside(8, 12), beside(-8, 12),
      beside(0, -15), beside(0, 24), beside(7, -15), beside(-7, -15), beside(7, 24), beside(-7, 24),
    ];
    const far = [
      ...[-24, 34, -34, 44, -46, 56, -58, 68].flatMap((y) =>
        [7, -7, 24, -24, 42, -42, 60, -60, 0].map((x) => beside(x, y))
      ),
      beside(24, 4), beside(-24, 4), beside(40, 4), beside(-40, 4),
      // One too long for all of these is over or under its dot, as far to a side as it needs.
      ...[-9, 18, -15, 24, -24, 34, -34, 44, -46, 56].flatMap((y) => [0, 7, -7].map((x) => whole(beside(x, y)))),
      // No other place on the page has the name, so it goes as far as it needs.
      ...(told ? [] : [-70, 80, -84, 94]).flatMap((y) => [0, 24, -24].map((x) => beside(x, y))),
    ];
    // On the other side of a limit it would say that the point is over it. A
    // point on the limit itself has no side.
    const here: Box = [cx - 0.5, cy - 0.5, cx + 0.5, cy + 0.5];
    const limits = spans.filter((span) => !crosses(here, span));
    const regions = outlines
      .filter((_, k) => !borders[k].some((edge) => crosses(here, edge)))
      .map((corners) => [corners, inside([(cx - left) / across, (cy - top) / down], corners)] as const);
    const wrong = (name: Name, slack: number) => {
      const b = less(box(name), slack);
      const [mx, my] = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
      const { long, line } = lead(name);
      const on = spans.filter((span) => crosses(b, span));
      let sum = 0;
      if (
        limits.some(([x1, y1, x2]) => (x1 === x2 ? (mx - x1) * (cx - x1) < 0 : (my - y1) * (cy - y1) < 0)) ||
        regions.some(([corners, within]) => inside([(mx - left) / across, (my - top) / down], corners) !== within)
      )
        sum += 200;
      if (told && long > 40) sum += 1000;
      if (long > leadFrom && blocked(line)) sum += 100;
      if (edges.some((edge) => crosses(b, edge))) sum += 40;
      // On a dashed line that its point is on as well it is still at its place.
      if (on.length && !on.some((span) => limits.includes(span))) sum -= 35;
      return sum;
    };
    const solid = [...curves, ...limits, ...(pole ? [pole] : [])];
    // The line to a name runs through no other name. A few pixels from its
    // point it is clear of every line, also of the curve its point is on.
    const blocked = ([x1, y1, x2, y2]: readonly number[]) => {
      if (boxes.some((b) => !holds(b, cx, cy) && crosses(b, [x1, y1, x2, y2]))) return true;
      const long = Math.hypot(x2 - x1, y2 - y1);
      const around: Box = [Math.min(x1, x2) - 2, Math.min(y1, y2) - 2, Math.max(x1, x2) + 2, Math.max(y1, y2) + 2];
      const close = solid.filter((line) => crosses(around, line));
      if (!close.length) return false;
      for (let at = 5; at <= long; at += 4) {
        const [x, y] = [x1 + ((x2 - x1) * at) / long, y1 + ((y2 - y1) * at) / long];
        if (close.some((line) => crosses([x - 2, y - 2, x + 2, y + 2], line))) return true;
      }
      return false;
    };
    return [{ i, cy, tone, told, far: near.length, places: [...near, ...far], lead, wrong, key }];
  });
  const first = texts.length;
  const order: number[] = [];
  /** Take the best place for a name, and tell whether nothing is under it there. The line of the mark may be. */
  const point = ({ i, tone, told, places, far, lead, wrong, key }: (typeof pointed)[number]) => {
    const held = s.sides.get(key);
    // Rather near than far off, rather where it is than there, and on the side it is on.
    const side = choose(key, places, far, wrong, (name, old) => {
      const { long } = lead(name);
      return (long > leadFrom ? long * 0.4 + (old || long > 64 ? 40 : 0) : 0) + (old && old.anchor !== name.anchor ? 2 : 0);
    });
    const name = places[side];
    const { long, line } = lead(name);
    // One that was left off is back once it has room to spare.
    const off = told && held === -1;
    const slack = off ? -4 : side === held ? 1.5 : 0;
    const cost = trouble(name, slack) + wrong(name, slack);
    s.sides.set(key, side);
    put(name);
    order.push(i);
    if (long > leadFrom) leads.push({ line, paint: tone });
    return !cost || (cost === 40 && long <= leadFrom && !off);
  };
  pointed.filter(({ told }) => !told).forEach(point);
  // The row below the plot has the values of the others. Where they are on
  // different lines, all of them have their names if each finds room, or none
  // has. The words for a screen reader have them all.
  const told = pointed.filter(({ told }) => told);
  const places = new Set(told.map(({ cy }) => Math.round(cy)));
  for (const group of places.size > 1 ? [told] : told.map((one) => [one])) {
    const before = [texts, boxes, leads, order].map((list) => list.length);
    if (group.map(point).every(Boolean)) continue;
    [texts, boxes, leads, order].forEach((list, k) => (list.length = before[k]));
    for (const { key } of group) s.sides.set(key, -1);
  }
  // Each keeps its element, whichever came first.
  const pointers = texts.splice(first);
  texts.push(...order.map((_, k) => k).sort((a, b) => order[a] - order[b]).map((k) => pointers[k]));
  fit(parts.leads, leads.length, () => shape('line')).forEach((el, k) => {
    const [x1, y1, x2, y2] = leads[k].line;
    place(el, { x1, y1, x2, y2 });
    color(el, leads[k].paint);
  });

  // The name of a region inside it. One with no room goes into the key.
  // The row of values at the mark names the lines as well, but for those it leaves out.
  const keyed: [name: string, kind: 'line' | 'area', paint: PlotPaint | undefined, series?: number][] = direct
    ? []
    : named
        .filter(([, i]) => !values.some((value) => value.i === i))
        .map(([name, i]) => [name, 'line', lines[i][2], i]);
  lines.forEach(([name, samples, tone], i) => {
    const gaps = namedGaps(p, samples);
    if (!gaps) return;
    const entry = keyed.find((item) => item[3] === i);
    if (entry) entry[0] += ' · ' + gaps;
    else keyed.push([lines.length === 1 ? gaps : nameOf(name, 'Line', i) + ' · ' + gaps, 'line', tone, i]);
  });
  areas.forEach(([name, , tone], i) => {
    if (!name) return;
    const key = 'area ' + i + ' ' + name;
    const at = roomIn(
      outlines[i],
      outlines.filter((_, k) => k !== i),
      [measure(name, 'xy-name'), 13],
      [...boxes, ...flags],
      [...stretches, ...axes],
      s.frame,
      pole?.[0],
      p.scrub,
      s.sides.get(key)
    );
    if (at) {
      taken.add(key);
      s.sides.set(key, at.side);
      put({ text: name, x: at.x, y: at.y + 4, anchor: 'middle', kind: 'area', paint: tone });
    } else keyed.push([name, 'area', tone]);
  });
  for (const known of [s.sides, s.points])
    for (const key of known.keys()) if (!taken.has(key)) known.delete(key);

  fit(parts.names, texts.length, () => shape('text', 'xy-name')).forEach((el, i) => {
    const name = texts[i];
    el.textContent = name.text;
    place(el, { x: name.x, y: name.y });
    el.setAttribute('text-anchor', name.anchor);
    el.setAttribute('data-kind', name.kind);
    color(el, name.paint, name.series);
  });

  // The mark: a pole with its place on a flag, and a point on every line.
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
      .map(({ value, i }) => [value, i] as const)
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
            said(x.name, x.full(handle[0], p.grid && grainOf(wayAcross(p.grid), handle[0], p.logX), p.drag)) +
            ', ' +
            said(y.name, y.full(handle[1], p.grid && grainOf(wayUp(p.grid), handle[1], p.logY), p.drag)) +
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
      [readMark(p, x), ...values.map(({ name, text }) => said(name, text)), ...(gap ? [gap.text] : [])].join(', ')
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
    write(cells[0], x.name, readMark(p, x));
    cells[0].className = 'xy-where';
    values.forEach(({ i, name, value, text }, k) => {
      write(cells[k + 1], name, value === undefined ? '–' : text);
      color(cells[k + 1], lines[i][2], i);
      attribute(cells[k + 1], 'data-dash', dash(i));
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
      points: new Map(),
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
