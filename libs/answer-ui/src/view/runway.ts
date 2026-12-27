import type { Paint as Named } from '../api.js';
import { wordsOn } from './color.js';
import { fitTo, several, widthOf } from './label-room.js';
import { plotTicks } from './plot.js';
import { toneSign } from './sign.js';

/** A theme color, one of the four that carry a meaning, or a color of its own. */
type Paint = Named | 'good' | 'warn' | 'bad' | 'info';

/** A runway drawn lengthwise to scale, with distances along it. Travel is from left to right. */
export interface RunwayItem {
  readonly label: string;
  /** The numbers painted at the near and at the far end, such as 26 and 08. */
  readonly ends?: readonly [near: string, far: string];
  /** How long the pavement is, in `unit`. Every distance is measured from its near end. */
  readonly length: number;
  readonly unit: string;
  /** The reader counts from the displaced threshold: numbers are written from there. */
  readonly from?: 'threshold';
  /** Bars beside the runway from one distance to another, each on a row of its own. */
  readonly spans?: readonly (readonly [from: number, to: number, label: string, paint: Paint])[];
  /** Lines across the runway, each with a name on a leader. */
  readonly marks?: readonly (readonly [at: number, label: string, paint?: Paint])[];
  /** Show what is left after the last span. */
  readonly remaining?: true;
  /** What should be left: up to 1 a share of the distance used, above 1 a distance. */
  readonly margin?: number;
  /** How far the landing threshold lies from the near end. */
  readonly displaced?: number;
  /** Lengths beyond the far end. */
  readonly stopway?: number;
  readonly clearway?: number;
  /** The runway condition code of each third, 0 to 6, in the direction of travel. */
  readonly thirds?: readonly [number, number, number];
  /** Where a hold-short line crosses. What remains is then measured to it. */
  readonly holdShort?: number;
  /** Where the aircraft is. */
  readonly mark?: number;
  /** The reader can move the aircraft, in steps of `step`. */
  readonly scrub?: true;
  readonly step?: number;
  readonly disabled?: true;
}
/** What the reader can do with the runway. */
export interface RunwayAct {
  /** Move the aircraft to this distance from the near end. */
  mark?(at: number): void;
}

const svg = 'http://www.w3.org/2000/svg';
function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}
function drawn<K extends keyof SVGElementTagNameMap>(tag: K, className: string) {
  const el = document.createElementNS(svg, tag);
  el.setAttribute('class', className);
  return el;
}
const find = <E extends Element = HTMLElement>(el: Element, name: string) =>
  el.querySelector('.runway-' + name) as E;
/** Words in two parts: what it is, and a number or what else is said about it. */
function words(className: string) {
  const el = element('span', className);
  el.append(element('b'), element('span'));
  return el;
}
function say(el: Element, text: string) {
  if (el.textContent !== text) el.textContent = text;
}

const fine = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 });
const large = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
/** Four digits say enough about a small number. A large one keeps its thousands apart. */
const written = (value: number) => (Math.abs(value) >= 1000 ? large : fine).format(value);

/** What the runway condition codes are called, from 0 to 6. */
const conditions = ['Nil', 'Poor', 'Medium to poor', 'Medium', 'Good to medium', 'Good', 'Dry'];
/** What a code means for stopping: fine, take care, or do not count on it. */
const toneOf = (code: number) => (code >= 5 ? 'good' : code >= 3 ? 'warn' : 'bad');

/** What a runway measures: where the reader counts from, how far the picture reaches, and how a distance is written. */
function frame(p: RunwayItem) {
  const { spans = [], marks = [] } = p;
  const zero = p.from === 'threshold' ? p.displaced ?? 0 : 0;
  const places = [...spans.flatMap(([from, to]) => [from, to]), ...marks.map(([at]) => at), p.mark ?? 0];
  // The picture holds the pavement, what lies beyond it, and all that is measured.
  const low = Math.min(0, ...places);
  const high = Math.max(p.length + Math.max(p.stopway ?? 0, p.clearway ?? 0), ...places);
  const percent = (at: number) => ((at - low) / (high - low || 1)) * 100;
  /** A length, with its unit. */
  const amount = (length: number) => `${written(Number(length.toFixed(6)))} ${p.unit}`;
  /** A place, as the reader counts it. */
  const place = (at: number) => amount(at - zero);
  /** Where what is available ends: at a hold-short line, or at the end of the pavement. */
  const end = p.holdShort ?? p.length;
  const stop = p.holdShort === undefined ? 'end' : 'hold-short line';
  return { zero, low, high, percent, amount, place, end, stop };
}

/**
 * What is left after the last span, and whether that keeps the margin. A
 * margin up to 1 is a share of the distance used, so 0.5 asks for half as
 * much again, and one above 1 is a distance. Good: the margin is kept. Warn:
 * it stops in time, with less to spare. Bad: it does not stop in time.
 * Without a margin nothing says how good it is.
 */
export function runwayRemaining(p: RunwayItem) {
  if (!p.remaining) return undefined;
  const { zero, end, stop, amount } = frame(p);
  const used = Math.max(zero, ...(p.spans ?? []).map(([, to]) => to));
  const left = end - used;
  const { margin } = p;
  const need = margin === undefined ? undefined : margin <= 1 ? margin * (used - zero) : margin;
  const tone = left < 0 ? ('bad' as const) : need === undefined ? undefined : left < need ? ('warn' as const) : ('good' as const);
  const text = left < 0 ? `${amount(-left)} past the ${stop}` : `${amount(left)} remaining${p.holdShort === undefined ? '' : ' before the hold-short line'}`;
  const asked = margin === undefined || need === undefined ? '' : margin <= 1 ? `${written(margin * 100)}% margin of ${amount(need)}` : `${amount(margin)} margin`;
  const more = !asked || left < 0 ? '' : tone === 'warn' ? `less than the ${asked}` : `keeps the ${asked}`;
  return { from: Math.min(used, end), to: Math.max(used, end), left, tone, text, more };
}

/** Where a place is, as the reader counts it, and how much lies ahead of it. */
function placed(p: RunwayItem, at: number) {
  const { zero, end, stop, amount } = frame(p);
  return [
    at < zero ? `${amount(zero - at)} before the threshold` : `${amount(at - zero)} from the ${zero ? 'threshold' : 'start'}`,
    at > end ? `${amount(at - end)} past the ${stop}` : `${amount(end - at)} remaining`,
  ];
}
/** Where the aircraft is and how much lies ahead of it, in words. */
export const runwayPlace = (p: RunwayItem, at: number): string => placed(p, at).join(', ');

/**
 * A name with its number, where it does not say that number itself. "Ground
 * roll 1,815 ft" says it, and "Over 50 ft" says another: the height of the
 * obstacle, which is no length along the runway.
 */
function numbered(text: string, number: string, ...said: number[]) {
  const own = (text.match(/\d[\d,]*(\.\d+)?/g) ?? []).map((digits) => Number(digits.replace(/,/g, '')));
  return own.some((n) => said.some((m) => Math.abs(n - m) < 1e-6)) ? '' : number;
}

/** All that a runway shows, as phrases in order of distance. */
export function runwayWords(p: RunwayItem): string[] {
  const { zero, amount, place } = frame(p);
  const { spans = [], marks = [] } = p;
  const first =
    (p.ends ? `Runway ${p.ends.join('/')}` : 'Runway') +
    `, ${amount(p.length)} long` +
    (p.displaced ? `, threshold displaced ${amount(p.displaced)}` : '') +
    (zero ? ', distances from the threshold' : '');
  const along = [
    ...spans.map(([from, to, label]) => ({ at: to, text: `${label || 'Distance'} ${from === zero ? '' : `from ${written(from - zero)} `}to ${place(to)}` })),
    ...marks.map(([at, label]) => ({ at, text: `${label || 'Mark'} at ${place(at)}` })),
  ].sort((a, b) => a.at - b.at);
  const rest = runwayRemaining(p);
  return [
    first,
    ...along.map(({ text }) => text),
    ...(rest ? [rest.text + (rest.more ? ', ' + rest.more : '')] : []),
    ...(p.thirds ? [`Condition by thirds: ${p.thirds.map((code) => `${code} ${conditions[code].toLowerCase()}`).join(', ')}`] : []),
    ...(p.holdShort === undefined ? [] : [`Hold short at ${place(p.holdShort)}`]),
    ...(p.stopway ? [`Stopway of ${amount(p.stopway)} beyond the end`] : []),
    ...(p.clearway ? [`Clearway of ${amount(p.clearway)} beyond the end`] : []),
    ...(p.mark === undefined ? [] : [`Aircraft at ${runwayPlace(p, p.mark)}`]),
  ];
}
/** All that a runway shows, in plain words. */
export const describeRunway = (p: RunwayItem): string => `${p.label}: ${runwayWords(p).join('; ')}.`;

/** Where the aircraft may stand: on the pavement and the stopway, at an end or on a step from where the reader counts. */
export function runwayStops(p: RunwayItem) {
  const { zero } = frame(p);
  const step = p.step ?? 50;
  const max = p.length + (p.stopway ?? 0);
  const near = (at: number) => Math.min(max, Math.max(0, Number((zero + Math.round((at - zero) / step) * step).toFixed(6))));
  return { max, step, near };
}
/** Where a key takes the aircraft from `at`, or nothing for a key that moves nothing. */
export function runwayKey(p: RunwayItem, at: number, key: string): number | undefined {
  const { zero } = frame(p);
  const { max, step, near } = runwayStops(p);
  const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[key];
  // From between two steps, such as an end, the first step is to the next one that way.
  const steps = (at - zero) / step;
  const from = by === undefined ? 0 : by > 0 ? Math.floor(steps + 1e-9) : Math.ceil(steps - 1e-9);
  const to = key === 'Home' ? 0 : key === 'End' ? max : by === undefined ? undefined : near(zero + (from + by) * step);
  return to === at ? undefined : to;
}

/** What is named above the strip: the marks of the answer, and what the host draws there by itself. */
function namesOf(p: RunwayItem) {
  const { zero, amount, place } = frame(p);
  const marks = p.marks ?? [];
  // A mark of the answer at the same place says it already.
  const free = (at: number) => !marks.some(([there]) => there === at);
  const own: { at: number; text: string; number: string; paint?: Paint; across: boolean }[] = [];
  if (p.displaced && free(p.displaced)) own.push({ at: p.displaced, text: 'Displaced threshold', number: amount(p.displaced), across: false });
  if (p.holdShort !== undefined && free(p.holdShort)) own.push({ at: p.holdShort, text: 'Hold short', number: place(p.holdShort), across: false });
  if (p.stopway) own.push({ at: p.length + p.stopway / 2, text: 'Stopway', number: amount(p.stopway), across: false });
  if (p.clearway) own.push({ at: p.length + p.clearway / 2, text: 'Clearway', number: amount(p.clearway), across: false });
  return [...marks.map(([at, text, paint]) => ({ at, text, number: numbered(text, place(at), at - zero), paint, across: true })), ...own];
}

const named = ['ink', 'muted', 'signal', 'tint', 'paper', 'good', 'warn', 'bad', 'info'];
function paintOn(el: HTMLElement, paint: Paint | undefined) {
  const own = paint !== undefined && !named.includes(paint);
  if (paint === undefined) el.removeAttribute('data-paint');
  else el.setAttribute('data-paint', own ? 'own' : paint);
  el.style.backgroundColor = own ? paint : '';
}

/**
 * Where names stand above the strip, and in which lane, the lowest nearest
 * to it. A name is over its place where it can be. Two that would cover each
 * other's place turn away from each other, like flags on their poles. Each is
 * in the lowest lane that is free, and above every name that its own line
 * would otherwise run through.
 */
export function runwayLanes(names: readonly { readonly at: number; readonly width: number }[], room: number, gap = 8) {
  interface Box {
    i: number;
    at: number;
    wide: number;
    left: number;
    lane: number;
    depth: number;
    under: Box[];
  }
  const boxes = names
    .map(({ at, width }, i): Box => {
      const wide = Math.min(room, width);
      return { i, at, wide, left: Math.max(0, Math.min(room - wide, at - wide / 2)), lane: -1, depth: 0, under: [] };
    })
    .sort((a, b) => a.at - b.at || a.i - b.i);
  /** The line down from `b` would run through the name `a`. */
  const covers = (a: Box, b: Box) => a !== b && b.at > a.left + 1 && b.at < a.left + a.wide - 1;
  const both = (a: Box, b: Box) => covers(a, b) && covers(b, a);
  /** How many pairs cover each other's place. */
  const wrong = () => boxes.reduce((all, a, i) => all + boxes.slice(i + 1).filter((b) => both(a, b)).length, 0);
  const within = (box: Box, left: number) => Math.max(0, Math.min(room - box.wide, left));
  boxes.forEach((a, i) =>
    boxes.slice(i + 1).forEach((b) => {
      if (!both(a, b)) return;
      // Both turn away, or the one that helps most: whatever leaves the fewest in each other's way.
      const [first, second] = [within(a, a.at - a.wide), within(b, b.at)];
      const ways = [[first, second], [a.left, second], [first, b.left], [a.left, b.left]];
      const cost = ways.map(([left, right]) => {
        [a.left, b.left] = [left, right];
        return wrong();
      });
      [a.left, b.left] = ways[cost.indexOf(Math.min(...cost))];
    })
  );
  // Those a name has to be above. Two that still cover each other cannot both be: neither is.
  for (const a of boxes) a.under = boxes.filter((b) => covers(a, b) && !covers(b, a));
  for (let round = 0; round < boxes.length; round++)
    for (const a of boxes) a.depth = Math.max(0, ...a.under.map((b) => Math.min(boxes.length, b.depth + 1)));
  for (const box of [...boxes].sort((a, b) => a.depth - b.depth)) {
    const apart = (other: Box) => box.left >= other.left + other.wide + gap || other.left >= box.left + box.wide + gap;
    let lane = Math.max(0, ...box.under.map((b) => b.lane + 1));
    while (!boxes.every((other) => other.lane !== lane || apart(other))) lane++;
    box.lane = lane;
  }
  const placed = names.map(() => ({ left: 0, lane: 0 }));
  for (const { i, left, lane } of boxes) placed[i] = { left, lane };
  return placed;
}

/** Where the words of a bar go: on it, after it, before it, or on a line of their own above it. */
export function besideBar(from: number, to: number, width: number, room: number, on = true) {
  if (on && width + 12 <= to - from) return 'in';
  if (width + 8 <= room - to) return 'after';
  if (width + 8 <= from) return 'before';
  return 'above';
}

// The strip is 40 high. Its length is to scale and its width is not, and what
// is painted on it has one size on every runway, as on a chart.
const tall = 40;
const keys = [5, 10, 15, 22, 27, 32];
/** An aircraft seen from above, its nose to the right, 23 long around its middle. */
const plane =
  'M11.5 0C11.5-1.1 9.8-1.8 8-1.8L3.6-1.8L-2.6-10.5L-5.4-10.5L-2.4-1.8L-7.2-1.5L-9.8-5L-11.5-5L-10.3-0.9L-11 0L-10.3 0.9L-11.5 5L-9.8 5L-7.2 1.5L-2.4 1.8L-5.4 10.5L-2.6 10.5L3.6 1.8L8 1.8C9.8 1.8 11.5 1.1 11.5 0Z';

/** The pavement and what is painted on it, for a strip `room` pixels long. */
function pave(road: SVGSVGElement, p: RunwayItem, room: number) {
  const { percent } = frame(p);
  const x = (at: number) => Math.round((percent(at) / 100) * room * 10) / 10;
  const part = (name: string) => find<SVGElement>(road, name);
  const box = (name: string, from: number, to: number, inset = 0) => {
    const el = part(name);
    for (const [key, value] of [['x', from + inset], ['y', inset], ['width', Math.max(0, to - from - 2 * inset)], ['height', tall - 2 * inset]] as const)
      el.setAttribute(key, String(value));
    el.toggleAttribute('data-none', !(to > from));
  };
  const [start, sill, end] = [x(0), x(p.displaced ?? 0), x(p.length)];
  road.setAttribute('viewBox', `0 0 ${room} ${tall}`);
  box('pavement', start, end);
  const beyond = x(p.length + (p.stopway ?? 0));
  box('stopway', end, beyond);
  // Chevrons point back at the runway: this is not for landing on.
  let arrows = '';
  for (let at = end + 4; at + 8 <= beyond - 1; at += 11) arrows += `M${at + 8} 4L${at} ${tall / 2}L${at + 8} ${tall - 4}`;
  part('chevrons').setAttribute('d', arrows);
  box('clearway', end, x(p.length + (p.clearway ?? 0)), 0.75);

  const [near, far] = (p.ends ?? ['', '']).map((name) => [name.replace(/\D/g, ''), name.replace(/\d/g, '')]);
  const wide = end - sill;
  const needs = near[1] || far[1] ? 27 : 16;
  const numbers = !!p.ends && wide >= 2 * (3 + needs) + 10;
  const bars = wide >= 2 * (17 + needs) + 16;
  let paint = '';
  let [a, b] = [sill + 3, end - 3];
  if (sill - start >= 6) {
    // The landing threshold is a bar across, and arrows lead up to it.
    paint += `M${sill - 1.5} 3h3v${tall - 6}h-3Z`;
    a += 2.5;
    let tip = sill - 5;
    for (; tip - 14 >= start + 2; tip -= 24) paint += `M${tip - 14} ${tall / 2 - 0.8}h9v-3.2l5 4l-5 4v-3.2h-9Z`;
    if (tip === sill - 5 && tip - 5 >= start + 1) paint += `M${tip - 5} ${tall / 2 - 4}l5 4l-5 4Z`;
  }
  if (bars) {
    for (const y of keys) paint += `M${a} ${y}h9v3h-9ZM${b - 9} ${y}h9v3h-9Z`;
    a += 14;
    b -= 14;
  }
  // A letter stands below its number as the pilot sees it: nearer the threshold.
  const texts = Array.from(road.querySelectorAll('text'));
  [near, far].forEach(([number, letter], side) => {
    const turn = side ? -90 : 90;
    const put = (text: SVGTextElement, word: string, size: number) => {
      const at = side ? b - size / 2 : a + size / 2;
      say(text, numbers ? word : '');
      text.setAttribute('transform', `translate(${Math.round(at * 10) / 10} ${tall / 2}) rotate(${turn})`);
      if (!numbers || !word) return;
      if (side) b -= size + 1;
      else a += size + 1;
    };
    put(texts[side * 2 + 1], letter, 10);
    put(texts[side * 2], number, 15);
  });
  part('center').setAttribute('d', b - a >= 22 ? `M${a + 4} ${tall / 2}H${b - 4}` : '');
  let hold = '';
  if (p.holdShort !== undefined) {
    // Two solid lines on the side to stop on, and two dashed ones behind them.
    const at = x(p.holdShort);
    paint += `M${at} 2h1.6v${tall - 4}h-1.6ZM${at + 3.2} 2h1.6v${tall - 4}h-1.6Z`;
    hold = `M${at + 7.2} 2v${tall - 4}M${at + 10.4} 2v${tall - 4}`;
  }
  part('hold').setAttribute('d', hold);
  part('paint').setAttribute('d', paint);
}

/**
 * Draw a runway into an element the caller made. It is called for every
 * frame with the same element: the strip, the rows and the slider stay and
 * take the new values. `act.mark` gets the distance from the near end that
 * the reader moved the aircraft to.
 */
export function drawRunway(
  el: HTMLElement,
  p: RunwayItem,
  act: RunwayAct = {},
  options: { readonly disabled?: boolean } = {}
): void {
  el.classList.add('runway');
  if (!find(el, 'plot')) {
    const head = element('div', 'runway-head');
    head.append(element('span'), element('span', 'runway-unit'));
    const road = drawn('svg', 'runway-road');
    const craft = drawn('svg', 'runway-craft');
    craft.setAttribute('viewBox', '-14 -14 28 28');
    craft.append(drawn('path', ''));
    craft.children[0].setAttribute('d', plane);
    // Above the lines of the marks, so that one at its place does not hide it.
    const aircraft = element('span', 'runway-plane');
    aircraft.append(craft);
    road.append(
      drawn('rect', 'runway-pavement'),
      drawn('rect', 'runway-stopway'),
      drawn('path', 'runway-chevrons'),
      drawn('rect', 'runway-clearway'),
      drawn('path', 'runway-center'),
      drawn('path', 'runway-paint'),
      drawn('path', 'runway-hold'),
      drawn('text', 'runway-number'),
      drawn('text', 'runway-letter'),
      drawn('text', 'runway-number'),
      drawn('text', 'runway-letter')
    );
    const strip = element('div', 'runway-strip');
    strip.append(road, element('div', 'runway-leads'), aircraft);
    const list = element('div', 'runway-list');
    const rest = element('div', 'runway-row runway-rest');
    const left = words('runway-word');
    left.prepend(element('i'));
    rest.append(element('span', 'runway-bar'), left);
    list.append(element('span', 'runway-note', 'Runway condition by thirds'), element('div', 'runway-thirds'), element('div', 'runway-spans'), rest);
    const rows = element('div', 'runway-rows');
    rows.append(element('div', 'runway-grid'), list);
    const axis = element('div', 'runway-axis');
    axis.append(element('div', 'runway-ticks'), element('div', 'runway-numbers'));
    const names = element('div', 'runway-names');
    // The picture is for the eye. The list below it says the same in words.
    const here = words('runway-here');
    for (const part of [names, road, strip.children[1], aircraft, rows, axis, here]) part.setAttribute('aria-hidden', 'true');
    const plot = element('div', 'runway-plot');
    // Distances grow from left to right on every page, as numbers do.
    plot.dir = 'ltr';
    plot.append(names, strip, rows, axis, here);
    el.replaceChildren(head, plot, element('ul', 'runway-said'));
  }
  const { spans = [], thirds, mark } = p;
  const f = frame(p);
  const { zero, percent, amount } = f;
  const [title, long] = Array.from(find(el, 'head').children);
  say(title, p.label);
  say(long, amount(p.length));

  const phrases = runwayWords(p);
  const said = several(find(el, 'said'), phrases.length, () => element('li'));
  phrases.forEach((phrase, i) => say(said[i], phrase));

  const entries = namesOf(p);
  const names = several(find(el, 'names'), entries.length, () => {
    const name = element('span', 'runway-name');
    name.append(element('span'), element('b'));
    return name;
  });
  const leads = several(find(el, 'leads'), entries.length, () => element('span'));
  entries.forEach(({ at, text, number, paint, across }, i) => {
    say(names[i].children[0], text);
    say(names[i].children[1], number);
    for (const part of [names[i], leads[i]]) part.style.setProperty('--at', String(percent(at)));
    leads[i].toggleAttribute('data-across', across);
    paintOn(leads[i], paint);
  });

  // The condition of each third, written under it.
  const band = find(el, 'thirds');
  band.hidden = find(el, 'note').hidden = !thirds;
  band.style.marginLeft = percent(0) + '%';
  band.style.width = percent(p.length) - percent(0) + '%';
  const codes = several(band, thirds ? 3 : 0, () => words('runway-third'));
  codes.forEach((code, i) => {
    const value = thirds?.[i] ?? 0;
    say(code.children[0], String(value));
    say(code.children[1], conditions[value]);
    code.setAttribute('data-paint', toneOf(value));
  });

  const rows = several(find(el, 'spans'), spans.length, () => {
    const row = element('div', 'runway-row');
    row.append(element('span', 'runway-bar'), words('runway-word'));
    return row;
  });
  /** Each bar, where it lies, and whether words can stand on it. */
  const bars: { row: HTMLElement; from: number; to: number; paint?: Paint; on: boolean }[] = [];
  spans.forEach(([from, to, label, paint], i) => {
    const [, word] = Array.from(rows[i].children);
    say(word.children[0], label);
    say(word.children[1], numbered(label, amount(to - from), to - from, to - zero));
    bars.push({ row: rows[i], from, to, paint, on: true });
  });
  const rest = runwayRemaining(p);
  const last = find(el, 'rest');
  last.hidden = !rest;
  if (rest) {
    const [sign, text, more] = Array.from(find(last, 'word').children);
    if (last.getAttribute('data-tone') !== (rest.tone ?? '')) sign.replaceChildren(...(rest.tone ? [toneSign(rest.tone)] : []));
    last.setAttribute('data-tone', rest.tone ?? '');
    say(text, rest.text);
    say(more, rest.more);
    bars.push({ row: last, from: rest.from, to: rest.to, paint: rest.tone ?? 'muted', on: false });
  }
  for (const { row, from, to, paint } of bars) {
    const bar = row.children[0] as HTMLElement;
    bar.style.marginLeft = percent(from) + '%';
    bar.style.width = percent(to) - percent(from) + '%';
    paintOn(bar, paint);
  }

  const { values } = plotTicks(f.low - f.zero, f.high - f.zero);
  const lines = several(find(el, 'grid'), values.length, () => element('span'));
  const ticks = several(find(el, 'ticks'), values.length, () => element('span'));
  const numbers = several(find(el, 'numbers'), values.length, () => {
    const number = element('span');
    number.append(element('span'), element('i'));
    return number;
  });
  values.forEach((value, i) => {
    for (const part of [lines[i], ticks[i], numbers[i]]) part.style.setProperty('--at', String(percent(value + f.zero)));
    say(numbers[i].children[0], written(value));
    say(numbers[i].children[1], ' ' + p.unit);
  });

  const strip = find(el, 'strip');
  const here = find(el, 'here');
  const move = p.scrub && act.mark && mark !== undefined ? act.mark : undefined;
  const aircraft = find(el, 'plane');
  here.hidden = aircraft.hidden = mark === undefined;
  if (mark !== undefined) {
    aircraft.style.setProperty('--at', String(percent(mark)));
    const [at, ahead] = placed(p, mark);
    here.style.setProperty('--at', String(percent(mark)));
    say(here.children[0], at);
    say(here.children[1], ahead);
  }
  let input = find<HTMLInputElement>(el, 'input');
  if (!move) input?.remove();
  strip.toggleAttribute('data-slide', !!move && !options.disabled);
  strip.onpointerdown = strip.onpointermove = null;
  if (move && mark !== undefined) {
    if (!input) {
      // A real range input answers keys and assistive technology. It is out of
      // sight: the aircraft is what one sees and drags.
      input = element('input', 'runway-input');
      input.type = 'range';
      strip.append(input);
    }
    const range = input;
    const stops = runwayStops(p);
    // Steps count from where the reader counts, which need not be the start. So the keys are answered here.
    range.min = '0';
    range.max = String(stops.max);
    range.step = 'any';
    range.value = String(mark);
    range.disabled = !!options.disabled;
    range.setAttribute('aria-label', p.label);
    range.setAttribute('aria-valuetext', runwayPlace(p, mark));
    let sent = mark;
    range.oninput = () => {
      const at = stops.near(range.valueAsNumber);
      // It stands on a step, also when that is where it was.
      range.value = String(at);
      if (at !== sent) move((sent = at));
    };
    range.onkeydown = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const at = runwayKey(p, sent, e.key);
      if (at === undefined && !/^(Arrow|Page|Home|End)/.test(e.key)) return;
      e.preventDefault();
      if (at !== undefined) move((sent = at));
    };
    const follow = (e: PointerEvent) => {
      const { left, width } = strip.getBoundingClientRect();
      const reach = width ? Math.min(1, Math.max(0, (e.clientX - left) / width)) : 0;
      const at = stops.near(f.low + reach * (f.high - f.low));
      if (at !== sent) move((sent = at));
    };
    strip.onpointerdown = (e) => {
      if (options.disabled || !e.isPrimary || e.button) return;
      strip.setPointerCapture(e.pointerId);
      range.focus({ preventScroll: true });
      // Keep the focus on the input, and select no text.
      e.preventDefault();
      follow(e);
    };
    strip.onpointermove = (e) => {
      if (strip.hasPointerCapture(e.pointerId)) follow(e);
    };
  }

  fitTo(strip, (room) => {
    pave(find<SVGSVGElement>(el, 'road'), p, room);
    const px = (at: number) => (percent(at) / 100) * room;
    // A long name takes two lines before anything is left out.
    const most = Math.min(room, Math.max(180, room * 0.62));
    const widths = names.map((name) => {
      name.style.removeProperty('--w');
      name.removeAttribute('data-wrap');
      return widthOf(name, 12) + 2;
    });
    const wraps = widths.map((width) => width > most);
    const wide = widths.map((width, i) => (wraps[i] ? Math.min(room, Math.max(most, Math.ceil(width / 2) + 28)) : width));
    const spots = runwayLanes(entries.map(({ at }, i) => ({ at: px(at), width: wide[i] })), room);
    // A lane is as high as its names: one line, or two.
    const lanes = Math.max(-1, ...spots.map(({ lane }) => lane)) + 1;
    const floors = [0];
    for (let lane = 0; lane < lanes; lane++) floors.push(floors[lane] + (spots.some((spot, i) => spot.lane === lane && wraps[i]) ? 34 : 19));
    names.forEach((name, i) => {
      name.style.setProperty('--w', String(wide[i]));
      name.style.setProperty('--x', String(Math.round(spots[i].left * 10) / 10));
      name.toggleAttribute('data-wrap', wraps[i]);
      for (const part of [name, leads[i]]) part.style.setProperty('--up', String(floors[spots[i].lane]));
    });
    find(el, 'names').style.setProperty('--tall', String(floors[lanes]));

    for (const { row, from, to, paint, on } of bars) {
      const word = row.children[1] as HTMLElement;
      const parts = Array.from(word.children) as HTMLElement[];
      // Measured as one line, whatever it was before.
      word.setAttribute('data-side', 'none');
      const width = parts.reduce((all, part) => all + (part.textContent || part.firstChild ? widthOf(part, 12) + 4 : 0), 0);
      const side = besideBar(px(from), px(to), width, room, on);
      word.setAttribute('data-side', side);
      word.style.marginLeft = side === 'in' ? percent(from) + '%' : side === 'after' ? `calc(${percent(to)}% + 6px)` : '';
      word.style.marginRight = side === 'before' ? `calc(${100 - percent(from)}% + 6px)` : '';
      word.style.width = side === 'in' ? percent(to) - percent(from) + '%' : '';
      // On a line of its own it starts where its bar does, and stops at the end of the strip.
      word.style.setProperty('--at', String(percent(from)));
      word.style.setProperty('--w', String(Math.min(room, width)));
      // Words on a color are in the color that reads best there.
      const own = side === 'in' && paint !== undefined && !named.includes(paint);
      if (side === 'in' && paint && !own) word.setAttribute('data-on', paint);
      else word.removeAttribute('data-on');
      word.style.color = own && paint ? wordsOn(paint) : '';
    }
    // A third too short for the name of its code keeps the code.
    const third = (px(p.length) - px(0)) / 3 - 2;
    codes.forEach((code) => {
      code.removeAttribute('data-short');
      code.toggleAttribute('data-short', widthOf(code.children[0] as HTMLElement, 12) + widthOf(code.children[1] as HTMLElement, 12) + 16 > third);
    });

    // Numbers of ticks that would cover each other: every second one, or fewer. The last one shown has the unit.
    const unit = values.length ? widthOf(numbers[0].children[1] as HTMLElement, 12) : 0;
    const bare = numbers.map((number) => widthOf(number.children[0] as HTMLElement, 12));
    let every = 1;
    const laid = (k: number) => {
      const end = Math.floor((values.length - 1) / k) * k;
      return values.map((value, i) => {
        const width = Math.min(room, bare[i] + (i === end ? unit : 0));
        return { width, left: Math.max(0, Math.min(room - width, px(value + f.zero) - bare[i] / 2)) };
      });
    };
    const clear = (k: number) => {
      let end = -Infinity;
      return laid(k).every(({ left, width }, i) => {
        if (i % k) return true;
        const free = left >= end + 8;
        end = left + width;
        return free;
      });
    };
    while (every < values.length && !clear(every)) every++;
    laid(every).forEach(({ width }, i) => {
      const number = numbers[i];
      number.style.setProperty('--w', String(width));
      number.style.setProperty('--half', String(bare[i] / 2));
      number.toggleAttribute('data-off', i % every > 0);
      number.toggleAttribute('data-last', i === Math.floor((values.length - 1) / every) * every);
    });
    here.style.removeProperty('--w');
    here.style.setProperty('--w', String(Math.min(room, widthOf(here, 12) + 8)));
  });
}
