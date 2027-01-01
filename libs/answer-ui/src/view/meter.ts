import type { Paint as Named } from '../api.js';
import { fitTogether, inLine, several, widthOf } from './label-room.js';
import { moneyIn } from './money.js';
import { vast } from './vast.js';

/** A theme color, one of the four that carry a meaning, or a color of its own. */
type Paint = Named | 'good' | 'warn' | 'bad' | 'info';

/** One amount on a scale, or the parts of an amount against what there is room for. */
export interface MeterItem {
  readonly label: string;
  /** A straight scale, an arc, or parts side by side. */
  readonly kind: 'bar' | 'dial' | 'stack';
  readonly min: number;
  /** The end of the scale. For parts, what they may add up to, where the answer said. */
  readonly max?: number;
  /** Where the pointer is. It may lie past either end. */
  readonly value?: number;
  readonly unit?: string;
  /** The value in words, in place of the number and the unit. */
  readonly display?: string;
  /** Colored stretches of the scale, in order, none over another. */
  readonly zones?: readonly (readonly [from: number, to: number, paint: Paint])[];
  /** Named places on the scale. */
  readonly marks?: readonly (readonly [at: number, text: string, paint?: Paint])[];
  readonly parts?: readonly (readonly [name: string, amount: number, paint?: Paint])[];
}

// Only the host creates markup and geometry. Names, units and values are text.
function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}
function drawn<K extends keyof SVGElementTagNameMap>(tag: K, className = '') {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  if (className) el.setAttribute('class', className);
  return el;
}
const find = <E extends Element = HTMLElement>(el: Element, name: string) =>
  el.querySelector('.meter-' + name) as E;

const fine = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 });
const large = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
/** Four digits say enough about a small number. A large one keeps its thousands apart. */
const written = (value: number) => vast(value) ?? (Math.abs(value) >= 1000 ? large : fine).format(value);
/** For two amounts that are written the same and are not. */
const finest = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 6 });
/**
 * How a meter writes its amounts, and what follows one that has its unit. A
 * sign such as % or ° stands against its number, and that of a currency
 * before it: there every number has one.
 */
function unitOf({ unit }: Pick<MeterItem, 'unit'>): { say(value: number): string; exact(value: number): string; unit: string } {
  const money = moneyIn(unit, written);
  if (money) return { say: (value) => money.write(value), exact: (value) => money.write(value, true), unit: money.after };
  return { say: written, exact: (value) => finest.format(value), unit: !unit ? '' : /^[%°′″'"]/.test(unit) ? unit : ' ' + unit };
}

/** The numeric reading of a non-stacked meter without a display override. */
export function meterText(value: number, unit?: string) {
  const formatter = unitOf({ unit });
  return formatter.say(value) + formatter.unit;
}

const meanings = ['good', 'warn', 'bad', 'info'];
/** A color as an attribute for the style sheet, or as itself where the answer chose it. */
function paintOn(el: HTMLElement | SVGElement, paint: Paint | undefined, how: 'backgroundColor' | 'stroke') {
  const own = paint?.startsWith('#');
  if (paint === undefined) el.removeAttribute('data-paint');
  else el.setAttribute('data-paint', own ? 'own' : paint);
  el.style[how] = own && paint ? paint : '';
}

/** What a meter says, worked out once for the picture and for the words. */
function reading(p: MeterItem) {
  const { min, parts = [], zones = [] } = p;
  const stack = p.kind === 'stack';
  const sum = parts.reduce((all, [, amount]) => all + amount, 0);
  const value = stack ? sum : p.value ?? min;
  // Parts past what there is room for make the scale longer.
  const max = stack ? Math.max(p.max ?? sum, sum) || 1 : p.max ?? min + 100;
  const span = max - min || 1;
  const percent = (at: number) => ((Math.min(max, Math.max(min, at)) - min) / span) * 100;
  const { say, exact, unit } = unitOf(p);
  // The sum and what there is room for, with more digits where they differ and would be written the same.
  const most = stack ? p.max : undefined;
  const past = most !== undefined && sum > most * (1 + 1e-9);
  const tell = most !== undefined && past && say(sum) === say(most) ? exact : say;
  const over = most !== undefined && past && tell(sum) !== tell(most);
  const beyond = stack ? '' : value > max ? 'high' : value < min ? 'low' : '';
  const here = Math.min(max, Math.max(min, value));
  // A color says how good a value is only where the answer gave it that meaning.
  const zone = over
    ? 'bad'
    : zones.find(([from, to, paint]) => here >= from && here <= to && meanings.includes(paint))?.[2];
  const number = tell(value);
  // Parts that fill all there is say the total once: "87 of 87" reads as an amount of its own.
  const against = most !== undefined && tell(most) !== number ? ` of ${tell(most)}` : '';
  const shown = p.display ?? number + against + unit;
  return { value, sum, max, percent, over, beyond, zone, say, unit, number, shown };
}

/**
 * The name at a tick and its number, after a piece of the tick itself, which
 * shows where the names are a list. A name that says the number keeps to that.
 */
function nameMark(el: HTMLElement, [at, text, paint]: readonly [number, string, Paint?], say: (value: number) => string) {
  if (!el.firstChild) el.append(element('i'), element('span'), element('b'));
  const number = say(at);
  // The digits alone: a name says $30 however its unit is written.
  const digits = [number.replace(/^-?[^\d-]+|\D+$/g, ''), written(at)];
  const [tick, name, figure] = Array.from(el.children) as HTMLElement[];
  paintOn(tick, paint, 'backgroundColor');
  name.textContent = text;
  figure.textContent = text.split(/[^\d.,−-]+/).some((word) => digits.includes(word.replace(/[.,-]+$/, ''))) ? '' : number;
}
/** All names of the marks one after another under the scale, each with its tick: for those that have no room at their places. */
function listMarks(holder: HTMLElement, names: HTMLElement[], on: boolean) {
  holder.toggleAttribute('data-list', on);
  if (on) for (const name of names) name.removeAttribute('style');
}
/** Colors of the charts for parts the answer gave none. The accent is left out: it is amber, as a warning is. */
function paintPart(el: HTMLElement, paint: Paint | undefined, i: number) {
  paintOn(el, paint, 'backgroundColor');
  for (const [name, value] of [['data-series', i % 3 + 1], ['data-shade', Math.floor(i / 3)]] as const)
    if (paint === undefined && value) el.setAttribute(name, String(value));
    else el.removeAttribute(name);
}

/** What a part looks like. Two parts of one look cannot be told apart by it. */
const lookOf = (paint: Paint | undefined, i: number) => paint ?? 'series ' + i;

/** All that a meter shows, in plain words. */
export function describeMeter(p: MeterItem): string {
  const { shown, beyond, say, unit, max } = reading(p);
  if (p.kind === 'stack')
    return `${p.label}: ${shown}. ${(p.parts ?? [])
      .map(([name, amount]) => `${name} ${say(amount)}`)
      .join(', ')}.`;
  const past = beyond ? `, ${beyond === 'high' ? 'above' : 'below'} the scale` : '';
  const bands = (p.zones ?? []).map(
    ([from, to, paint]) => `${say(from)} to ${say(to)}${meanings.includes(paint) ? ` (${paint})` : ''}`
  );
  const marks = (p.marks ?? []).map(([at, text]) => (text ? text + ' at ' : '') + say(at) + unit);
  return (
    `${p.label}: ${shown}${past}. Scale ${say(p.min)} to ${say(max)}${unit}.` +
    (bands.length ? ` Bands: ${bands.join(', ')}.` : '') +
    (marks.length ? ` Marks: ${marks.join(', ')}.` : '')
  );
}

/** The value as a number and its unit, or as the words the answer gave. */
function sayValue(holder: HTMLElement, p: MeterItem, zone: string | undefined) {
  const { number, unit } = reading(p);
  const [figure, after] = Array.from(holder.children);
  figure.textContent = p.display ?? number;
  after.textContent = p.display === undefined ? unit : '';
  if (zone) holder.setAttribute('data-zone', zone);
  else holder.removeAttribute('data-zone');
}

/** What assistive technology reads: a meter, its range and its value in words. */
function tell(meter: Element, p: MeterItem, name: string) {
  const { value, max, shown, beyond } = reading(p);
  meter.setAttribute('role', 'meter');
  meter.setAttribute('aria-label', name);
  meter.setAttribute('aria-valuemin', String(p.min));
  meter.setAttribute('aria-valuemax', String(max));
  meter.setAttribute('aria-valuenow', String(Math.min(max, Math.max(p.min, value))));
  meter.setAttribute(
    'aria-valuetext',
    shown + (beyond ? `, ${beyond === 'high' ? 'above' : 'below'} the scale` : '')
  );
}

function bar(el: HTMLElement, p: MeterItem) {
  const { marks = [], zones = [] } = p;
  const { percent, value, max, beyond, zone, say } = reading(p);
  if (!find(el, 'scale')) {
    const scale = element('div', 'meter-scale');
    const shown = element('div', 'meter-value');
    shown.append(element('b'), element('span'));
    const track = element('div', 'meter-track');
    track.append(element('div', 'meter-zones'), element('div', 'meter-ticks'), element('span', 'meter-pointer'));
    scale.append(shown, element('span', 'meter-end'), track, element('span', 'meter-end'), element('div', 'meter-marks'));
    // The scale runs from left to right on every page, as numbers do.
    scale.dir = 'ltr';
    for (const part of [shown, ...Array.from(scale.querySelectorAll('.meter-end'))])
      part.setAttribute('aria-hidden', 'true');
    el.append(scale);
  }
  const scale = find(el, 'scale');
  scale.style.setProperty('--at', String(percent(value)));
  sayValue(find(el, 'value'), p, zone);
  const [low, high] = Array.from(scale.querySelectorAll('.meter-end'));
  low.textContent = say(p.min);
  high.textContent = say(max);
  tell(find(el, 'track'), p, p.label);
  // Without zones the part up to the value is filled.
  const bands = several(find(el, 'zones'), zones.length || 1, () => element('span'));
  if (!zones.length) {
    bands[0].className = 'meter-fill';
    bands[0].style.left = '0%';
    bands[0].style.width = percent(value) + '%';
    paintOn(bands[0], undefined, 'backgroundColor');
  }
  zones.forEach(([from, to, paint], i) => {
    bands[i].className = 'meter-zone';
    bands[i].style.left = percent(from) + '%';
    bands[i].style.width = percent(to) - percent(from) + '%';
    paintOn(bands[i], paint, 'backgroundColor');
  });
  const ticks = several(find(el, 'ticks'), marks.length, () => element('span', 'meter-tick'));
  const names = several(find(el, 'marks'), marks.length, () => element('span', 'meter-mark'));
  marks.forEach((mark, i) => {
    for (const part of [ticks[i], names[i]]) part.style.setProperty('--at', String(percent(mark[0])));
    paintOn(ticks[i], mark[2], 'backgroundColor');
    nameMark(names[i], mark, say);
  });
  const shown = find(el, 'value');
  // The width of the scale. That of the names changes where they are a list.
  fitTogether(find(el, 'track'), function* (room) {
    const holder = find(el, 'marks');
    listMarks(holder, names, false);
    yield;
    const wide = widthOf(shown, 20);
    const widths = names.map((name) => widthOf(name, 12) + 2);
    yield;
    // The value stands over its place, and a name under it. Both stop at the ends of the scale.
    shown.style.setProperty('--w', String(wide));
    const lefts = inLine(marks.map(([at], i) => ({ at: (percent(at) / 100) * room, width: widths[i] })), room);
    if (lefts) lefts.forEach((left, i) => (names[i].style.left = left + 'px'));
    else listMarks(holder, names, true);
  });
  return beyond;
}

// A dial is drawn 220 wide around its center. The scale takes 240 degrees,
// from the lower left over the top to the lower right.
const radius = 80;
const sweep = 240;
const point = (degrees: number, r: number) => {
  const turn = (degrees * Math.PI) / 180;
  return [r * Math.sin(turn), -r * Math.cos(turn)].map((n) => Math.round(n * 100) / 100);
};
function arc(from: number, to: number) {
  const [x1, y1] = point(from, radius);
  const [x2, y2] = point(to, radius);
  return `M${x1} ${y1}A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
}

function dial(el: HTMLElement, p: MeterItem) {
  const { marks = [], zones = [] } = p;
  const { percent, value, max, beyond, zone, say } = reading(p);
  const angle = (at: number) => (percent(at) / 100) * sweep - sweep / 2;
  if (!find(el, 'dial')) {
    const box = element('div', 'meter-dial');
    const picture = drawn('svg', 'meter-face');
    const needle = drawn('g', 'meter-needle');
    for (const [name, d] of [
      ['meter-halo', `M0 ${-radius - 11}V${-radius + 11}`],
      ['meter-hand', `M0 ${-radius - 11}V${-radius + 11}`],
      // Past an end the hand points on, the way the value went.
      ['meter-past', `M7 ${-radius - 6}L16 ${-radius}L7 ${-radius + 6}Z`],
    ]) {
      const part = drawn('path', name);
      part.setAttribute('d', d);
      needle.append(part);
    }
    const track = drawn('path', 'meter-arc');
    track.setAttribute('d', arc(-sweep / 2, sweep / 2));
    picture.append(track, drawn('g', 'meter-arcs'), drawn('g', 'meter-lines'), needle);
    const shown = element('div', 'meter-value');
    shown.append(element('b'), element('span'));
    box.append(picture, shown, element('span', 'meter-end'), element('span', 'meter-end'), element('div', 'meter-marks'));
    for (const part of [shown, ...Array.from(box.querySelectorAll('.meter-end'))])
      part.setAttribute('aria-hidden', 'true');
    box.dir = 'ltr';
    el.append(box);
  }
  const box = find(el, 'dial');
  const picture = find<SVGSVGElement>(el, 'face');
  tell(picture, p, p.label);
  const shown = find(el, 'value');
  sayValue(shown, p, zone);
  const ends = Array.from(box.querySelectorAll<HTMLElement>('.meter-end'));
  ends[0].textContent = say(p.min);
  ends[1].textContent = say(max);
  const bands = several(find(el, 'arcs'), zones.length || 1, () => drawn('path'));
  if (!zones.length) {
    bands[0].setAttribute('class', 'meter-fill');
    bands[0].setAttribute('d', arc(-sweep / 2, Math.max(angle(value), -sweep / 2 + 0.01)));
    paintOn(bands[0], undefined, 'stroke');
  }
  zones.forEach(([from, to, paint], i) => {
    bands[i].setAttribute('class', 'meter-zone');
    // A hair apart, so that two bands of one color are still two.
    const gap = to < max ? 0.7 : 0;
    bands[i].setAttribute('d', arc(angle(from), Math.max(angle(from) + 0.01, angle(to) - gap)));
    paintOn(bands[i], paint, 'stroke');
  });
  const lines = several(find(el, 'lines'), marks.length, () => drawn('line', 'meter-tick'));
  const names = several(find(el, 'marks'), marks.length, () => element('span', 'meter-mark'));
  marks.forEach((mark, i) => {
    const [x1, y1] = point(angle(mark[0]), radius - 10);
    const [x2, y2] = point(angle(mark[0]), radius + 10);
    for (const [key, n] of [['x1', x1], ['y1', y1], ['x2', x2], ['y2', y2]] as const)
      lines[i].setAttribute(key, String(n));
    paintOn(lines[i], mark[2], 'stroke');
    nameMark(names[i], mark, say);
  });
  find<SVGGElement>(el, 'needle').style.transform = `rotate(${angle(value)}deg)`;
  // A long amount is set smaller, to stay inside the arc.
  const figure = shown.children[0] as HTMLElement;
  fitTogether(box, function* (room) {
    figure.style.fontSize = '';
    const holder = find(el, 'marks');
    if (holder.parentElement !== box) box.append(holder);
    listMarks(holder, names, false);
    for (const name of names) name.style.maxWidth = '';
    yield;
    const long = widthOf(figure, 28);
    const halves = ends.map((end) => widthOf(end, 12) / 2);
    const naturals = names.map((name) => widthOf(name, 12) + 2);
    yield;
    if (long > 136) figure.style.fontSize = Math.max(1, Math.floor((190 * 136) / long) / 100) + 'em';
    let fits = true;
    // What is taken, around the center: left, top, right, bottom.
    const taken = halves.map((half, i) => {
      const [x, y] = point(i ? sweep / 2 : -sweep / 2, radius);
      return [x - half, y + 12, x + half, y + 28];
    });
    let highest = -radius - 8;
    // From the ends of the scale up to its top, where there is the most room.
    const order = marks.map((_, i) => i).sort((a, b) => Math.abs(angle(marks[b][0])) - Math.abs(angle(marks[a][0])));
    for (const i of order) {
      const turn = angle(marks[i][0]);
      const side = turn < -18 ? 'left' : turn > 18 ? 'right' : 'top';
      const [x, far] = point(turn, radius + 16);
      const name = names[i];
      const natural = naturals[i];
      const most = Math.max(40, side === 'top' ? room : room / 2 - Math.abs(x));
      const width = Math.min(natural, most);
      const height = 15 * Math.min(2, Math.ceil(natural / most));
      const left = side === 'left' ? x - width : side === 'right' ? x : x - width / 2;
      let y = far;
      const place = () => [left, side === 'top' ? y - height : y - height / 2, left + width, side === 'top' ? y : y + height / 2];
      const covers = ([l, t, r, b]: number[]) => taken.some((at) => l < at[2] && r > at[0] && t < at[3] && b > at[1]);
      // A name in the way of another goes up, a little at a time.
      for (let tries = 0; tries < 16 && covers(place()); tries++) y -= 4;
      // Two lines hold a little less than twice the room.
      if (covers(place()) || natural > (side === 'top' ? most : most * 1.7)) fits = false;
      taken.push(place());
      highest = Math.min(highest, place()[1]);
      name.setAttribute('data-side', side);
      name.style.left = `calc(50% + ${x}px)`;
      name.style.maxWidth = most + 'px';
      name.style.setProperty('--y', String(y));
    }
    // Where one of them would be cut, or cover another, all of them go on lines under the dial.
    if (!fits) {
      highest = -radius - 8;
      listMarks(holder, names, true);
      el.append(holder);
    }
    // Names above the arc need room there.
    const cy = Math.ceil(6 - highest);
    box.style.height = cy + 70 + 'px';
    box.style.setProperty('--cy', String(cy));
    picture.setAttribute('viewBox', `-110 ${-cy} 220 ${cy + 70}`);
    ends.forEach((end, i) => {
      const [x, y] = point(i ? sweep / 2 : -sweep / 2, radius);
      end.style.left = `calc(50% + ${x}px)`;
      end.style.setProperty('--y', String(y + 12));
    });
  });
  return beyond;
}

/** How far apart the numbers of parts are at least: 16 pixels wide, and a little between them. */
const pitch = 18;
/**
 * The left ends of numbers over the middles of their parts. Those too close
 * move apart to both sides, so they are in the order of the parts, about them.
 */
function apart(middles: readonly number[], room: number) {
  const right: number[] = [];
  const left: number[] = [];
  middles.forEach((at, k) => (right[k] = Math.max(at - 8, (right[k - 1] ?? -Infinity) + pitch)));
  for (let k = middles.length - 1; k >= 0; k--) left[k] = Math.min(middles[k] - 8, (left[k + 1] ?? Infinity) - pitch);
  // Each step keeps them apart, and there is room for the ten that a meter has at most.
  return middles.map((_, k) =>
    Math.max(k * pitch, Math.min(room - 16 - (middles.length - 1 - k) * pitch, (right[k] + left[k]) / 2))
  );
}
function stack(el: HTMLElement, p: MeterItem) {
  const { parts = [] } = p;
  const { percent, max, over, shown, number, say } = reading(p);
  if (!find(el, 'track')) {
    const track = element('div', 'meter-track');
    track.append(element('div', 'meter-zones'), element('span', 'meter-over'), element('span', 'meter-cap'));
    const head = find(el, 'head');
    const total = element('span', 'meter-sum');
    total.append(element('b'), element('span'));
    total.setAttribute('aria-hidden', 'true');
    head.append(total);
    const body = element('div', 'meter-scale');
    body.dir = 'ltr';
    const tags = element('div', 'meter-tags');
    // Numbers that lead the eye. The name of the meter says all of it.
    tags.setAttribute('aria-hidden', 'true');
    body.append(tags, track, element('div', 'meter-names'), element('div', 'meter-key'));
    el.append(body);
  }
  const total = find(el, 'sum');
  const [figure, rest] = Array.from(total.children);
  // The sum is what one reads first. What it is measured against follows it.
  figure.textContent = p.display ?? number;
  rest.textContent = p.display === undefined ? shown.slice(number.length) : '';
  total.toggleAttribute('data-over', over);
  const track = find(el, 'track');
  // The whole of it is the name: the parts are what this meter is about.
  tell(track, { ...p, min: 0 }, describeMeter(p));
  const segments = several(find(el, 'zones'), parts.length, () => element('span', 'meter-part'));
  const names = several(find(el, 'names'), parts.length, () => {
    const name = element('span', 'meter-name');
    name.append(element('span'), element('b'));
    return name;
  });
  let from = 0;
  const places = parts.map(([name, amount, paint], i) => {
    const left = percent(from);
    const width = percent((from += amount)) - left;
    segments[i].style.left = left + '%';
    segments[i].style.width = width + '%';
    paintPart(segments[i], paint, i);
    names[i].style.left = left + '%';
    names[i].children[0].textContent = name;
    names[i].children[1].textContent = say(amount);
    return { left, width };
  });
  const cap = percent(p.max ?? max);
  find(el, 'over').style.left = find(el, 'cap').style.left = cap + '%';
  find(el, 'over').style.width = 100 - cap + '%';
  track.toggleAttribute('data-over', over);
  const key = find(el, 'key');
  fitTogether(find(el, 'names'), function* (room) {
    yield;
    const needed = names.map((name) => Math.max(...(Array.from(name.children) as HTMLElement[]).map((part) => widthOf(part, 12))) + 6);
    yield;
    const narrow: number[] = [];
    places.forEach(({ left, width }, i) => {
      const needs = needed[i];
      // The last part may use what is left of the scale.
      const has = ((i === parts.length - 1 ? 100 - left : width) / 100) * room;
      names[i].toggleAttribute('data-off', needs > has);
      if (needs > has) narrow.push(i);
    });
    find(el, 'names').toggleAttribute('data-none', narrow.length === parts.length);
    // A part too narrow for its name is named below, beside its color.
    const entries = several(key, narrow.length, () => {
      const entry = element('span', 'meter-entry');
      const tag = element('em', 'meter-tag');
      tag.setAttribute('aria-hidden', 'true');
      entry.append(tag, element('i'), element('span'), element('b'));
      return entry;
    });
    // Where another part has its color, the color does not say which part an
    // entry is about. Then each has a number, which stands over its part too.
    // A part of nothing is not on the bar, and a number would name what is there.
    const looks = parts.map(([, amount, paint], i) => (amount ? lookOf(paint, i) : ''));
    const there = narrow.filter((i) => looks[i]);
    const alike = there.some((i) => looks.indexOf(looks[i]) !== looks.lastIndexOf(looks[i]));
    const tags = several(find(el, 'tags'), alike ? there.length : 0, () => element('em', 'meter-tag'));
    const lefts = apart(there.map((i) => ((places[i].left + places[i].width / 2) / 100) * room), room);
    tags.forEach((tag, k) => {
      tag.textContent = String(k + 1);
      tag.style.left = lefts[k] + 'px';
    });
    narrow.forEach((i, k) => {
      const [tag, swatch, name, amount] = Array.from(entries[k].children) as HTMLElement[];
      tag.textContent = alike && looks[i] ? String(there.indexOf(i) + 1) : '';
      paintPart(swatch, parts[i][2], i);
      name.textContent = parts[i][0];
      amount.textContent = say(parts[i][1]);
    });
  });
  return '';
}

/**
 * Draw a meter into an element the caller made. It is called for every frame
 * with the same element: what is there stays and takes the new values, so the
 * pointer moves to its place. A meter has nothing to press.
 */
export function drawMeter(el: HTMLElement, p: MeterItem): void {
  el.classList.add('meter');
  if (el.getAttribute('data-kind') !== p.kind || !find(el, 'head')) {
    el.setAttribute('data-kind', p.kind);
    const head = element('div', 'meter-head');
    head.append(element('span'));
    el.replaceChildren(head);
  }
  const name = find(el, 'head').children[0];
  name.textContent = p.label;
  // The meter says its name itself.
  name.setAttribute('aria-hidden', 'true');
  const beyond = { bar, dial, stack }[p.kind](el, p);
  if (beyond) el.setAttribute('data-beyond', beyond);
  else el.removeAttribute('data-beyond');
}
