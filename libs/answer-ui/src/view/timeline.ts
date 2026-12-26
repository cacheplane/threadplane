import type { Paint as Named } from '../api.js';
import { wordsOn } from './color.js';
import { fitTogether, lanesFor, several, widthOf } from './label-room.js';
import { moneyIn } from './money.js';
import { dateLabel, dateText, dateTicks, dateTitle, type DateAxis } from './timeline-dates.js';

/** A theme color, one of the four that carry a meaning, or a color of its own. */
type Paint = Named | 'good' | 'warn' | 'bad' | 'info';

/** Spans and moments along one axis of numbers, of times or of dates. */
export interface TimelineItem {
  readonly label: string;
  /** What the positions count, such as `ms`, or the zone of a clock. */
  readonly unit?: string;
  /**
   * `clock`: positions are minutes since midnight. `duration`: seconds, or
   * minutes or hours where the unit says so. `date`: days from 1970-01-01,
   * and a time of day is a part of one.
   */
  readonly format?: 'clock' | 'duration' | 'date';
  /** The ends of the axis. Every span, tick and the mark lie between them. */
  readonly min: number;
  readonly max: number;
  /** A span from one position to another. One that ends where it starts is a moment. */
  readonly spans: readonly (readonly [name: string, from: number, to: number, paint: Paint, detail?: string])[];
  /** Positions the answer named. Without them the host chooses round ones. */
  readonly ticks?: readonly (readonly [at: number, text?: string])[];
  /** A position to point out, across all rows. */
  readonly mark?: number;
  /** The person can move the mark, in steps of `step`. */
  readonly scrub?: true;
  readonly step?: number;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}
const find = <E extends Element = HTMLElement>(el: Element, name: string) =>
  el.querySelector('.timeline-' + name) as E;
/** A name and what is said about it, one under the other. */
function words(className: string) {
  const el = element('span', className);
  el.append(element('b'), element('small'));
  return el;
}

const fine = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 });
const large = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const written = (value: number) => (Math.abs(value) >= 1000 ? large : fine).format(value);
const two = (n: number) => String(n).padStart(2, '0');

/** Minutes since midnight as a time of day. A later or an earlier day says so. */
function clock(minutes: number) {
  const whole = Math.round(minutes);
  const day = Math.floor(whole / 1440);
  const at = whole - day * 1440;
  return `${two(Math.floor(at / 60))}:${two(at % 60)}${day ? ` ${day > 0 ? '+' : '−'}${Math.abs(day)}` : ''}`;
}
/** How many seconds one position is: the unit says, and seconds where it does not. */
const per = ({ unit = '' }: TimelineItem) =>
  /^(h|hr|hrs|hours?)$/i.test(unit) ? 3600 : /^(m|min|mins|minutes?)$/i.test(unit) ? 60 : 1;
/** Time that has passed: 1:30 is a minute and a half of seconds, or an hour and a half of minutes. */
function duration(value: number, each: number) {
  const all = Math.abs(Math.round(value * each));
  const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
  const sign = value < 0 && all ? '−' : '';
  if (each === 1) return sign + (h ? `${h}:${two(m)}` : m) + ':' + two(s);
  return `${sign}${h}:${two(m)}${s ? ':' + two(s) : ''}`;
}

/** Every place the answer named: the ends of its spans and its ticks. */
const placesOf = (p: TimelineItem) => [...p.spans.flatMap(([, from, to]) => [from, to]), ...(p.ticks ?? []).map(([at]) => at)];
/** A date axis, and whether any place on it has a time of day. */
const datesOf = (p: TimelineItem): DateAxis => ({
  min: p.min,
  max: p.max,
  timed: [p.min, p.max, p.mark ?? 0, p.step ?? 1, ...placesOf(p)].some((at) => !Number.isInteger(at)),
});
/** Years are written as years: 1969, and never 1,969. Without a unit that says so, they are whole numbers. */
const yearly = (p: TimelineItem) => {
  const said = /^(years?|yrs?|ad|ce)$/i.test(p.unit ?? '');
  return !p.format && (said || !p.unit) && placesOf(p).every((at) => (said || Number.isInteger(at)) && at >= 1000 && at < 3000);
};
/** A time of day written with a.m. or p.m., in minutes since midnight, or nothing for other words. */
function twelve(text: string) {
  const [, hours, minutes = '0', half] = /^(\d{1,2})(?::([0-5]\d))?\s*([ap])\.?\s?m\.?$/i.exec(text.trim()) ?? [];
  if (!half || !(Number(hours) >= 1 && Number(hours) <= 12)) return undefined;
  return (Number(hours) % 12) * 60 + Number(minutes) + (half.toLowerCase() === 'p' ? 720 : 0);
}

/**
 * A position in the words of the axis. Where the positions are plain numbers,
 * the name of a tick stands for its number. A clock, a duration and a date
 * say themselves, in one notation all over the picture: a tick the answer
 * named `5:30 p.m.` on a clock is 17:30, as every other time there is.
 */
function sayer(p: TimelineItem) {
  const dates = p.format === 'date' ? datesOf(p) : undefined;
  const years = yearly(p);
  const names = new Map(
    (p.ticks ?? []).flatMap(([at, text]) =>
      text && !(p.format === 'clock' && twelve(text) === ((Math.round(at) % 1440) + 1440) % 1440) ? [[at, text] as const] : []
    )
  );
  const number = (at: number) =>
    dates
      ? dateText(at, dates.timed)
      : p.format === 'clock'
      ? clock(at)
      : p.format === 'duration'
      ? duration(at, per(p))
      : years
      ? String(Math.round(at * 10) / 10)
      : written(at);
  /** In a sentence about a span. A date is said as a date there. */
  const say = (at: number) => (dates ? number(at) : names.get(at) ?? number(at));
  const short = (at: number) => (dates ? dateLabel(at, dates) : number(at));
  /**
   * Under a tick: its name, or its place as short as the axis lets it be. A
   * time or a date with a name in words keeps its place under the name, so
   * the axis still says when.
   */
  const tick = (at: number): [text: string, place?: string] => {
    const name = names.get(at);
    return !name ? [short(at)] : p.format && !/\d/.test(name) ? [name, short(at)] : [name];
  };
  /** Where the mark is: with the unit, where a number alone would not say what it counts, and with the name of a tick there. */
  const whole = (at: number) => {
    const name = names.get(at);
    const money = p.format ? undefined : moneyIn(p.unit, written);
    if (money && !name) return money.write(at, p.scrub) + money.after;
    // 1969 is a year, and not 1969 years.
    if (!p.format) return name ?? number(at) + (p.unit && !(years && /^y/i.test(p.unit)) ? ' ' + p.unit : '');
    const place = number(at) + (p.unit && p.format === 'clock' ? ' ' + p.unit : '');
    return name && name !== number(at) ? `${place} · ${name}` : place;
  };
  return { say, tick, whole };
}
/** What the axis is in: the unit, how a duration is written, or the years of its dates. */
const titleOf = (p: TimelineItem) =>
  p.format === 'duration'
    ? per(p) === 1
      ? 'min:s'
      : 'h:min'
    : p.format === 'date'
    ? [p.unit, dateTitle(datesOf(p))].filter(Boolean).join(' · ')
    : p.unit ?? '';

/**
 * Whether the drawing has a number of the axis, so that the unit explains
 * something: where a tick shows one, where the line under the mark does, or
 * will as the reader moves it, and in the key of `keyed` spans. A date keeps
 * its year, and a time of day its zone, also one that is counted in numbers.
 */
function counts(p: TimelineItem, keyed: readonly number[]) {
  const unit = p.unit ?? '';
  // "min UTC" and "ET" name a zone. "min after 1800 UTC" counts from a time.
  const zone =
    !/\b(?:after|before|since|from|until|to|past|elapsed)\b/i.test(unit) &&
    (/\b(?:utc|gmt|zulu|local|time)\b|^z$/i.test(unit) || /\b(?:[ECMP]T|[A-Z]{2,4}T)$/.test(unit));
  if (!p.ticks?.length || p.format === 'clock' || p.format === 'date' || zone) return true;
  const { say, tick } = sayer(p);
  const number = sayer({ ...p, ticks: undefined }).say;
  // A name that is the number of its place is no name.
  const numeric = (at: number) => {
    const [text, place] = tick(at);
    return !!place || text === number(at) || Number(text.replace('−', '-')) === at;
  };
  return (
    p.ticks.some(([at]) => numeric(at)) ||
    (p.mark !== undefined && (!!p.scrub || p.format === 'duration' || say(p.mark) === number(p.mark))) ||
    keyed.some((i) => p.spans[i].slice(1, 3).some((at) => typeof at === 'number' && say(at) === number(at)))
  );
}

const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 14400, 21600, 43200, 86400];
/**
 * The ticks of the axis: those of the answer, or four to seven round
 * positions, and on dates no more than `most`. One the answer named in words
 * on a clock or on dates has its place as well.
 */
export function timelineTicks(p: TimelineItem, most = 7): [at: number, text: string, place?: string][] {
  const { tick } = sayer(p);
  if (p.ticks?.length) return p.ticks.map(([at]) => [at, ...tick(at)]);
  if (p.format === 'date') return dateTicks(datesOf(p), most);
  const say = (at: number) => tick(at)[0];
  const { min, max } = p;
  const span = max - min;
  // Times step by minutes and hours, not by tens.
  const each = p.format === 'clock' ? 60 : per(p);
  const power = 10 ** (Math.floor(Math.log10(span)) - 1);
  const sizes = p.format
    ? steps.filter((s) => p.format !== 'clock' || s >= 60).map((s) => s / each)
    : [1, 2, 2.5, 5, 10, 20, 25, 50, 100].map((n) => n * power).filter((size) => !yearly(p) || Number.isInteger(size));
  const first = (step: number) => Math.ceil(min / step - 1e-9);
  const count = (step: number) => Math.floor(max / step + 1e-9) - first(step) + 1;
  // The finest that leaves seven or fewer. Days go on by the day.
  const step = sizes.find((s) => count(s) <= 7) ?? Math.ceil(span / 6 / 1440) * 1440;
  if (!(step > 0 && step < Infinity)) return [[min, say(min)], [max, say(max)]];
  return Array.from({ length: Math.max(0, count(step)) }, (_, n) => {
    const at = Number(((first(step) + n) * step).toPrecision(12)) || 0;
    return [at, say(at)];
  });
}

/** Spans of one name share a row. Rows are in the order their names first appear. */
function rowsOf({ spans }: TimelineItem) {
  const rows: number[][] = [];
  const places = new Map<string, number>();
  spans.forEach(([name], i) => {
    const at = places.get(name) ?? rows.length;
    places.set(name, at);
    (rows[at] ??= []).push(i);
  });
  return rows;
}
/**
 * The names of the spans a position lies in, and of the moments it is at.
 * Where one span ends and another begins, the one that ends is over. Where
 * none begins, its end is still a part of it.
 */
function crossed(p: TimelineItem, at: number) {
  const near = (p.step ?? (p.max - p.min) / 100) / 2;
  // Two sums of the same steps may differ by a hair.
  const hair = (p.max - p.min) * 1e-9;
  const begins = p.spans.some(([, from, to]) => from < to && Math.abs(at - from) <= hair);
  const names = p.spans.flatMap(([name, from, to]) =>
    (from === to ? Math.abs(at - from) <= near : at >= from - hair && (begins ? at < to - hair : at <= to + hair)) ? [name] : []
  );
  return Array.from(new Set(names));
}
const phrase = (p: TimelineItem, [name, from, to, , detail]: TimelineItem['spans'][number]) => {
  const { say } = sayer(p);
  return (
    name + (from === to ? ` at ${say(from)}` : ` from ${say(from)} to ${say(to)}`) + (detail ? ` (${detail})` : '')
  );
};
/** Where a span lies, as short as a key needs it: `2–5`, or `Mar 3, 2025 – Mar 9, 2025`. */
const stretch = (p: TimelineItem, [, from, to]: TimelineItem['spans'][number]) => {
  const { say } = sayer(p);
  const [a, b] = [say(from), say(to)];
  return from === to ? a : a + (/\s/.test(a + b) ? ' – ' : '–') + b;
};

/** All that a timeline shows, in plain words. */
export function describeTimeline(p: TimelineItem): string {
  // Dates say their own year, so only a unit the answer gave is left to say.
  const title = p.format === 'date' ? p.unit ?? '' : titleOf(p);
  const marked =
    p.mark === undefined
      ? ''
      : ` Marked at ${sayer(p).whole(p.mark)}${crossed(p, p.mark).length ? ': ' + crossed(p, p.mark).join(', ') : ''}.`;
  return `${p.label}${title ? ` (${title})` : ''}: ${p.spans.map((span) => phrase(p, span)).join('; ')}.${marked}`;
}

const named = ['ink', 'muted', 'signal', 'tint', 'paper', 'good', 'warn', 'bad', 'info'];
/** What a row of spans needs to know about one of them to place its name. */
export interface Placed {
  /** Where it starts and ends, in pixels. A moment ends where it starts. */
  readonly from: number;
  readonly to: number;
  /** How wide its name and its detail are. No detail is 0. */
  readonly name: number;
  readonly detail: number;
}
/** What else is on the axis, in pixels: words over it would be read as being about it. */
export interface Around {
  readonly mark?: number;
  /** Where the spans of the other rows begin. */
  readonly begins?: readonly number[];
}
type Side = 'in' | 'after' | 'before' | 'none';
/**
 * Where the names of one row go. A span alone has its name on it where that
 * fits, else after it, else before it, else on a line above. After it is the
 * time of what comes next, so where words there would reach past the mark, or
 * run along the next span, they go before it if there is room. One that says
 * more has both in one of those places, or both above. Spans that share a row
 * have their name on each of them, or once above when it does not fit on all
 * or they say more: then each shows what it says where it is, and where one
 * of them has no room for that, all of them say it in a key under the row.
 * Nothing the answer wrote is left out.
 */
export function arrange(row: readonly Placed[], room: number, { mark, begins = [] }: Around = {}) {
  const inside = 12;
  const beside = (span: Placed) => (span.to === span.from ? 12 : 6);
  const order = row.map((_, i) => i).sort((a, b) => row[a].from - row[b].from);
  const sides: { side: Side; name: boolean; detail: boolean }[] = row.map(() => ({ side: 'none', name: false, detail: false }));
  const alone = row.length === 1;
  const onAll = row.every((span) => !span.detail && span.to > span.from && span.name + inside <= span.to - span.from);
  if (!alone && onAll)
    return { above: false, keyed: false, sides: sides.map(() => ({ side: 'in' as Side, name: true, detail: false })) };
  let above = !alone;
  // The right end of what is placed so far.
  let taken = 0;
  order.forEach((i, k) => {
    const span = row[i];
    const next = row[order[k + 1]]?.from ?? room;
    const gap = beside(span);
    const rooms: [Side, number][] = [
      ['in', span.to - span.from - inside],
      ['after', next - span.to - gap],
      ['before', span.from - gap - taken],
    ];
    const fit = (needs: number) => {
      const side = needs ? rooms.find(([, has]) => needs <= has)?.[0] : undefined;
      if (side !== 'after' || needs > rooms[2][1]) return side;
      // Half a pixel, so that what begins where this ends is after it.
      const far = span.to + gap + needs;
      const past = (at: number) => at > span.from && at >= span.to - 0.5 && at < far;
      const cut = mark !== undefined && mark <= span.from && mark > span.from - gap - needs;
      // A moment has no time that words after it could be taken for.
      const taken = span.to > span.from && begins.some(past);
      return (mark !== undefined && past(mark)) || (taken && !cut) ? 'before' : side;
    };
    // All it says where that fits. Else its name alone, or both above where it says more.
    const all = Math.max(alone ? span.name : 0, span.detail);
    const whole = fit(all);
    const lifted = alone && !whole && span.detail > 0;
    const side = whole ?? (alone && !lifted ? fit(span.name) : undefined) ?? 'none';
    sides[i] = { side, name: alone && side !== 'none', detail: !!whole && span.detail > 0 };
    if (alone && side === 'none') above = true;
    taken = Math.max(taken, span.to + (side === 'after' ? gap + (whole ? all : span.name) : 0));
  });
  const keyed = !alone && row.some((span, i) => span.detail > 0 && !sides[i].detail);
  if (keyed) for (const place of sides) Object.assign(place, { side: 'none', detail: false });
  return { above, keyed, sides };
}

function paintOn(el: HTMLElement, paint: Paint) {
  const own = !named.includes(paint);
  el.setAttribute('data-paint', own ? 'own' : paint);
  el.style.backgroundColor = own ? paint : '';
}

/**
 * Draw a timeline into an element the caller made. It is called for every
 * frame with the same element: rows, spans and the slider stay and take the new
 * values. `act.onMark` gets the position the person moved the mark to.
 */
export function drawTimeline(
  el: HTMLElement,
  p: TimelineItem,
  act: { onMark?(at: number): void } = {},
  options: { disabled?: boolean } = {}
): void {
  el.classList.add('timeline');
  if (!find(el, 'plot')) {
    const head = element('div', 'timeline-head');
    head.append(element('span'), element('span', 'timeline-unit'));
    const rows = element('div', 'timeline-rows');
    const rule = element('span', 'timeline-rule');
    rule.append(element('span', 'timeline-knob'));
    rows.append(element('div', 'timeline-grid'), element('div', 'timeline-list'), rule);
    const axis = element('div', 'timeline-axis');
    const here = element('div', 'timeline-here');
    here.append(element('b'), element('span'));
    // The picture is for the eye. The list below it says the same in words.
    for (const part of [rows, axis]) part.setAttribute('aria-hidden', 'true');
    const plot = element('div', 'timeline-plot');
    // Positions grow from left to right on every page, as numbers do.
    plot.dir = 'ltr';
    plot.append(rows, axis, here);
    el.replaceChildren(head, plot, element('ul', 'timeline-said'));
  }
  const { min, max, spans, mark } = p;
  const percent = (at: number) => ((Math.min(max, Math.max(min, at)) - min) / (max - min || 1)) * 100;
  const { whole } = sayer(p);
  const [title, unit] = Array.from(find(el, 'head').children);
  title.textContent = p.label;
  unit.textContent = titleOf(p);

  const said = several(find(el, 'said'), spans.length, () => element('li'));
  spans.forEach((span, i) => (said[i].textContent = phrase(p, span)));

  const rows = rowsOf(p);
  const drawn = several(find(el, 'list'), rows.length, () => {
    const row = element('div', 'timeline-row');
    row.append(words('timeline-title'), element('div', 'timeline-line'), element('div', 'timeline-key'));
    return row;
  });
  rows.forEach((members, r) => {
    const [above, line] = Array.from(drawn[r].children) as HTMLElement[];
    several(line, members.length * 2, () => element('span'));
    above.children[0].textContent = spans[members[0]][0];
    members.forEach((i, k) => {
      const [name, from, to, paint, detail = ''] = spans[i];
      const bar = line.children[k * 2] as HTMLElement;
      const label = line.children[k * 2 + 1] as HTMLElement;
      const moment = from === to;
      bar.className = moment ? 'timeline-point' : 'timeline-bar';
      bar.style.marginLeft = moment ? `calc(${percent(from)}% - 5.5px)` : percent(from) + '%';
      bar.style.width = moment ? '' : percent(to) - percent(from) + '%';
      paintOn(bar, paint);
      if (!label.firstChild) label.append(element('b'), element('small'));
      label.className = 'timeline-name';
      label.children[0].textContent = name;
      label.children[1].textContent = detail;
    });
  });

  const slide = p.scrub && act.onMark && mark !== undefined ? act.onMark : undefined;
  const plot = find(el, 'plot');
  const rule = find(el, 'rule');
  const here = find(el, 'here');
  rule.hidden = here.hidden = mark === undefined;
  if (mark !== undefined) {
    rule.style.left = percent(mark) + '%';
    here.style.setProperty('--at', String(percent(mark)));
    here.children[0].textContent = whole(mark);
    here.children[1].textContent = crossed(p, mark).join(', ');
  }
  let input = find<HTMLInputElement>(el, 'input');
  if (!slide) input?.remove();
  plot.toggleAttribute('data-slide', !!slide && !options.disabled);
  // The slider says where the mark is. Without one the line under the axis does.
  if (slide) here.setAttribute('aria-hidden', 'true');
  else here.removeAttribute('aria-hidden');
  plot.onpointerdown = plot.onpointermove = null;
  if (slide && mark !== undefined) {
    if (!input) {
      // A real range input answers keys and assistive technology. It is out of
      // sight: the line is what one sees and drags.
      input = element('input', 'timeline-input');
      input.type = 'range';
      plot.append(input);
    }
    const range = input;
    const step = p.step ?? (max - min) / 100;
    range.min = String(min);
    range.max = String(max);
    range.step = String(step);
    range.value = String(mark);
    range.disabled = !!options.disabled;
    range.setAttribute('aria-label', p.label);
    range.setAttribute('aria-valuetext', [whole(mark), ...crossed(p, mark)].join(', '));
    range.oninput = () => slide(range.valueAsNumber);
    let sent = mark;
    const follow = (e: PointerEvent) => {
      const { left, width } = find(el, 'list').getBoundingClientRect();
      const reach = width ? Math.min(1, Math.max(0, (e.clientX - left) / width)) : 0;
      const at = Number(Math.min(max, min + Math.round((reach * (max - min)) / step) * step).toFixed(6));
      if (at !== sent) slide((sent = at));
    };
    plot.onpointerdown = (e) => {
      if (options.disabled || !e.isPrimary || e.button) return;
      plot.setPointerCapture(e.pointerId);
      range.focus({ preventScroll: true });
      // Keep the focus on the input, and select no text.
      e.preventDefault();
      follow(e);
    };
    plot.onpointermove = (e) => {
      if (plot.hasPointerCapture(e.pointerId)) follow(e);
    };
  }

  fitTogether(find(el, 'list'), function* (room) {
    // Round dates are as many as have room for their names, so none is left out and each year is said.
    const ticks = timelineTicks(p, Math.max(2, Math.min(7, Math.floor((room + 8) / 64))));
    const lines = several(find(el, 'grid'), ticks.length, () => element('span'));
    const names = several(find(el, 'axis'), ticks.length, () => element('span'));
    ticks.forEach(([at, text, place], i) => {
      lines[i].style.left = percent(at) + '%';
      names[i].style.setProperty('--at', String(percent(at)));
      names[i].textContent = text;
      if (place) names[i].append(element('small', '', place));
      names[i].style.removeProperty('--w');
    });
    here.style.removeProperty('--w');
    const labelsOf = rows.map((members, r) => members.map((_, k) => drawn[r].children[1].children[k * 2 + 1] as HTMLElement));
    // Measured as it will be shown: on its own line, at its own size.
    for (const label of labelsOf.flat()) {
      label.setAttribute('data-side', 'none');
      label.removeAttribute('data-part');
    }
    yield;
    const widths = names.map((name) => Math.min(room, widthOf(name, 12)));
    const wide = widthOf(here, 12);
    const measured = rows.map((members, r) =>
      members.map((i, k) => {
        const [b, small] = Array.from(labelsOf[r][k].children) as HTMLElement[];
        return {
          from: (percent(spans[i][1]) / 100) * room,
          to: (percent(spans[i][2]) / 100) * room,
          name: widthOf(b, 13) + 1,
          detail: spans[i][4] ? widthOf(small, 11) + 1 : 0,
        };
      })
    );
    yield;
    const arranged = rows.map((members, r) => {
      const above = drawn[r].children[0] as HTMLElement;
      const all = arrange(measured[r], room, {
        mark: mark === undefined ? undefined : (percent(mark) / 100) * room,
        begins: spans.flatMap(([, from, to], i) => (from < to && !members.includes(i) ? [(percent(from) / 100) * room] : [])),
      });
      above.toggleAttribute('data-off', !all.above);
      // A span alone that has no room beside it says all of it above.
      above.children[1].textContent = (members.length === 1 && spans[members[0]][4]) || '';
      above.style.setProperty('--at', String(percent(spans[members[0]][1])));
      above.removeAttribute('data-stack');
      above.style.maxWidth = 'none';
      return all;
    });
    yield;
    const titles = rows.map((_, r) =>
      (Array.from(drawn[r].children[0].children) as HTMLElement[]).map((part, k) => (part.textContent ? widthOf(part, 12 - k) + 1 : 0))
    );
    yield;
    const counted: number[] = [];
    rows.forEach((members, r) => {
      const [above, , key] = Array.from(drawn[r].children) as HTMLElement[];
      const { above: titled, keyed, sides } = arranged[r];
      const [first, more] = titles[r];
      above.style.maxWidth = '';
      // On one line where the row holds both. Else what is said about it goes
      // under the name, and each takes the lines it needs.
      const stacked = more > 0 && first + more + 14 > room;
      above.toggleAttribute('data-stack', stacked);
      above.style.setProperty('--w', String(titled ? Math.min(room, (stacked ? Math.max(first, more) : first + (more && more + 6)) + 8) : 0));
      // What spans of one name say, where one of them has no room for it.
      const told = keyed ? members.filter((i) => spans[i][4]) : [];
      counted.push(...told);
      several(key, told.length, () => {
        const entry = element('span');
        entry.append(element('i'), element('b'), element('span'));
        return entry;
      }).forEach((entry, k) => {
        const [swatch, where, what] = Array.from(entry.children) as HTMLElement[];
        paintOn(swatch, spans[told[k]][3]);
        where.textContent = stretch(p, spans[told[k]]);
        what.textContent = spans[told[k]][4] ?? '';
      });
      sides.forEach(({ side, name, detail }, k) => {
        const [, from, to, paint] = spans[members[k]];
        const label = labelsOf[r][k];
        const gap = from === to ? 12 : 6;
        label.setAttribute('data-side', side);
        label.setAttribute('data-part', name && detail ? 'both' : name ? 'name' : 'detail');
        label.style.marginLeft = side === 'in' ? percent(from) + '%' : side === 'after' ? `calc(${percent(to)}% + ${gap}px)` : '';
        label.style.marginRight = side === 'before' ? `calc(${100 - percent(from)}% + ${gap}px)` : '';
        label.style.width = side === 'in' ? percent(to) - percent(from) + '%' : '';
        // Words on a color are in the color that reads best there.
        const own = side === 'in' && !named.includes(paint);
        if (side === 'in' && !own) label.setAttribute('data-on', paint);
        else label.removeAttribute('data-on');
        label.style.color = own ? wordsOn(paint) : '';
      });
    });
    // It stays in the words, which give every place as a number.
    unit.toggleAttribute('data-off', !counts(p, counted));
    const lefts = ticks.map(([at], i) => Math.max(0, Math.min(room - widths[i], (percent(at) / 100) * room - widths[i] / 2)));
    let every = 1;
    const clear = (k: number) => {
      let end = -Infinity;
      return ticks.every((_, i) => {
        if (i % k) return true;
        const free = lefts[i] >= end + 8;
        end = lefts[i] + widths[i];
        return free;
      });
    };
    // Round positions the host chose that would cover each other: every second
    // one, or fewer. A tick the answer named always says its name: one in the
    // way of another goes on a line below, at the end of its own tick.
    if (!p.ticks?.length) while (every < ticks.length && !clear(every)) every++;
    const lanes = p.ticks?.length
      ? lanesFor(ticks.map(([at], i) => ({ at: (percent(at) / 100) * room, width: widths[i] })), room, ticks.length, 8)
      : ticks.map((_, i) => (i % every ? -1 : 0));
    // A line of names is as tall as its tallest: one with its place under it is two lines.
    const tops = [0];
    lanes.forEach((lane, i) => {
      if (lane >= 0) tops[lane + 1] = Math.max(tops[lane + 1] ?? 0, ticks[i][2] ? 32 : 18);
    });
    for (let lane = 1; lane < tops.length; lane++) tops[lane] += tops[lane - 1];
    names.forEach((name, i) => {
      const top = tops[Math.max(0, lanes[i])];
      name.style.setProperty('--w', String(widths[i]));
      name.style.setProperty('--top', String(top));
      name.toggleAttribute('data-off', lanes[i] < 0);
      lines[i].style.setProperty('--drop', String(top && top + 4));
    });
    find(el, 'axis').style.setProperty('--tall', String(tops[tops.length - 1]));
    here.style.setProperty('--w', String(Math.min(room, wide + 8)));
  });
}
