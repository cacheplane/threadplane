import type { Paint } from '../api.js';
import {
  bearingTo,
  boxAt,
  covers,
  crosses,
  near,
  nearestOn,
  reaches,
  sizer,
  spread,
  three,
  tied,
  toward,
  turnBetween,
  turnTo,
  wrap,
  type Box,
  type Stroke,
} from './bearing.js';
import { fitTogether, several, type Turns } from './label-room.js';

/** A compass rose with what is said as a bearing drawn on it. All bearings are from 0 up to 360. */
export interface CompassItem {
  readonly label: string;
  /** The bearing at the top: 0 for north up, a heading for heading up. */
  readonly up: number;
  /** From the center out to the rim. The text says the needle and its bearing. */
  readonly needles?: readonly (readonly [bearing: number, text: string, paint: Paint, style: 'solid' | 'dash' | 'ghost'])[];
  /** Mark the angle between the first two needles, the short way round. */
  readonly gap?: true;
  /** A wedge from one bearing clockwise to another, which may lie up to a whole turn past it. */
  readonly sectors?: readonly (readonly [from: number, to: number, text: string, paint: Paint | ''])[];
  /** An arrow that blows in from the rim, and what is said of it. */
  readonly winds?: readonly (readonly [from: number, text: string])[];
  /** What is said of a wind that has no direction, and so no arrow: "Wind variable at 3 kt". */
  readonly windNote?: string;
  /** A runway through the center, with the name of the end one lands on and of the other end. */
  readonly strips?: readonly (readonly [heading: number, name: string, other: string])[];
  /**
   * The first wind at each end of the strips, in their order: how much of it
   * is against one who lands there, below zero from behind, and how much is
   * from the right, below zero from the left. Where the wind has gusts, that
   * part of a gust as well.
   */
  readonly parts?: readonly (readonly [end: string, head: number, cross: number, gust?: number])[];
  /** What those count, such as `kt`. */
  readonly unit?: string;
  /** The most crosswind. Each end says whether it is within it, in the gusts where there are any. */
  readonly limit?: number;
  /** The end to point out, counted from 0 through the strips, two for each. */
  readonly mark?: number;
  /** The person can turn the first needle, in steps of `step` degrees. */
  readonly change?: true;
  readonly step?: number;
  readonly disabled?: true;
}
export interface CompassAct {
  /** The person turned the first needle to this bearing, from 0 up to 360. */
  change?(degrees: number): void;
}

// The rose is drawn 220 across: its rim, and the numbers around it.
const rim = 88;
const ring = 99;
const out = 110;
const points: Record<number, string> = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
const named = ['ink', 'muted', 'signal', 'tint', 'paper', 'good', 'warn', 'bad', 'info'];

// Only the host creates markup and geometry. Names are text.
function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '') {
  const el = document.createElement(tag);
  el.className = className;
  return el;
}
function drawn<K extends keyof SVGElementTagNameMap>(tag: K, className = '', d = '') {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  if (className) el.setAttribute('class', className);
  if (d) el.setAttribute('d', d);
  return el;
}
const attribute = (el: Element, name: string, value?: string | false) =>
  value === undefined || value === false ? el.removeAttribute(name) : el.setAttribute(name, value);
/** A color as an attribute for the style sheet, or as itself where the answer chose it. */
function paintOn(el: HTMLElement | SVGElement, paint: Paint | '') {
  const own = !!paint && !named.includes(paint);
  attribute(el, 'data-paint', !!paint && (own ? 'own' : paint));
  if (own) el.style.setProperty('--own', paint);
  else el.style.removeProperty('--own');
}

/** How an end that is within the limit or over it is signed, and in which color. */
const signs = { within: ['\u2713', 'good'], over: ['\u2715', 'bad'] } as const;
const degrees = (n: number) => String(Math.round(n * 10) / 10) + '°';
/** A needle by its name alone: "Course 185°" is Course. */
const bare = (text: string) => text.replace(/[\s,:(]*\d+(\.\d+)?\s*°?\s*\)?\s*$/, '').trim() || text;
/** The angle between the first two needles, and the bearing it starts at going clockwise. */
function gapOf({ gap, needles = [] }: CompassItem) {
  if (!gap || needles.length < 2) return undefined;
  const turn = turnBetween(needles[0][0], needles[1][0]);
  return { from: needles[turn >= 0 ? 0 : 1][0], size: Math.abs(turn), text: degrees(Math.abs(turn)) };
}
/** Where a sector ends as it is drawn. One written up to 179 meets the next from 180. */
function endOf({ sectors = [] }: CompassItem, i: number) {
  const [from, to] = sectors[i];
  return sectors.some(([next]) => wrap(next - to) === 1) ? Math.min(from + 360, to + 1) : to;
}

/**
 * How strong the wash of each sector is, from 0 to 2, so that two side by side
 * are two. Those without a color take turns, `tint` is pale and `muted` is
 * dark, and any other color has its own. A sector with the wash of one it
 * touches takes the next.
 */
function shadesOf(p: CompassItem) {
  const { sectors = [] } = p;
  const wash = (paint: string) => (/^(|tint|muted)$/.test(paint) ? '' : paint);
  const holds = (i: number, at: number) => wrap(at - sectors[i][0]) <= endOf(p, i) - sectors[i][0];
  const shades: number[] = [];
  let plain = 0;
  sectors.forEach(([from, , , paint], i) => {
    const beside = shades.filter(
      (_, k) => wash(sectors[k][3]) === wash(paint) && (holds(k, from) || holds(k, endOf(p, i)) || holds(i, sectors[k][0]))
    );
    let shade = paint === 'muted' ? 2 : paint ? 0 : plain++ % 3;
    for (let n = 0; n < 2 && beside.includes(shade); n++) shade = (shade + 1) % 3;
    shades.push(shade);
  });
  return shades;
}

const figure = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const amount = ({ unit }: CompassItem, n: number) => figure.format(Math.abs(n)) + (!unit ? '' : /^[%°]/.test(unit) ? unit : ' ' + unit);
/** The crosswind at an end as its words, "9, gusts 14 kt", in one piece for each amount. */
const crossOf = (p: CompassItem, cross: number, gust?: number) =>
  gust === undefined ? [amount(p, cross)] : [figure.format(Math.abs(cross)) + ',', 'gusts ' + amount(p, gust)];
/**
 * Whether the crosswind of an end is over the limit, or within it: the gust
 * counts, as an airplane has to be landed in that too. One with
 * the wind behind it is not said to be within: that would read as a good end
 * to land on.
 */
const judged = ({ limit }: CompassItem, head: number, cross: number, gust = cross) =>
  limit === undefined ? undefined : Math.abs(gust) > limit ? 'over' : head >= 0 ? 'within' : undefined;
/**
 * What is said beside the rose at the ends of the runways: the numbers there,
 * the bearing that is at, and the two parts of the wind. Runways side by side
 * have one wind, and say it once.
 */
function endsOf(p: CompassItem) {
  const said: { at: number; ends: number[]; head: number; cross: number; gust?: number }[] = [];
  p.parts?.forEach(([, head, cross, gust], i) => {
    // One lands on a runway from its far end.
    const at = wrap((p.strips?.[i >> 1]?.[0] ?? 0) + (i % 2 ? 0 : 180));
    const same = said.find((one) => Math.abs(turnBetween(one.at, at)) < 5 && one.head === head && one.cross === cross && one.gust === gust);
    if (same) same.ends.push(i);
    else said.push({ at, ends: [i], head, cross, gust });
  });
  // From the left as one lands there: 27L, 27C, 27R.
  const side = (end: number) => ' LCR'.indexOf(p.parts?.[end][0].replace(/\d/g, '') || ' ');
  for (const { ends } of said) ends.sort((a, b) => side(a) - side(b));
  return said;
}

/** All that a compass shows, one sentence for each thing on it. */
function wordsOf(p: CompassItem) {
  const { needles = [], sectors = [], winds = [], strips = [] } = p;
  const gap = gapOf(p);
  return [
    ...needles.map(([, text]) => text),
    ...(gap ? [`${gap.text} between ${bare(needles[0][1])} and ${bare(needles[1][1])}`] : []),
    ...sectors.map(
      ([from, to, text]) => (to - from >= 360 ? 'All bearings' : `${from ? three(from) : '000°'} to ${three(to)}`) + (text && ': ' + text)
    ),
    ...winds.map(([from, text]) => 'Wind from ' + (/^\d{3}°/.test(text) ? text : three(from) + (text && ', ' + text))),
    ...(p.windNote ? [p.windNote] : []),
    ...strips.map(([heading, name, other]) => `Runway ${name}/${other} on ${three(heading)}`),
    ...(p.mark === undefined ? [] : [`Runway ${strips[p.mark >> 1]?.[p.mark % 2 ? 2 : 1]} is marked`]),
    ...(p.parts ?? []).map(([end, head, cross, gust]) => {
      const side = cross || gust;
      const from = side ? ` from the ${side > 0 ? 'right' : 'left'}` : '';
      const verdict = judged(p, head, cross, gust);
      return (
        `Runway ${end}: ${head < 0 ? 'tailwind' : 'headwind'} ${amount(p, head)}, crosswind ${crossOf(p, cross, gust).join(' ')}${from}` +
        (verdict ? `, ${verdict} the limit of ${amount(p, p.limit ?? 0)}` : '')
      );
    }),
    ...(p.up ? [`${three(p.up)} is at the top`] : []),
  ];
}
/** The text equivalent of a compass, in plain words. */
export const describeCompass = (p: CompassItem) => [p.label, ...wordsOf(p)].join('. ') + '.';

/** A wedge of the disc from one bearing clockwise to another. */
function wedge(from: number, to: number) {
  const [x1, y1] = toward(from, rim).map(near);
  const round = (large: number, x: number, y: number) => `A${rim} ${rim} 0 ${large} 1 ${x} ${y}`;
  if (to - from >= 360) return `M${x1} ${y1}${round(1, -x1, -y1)}${round(1, x1, y1)}Z`;
  const [x2, y2] = toward(to, rim).map(near);
  return `M0 0L${x1} ${y1}${round(to - from > 180 ? 1 : 0, x2, y2)}Z`;
}

interface State {
  p: CompassItem;
  act: CompassAct;
  off: boolean;
  /** Where in its sector each name is, by the name. */
  spots: Map<string, number>;
  /** The bearing last asked for in a drag, and the pointer that drags. */
  sent?: number;
  held?: number;
  /** Where the center is below the top of the box, and how large the rose is drawn. */
  center: number;
  scale: number;
  el: HTMLElement;
  title: HTMLElement;
  box: HTMLElement;
  face: SVGSVGElement;
  card: SVGGElement;
  numbers: SVGGElement;
  sectors: SVGGElement;
  strips: SVGGElement;
  ends: SVGGElement;
  arc: SVGPathElement;
  winds: SVGGElement;
  needles: SVGGElement;
  hold: SVGGElement;
  lubber: SVGPathElement;
  leaders: SVGGElement;
  names: HTMLElement;
  foot: HTMLElement;
  words: HTMLElement;
}
const states = new WeakMap<HTMLElement, State>();

function build(el: HTMLElement): State {
  const title = element('span');
  // The group says its name itself.
  title.setAttribute('aria-hidden', 'true');
  const head = element('div', 'compass-head');
  head.append(title);
  const face = drawn('svg', 'compass-face');
  const card = drawn('g', 'compass-card');
  const ticks = drawn('g', 'compass-ticks');
  const numbers = drawn('g', 'compass-numbers');
  for (let at = 0; at < 360; at += 10) {
    const [x1, y1] = toward(at, rim).map(near);
    const [x2, y2] = toward(at, rim - (at % 30 ? 5 : 9)).map(near);
    ticks.append(drawn('path', '', `M${x1} ${y1}L${x2} ${y2}`));
    if (at % 30) continue;
    // A number goes round with the card and stays upright: it is turned back about its own place.
    const spoke = drawn('g');
    spoke.setAttribute('transform', `rotate(${at})`);
    const text = drawn('text', at % 90 ? '' : 'compass-point');
    text.setAttribute('y', String(-ring));
    text.style.transformOrigin = `0px ${-ring}px`;
    text.textContent = points[at] ?? String(at / 10);
    spoke.append(text);
    numbers.append(spoke);
  }
  const rose = drawn('circle', 'compass-rim');
  rose.setAttribute('r', String(rim));
  const [sectors, strips, winds, needles, ends] = ['sectors', 'strips', 'winds', 'needles', 'ends'].map((name) =>
    drawn('g', 'compass-' + name)
  );
  const arc = drawn('path', 'compass-gap');
  // The grip of the needle to turn is over every needle: one that lies on it does not hide what a finger takes.
  const hold = drawn('g', 'compass-hold');
  const grip = drawn('circle', 'compass-grip');
  grip.setAttribute('cy', '-64');
  grip.setAttribute('r', '6');
  hold.append(grip);
  // The numbers of a runway are over the needles: a course along the runway does not hide them.
  card.append(sectors, rose, ticks, numbers, strips, arc, winds, needles, hold, ends);
  const hub = drawn('circle', 'compass-hub');
  hub.setAttribute('r', '3');
  // The mark that the top is a heading, and no longer north.
  const lubber = drawn('path', 'compass-lubber', `M0 ${-out - 1}l-5 -8h10Z`);
  const leaders = drawn('g', 'compass-leaders');
  // The disc is what a finger turns. The page scrolls beside it.
  const reach = drawn('circle', 'compass-reach');
  reach.setAttribute('r', String(out));
  const pic = drawn('g', 'compass-drawn');
  // The picture is for the eye. The words under it say the same.
  pic.setAttribute('aria-hidden', 'true');
  pic.append(card, hub, lubber, leaders, reach);
  face.append(pic);
  const names = element('div', 'compass-names');
  names.setAttribute('aria-hidden', 'true');
  const box = element('div', 'compass-box');
  // Bearings grow clockwise on every page.
  box.dir = 'ltr';
  box.append(face, names);
  const words = element('p', 'compass-words');
  const foot = element('div', 'compass-foot');
  foot.setAttribute('aria-hidden', 'true');
  el.replaceChildren(head, box, foot, words);
  const s: State = {
    p: { label: '', up: 0 },
    act: {},
    off: false,
    spots: new Map(),
    center: out,
    scale: 1,
    el,
    title,
    box,
    face,
    card,
    numbers,
    sectors,
    strips,
    ends,
    arc,
    winds,
    needles,
    hold,
    lubber,
    leaders,
    names,
    foot,
    words,
  };
  bind(s, reach);
  return s;
}

/** Ask for the first needle at a bearing, on a step, unless that was asked last. */
function ask(s: State, to: number, again = false) {
  const { step = 1, needles = [] } = s.p;
  const at = wrap(Number((Math.round(to / step) * step).toFixed(3)));
  if (!again && at === (s.sent ?? needles[0]?.[0])) return;
  s.sent = at;
  s.act.change?.(at);
}

function bind(s: State, reach: SVGCircleElement) {
  const { face } = s;
  /** Where the pointer is from the center of the rose, in pixels. */
  const where = (e: PointerEvent) => {
    const { left, top, width } = face.getBoundingClientRect();
    return [e.clientX - left - width / 2, e.clientY - top - s.center];
  };
  const follow = (e: PointerEvent) => {
    const [x, y] = where(e);
    // At the center every bearing is as near as any other.
    if (Math.hypot(x, y) >= 6) ask(s, bearingTo(x, y) + s.p.up);
  };
  const live = () => !!s.p.change && !s.off;
  face.onpointerdown = (e) => {
    const [x, y] = where(e);
    if (!live() || s.held !== undefined || !e.isPrimary || e.button || Math.hypot(x, y) > out * s.scale + 4) return;
    face.setPointerCapture?.(e.pointerId);
    // Keep the focus where the keys work, and select no text.
    e.preventDefault();
    face.focus({ preventScroll: true });
    s.held = e.pointerId;
    s.sent = undefined;
    // The needle is under the finger at once, with no time to get there.
    s.el.setAttribute('data-held', '');
    follow(e);
  };
  face.onpointermove = (e) => {
    if (s.held === e.pointerId && live()) follow(e);
  };
  face.onpointerup = face.onpointercancel = face.onlostpointercapture = (e) => {
    if (s.held !== e.pointerId) return;
    s.held = undefined;
    s.el.removeAttribute('data-held');
  };
  // No style keeps the page from scrolling under a finger on a shape.
  reach.addEventListener(
    'touchstart',
    (e) => {
      if (live() && e.touches.length === 1 && e.cancelable) e.preventDefault();
    },
    { passive: false }
  );
  face.onkeydown = (e) => {
    if (!live() || e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey) return;
    const { step = 1, needles = [] } = s.p;
    const at = needles[0]?.[0] ?? 0;
    const to: Record<string, number> = {
      ArrowLeft: at - step,
      ArrowDown: at - step,
      ArrowRight: at + step,
      ArrowUp: at + step,
      PageDown: at - 30,
      PageUp: at + 30,
      Home: 0,
    };
    if (!Object.hasOwn(to, e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    ask(s, to[e.key], true);
  };
}

const needleParts = [
  ['compass-halo', `M0 0V${-rim + 10}`],
  ['compass-shaft', `M0 0V${-rim + 10}`],
  ['compass-tip', `M0 ${-rim + 1}l-5 10h10Z`],
] as const;
// A wind has its tail at the rim, with feathers, and its head toward the center. Over runways it
// stops short of all of them, however near to one of them it blows, and they are drawn shorter.
const tipOf = ({ strips }: CompassItem) => (strips?.length ? 58 : 42);
const windParts = (tip: number) =>
  [
    ['compass-halo', `M0 -78V${-tip - 10}`],
    ['compass-shaft', `M0 -78V${-tip - 10}M-4.5 -84L0 -78L4.5 -84M-4.5 -78L0 -72L4.5 -78`],
    ['compass-tip', `M0 ${-tip}l-5 -10h10Z`],
  ] as const;

/** About how wide the number of a runway is drawn, in pixels. */
const wide = (number: string) => number.replace(/\D/g, '').length * 6.8 + (/\D/.test(number) ? 8 : 0);
/**
 * Every runway on a rose drawn at a size: half its length, how far out its
 * numbers are, and how far it is beside the center, to the right as one looks
 * along its heading. Two on one heading lie side by side, the left one on the
 * left.
 */
function runwaysOf(p: CompassItem, k: number) {
  const { strips = [], winds = [], up } = p;
  // The ground of a number that is marked.
  const ground = p.mark === undefined ? 0 : 2.5;
  return strips.map(([heading, name, other], i) => {
    const level = (k: number) => Math.abs(turnBetween(2 * heading, 2 * strips[k][0])) < 10;
    const first = strips.findIndex((_, k) => level(k));
    const along = (k: number) => (Math.abs(turnBetween(strips[first][0], strips[k][0])) < 90 ? 1 : -1);
    const side = (k: number) => along(k) * ({ L: -1, R: 1 }[strips[k][1].slice(-1)] ?? 0);
    const group = strips.map((_, k) => k).filter(level).sort((a, b) => side(a) - side(b));
    // As far apart as keeps their numbers off each other, level or one above the other.
    const [ux, uy] = toward(heading - up, 1).map(Math.abs);
    const across = Math.max(...group.flatMap((k) => [wide(strips[k][1]), wide(strips[k][2])]));
    const apart = Math.max(18, Math.min((across / k + 3) / Math.max(uy, 0.01), (11 / k + 3) / Math.max(ux, 0.01)));
    const off = along(i) * (group.indexOf(i) - (group.length - 1) / 2) * apart;
    // How far a number reaches from its middle, across the page and up.
    const [w, h] = [Math.max(wide(name), wide(other)) / 2 / k + ground, 5.5 / k + ground];
    // Beside the center is square to the heading: what is added across the page is taken off up it, or the other way.
    const reach = (far: number) =>
      Math.max(...[off, -off].map((off) => Math.hypot(Math.abs(far * ux + off * uy) + w, Math.abs(far * uy - off * ux) + h)));
    let far = 63;
    // In from the rim until all of it is clear of the arrow of a wind from there.
    while (winds.length && far > 20 && reach(far) > tipOf(p) - 2) far--;
    return { off, far, half: Math.max(4, Math.min(52, far - Math.max(11, ux * w + uy * h + 2))) };
  });
}
function arrow(className: string, parts: readonly (readonly [string, string])[]) {
  const g = drawn('g', className);
  g.append(...parts.map(([name, d]) => drawn('path', name, d)));
  return g;
}

function paint(s: State) {
  const { p, el, face } = s;
  const { needles = [], sectors = [], winds = [], strips = [] } = p;
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', p.label);
  s.title.textContent = p.label;
  const words = wordsOf(p);
  s.words.textContent = words.length ? words.join('. ') + '.' : '';

  // The card turns so that `up` is at the top, and all on it turns with it.
  const turn = turnTo(s.card, -p.up);
  Array.from(s.numbers.children).forEach((spoke, i) => {
    (spoke.firstChild as SVGElement).style.transform = `rotate(${near(-turn - i * 30)}deg)`;
  });
  s.lubber.toggleAttribute('data-on', p.up !== 0);

  const wedges = several(s.sectors, sectors.length, () => drawn('path'));
  const shades = shadesOf(p);
  sectors.forEach(([from, , , color], i) => {
    wedges[i].setAttribute('d', wedge(from, endOf(p, i)));
    paintOn(wedges[i], color);
    wedges[i].setAttribute('data-shade', String(shades[i]));
  });

  const runways = several(s.strips, strips.length, () => {
    const g = drawn('g', 'compass-strip');
    const body = drawn('rect');
    body.setAttribute('width', '14');
    body.setAttribute('rx', '2');
    g.append(body, drawn('path'));
    return g;
  });
  const ends = several(s.ends, strips.length, () => {
    const g = drawn('g', 'compass-strip');
    g.append(drawn('text'), drawn('text'));
    return g;
  });
  strips.forEach(([heading, name, other], i) => {
    const round = turnTo(runways[i], heading) + turn;
    runways[i].toggleAttribute('data-mark', p.mark !== undefined && p.mark >> 1 === i);
    turnTo(ends[i], heading);
    // One lands on a runway from its far end: 27 is written at the east end.
    [other, name].forEach((text, end) => {
      const number = ends[i].children[end] as SVGTextElement;
      number.style.transform = `rotate(${near(-round)}deg)`;
      number.textContent = text;
      number.toggleAttribute('data-mark', p.mark === 2 * i + (end ? 0 : 1));
    });
  });

  const gap = gapOf(p);
  const [gx1, gy1] = toward(gap?.from ?? 0, 50).map(near);
  const [gx2, gy2] = toward((gap?.from ?? 0) + (gap?.size ?? 0), 50).map(near);
  attribute(s.arc, 'd', !!gap?.size && `M${gx1} ${gy1}A50 50 0 0 1 ${gx2} ${gy2}`);

  const gusts = several(s.winds, winds.length, () => arrow('compass-wind', windParts(42)));
  winds.forEach(([from], i) => {
    turnTo(gusts[i], from);
    windParts(tipOf(p)).forEach(([, d], part) => gusts[i].children[part].setAttribute('d', d));
  });
  const hands = several(s.needles, needles.length, () => arrow('compass-needle', needleParts));
  needles.forEach(([bearing, , color, style], i) => {
    turnTo(hands[i], bearing);
    paintOn(hands[i], color);
    hands[i].setAttribute('data-style', style);
    hands[i].toggleAttribute('data-turn', !i && !!p.change);
  });
  const held = !!p.change && needles.length > 0;
  s.hold.toggleAttribute('data-on', held);
  if (held) {
    turnTo(s.hold, needles[0][0]);
    paintOn(s.hold, needles[0][2]);
  }

  // With a needle to turn, the rose is a slider that says the needle. Else the words say all of it.
  const slider: Record<string, string | false> = p.change
    ? {
        role: 'slider',
        tabindex: '0',
        'aria-label': p.label,
        'aria-valuemin': '0',
        'aria-valuemax': '359',
        'aria-valuenow': String(near(needles[0]?.[0] ?? 0)),
        'aria-valuetext': needles[0]?.[1] ?? '',
        'aria-disabled': s.off && 'true',
        'data-turn': !s.off && '',
      }
    : { 'aria-hidden': 'true' };
  for (const name of ['role', 'tabindex', 'aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext', 'aria-disabled', 'aria-hidden', 'data-turn'])
    attribute(face, name, slider[name] ?? false);

  const parted = endsOf(p);
  const said: [kind: string, text: string, color: Paint | ''][] = [
    ...needles.map(([, text, color]) => ['needle', text, color] as [string, string, Paint]),
    ...winds.map(([, text]) => ['wind', text, 'info'] as [string, string, Paint]),
    ...parted.map(() => ['end', '', ''] as [string, string, '']),
    ...sectors.map(([, , text]) => ['sector', text, ''] as [string, string, '']),
    ...(gap ? [['gap', gap.text, ''] as [string, string, '']] : []),
  ];
  const names = several(s.names, said.length, () => element('span', 'compass-name'));
  said.forEach(([kind, text, color], i) => {
    names[i].setAttribute('data-kind', kind);
    names[i].removeAttribute('data-off');
    names[i].textContent = tied(text);
    paintOn(names[i], color);
  });
  parted.forEach(({ ends, head, cross, gust }, i) => {
    const verdict = judged(p, head, cross, gust);
    const top = element('span');
    for (const end of ends) {
      const number = element('b');
      number.textContent = p.parts?.[end][0] ?? '';
      number.toggleAttribute('data-mark', end === p.mark);
      top.append(number, ' ');
    }
    if (verdict) top.append(signs[verdict][0]);
    // The gust has a line of its own: beside the rose of a phone there is no room for both amounts in one.
    const [steady, gusts] = crossOf(p, cross, gust);
    const lines = [`${head < 0 ? 'Tail' : 'Head'} ${amount(p, head)}`, 'Cross ' + steady, ...(gusts ? [gusts] : [])].map((text) => {
      const line = element('span');
      line.textContent = tied(text);
      return line;
    });
    names[needles.length + winds.length + i].replaceChildren(top, ...lines);
    // The sign and the amount it goes by have the color, and the sign says the same without it.
    if (verdict) for (const part of [top, lines[lines.length - 1]]) part.setAttribute('data-paint', signs[verdict][1]);
  });
  const gusty = p.parts?.some(([, , , gust]) => gust !== undefined);
  const limited = !!p.parts && p.limit !== undefined;
  s.foot.hidden = !limited && !p.windNote;
  // A wind from nowhere in particular is said under the rose: beside it, it would look like one from there.
  const note = element('b');
  note.textContent = p.windNote ? tied(p.windNote) : '';
  const limit = tied(`Crosswind limit ${amount(p, p.limit ?? 0)}${gusty ? ' in gusts' : ''}: ${signs.within[0]} within, ${signs.over[0]} over`);
  s.foot.replaceChildren(...(p.windNote ? [note] : []), ...(limited ? [limit] : []));
  fitTogether(s.box, (room) => place(s, room));
}

// In a narrow column the rose gives way to the names beside it, down to this much of its size.
const least = 0.7;
/** With the parts of a wind at each runway, down to this much, where "Cross 13.8 kt" has one line on a phone. */
const leastParted = 0.66;
/** With three runways side by side whose numbers are in one row, which takes most of the rose, no smaller than this. */
const leastAbreast = 0.85;
/** A runway is at least this much long to each side of its middle, in pixels, or it is lost under one that crosses it. */
const shortest = 9;
/** Put every name where it has room, and make the box as high as that takes. */
function* place(s: State, room: number): Turns {
  const sizes = sizer(Array.from(s.names.children) as HTMLElement[]);
  const full = Math.min(1, room / (2 * out));
  const want = yield* lay(s, room, full, sizes);
  const smallest = runwaysOf(s.p, full).some(({ off }) => Math.abs(off) > 24) ? leastAbreast : s.p.parts ? leastParted : least;
  let k = Math.min(full, Math.max(smallest, (room / 2 - want - 6) / out));
  // Numbers keep their size, so what a smaller rose takes, it takes from the runways.
  while (k < full && runwaysOf(s.p, k).some(({ half }) => half * k < shortest)) k = Math.min(full, k + 0.03);
  if (k < full) yield* lay(s, room, k, sizes);
}

/** Lay the rose out at a size. It gives the width that the names beside the rose want there. */
function* lay(s: State, room: number, k: number, sizes: ReturnType<typeof sizer>): Generator<undefined, number, void> {
  const { p } = s;
  const { needles = [], sectors = [], winds = [], strips = [] } = p;
  const [half, edge] = [room / 2, out * k];
  const names = Array.from(s.names.children) as HTMLElement[];
  const spot = (bearing: number, far: number) => toward(bearing - p.up, far * k);
  const runways = runwaysOf(p, k);
  /** A place on a runway: so far beside the center, and so far along its heading. */
  const by = (heading: number, off: number, along: number): [number, number] => {
    const [[x1, y1], [x2, y2]] = [spot(heading, along), spot(heading + 90, off)];
    return [x1 + x2, y1 + y2];
  };
  // What a name inside the rose keeps clear of: needles, winds and runways, and the names placed before it.
  const strokes: [Stroke, number][] = [
    ...needles.slice(p.change ? 1 : 0).map(([at]) => [[0, 0, ...spot(at, rim)], 3] as [Stroke, number]),
    ...winds.map(([from]) => [[...spot(from, 86), ...spot(from, tipOf(p))], 5] as [Stroke, number]),
    ...strips.map(([at], i) => [[...by(at, runways[i].off, runways[i].half), ...by(at, runways[i].off, -runways[i].half)], 8] as [Stroke, number]),
  ];
  const taken: Box[] = strips.flatMap(([at, name], i) =>
    [1, -1].map((end) => boxAt(...by(at, runways[i].off, end * runways[i].far), wide(name) + 4, 14))
  );
  runways.forEach(({ off, half, far }, i) => {
    const [body, line] = Array.from(s.strips.children[i].children);
    for (const [name, value] of [['x', off - 7], ['y', -half], ['height', 2 * half]] as const) body.setAttribute(name, String(near(value)));
    line.setAttribute('d', `M${near(off)} ${near(8 - half)}V${near(half - 8)}`);
    Array.from(s.ends.children[i].children).forEach((number, end) => {
      const [x, y] = [near(off), near(end ? far : -far)];
      number.setAttribute('x', String(x));
      number.setAttribute('y', String(y));
      (number as SVGElement).style.transformOrigin = `${x}px ${y}px`;
    });
  });
  const clear = (box: Box) =>
    !taken.some((other) => covers(box, other, 2)) && !strokes.some(([stroke, gap]) => crosses(box, stroke, gap));
  const parted = endsOf(p);
  const boxes: (Box | undefined)[] = names.map(() => undefined);
  // The name of the needle that turns stays under the rose, where a finger on the rose does not cover it
  // and where it does not travel while the needle is turned.
  const outside: [name: number, bearing: number][] = [
    ...needles.map(([at], i) => [i, !i && p.change ? p.up + 180 : at] as [number, number]),
    ...winds.map(([from], i) => [needles.length + i, from] as [number, number]),
    ...parted.map(({ at }, i) => [needles.length + winds.length + i, at] as [number, number]),
  ];

  // The needle that turns. The name of a sector makes way for it inside its sector, and never leaves
  // the sector for it: the names around the rose would jump under the finger.
  const turning: Stroke | undefined = p.change && needles.length ? [0, 0, ...spot(needles[0][0], rim)] : undefined;
  const grip = turning && boxAt(...spot(needles[0][0], 64), 18, 18);
  const spots = new Map<string, number>();
  // A sector says its name on itself where that fits, as near its middle as leaves it clear.
  for (const [i, [from, , text]] of sectors.entries()) {
    const at = needles.length + winds.length + parted.length + i;
    const el = names[at];
    el.toggleAttribute('data-off', !text);
    el.removeAttribute('data-side');
    if (!text) continue;
    const span = Math.min(360, endOf(p, i) - from);
    const within = ([left, top, right, bottom]: Box) =>
      [[left, top], [right, top], [left, bottom], [right, bottom]].every(
        ([x, y]) => Math.hypot(x, y) <= (rim - 8) * k && (span >= 360 || wrap(bearingTo(x, y) + p.up - from) <= span)
      );
    const fits: { box: Box; width: number; spot: number }[] = [];
    for (const [row, far] of [0.58, 0.5, 0.4, 0.76].entries()) {
      const chord = span >= 180 ? Infinity : 2 * far * rim * k * Math.sin((span * Math.PI) / 360) - 8;
      const most = Math.min((rim - 12) * k, chord);
      if (most < 24 || fits.length > (turning ? 2 : 0)) continue;
      const [[width, height]] = yield* sizes([[at, most]]);
      // Three lines at most.
      if (height > 48) continue;
      [0, -span / 5, span / 5, -span / 3.2, span / 3.2].forEach((off, column) => {
        const box = boxAt(...spot(from + span / 2 + off, far * rim), width, height);
        if (within(box) && clear(box)) fits.push({ box, width, spot: row * 5 + column });
      });
    }
    const key = i + text;
    const was = s.spots.get(key);
    // It moves only when the needle is upon it, and back only when the needle is well away: it does not go to and fro.
    const apart = (box: Box, gap: number) => !turning || !grip || !(crosses(box, turning, gap) || covers(box, grip, gap - 4));
    const best =
      fits.find(({ box, spot }) => apart(box, spot === was ? 5 : 14)) ??
      fits.find(({ box }) => apart(box, 5)) ??
      fits.find(({ spot }) => spot === was) ??
      fits[0];
    // With no room of its own in the sector, the name stands outside it.
    if (!best) {
      outside.push([at, from + span / 2]);
      continue;
    }
    spots.set(key, best.spot);
    el.style.width = best.width + 'px';
    el.setAttribute('data-in', '');
    boxes[at] = best.box;
    taken.push(best.box);
  }
  s.spots = spots;

  // The angle is written by its arc, between the two needles or past one of them.
  const gap = gapOf(p);
  if (gap) {
    const at = names.length - 1;
    const [[width, height]] = yield* sizes([[at, 60]]);
    const mid = gap.from + gap.size / 2;
    // How far round a name of this width is from a needle beside it.
    const aside = gap.size / 2 + (Math.asin(Math.min(1, (width / 2 + 7) / (50 * k))) * 180) / Math.PI;
    const tries = [[mid, 64], [mid, 34], [mid + aside, 50], [mid - aside, 50], [mid + aside, 64], [mid - aside, 64]].map(
      ([bearing, far]) => boxAt(...spot(bearing, far), width, height)
    );
    // The angle is at the needle that turns, and keeps clear of it and of its grip.
    if (p.change) {
      strokes.push([[0, 0, ...spot(needles[0][0], rim)], 3]);
      taken.push(boxAt(...spot(needles[0][0], 64), 14, 14));
    }
    boxes[at] = tries.find(clear) ?? tries[2];
    names[at].setAttribute('data-in', '');
    taken.push(boxes[at] as Box);
  }

  // Around the rose, each name at the bearing of its thing. One in the way of the rose or of another name goes up or down, away from the middle.
  const placed: Box[] = p.up ? [[-7, -edge - 11, 7, -edge]] : [];
  const leaders: [Stroke, number][] = [];
  const settle = (name: number, at: number, x: number, width: number, height: number) => {
    const [, uy] = toward(at - p.up, 1);
    const from = uy * (edge + 5 + height / 2);
    // A name that had to move away is tied to its bearing with a line, which goes through no other name where there is such a place.
    const [ax, ay] = toward(at - p.up, edge + 1);
    const tie = (to: Box): Stroke => [ax, ay, ...nearestOn(to, ax, ay)];
    // The end of a runway needs no line: its number is there and on the rose.
    const ends = names[name].getAttribute('data-kind') === 'end';
    const free = (to: Box) =>
      !reaches(to, edge + 3) && !placed.some((other) => covers(to, other, 3)) && !leaders.some(([line]) => crosses(to, line, 2));
    const open = (to: Box) => ends || !placed.some((other) => crosses(other, tie(to), 2));
    let box = boxAt(x, from, width, height);
    for (let y = from, tries = 0; tries < 60 && !(free(box) && open(box)); tries++)
      box = boxAt(x, (y += uy > 0.02 ? 3 : -3), width, height);
    if (!(free(box) && open(box))) {
      box = boxAt(x, from, width, height);
      for (let y = from, tries = 0; tries < 90 && !free(box); tries++) box = boxAt(x, (y += uy > 0.02 ? 3 : -3), width, height);
    }
    placed.push(box);
    boxes[name] = box;
    const [, , nx, ny] = tie(box);
    if (Math.hypot(nx - ax, ny - ay) > 12 && !ends && (name || !p.change)) leaders.push([tie(box), name]);
  };
  const lean = ([, at]: [number, number]) => toward(at - p.up, 1);
  const side = (one: [number, number]) => (lean(one)[0] > 0.5 ? 'right' : lean(one)[0] < -0.5 ? 'left' : 'mid');
  for (const one of outside) {
    names[one[0]].setAttribute('data-side', side(one));
    names[one[0]].removeAttribute('data-in');
  }
  // Beside the rose first, where there is the least room: the most sideways before the others.
  // The ends of runways come last, as they can be a little off their bearing and still be told.
  const last = ([name]: [number, number]) => Number(names[name].getAttribute('data-kind') === 'end');
  const beside = outside
    .filter((one) => side(one) !== 'mid')
    .sort((a, b) => last(a) - last(b) || Math.abs(lean(a)[1]) - Math.abs(lean(b)[1]));
  const want = Math.max(0, ...(yield* sizes(beside.map(([name]) => [name, 170] as const))).map(([width]) => Math.min(84, width)));
  const besides = yield* sizes(beside.map((one) => [one[0], Math.min(170, room, Math.max(56, half - edge * Math.abs(lean(one)[0]) - 6))] as const));
  for (const [i, [name, at]] of beside.entries()) {
    const [ux] = toward(at - p.up, 1);
    const [width, height] = besides[i];
    settle(name, at, Math.max(-half + width / 2, Math.min(half - width / 2, ux * (edge + 5 + width / 2))), width, height);
  }
  // Above and below, names stand side by side, as many as have room in one row.
  const most = Math.max(1, Math.floor((room + 8) / 64));
  for (const way of [-1, 1]) {
    const row = outside.filter((one) => side(one) === 'mid' && (lean(one)[1] > 0 ? 1 : -1) === way);
    for (let from = 0; from < row.length; from += most) {
      const some = row.slice(from, from + most);
      const each = yield* sizes(some.map(([name]) => [name, Math.min(170, (room + 8) / some.length - 8)] as const));
      const centers = spread(
        some.map((one, i) => ({ at: lean(one)[0] * (edge + 5 + each[i][0] / 2), width: each[i][0] })),
        -half,
        half
      );
      some.forEach(([name, at], i) => settle(name, at, centers[i], ...each[i]));
    }
  }

  const top = Math.floor(Math.min(-edge - 2, ...placed.map((box) => box[1] - 2)));
  const height = Math.ceil(Math.max(edge + 2, ...placed.map((box) => box[3] + 2))) - top;
  s.center = -top;
  s.scale = k;
  s.box.style.height = height + 'px';
  s.face.style.width = 2 * edge + 'px';
  s.face.style.height = height + 'px';
  s.face.setAttribute('viewBox', `${-out} ${near(top / k)} ${2 * out} ${near(height / k)}`);
  // The numbers keep their size on a smaller rose.
  s.face.style.setProperty('--small', String(near(k)));
  names.forEach((el, i) => {
    const box = boxes[i];
    if (!box) return;
    el.style.left = `calc(50% + ${near(box[0])}px)`;
    el.style.top = near(box[1] - top) + 'px';
  });
  const lines = several(s.leaders, leaders.length, () => drawn('path'));
  leaders.forEach(([leader, name], i) => {
    const [x1, y1, x2, y2] = leader.map((n) => near(n / k));
    lines[i].setAttribute('d', `M${x1} ${y1}L${x2} ${y2}`);
    // In the color of its name, which is that of its needle.
    attribute(lines[i], 'data-paint', names[name].getAttribute('data-paint') ?? false);
    lines[i].style.setProperty('--own', names[name].style.getPropertyValue('--own'));
  });
  return want;
}

/**
 * Draw a compass into an element the caller made. It is called for every
 * frame with the same element: the rose, its needles and its names stay and
 * take the new bearings, so a needle turns to its place and the focus stays
 * on the rose. `act.change` gets the bearing the person turned the first
 * needle to.
 */
export function drawCompass(
  el: HTMLElement,
  p: CompassItem,
  act: CompassAct = {},
  options: { disabled?: boolean } = {}
): void {
  el.classList.add('compass');
  let s = states.get(el);
  if (!s || s.box.parentElement !== el) states.set(el, (s = build(el)));
  s.p = p;
  s.act = act;
  s.off = !!options.disabled || !!p.disabled;
  paint(s);
}
