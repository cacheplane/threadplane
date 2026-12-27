import { several } from './label-room.js';

// A map: a plan from above, north up, to one scale both ways. The guest has
// done the trigonometry, so every place here is east and north of the origin
// in the unit of the map. This file fits them into the column, draws them,
// and finds room for every name. It builds its elements once and moves them
// afterwards: the aircraft a reader holds is the same one from frame to frame.

/** A color of the page's theme, or one of the four that carry a meaning. */
export type MapPaint = 'ink' | 'muted' | 'signal' | 'tint' | 'paper' | 'good' | 'warn' | 'bad' | 'info' | `#${string}`;
export type MapKind = 'airport' | 'vor' | 'fix' | 'aircraft' | 'point' | 'tower';
/**
 * Where a track goes next. With a third number it gets there in a turn of
 * that many degrees, to the right where it is above zero. The two ends and the
 * angle say which circle that is, so no turn can be one that does not exist.
 */
export type MapLeg = readonly [x: number, y: number] | readonly [x: number, y: number, sweep: number];

export interface MapItem {
  readonly label: string;
  /** What distances count, such as `NM`. */
  readonly unit?: string;
  /** How far across the view is. Without it the view holds everything. */
  readonly span?: number;
  /** The middle of the view. Without it, the middle of what is drawn. */
  readonly center?: readonly [x: number, y: number];
  /** Up to 16. An aircraft can have a heading, in degrees clockwise from north. */
  readonly places?: readonly (readonly [name: string, x: number, y: number, kind: MapKind, heading?: number])[];
  /** Up to 8, each through 2 to 128 points, with an arrowhead at its end. */
  readonly tracks?: readonly (readonly [
    label: string,
    path: readonly MapLeg[],
    style: 'solid' | 'dash' | 'ghost',
    paint?: MapPaint
  ])[];
  /** Whole circles: range rings, protected areas, glide range. */
  readonly rings?: readonly (readonly [x: number, y: number, radius: number, label: string, paint?: MapPaint])[];
  /** Open arcs around a point, from one bearing to another. `to` is below `from` where it runs back. */
  readonly arcs?: readonly (readonly [
    x: number,
    y: number,
    radius: number,
    from: number,
    to: number,
    label: string,
    paint?: MapPaint
  ])[];
  /** Lines from a point on a bearing, with their label at the far end. */
  readonly rays?: readonly (readonly [
    x: number,
    y: number,
    bearing: number,
    length: number,
    label: string,
    paint?: MapPaint
  ])[];
  /** Shaded wedges, clockwise from `from` to `to`. */
  readonly sectors?: readonly (readonly [
    x: number,
    y: number,
    radius: number,
    from: number,
    to: number,
    label: string,
    paint?: MapPaint
  ])[];
  /** A length of 0 is a runway of no known length: it is drawn as a sign. */
  readonly runways?: readonly (readonly [x: number, y: number, heading: number, length: number, number: string])[];
  /** Where the wind blows from, how fast, and the unit of that. */
  readonly wind?: readonly [from: number, speed: number, unit: string];
  /** The words for the wind, where a direction and a speed do not say all of it. A wind that has no direction has only these. */
  readonly windNote?: string;
  /** The place a reader can move, by its position in `places`. */
  readonly move?: number;
  /** The reader can move that place, in whole degrees round the origin and steps of `step` out. */
  readonly drag?: true;
  /** How far one step of its range is. */
  readonly step?: number;
  readonly disabled?: true;
}
/** What the reader did: the moved place is now on this bearing at this range from the origin. */
export interface MapAct {
  move?(bearing: number, range: number): void;
}

const NS = 'http://www.w3.org/2000/svg';
// Only the host creates markup and geometry. Names and labels are text.
function part<K extends keyof HTMLElementTagNameMap>(tag: K, name: string) {
  const el = document.createElement(tag);
  el.className = name;
  return el;
}
function shape<K extends keyof SVGElementTagNameMap>(tag: K, name = '') {
  const el = document.createElementNS(NS, tag);
  if (name) el.setAttribute('class', name);
  return el;
}
const attribute = (el: Element, name: string, value: string | undefined) =>
  value === undefined ? el.removeAttribute(name) : el.setAttribute(name, value);
const px = (n: number) => String(Math.round(n * 100) / 100);
function place(el: Element, numbers: Record<string, number>) {
  for (const [name, value] of Object.entries(numbers)) el.setAttribute(name, px(value));
}

const fine = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 });
const large = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
/** Four digits say enough about a small number. A large one keeps its thousands apart. */
const written = (value: number) => (Math.abs(value) >= 1000 ? large : fine).format(value);
const tidy = (value: number) => Number(value.toPrecision(12)) || 0;
/** A distance that was worked out, and not given, says three digits. */
const about = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });

const RAD = Math.PI / 180;
/** The way a bearing points: how far east and how far north. */
const way = (bearing: number) => [Math.sin(bearing * RAD), Math.cos(bearing * RAD)];
const bearingOf = (east: number, north: number) => ((Math.atan2(east, north) / RAD) % 360 + 360) % 360;
/** A bearing as pilots say it: three digits, and 360 for north. */
const three = (bearing: number) => String(Math.round(bearing) % 360 || 360).padStart(3, '0');
/** The most steps of range a move can carry. The guest has the same. */
const steps = 9999;

/** The circle a turn is part of, where it starts on it and how far it goes round. */
function turnOf(from: MapLeg, to: MapLeg) {
  const sweep = to[2];
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const chord = Math.hypot(dx, dy);
  if (!sweep || !chord) return undefined;
  const half = (Math.abs(sweep) / 2) * RAD;
  const r = chord / (2 * Math.sin(half));
  // The middle of the circle is beside the middle of the chord, on the side it turns to.
  const side = (Math.sign(sweep) * r * Math.cos(half)) / chord;
  const [cx, cy] = [(from[0] + to[0]) / 2 + dy * side, (from[1] + to[1]) / 2 - dx * side];
  return { cx, cy, r, start: bearingOf(from[0] - cx, from[1] - cy), sweep };
}
/** Part of a circle as corners, six degrees apart at most. */
function curve(cx: number, cy: number, r: number, from: number, to: number) {
  const count = Math.max(1, Math.ceil(Math.abs(to - from) / 6));
  return Array.from({ length: count + 1 }, (_, k) => {
    const [east, north] = way(from + ((to - from) * k) / count);
    return [cx + r * east, cy + r * north];
  });
}
/** A track as corners, with its turns as many short lines. */
function outline(path: readonly MapLeg[]) {
  const out = [[path[0][0], path[0][1]]];
  for (let i = 1; i < path.length; i++) {
    const turn = turnOf(path[i - 1], path[i]);
    if (turn) out.push(...curve(turn.cx, turn.cy, turn.r, turn.start, turn.start + turn.sweep).slice(1, -1));
    out.push([path[i][0], path[i][1]]);
  }
  return out;
}
/** The way a track points where it ends, as a bearing. */
function headingAt(path: readonly MapLeg[]) {
  const [from, to] = [path[path.length - 2], path[path.length - 1]];
  const turn = turnOf(from, to);
  return turn ? turn.start + turn.sweep + 90 * Math.sign(turn.sweep) : bearingOf(to[0] - from[0], to[1] - from[1]);
}
/** The other end of a runway: 27 is 09, and a left one is a right one from there. */
function reciprocal(number: string) {
  const n = ((parseInt(number, 10) + 17) % 36) + 1;
  const letter = { L: 'R', R: 'L', C: 'C' }[number.slice(2)] ?? '';
  return String(n).padStart(2, '0') + letter;
}

/** Every line of the map as corners, in its own unit: what the view must hold, and what a name must not strike. */
function linesOf(p: MapItem) {
  const { tracks = [], rings = [], arcs = [], rays = [], sectors = [], runways = [] } = p;
  return {
    tracks: tracks.map(([, path]) => outline(path)),
    rings: rings.map(([x, y, r]) => curve(x, y, r, 0, 360)),
    arcs: arcs.map(([x, y, r, from, to]) => curve(x, y, r, from, to)),
    rays: rays.map(([x, y, bearing, length]) => {
      const [east, north] = way(bearing);
      return [[x, y], [x + length * east, y + length * north]];
    }),
    sectors: sectors.map(([x, y, r, from, to]) => [[x, y], ...curve(x, y, r, from, to), [x, y]]),
    runways: runways.map(([x, y, heading, length]) => {
      const [east, north] = way(heading);
      return [[x - (length / 2) * east, y - (length / 2) * north], [x + (length / 2) * east, y + (length / 2) * north]];
    }),
  };
}
type Lines = ReturnType<typeof linesOf>;

/** The picture: how large it is, how many pixels a unit is, and what is in its middle. */
interface View {
  width: number;
  height: number;
  scale: number;
  cx: number;
  cy: number;
}
/**
 * The longest line that has dashes, in pixels: hundreds of times across the
 * page. A browser draws every dash, also those nobody can see, and on a map
 * zoomed in that far they would hold the picture up for seconds.
 */
const farthest = 90_000;
/** Room around what is drawn, for a sign and one line of words. */
const edge = 28;
function viewOf(p: MapItem, width: number, lines: Lines): View {
  const all = [...Object.values(lines).flat(2), ...(p.places ?? []).map(([, x, y]) => [x, y])];
  const xs = all.map((at) => at[0]);
  const ys = all.map((at) => at[1]);
  let [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (!all.length) [x1, x2, y1, y2] = [0, 0, 0, 0];
  if (x1 === x2 && y1 === y2) {
    // One place alone has no size. A hundred steps, or ten units, are around it.
    const half = p.step ? p.step * 50 : 5;
    [x1, x2, y1, y2] = [x1 - half, x2 + half, y1 - half, y2 + half];
  }
  const [low, high] = [Math.round(width * 0.5), Math.round(Math.min(width, 420))];
  const [across, down] = [x2 - x1, y2 - y1];
  let scale = p.span ? width / p.span : across ? (width - 2 * edge) / across : Infinity;
  const height = Math.round(Math.min(high, Math.max(low, scale === Infinity ? high : down * scale + 2 * edge)));
  if (!p.span && down) scale = Math.min(scale, (height - 2 * edge) / down);
  const [cx, cy] = p.center ?? [(x1 + x2) / 2, (y1 + y2) / 2];
  return { width, height, scale, cx, cy };
}

/** Words in the picture: where their middle is, half their size, and how far they are turned. */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  a: number;
}
function corners({ x, y, w, h, a }: Box) {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * w * c - j * h * s, y + i * w * s + j * h * c]);
}
/** Whether two boxes share any room. Turned ones are apart where some side of either has the other all beyond it. */
function overlap(a: Box, b: Box) {
  if (!a.a && !b.a) return Math.abs(a.x - b.x) < a.w + b.w && Math.abs(a.y - b.y) < a.h + b.h;
  const [ca, cb] = [corners(a), corners(b)];
  return [a.a, a.a + Math.PI / 2, b.a, b.a + Math.PI / 2].every((angle) => {
    const along = (list: number[][]) => list.map(([x, y]) => x * Math.cos(angle) + y * Math.sin(angle));
    const [pa, pb] = [along(ca), along(cb)];
    return Math.max(...pa) > Math.min(...pb) && Math.max(...pb) > Math.min(...pa);
  });
}
/** Tells of any line, from one point to another, whether it passes through a box. */
function strikes({ x, y, w, h, a }: Box) {
  const [c, s] = [Math.cos(-a), Math.sin(-a)];
  return ([x1, y1, x2, y2]: readonly number[]) => {
    // The line as the box sees it, cut to the box.
    const [startX, startY] = [(x1 - x) * c - (y1 - y) * s, (x1 - x) * s + (y1 - y) * c];
    const [byX, byY] = [(x2 - x) * c - (y2 - y) * s - startX, (x2 - x) * s + (y2 - y) * c - startY];
    if ((!byX && Math.abs(startX) >= w) || (!byY && Math.abs(startY) >= h)) return false;
    const [one, other] = byX ? [(-w - startX) / byX, (w - startX) / byX] : [0, 1];
    const [low, high] = byY ? [(-h - startY) / byY, (h - startY) / byY] : [0, 1];
    return Math.max(0, Math.min(one, other), Math.min(low, high)) < Math.min(1, Math.max(one, other), Math.max(low, high));
  };
}
const crosses = (box: Box, line: readonly number[]) => strikes(box)(line);
/**
 * The lines on the page by the squares they are in, so that words ask only
 * about those near them. A few tracks of many turns are thousands of short
 * lines, and there are hundreds of places to try for the words beside them.
 */
function linesBySquare(width: number, height: number) {
  const side = 24;
  const lines: (readonly number[])[] = [];
  const squares: number[][] = [];
  /** The question each line was looked at for last: it can be in several squares. */
  const asked: number[] = [];
  let question = 0;
  const at = (place: number, size: number) => Math.min(Math.ceil(size / side), Math.max(0, Math.floor(place / side)));
  const columns = Math.ceil(width / side) + 1;
  /** Go through the squares under a part of the page, until `see` has seen enough. What is off the page is at its edge. */
  function under(left: number, top: number, right: number, bottom: number, see: (square: number) => boolean) {
    for (let row = at(top, height); row <= at(bottom, height); row++)
      for (let column = at(left, width); column <= at(right, width); column++) if (see(row * columns + column)) return;
  }
  return {
    add(line: readonly number[]) {
      const [x1, y1, x2, y2] = line;
      const k = lines.push(line) - 1;
      under(Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2), (square) => {
        (squares[square] ??= []).push(k);
        return false;
      });
    },
    /** Go through the lines that pass through a box, each once and in any order, until `see` has seen enough. */
    through(box: Box, see: (k: number) => boolean) {
      const { x, y, w, h, a } = box;
      const [c, s] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
      const [wide, high] = [w * c + h * s, w * s + h * c];
      const struck = strikes(box);
      question++;
      under(x - wide, y - high, x + wide, y + high, (square) =>
        (squares[square] ?? []).some((k) => {
          if (asked[k] === question) return false;
          asked[k] = question;
          return struck(lines[k]) && see(k);
        })
      );
    },
  };
}
/** How far the edge of words is from their middle, in a direction. */
const reach = (dx: number, dy: number, w: number, h: number) => Math.abs(dx) * w + Math.abs(dy) * h;

// The signs of the places, around their own middle and in pixels. The first
// is an outline on the ground of the map, the second is solid.
const dot = (r: number, y = 0) => `M${-r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const signs: Record<MapKind, readonly [outline: string, solid: string, radius: number]> = {
  airport: [dot(5) + 'M0-5V-8.5M5 0H8.5M0 5V8.5M-5 0H-8.5', '', 8.5],
  vor: ['M7 0L3.5 6.06L-3.5 6.06L-7 0L-3.5-6.06L3.5-6.06Z', dot(1.7), 7],
  fix: ['M0-7L6.1 3.5L-6.1 3.5Z', '', 7],
  // Seen from above, nose to the north.
  aircraft: [
    '',
    'M0-11C1.5-11 2.3-9.2 2.3-6.6V-3L11 2.4V4.6L2.3 1.8L1.8 7L5 9.6V11.2L0 10L-5 11.2V9.6L-1.8 7L-2.3 1.8L-11 4.6V2.4L-2.3-3V-6.6C-2.3-9.2-1.5-11 0-11Z',
    11,
  ],
  point: ['', dot(3.2), 4],
  tower: ['M-5 6L0-7L5 6', dot(1.5, 4.5), 7],
};
const kindNames: Record<MapKind, string> = {
  airport: 'airport',
  vor: 'VOR',
  fix: 'fix',
  aircraft: 'aircraft',
  point: 'point',
  tower: 'tower',
};

/** The bearing in whole degrees and the range in steps that are nearest to a place. */
function polar(x: number, y: number, step: number) {
  const n = Math.min(steps, Math.round(Math.hypot(x, y) / step));
  return [n ? Math.round(bearingOf(x, y)) % 360 : 0, n];
}

/** The words of a map: who is where from the origin, and what a position is called. */
function wordsOf(p: MapItem) {
  const { places = [] } = p;
  const unit = p.unit ? ' ' + p.unit : '';
  // A place that can be moved is no place to count from.
  const home = places.find(([, x, y], i) => i !== p.move && !x && !y)?.[0];
  const far = (amount: number) => written(amount) + unit;
  const nearly = (amount: number) => (Math.abs(amount) >= 1000 ? large : about).format(amount) + unit;
  /** From the origin, as a pilot says it. */
  const where = (x: number, y: number) =>
    x || y
      ? `${nearly(Math.hypot(x, y))} from ${home ?? 'the center'} on the ${three(bearingOf(x, y))} bearing`
      : home
        ? 'at ' + home
        : 'at the center';
  /** The place that is there, or where that is. */
  const spot = (x: number, y: number) =>
    places.find((at) => at[1] === x && at[2] === y)?.[0] ?? (x || y ? where(x, y) : home ?? 'the center');
  return { far, nearly, where, spot, home };
}

/**
 * A racetrack as a hold is laid out: from the fix round to the fix again,
 * both turns half circles the same way. Its words are those of a clearance.
 */
function holdOf(path: readonly MapLeg[]) {
  if (path.length !== 5) return undefined;
  const [fix, abeam, far, back, end] = path;
  const closed = fix[0] === end[0] && fix[1] === end[1];
  if (!closed || !abeam[2] || Math.abs(abeam[2]) !== 180 || abeam[2] !== back[2] || far[2] || end[2]) return undefined;
  const [east, north] = [end[0] - back[0], end[1] - back[1]];
  return { fix, inbound: bearingOf(east, north), leg: Math.hypot(east, north), side: abeam[2] > 0 ? 'right' : 'left' };
}

/** All that a map shows, in plain words. */
export function describeMap(p: MapItem): string {
  const { places = [], tracks = [], rings = [], arcs = [], rays = [], sectors = [], runways = [], wind } = p;
  const { far, nearly, where, spot } = wordsOf(p);
  const named = (label: string, rest: string) => (label ? `${label}: ${rest}` : rest[0].toUpperCase() + rest.slice(1));
  const said = [
    `${/[.?!]$/.test(p.label) ? p.label : p.label + '.'} A map from above, north up${p.unit ? `, distances in ${p.unit}` : ''}.`,
    ...places.map(
      ([name, x, y, kind, heading]) =>
        `${name} (${kindNames[kind]}): ${x || y ? where(x, y) : 'at the center'}${heading === undefined ? '' : `, heading ${three(heading)}`}.`
    ),
    ...tracks.map(([label, path, style]) => {
      const look = style === 'dash' ? ' (dashed)' : style === 'ghost' ? ' (faint)' : '';
      const hold = holdOf(path);
      if (hold)
        return `${label || 'Hold'}${look}: a hold at ${spot(hold.fix[0], hold.fix[1])}, inbound course ${three(hold.inbound)}, ${hold.side} turns, legs of ${nearly(hold.leg)}.`;
      const stops = path.map(([x, y, sweep], i) =>
        sweep && i ? `a ${sweep > 0 ? 'right' : 'left'} turn of ${Math.round(Math.abs(sweep))}° to ${spot(x, y)}` : spot(x, y)
      );
      return `${label || 'Track'}${look}: ${stops.join(', then ')}.`;
    }),
    ...rings.map(([x, y, r, label]) => named(label === far(r) ? '' : label, `a ring of ${far(r)} around ${spot(x, y)}.`)),
    ...arcs.map(([x, y, r, from, to, label]) =>
      named(label, `an arc of ${far(r)} around ${spot(x, y)} from the ${three(from)} to the ${three(to)} bearing.`)
    ),
    ...rays.map(([x, y, bearing, length, label]) =>
      named(label === three(bearing) + '°' ? '' : label, `a line from ${spot(x, y)} on the ${three(bearing)} bearing, ${far(length)} long.`)
    ),
    ...sectors.map(([x, y, r, from, to, label]) =>
      named(label, `a sector around ${spot(x, y)} from the ${three(from)} bearing clockwise to the ${three(to)} bearing, out to ${far(r)}.`)
    ),
    ...runways.map(
      ([x, y, heading, length, number]) =>
        `Runway ${number}/${reciprocal(number)} ${x || y || spot(x, y) !== 'the center' ? 'at ' + spot(x, y) : 'at the center'}, heading ${three(heading)}${length ? `, ${far(length)} long` : ''}.`
    ),
    ...(p.windNote ? [p.windNote + '.'] : wind ? [wind[1] ? `Wind from ${three(wind[0])}° at ${written(wind[1])} ${wind[2]}.` : 'Wind calm.'] : []),
    ...(p.move !== undefined && places[p.move] ? [`${places[p.move][0]} can be moved.`] : []),
  ];
  return said.join(' ');
}

/** Where the moved place is, for assistive technology: "250° at 8 NM from ABC". */
function sayMove(p: MapItem) {
  const [, x, y] = (p.places ?? [])[p.move ?? 0];
  const { far, home } = wordsOf(p);
  const [bearing, n] = polar(x, y, p.step ?? 1);
  if (!n) return 'at ' + (home ?? 'the center');
  return `${three(bearing)}° at ${far(tidy(n * (p.step ?? 1)))} from ${home ?? 'the center'}`;
}

interface State {
  p: MapItem;
  act: MapAct;
  off: boolean;
  width: number;
  view: View;
  /**
   * The pointer that holds the aircraft: how far from its middle it took hold,
   * the view at that time, which stays while it is held so that the map does
   * not move under the finger, and the bearing and range it last asked for.
   */
  held?: { id: number; dx: number; dy: number; view: View; last: string };
  /** Where the keys last asked for. The answer rounds it to a bearing and a range, and the next key goes on from here. */
  sent?: { x: number; y: number; code: string };
  readonly parts: ReturnType<typeof build>;
  measure(text: string, kind: string): number;
}
const states = new WeakMap<HTMLElement, State>();
/** How far each sign is turned, so that it turns the short way to its next heading. */
const turned = new WeakMap<Element, number>();

function build(el: HTMLElement) {
  const title = part(el.tagName === 'FIGURE' ? 'figcaption' : 'div', 'map-title');
  const pic = part('div', 'map-pic');
  // East is to the right on every page, and so are the arrow keys.
  pic.dir = 'ltr';
  const svg = shape('svg', 'map-svg');
  const drawn = shape('g');
  // The picture is for the eye. The words under it say the same.
  drawn.setAttribute('aria-hidden', 'true');
  const frame = drawn.appendChild(shape('rect', 'map-frame'));
  const field = drawn.appendChild(shape('svg', 'map-field'));
  const group = (name: string, parent: Element = field) => parent.appendChild(shape('g', name));
  const sectors = group('map-sectors');
  const rings = group('map-rings');
  const arcs = group('map-arcs');
  const rays = group('map-rays');
  const runways = group('map-runways');
  const tracks = group('map-tracks');
  const leaders = group('map-leaders');
  const places = group('map-places');
  const names = group('map-names');
  const north = group('map-north', drawn);
  north.append(shape('path'), shape('text'));
  north.children[0].setAttribute('d', 'M0 34V16M-4.5 22L0 13L4.5 22');
  north.children[1].textContent = 'N';
  place(north.children[1], { x: 0, y: 9 });
  const scale = group('map-scale', drawn);
  scale.append(shape('path'), shape('text', 'map-foot'));
  const wind = group('map-wind', drawn);
  wind.append(shape('path'), shape('text', 'map-foot'), shape('text', 'map-foot'));
  wind.children[0].setAttribute('d', 'M0 8V-7M-4-2L0-9L4-2');
  // It measures words, so that names find room. No one sees or hears it.
  const probe = drawn.appendChild(shape('text'));
  probe.setAttribute('visibility', 'hidden');
  // What a hand takes hold of is larger than what one sees.
  const mover = shape('g', 'map-mover');
  mover.append(shape('circle', 'map-reach'), shape('circle', 'map-ring'), shape('path', 'map-solid'));
  place(mover.children[0], { r: 20 });
  place(mover.children[1], { r: 15 });
  svg.append(drawn, mover);
  pic.append(svg);
  const key = part('div', 'map-key');
  const text = part('p', 'map-said');
  el.classList.add('map');
  el.replaceChildren(title, pic, key, text);
  return {
    title, pic, svg, frame, field, sectors, rings, arcs, rays, runways, tracks, leaders, places, names,
    north, scale, wind, probe, mover, key, text,
  };
}

/** How wide words are on the page. Where nothing is laid out, about as wide. */
function measurer(probe: SVGTextElement) {
  const known = new Map<string, number>();
  return (text: string, kind: string) => {
    const key = kind + '\n' + text;
    let width = known.get(key);
    if (width !== undefined) return width;
    probe.setAttribute('class', kind);
    probe.textContent = text;
    width = typeof probe.getComputedTextLength === 'function' ? probe.getComputedTextLength() : 0;
    probe.textContent = '';
    probe.removeAttribute('class');
    if (!(width > 0)) return text.length * (kind === 'map-name' ? 6.9 : 6.2);
    if (known.size > 400) known.clear();
    known.set(key, width);
    return width;
  };
}

/** Where a pointer is in the picture, in its own pixels. */
function pointAt(s: State, e: { clientX: number; clientY: number }) {
  const box = s.parts.svg.getBoundingClientRect();
  const grow = box.width ? s.view.width / box.width : 1;
  return [(e.clientX - box.left) * grow, (e.clientY - box.top) * grow];
}
/** Ask for the place at a position of the map, in the frame, unless it was `from` there. */
function moveTo(s: State, x: number, y: number, from: string, view: View) {
  const { step = 1 } = s.p;
  // It stays in the picture, where a hand can take it again.
  const [across, down] = [(view.width / 2 - 12) / view.scale, (view.height / 2 - 12) / view.scale];
  x = Math.min(view.cx + across, Math.max(view.cx - across, x));
  y = Math.min(view.cy + down, Math.max(view.cy - down, y));
  const [bearing, n] = polar(x, y, step);
  const code = bearing + ':' + n;
  s.sent = { x, y, code };
  if (code !== from) s.act.move?.(bearing, tidy(n * step));
  return code;
}

function bind(el: HTMLElement, s: State) {
  const { svg, mover } = s.parts;
  const here = () => {
    const [, x, y] = (s.p.places ?? [])[s.p.move ?? 0];
    return { x, y, code: polar(x, y, s.p.step ?? 1).join(':') };
  };
  const movable = () => !s.off && s.p.move !== undefined && !!(s.p.places ?? [])[s.p.move];
  const follow = (e: PointerEvent) => {
    const { held } = s;
    if (!held || held.id !== e.pointerId) return;
    const [x, y] = pointAt(s, e);
    const { view } = held;
    held.last = moveTo(
      s,
      view.cx + (x - held.dx - view.width / 2) / view.scale,
      view.cy - (y - held.dy - view.height / 2) / view.scale,
      held.last,
      view
    );
  };
  mover.onpointerdown = (e) => {
    if (!movable() || s.held || !e.isPrimary || e.button) return;
    mover.setPointerCapture?.(e.pointerId);
    // Keep the focus where the keys work, and select no text.
    e.preventDefault();
    const [x, y] = pointAt(s, e);
    const at = here();
    const { view } = s;
    // The aircraft keeps its distance from the pointer.
    s.held = {
      id: e.pointerId,
      dx: x - (view.width / 2 + (at.x - view.cx) * view.scale),
      dy: y - (view.height / 2 - (at.y - view.cy) * view.scale),
      view,
      last: at.code,
    };
    svg.setAttribute('data-held', '');
    mover.focus({ preventScroll: true });
  };
  mover.onpointermove = follow;
  mover.onpointerup = mover.onpointercancel = mover.onlostpointercapture = (e) => {
    if (s.held?.id !== e.pointerId) return;
    s.held = undefined;
    svg.removeAttribute('data-held');
    // Let go, the map fits what it holds again.
    paint(el, s);
  };
  // No style keeps the page from scrolling under a finger on a shape.
  mover.addEventListener(
    'touchstart',
    (e) => {
      if (movable() && e.touches.length === 1 && e.cancelable) e.preventDefault();
    },
    { passive: false }
  );
  mover.onkeydown = (e) => {
    if (!movable() || e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey) return;
    const far = (e.shiftKey ? 10 : 1) * (s.p.step ?? 1);
    const to: Record<string, [number, number]> = {
      ArrowLeft: [-far, 0],
      ArrowRight: [far, 0],
      ArrowDown: [0, -far],
      ArrowUp: [0, far],
      PageDown: [0, -10 * (s.p.step ?? 1)],
      PageUp: [0, 10 * (s.p.step ?? 1)],
    };
    if (!Object.hasOwn(to, e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const at = here();
    // A step too small to change the bearing or the range is kept for the next key.
    const from = s.sent?.code === at.code ? s.sent : at;
    moveTo(s, from.x + to[e.key][0], from.y + to[e.key][1], at.code, s.view);
  };
}

/** Words to find room for: their text and half their size, and the places to try, the best first. */
interface Label {
  text: string;
  kind: 'map-name' | 'map-note' | 'map-number';
  w: number;
  h: number;
  paint?: MapPaint;
  tries: Try[];
  /** What a key says for it where it finds no room, and how the key draws that. */
  key?: readonly [text: string, look: string];
  /** The sign of a place it names: its middle and how far that reaches. */
  sign?: readonly [cx: number, cy: number, r: number];
}
interface Try {
  x: number;
  y: number;
  /** How far the words are turned, in radians. */
  a?: number;
  /** How much worse this is than the best place. */
  cost?: number;
  /** A line from the thing to its words, where they are apart. */
  lead?: readonly number[];
}

function paint(el: HTMLElement, s: State) {
  const { p, parts, measure } = s;
  const { places = [], tracks = [], rings = [], arcs = [], rays = [], sectors = [], runways = [], wind } = p;
  parts.title.textContent = p.label;
  if (el.tagName !== 'FIGURE') {
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', p.label);
  }

  // The map is as wide as its column, and its words keep their size.
  const width = Math.max(240, Math.round(s.width) || 360);
  const lines = linesOf(p);
  const view = s.held && s.held.view.width === width ? s.held.view : viewOf(p, width, lines);
  s.view = view;
  const { height, scale } = view;
  const X = (x: number) => width / 2 + (x - view.cx) * scale;
  const Y = (y: number) => height / 2 - (y - view.cy) * scale;
  /** One step of a bearing on the page, where north is up and y grows downward. */
  const aim = (bearing: number) => {
    const [east, north] = way(bearing);
    return [east, -north];
  };
  const shown = (x: number, y: number, by = 0) => x >= -by && x <= width + by && y >= -by && y <= height + by;
  // A color of its own is the color itself. A name is one of the page's.
  const color = (el: Element, tone: MapPaint | undefined) => {
    const own = tone !== undefined && tone.startsWith('#');
    attribute(el, 'data-paint', own ? 'own' : tone);
    if (own) (el as HTMLElement | SVGElement).style.setProperty('--own', tone);
    else (el as HTMLElement | SVGElement).style.removeProperty('--own');
  };

  place(parts.frame, { x: 0.5, y: 0.5, width: width - 1, height: height - 1, rx: 8 });
  place(parts.field, { x: 0, y: 0, width, height });
  parts.field.setAttribute('viewBox', `0 0 ${width} ${height}`);

  // Every line of the map on the page, with whose it is: names keep off them.
  const stretches = linesBySquare(width, height);
  const owners: number[] = [];
  let lineCount = 0;
  const lay = (list: number[][][]) =>
    list.forEach((points) => {
      const id = lineCount++;
      for (let i = 1; i < points.length; i++) {
        const [x1, y1, x2, y2] = [X(points[i - 1][0]), Y(points[i - 1][1]), X(points[i][0]), Y(points[i][1])];
        if (!shown(x1, y1, 4) && !shown(x2, y2, 4)) continue;
        stretches.add([x1, y1, x2, y2]);
        owners.push(id);
      }
    });
  lay(lines.tracks);
  lay(lines.rings);
  lay(lines.arcs);
  lay(lines.rays);
  lay(lines.sectors);
  lay(lines.runways);

  /** Part of a circle around a point of the map, as the steps of a path. */
  const round = (x: number, y: number, r: number, from: number, to: number, closed: boolean) => {
    const [cx, cy, R] = [X(x), Y(y), r * scale];
    const at = (bearing: number) => {
      const [dx, dy] = aim(bearing);
      return px(cx + R * dx) + ' ' + px(cy + R * dy);
    };
    const size = px(R) + ' ' + px(R);
    if (Math.abs(to - from) >= 360) return `M${at(0)}A${size} 0 1 1 ${at(180)}A${size} 0 1 1 ${at(0)}Z`;
    const arc = `A${size} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${at(to)}`;
    return closed ? `M${px(cx)} ${px(cy)}L${at(from)}${arc}Z` : `M${at(from)}${arc}`;
  };

  several(parts.sectors, sectors.length, () => shape('path')).forEach((el, i) => {
    const [x, y, r, from, to, , tone] = sectors[i];
    el.setAttribute('d', round(x, y, r, from, to, true));
    color(el, tone);
  });
  several(parts.rings, rings.length, () => shape('circle')).forEach((el, i) => {
    const [x, y, r, , tone] = rings[i];
    place(el, { cx: X(x), cy: Y(y), r: r * scale });
    attribute(el, 'data-far', 2 * Math.PI * r * scale > farthest ? '' : undefined);
    color(el, tone);
  });
  several(parts.arcs, arcs.length, () => shape('path')).forEach((el, i) => {
    const [x, y, r, from, to, , tone] = arcs[i];
    el.setAttribute('d', round(x, y, r, from, to, false));
    color(el, tone);
  });
  several(parts.rays, rays.length, () => shape('line')).forEach((el, i) => {
    const [x, y, bearing, length, , tone] = rays[i];
    const [dx, dy] = aim(bearing);
    place(el, { x1: X(x), y1: Y(y), x2: X(x) + length * scale * dx, y2: Y(y) + length * scale * dy });
    color(el, tone);
  });

  // Things that names keep off: the signs, the runways and the north arrow.
  const taken: Box[] = [];
  const labels: Label[] = [];
  const size = (text: string, kind: Label['kind']) => ({
    text,
    kind,
    w: measure(text, kind) / 2,
    h: kind === 'map-name' ? 7.5 : 7,
  });
  /** Words at a sign: beside it, above it or under it. Over a corner they are clear of both its sides. */
  const around = (cx: number, cy: number, r: number, w: number, h: number): Try[] =>
    [[1, 0], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 1], [-1, -1], [-1, 1]].map(([dx, dy], k) => ({
      // Above and under, they stay in the frame.
      x: dx ? cx + dx * (r + 4 + w) : Math.min(width - w - 5, Math.max(w + 5, cx)),
      y: cy + dy * (r + 3 + h),
      cost: k * 0.1,
    }));
  /** Words beside a point, off it in a direction by a gap. */
  const beside = (x: number, y: number, dx: number, dy: number, gap: number, w: number, h: number) => ({
    x: x + dx * (gap + reach(dx, dy, w, h)),
    y: y + dy * (gap + reach(dx, dy, w, h)),
  });
  /** Words farther off a point, with a line that starts `r` from it and ends at the edge of the words, wherever that is. */
  const away = (x: number, y: number, dx: number, dy: number, r: number, w: number, h: number): Try[] =>
    [20, 34, 50, 68, 88].map((gap, k) => {
      const at = beside(x, y, dx, dy, gap, w, h);
      const [ex, ey] = [Math.max(at.x - w, Math.min(at.x + w, x)), Math.max(at.y - h, Math.min(at.y + h, y))];
      const long = Math.hypot(ex - x, ey - y);
      const [ux, uy] = [(ex - x) / long, (ey - y) / long];
      return { ...at, cost: 3 + k * 2, lead: [x + ux * r, y + uy * r, ex - ux * 2, ey - uy * 2] };
    });

  // A runway of a known length is a strip that long. One too short to see, or
  // of no known length, is the sign of an airport with its runway across it.
  const strips = several(parts.runways, runways.length, () => {
    const strip = shape('g');
    strip.append(shape('path', 'map-disc'), shape('path', 'map-strip'));
    return strip;
  });
  const onRunway = new Set<number>();
  runways.forEach(([x, y, heading, length, number], i) => {
    const [cx, cy] = [X(x), Y(y)];
    const [dx, dy] = aim(heading);
    const long = length * scale >= 14;
    const half = long ? (length * scale) / 2 : 6.5;
    const wide = long ? 2.5 : 1.75;
    const at = (along: number, across: number) => px(cx + dx * along - dy * across) + ' ' + px(cy + dy * along + dx * across);
    strips[i].children[0].setAttribute('d', long ? '' : `M${px(cx - 8.5)} ${px(cy)}a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0-17 0`);
    strips[i].children[1].setAttribute('d', `M${at(-half, -wide)}L${at(half, -wide)}L${at(half, wide)}L${at(-half, wide)}Z`);
    places.forEach((spot, k) => {
      if (spot[1] === x && spot[2] === y && spot[3] === 'airport') onRunway.add(k);
    });
    if (!shown(cx, cy)) return;
    const end = long ? half : 8.5;
    taken.push({ x: cx, y: cy, w: end, h: long ? 4 : 8.5, a: long ? Math.atan2(dy, dx) : 0 });
    // Each number is at the end where one lands that way: 27 is at the east end.
    for (const [text, side] of [[number, -1], [reciprocal(number), 1]] as const) {
      const label = size(text, 'map-number');
      const tip = [cx + dx * end * side, cy + dy * end * side];
      labels.push({
        ...label,
        tries: [
          beside(tip[0], tip[1], dx * side, dy * side, 4, label.w, label.h),
          beside(tip[0], tip[1], -dy, dx, 5, label.w, label.h),
          beside(tip[0], tip[1], dy, -dx, 5, label.w, label.h),
        ],
      });
    }
  });

  // The tracks, each with the head of its arrow where it ends.
  const drawnTracks = several(parts.tracks, tracks.length, () => {
    const track = shape('g');
    track.append(shape('path', 'map-track'), shape('path', 'map-head'));
    return track;
  });
  tracks.forEach(([, path, style, tone], i) => {
    const [dx, dy] = aim(headingAt(path));
    const last = path[path.length - 1];
    const before = path[path.length - 2];
    // A straight leg to a place ends at the edge of its sign, as on a chart.
    const there = places.findIndex((spot) => spot[1] === last[0] && spot[2] === last[1]);
    const room = last[2] ? 0 : Math.hypot(last[0] - before[0], last[1] - before[1]) * scale;
    const back = there >= 0 && !onRunway.has(there) && room > 40 ? signs[places[there][3]][2] + 1 : 0;
    const [ex, ey] = [X(last[0]) - dx * back, Y(last[1]) - dy * back];
    let d = `M${px(X(path[0][0]))} ${px(Y(path[0][1]))}`;
    let total = 0;
    path.slice(1).forEach((to, k) => {
      const turn = turnOf(path[k], to);
      let [x, y] = [X(to[0]), Y(to[1])];
      const [fx, fy] = [X(path[k][0]), Y(path[k][1])];
      const r = turn ? turn.r * scale : 0;
      const long = turn ? Math.abs(turn.sweep) * RAD * r : Math.hypot(x - fx, y - fy);
      total += long;
      // The line ends under the head of its arrow, so the tip is sharp.
      const cut = k === path.length - 2 && long > 9 ? 5 : 0;
      if (turn) {
        const sweep = turn.sweep - (Math.sign(turn.sweep) * cut) / r / RAD;
        const [ax, ay] = aim(turn.start + sweep);
        [x, y] = [X(turn.cx) + r * ax, Y(turn.cy) + r * ay];
        d += `A${px(r)} ${px(r)} 0 ${Math.abs(sweep) > 180 ? 1 : 0} ${sweep > 0 ? 1 : 0} ${px(x)} ${px(y)}`;
      } else if (cut) d += `L${px(x - dx * (cut + back))} ${px(y - dy * (cut + back))}`;
      else d += `L${px(x)} ${px(y)}`;
    });
    const [line, head] = Array.from(drawnTracks[i].children);
    line.setAttribute('d', d);
    attribute(line, 'data-far', total > farthest ? '' : undefined);
    head.setAttribute(
      'd',
      `M${px(ex)} ${px(ey)}L${px(ex - dx * 9.5 - dy * 4.2)} ${px(ey - dy * 9.5 + dx * 4.2)}L${px(ex - dx * 9.5 + dy * 4.2)} ${px(ey - dy * 9.5 - dx * 4.2)}Z`
    );
    drawnTracks[i].setAttribute('data-style', style);
    color(drawnTracks[i], tone);
  });

  // The places. The one a reader moves is drawn last, on top, where a hand finds it.
  const turnTo = (el: Element, heading: number) => {
    const was = turned.get(el);
    const to = was === undefined ? heading : was + ((((heading - was) % 360) + 540) % 360) - 180;
    turned.set(el, to);
    return to;
  };
  const move = p.move !== undefined && places[p.move] ? p.move : undefined;
  const signsDrawn = several(parts.places, places.length, () => {
    const sign = shape('g', 'map-place');
    sign.append(shape('path', 'map-line'), shape('path', 'map-solid'));
    return sign;
  });
  places.forEach(([name, x, y, kind, heading = 0], i) => {
    const [cx, cy] = [X(x), Y(y)];
    const [line, solid, r] = signs[kind];
    const sign = signsDrawn[i];
    const set = `translate(${px(cx)}px, ${px(cy)}px) rotate(${px(turnTo(sign, kind === 'aircraft' ? heading : 0))}deg)`;
    sign.style.transform = set;
    sign.setAttribute('data-kind', kind);
    sign.children[0].setAttribute('d', line);
    sign.children[1].setAttribute('d', solid);
    const on = shown(cx, cy);
    attribute(sign, 'display', on && i !== move && !onRunway.has(i) ? undefined : 'none');
    if (i === move) {
      parts.mover.style.transform = set;
      parts.mover.children[2].setAttribute('d', solid || line);
    }
    if (!on) return;
    if (!onRunway.has(i)) taken.push({ x: cx, y: cy, w: r, h: r, a: 0 });
    const label = size(name, 'map-name');
    // Farther off, with a line to it, where it is crowded.
    const off = Array.from({ length: 16 }, (_, k) => {
      const [dx, dy] = aim(k * 22.5 + 90);
      return away(cx, cy, dx, dy, r + 1, label.w, label.h);
    }).flat();
    labels.push({ ...label, tries: [...around(cx, cy, r, label.w, label.h), ...off], key: [name, 'place'], sign: [cx, cy, r] });
  });
  attribute(parts.mover, 'display', move !== undefined && shown(X(places[move][1]), Y(places[move][2])) ? undefined : 'none');

  // North is up. Its arrow is in the corner with the least in it.
  const cornersOf = [[1, 0], [0, 0], [1, 1], [0, 1]].map(([right, low]) => ({
    x: right ? width - 18 : 18,
    y: low ? height - 26 : 26,
    w: 11,
    h: 20,
    a: 0,
  }));
  const crowd = (box: Box) => {
    let count = taken.filter((other) => overlap(box, other)).length * 4;
    stretches.through(box, () => {
      count++;
      return false;
    });
    return count;
  };
  const northBox = cornersOf.reduce((best, box) => (crowd(box) < crowd(best) ? box : best));
  parts.north.setAttribute('transform', `translate(${px(northBox.x)} ${px(northBox.y - 18)})`);
  taken.push(northBox);

  // The label of a track is along its longest straight leg, where that is long
  // enough: the last of several as long, which is the leg with the arrow.
  tracks.forEach(([text, path, style, tone], i) => {
    if (!text) return;
    const label = size(text, 'map-note');
    const legs = path
      .slice(1)
      .map((to, k) => ({ from: path[k], to, long: Math.hypot(to[0] - path[k][0], to[1] - path[k][1]) * scale, k }))
      .sort((a, b) => b.long - a.long || b.k - a.k);
    const along: Try[] = [];
    const level: Try[] = [];
    for (const { from, to, long, k } of legs) {
      const turn = turnOf(from, to);
      if (turn) {
        // On a turn: outside its middle, then inside.
        const [dx, dy] = aim(turn.start + turn.sweep / 2);
        const [mx, my] = [X(turn.cx) + turn.r * scale * dx, Y(turn.cy) + turn.r * scale * dy];
        for (const side of [1, -1]) level.push({ ...beside(mx, my, dx * side, dy * side, 5, label.w, label.h), cost: 2 });
        continue;
      }
      const [x1, y1, x2, y2] = [X(from[0]), Y(from[1]), X(to[0]), Y(to[1])];
      const [ux, uy] = [(x2 - x1) / (long || 1), (y2 - y1) / (long || 1)];
      const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
      // A leg that another track runs along says nothing about this one. And of
      // legs as long as each other only the last is the one the words mean, as
      // the inbound leg of a hold: there they stay, also with a line through them.
      const shared = [0.3, 0.7].every((part) => {
        let other = false;
        const spot = { x: x1 + (x2 - x1) * part, y: y1 + (y2 - y1) * part, w: 1.5, h: 1.5, a: 0 };
        stretches.through(spot, (k) => (other = owners[k] < tracks.length && owners[k] !== i));
        return other;
      });
      const more = (shared ? 3 : 0) + (k !== legs[0].k && long >= legs[0].long * 0.99 ? 12 : 0);
      // Words read from left to right, whichever way the track goes.
      const a = Math.atan2(uy, ux) + (ux < -1e-9 || (Math.abs(ux) <= 1e-9 && uy > 0) ? Math.PI : 0);
      const [nx, ny] = [Math.sin(a), -Math.cos(a)];
      // Along the leg they may be anywhere that leaves both its ends free.
      const slack = long / 2 - label.w - 7;
      for (const by of slack >= 0 ? (slack > 6 ? [0, -0.5, 0.5, -1, 1] : [0]) : [])
        for (const side of [1, -1])
          along.push({
            x: mx + ux * by * slack + nx * side * (label.h + 4),
            y: my + uy * by * slack + ny * side * (label.h + 4),
            a,
            cost: more + (side < 0 ? 0.2 : 0) + Math.abs(by) * 0.3,
          });
      for (const gap of [5, 16])
        for (const part of [0.5, 0.25, 0.75])
          for (const side of [1, -1])
            level.push({
              ...beside(x1 + (x2 - x1) * part, y1 + (y2 - y1) * part, nx * side, ny * side, gap, label.w, label.h),
              cost: 2 + more + gap / 16 + Math.abs(part - 0.5),
            });
    }
    labels.push({ ...label, paint: tone, tries: [...along, ...level], key: [text, style] });
  });
  // A ray says what it is at its far end, or beside itself.
  rays.forEach(([x, y, bearing, length, text, tone]) => {
    if (!text) return;
    const label = size(text, 'map-note');
    const [dx, dy] = aim(bearing);
    const at = (part: number) => [X(x) + length * scale * dx * part, Y(y) + length * scale * dy * part];
    const tries: Try[] = [beside(at(1)[0], at(1)[1], dx, dy, 5, label.w, label.h)];
    for (const part of [0.85, 0.65, 0.45])
      for (const side of [1, -1])
        tries.push({ ...beside(at(part)[0], at(part)[1], -dy * side, dx * side, 5, label.w, label.h), cost: 1.5 - part });
    labels.push({ ...label, paint: tone, tries, key: [text, 'ray'] });
  });
  // An arc says what it is outside its middle.
  arcs.forEach(([x, y, r, from, to, text, tone]) => {
    if (!text) return;
    const label = size(text, 'map-note');
    const tries: Try[] = [];
    [0.5, 0.25, 0.75, 0.1, 0.9].forEach((part, k) => {
      const [dx, dy] = aim(from + (to - from) * part);
      const [mx, my] = [X(x) + r * scale * dx, Y(y) + r * scale * dy];
      for (const side of [1, -1]) {
        tries.push({ ...beside(mx, my, dx * side, dy * side, 5, label.w, label.h), cost: k + (side < 0 ? 0.5 : 0) });
        tries.push(...away(mx, my, dx * side, dy * side, 0, label.w, label.h));
      }
    });
    labels.push({ ...label, paint: tone, tries, key: [text, 'arc'] });
  });
  // A ring says what it is against its own line: outside it, or else inside.
  // Where every such place is on a line, as between two rings, it goes farther off.
  rings.forEach(([x, y, r, text, tone]) => {
    if (!text) return;
    const label = size(text, 'map-note');
    const tries = [45, 315, 135, 225, 0, 180, 20, 340, 160, 200, 70, 290, 110, 250, 90, 270].flatMap((bearing, k) => {
      const [dx, dy] = aim(bearing);
      const [mx, my] = [X(x) + r * scale * dx, Y(y) + r * scale * dy];
      return [1, -1].flatMap((side): Try[] => [
        { ...beside(mx, my, dx * side, dy * side, 4, label.w, label.h), cost: k * 0.1 + (side < 0 ? 0.05 : 0) },
        ...away(mx, my, dx * side, dy * side, 0, label.w, label.h).map((at) => ({ ...at, cost: (at.cost ?? 0) + k * 0.1 })),
      ]);
    });
    labels.push({ ...label, paint: tone, tries, key: [text, 'ring'] });
  });
  // A sector says what it is inside itself.
  sectors.forEach(([x, y, r, from, to, text, tone]) => {
    if (!text) return;
    const label = size(text, 'map-note');
    const [dx, dy] = Math.abs(to - from) >= 360 ? [0, 0] : aim((from + to) / 2);
    const tries: Try[] = [0.62, 0.8, 0.42].map((part, k) => ({
      x: X(x) + r * scale * part * dx,
      y: Y(y) + r * scale * part * dy,
      cost: k * 0.3,
    }));
    tries.push({ ...beside(X(x) + r * scale * dx, Y(y) + r * scale * dy, dx, dy, 5, label.w, label.h), cost: 1 });
    labels.push({ ...label, paint: tone, tries, key: [text, 'sector'] });
  });

  // Each takes the best place that is in the frame and on no other words.
  const boxOf = (label: Label, at: Try): Box => ({ x: at.x, y: at.y, w: label.w + 2, h: label.h + 0.5, a: at.a ?? 0 });
  const inFrame = (box: Box) => corners(box).every(([x, y]) => x >= 3 && x <= width - 3 && y >= 3 && y <= height - 3);
  const own = ({ sign }: Label, { x, y }: Box) => !!sign && x === sign[0] && y === sign[1];
  const settle = (label: Label) => {
    let best: Try | undefined;
    let least = Infinity;
    for (const at of label.tries) {
      const box = boxOf(label, at);
      if (!inFrame(box) || taken.some((other) => overlap(box, other))) continue;
      let cost = at.cost ?? 0;
      // A line through words is ten times worse than a place farther off.
      if (cost < least) stretches.through(box, () => (cost += 10) >= least);
      // Its own line goes through no other words and no other sign.
      const { lead } = at;
      if (lead) for (const other of taken) if (!own(label, other) && crosses(other, lead)) cost += 10;
      if (cost < least) [best, least] = [at, cost];
      if (least < 1) break;
    }
    if (best) taken.push(boxOf(label, best));
    // Later words keep off its line as off any other.
    if (best?.lead) stretches.add(best.lead);
    return best;
  };
  const placed = labels.map(settle);
  // What found no room has a number in the picture, where it is a place, and its words in a key.
  const keyed: (readonly [text: string, look: string, tone?: MapPaint])[] = [];
  const marks: { label: Label; at: Try }[] = [];
  labels.forEach((label, i) => {
    if (placed[i] || !label.key) return;
    keyed.push([label.key[0], label.key[1], label.paint]);
    if (label.key[1] !== 'place' || !label.sign) return;
    const mark: Label = { ...size(String(keyed.filter(([, look]) => look === 'place').length), 'map-number'), tries: [] };
    mark.tries = around(...label.sign, mark.w, mark.h);
    marks.push({ label: mark, at: settle(mark) ?? mark.tries[0] });
  });

  const words = several(parts.names, labels.length + marks.length, () => shape('text'));
  const leads: (readonly [line: readonly number[], tone?: MapPaint])[] = [];
  [...labels.map((label, i) => ({ label, at: placed[i] })), ...marks].forEach(({ label, at }, i) => {
    const el = words[i];
    attribute(el, 'display', at ? undefined : 'none');
    el.setAttribute('class', label.kind);
    color(el, label.paint);
    el.textContent = label.text;
    if (!at) return;
    place(el, { x: at.x, y: at.y + 4 });
    attribute(el, 'transform', at.a ? `rotate(${px(at.a / RAD)} ${px(at.x)} ${px(at.y)})` : undefined);
    if (at.lead) leads.push([at.lead, label.paint]);
  });
  several(parts.leaders, leads.length, () => shape('line')).forEach((el, i) => {
    const [[x1, y1, x2, y2], tone] = leads[i];
    place(el, { x1, y1, x2, y2 });
    color(el, tone);
  });

  // The scale: a round length that is a third of the width at most.
  const rough = (width * 0.32) / scale;
  const power = Number('1e' + Math.floor(Math.log10(rough)));
  const round10 = ([5, 2, 1].find((n) => n * power <= rough * (1 + 1e-9)) ?? 1) * power;
  const bar = round10 * scale;
  const foot = height + 21;
  const [rule, amount] = Array.from(parts.scale.children);
  rule.setAttribute('d', `M1 ${foot - 5}V${foot}H${px(1 + bar)}V${foot - 5}M${px(1 + bar / 2)} ${foot - 3}V${foot}`);
  amount.textContent = written(tidy(round10)) + (p.unit ? ' ' + p.unit : '');
  place(amount, { x: bar + 9, y: foot });
  const scaleEnd = bar + 9 + measure(amount.textContent, 'map-foot');

  // The wind: an arrow that points where it blows to, and its bearing and speed. One without a direction has no arrow.
  const blows = wind?.[1] ? wind[0] : undefined;
  const told = p.windNote ?? (wind && (blows === undefined ? 'Wind calm' : `Wind ${three(blows)}° at ${written(wind[1])} ${wind[2]}`));
  attribute(parts.wind, 'display', told ? undefined : 'none');
  let rows = 1;
  if (told) {
    const [arrow, ...texts] = Array.from(parts.wind.children);
    const start = blows === undefined ? 0 : 24;
    // Words too long for the page go on in a second line.
    const cut = measure(told, 'map-foot') + start > width - 2 ? told.lastIndexOf(', ') : -1;
    const lines = cut < 0 ? [told, ''] : [told.slice(0, cut + 1), told.slice(cut + 2)];
    const wide = Math.max(...lines.map((text) => (text ? measure(text, 'map-foot') : 0))) + start;
    // Beside the scale where both fit, and under it on a narrow page.
    if (width - wide < scaleEnd + 14) rows = 2;
    const [left, line] = [rows === 2 ? 1 : width - wide - 1, foot + (rows - 1) * 22];
    attribute(arrow, 'display', blows === undefined ? 'none' : undefined);
    arrow.setAttribute('transform', `translate(${px(left + 9)} ${line - 5}) rotate(${px((blows ?? 0) + 180)})`);
    texts.forEach((text, i) => {
      text.textContent = lines[i];
      place(text, { x: left + start, y: line + i * 16 });
    });
    if (lines[1]) rows += 16 / 22;
  }
  parts.svg.setAttribute('viewBox', `0 0 ${width} ${Math.round(height + 8 + rows * 22)}`);

  // The aircraft is a slider both ways, for a hand and for the arrow keys.
  const { mover } = parts;
  const movable = move !== undefined && !s.off;
  attribute(mover, 'tabindex', movable ? '0' : undefined);
  attribute(mover, 'data-move', movable ? '' : undefined);
  const said: Record<string, string | undefined> = {};
  if (move !== undefined) {
    const [name, x, y] = places[move];
    const step = p.step ?? 1;
    const farthest = Math.hypot(Math.abs(view.cx) + width / 2 / scale, Math.abs(view.cy) + height / 2 / scale);
    Object.assign(said, {
      role: 'slider',
      'aria-roledescription': '2D slider',
      'aria-label': `${name}, ${p.label}`,
      'aria-valuemin': '0',
      'aria-valuemax': String(Math.max(polar(x, y, step)[1], Math.min(steps, Math.ceil(farthest / step)))),
      'aria-valuenow': String(polar(x, y, step)[1]),
      'aria-valuetext': sayMove(p),
      'aria-disabled': s.off ? 'true' : undefined,
    });
  }
  for (const key of ['role', 'aria-roledescription', 'aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext', 'aria-disabled'])
    attribute(mover, key, said[key]);

  // A key for what has no name in the picture.
  parts.key.hidden = !keyed.length;
  let count = 0;
  several(parts.key, keyed.length, () => {
    const entry = part('span', '');
    entry.append(part('b', ''), part('span', ''));
    return entry;
  }).forEach((el, i) => {
    const [text, look, tone] = keyed[i];
    el.setAttribute('data-look', look);
    color(el, tone);
    el.children[0].textContent = look === 'place' ? String(++count) : '';
    el.children[1].textContent = text;
  });
  parts.text.textContent = describeMap(p);
}

/**
 * Draw a map into an element the caller owns, a `figure` or a `div`, and draw
 * it again there whenever the answer changes. `act.move` hears where the
 * reader moved the aircraft: its bearing in whole degrees and its range, a
 * whole number of steps, both from the origin.
 */
export function drawMap(
  el: HTMLElement,
  p: MapItem,
  act: MapAct = {},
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
      view: { width: 360, height: 360, scale: 1, cx: 0, cy: 0 },
      parts,
      measure: measurer(parts.probe),
    });
    states.set(el, state);
    bind(el, state);
    if (typeof ResizeObserver !== 'undefined' && typeof WeakRef !== 'undefined') {
      // It is drawn again when its column changes. The watcher holds on to
      // nothing, so that a map which left the page for good can go.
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
