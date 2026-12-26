import type { Paint as Named } from '../api.js';
import { wordsOn } from './color.js';
import { fitTo, several, widthOf } from './label-room.js';

/** A theme color, one of the four that carry a meaning, or a color of its own. */
type Paint = Named | 'good' | 'warn' | 'bad' | 'info';

/** Spans and moments along one axis of numbers. */
export interface TimelineItem {
  readonly label: string;
  /** What the positions count, such as `ms`, or the zone of a clock. */
  readonly unit?: string;
  /** `clock`: positions are minutes since midnight. `duration`: seconds, or minutes or hours where the unit says so. */
  readonly format?: 'clock' | 'duration';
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

/** A position in the words of the axis: the name of a tick there, or the number as the axis writes it. */
function sayer(p: TimelineItem) {
  const names = new Map((p.ticks ?? []).flatMap(([at, text]) => (text ? [[at, text] as const] : [])));
  const number = (at: number) =>
    p.format === 'clock' ? clock(at) : p.format === 'duration' ? duration(at, per(p)) : written(at);
  const say = (at: number) => names.get(at) ?? number(at);
  /** With the unit, where a number alone would not say what it counts. */
  const whole = (at: number) =>
    names.get(at) ?? number(at) + (p.unit && p.format !== 'duration' ? ' ' + p.unit : '');
  return { say, whole };
}
/** What the axis is in: the unit, or how a duration is written. */
const titleOf = (p: TimelineItem) =>
  p.format === 'duration' ? (per(p) === 1 ? 'min:s' : 'h:min') : p.unit ?? '';

const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 14400, 21600, 43200, 86400];
/** The ticks of the axis: those of the answer, or four to seven round positions. */
export function timelineTicks(p: TimelineItem): [at: number, text: string][] {
  const { say } = sayer(p);
  if (p.ticks?.length) return p.ticks.map(([at]) => [at, say(at)]);
  const { min, max } = p;
  const span = max - min;
  // Times step by minutes and hours, not by tens.
  const each = p.format === 'clock' ? 60 : per(p);
  const power = 10 ** (Math.floor(Math.log10(span)) - 1);
  const sizes = p.format
    ? steps.filter((s) => p.format !== 'clock' || s >= 60).map((s) => s / each)
    : [1, 2, 2.5, 5, 10, 20, 25, 50, 100].map((n) => n * power);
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
/** The names of the spans a position lies in, and of the moments it is at. */
function crossed(p: TimelineItem, at: number) {
  const near = (p.step ?? (p.max - p.min) / 100) / 2;
  const names = p.spans.flatMap(([name, from, to]) =>
    (from === to ? Math.abs(at - from) <= near : at >= from && at <= to) ? [name] : []
  );
  return Array.from(new Set(names));
}
const phrase = (p: TimelineItem, [name, from, to, , detail]: TimelineItem['spans'][number]) => {
  const { say } = sayer(p);
  return (
    name + (from === to ? ` at ${say(from)}` : ` from ${say(from)} to ${say(to)}`) + (detail ? ` (${detail})` : '')
  );
};

/** All that a timeline shows, in plain words. */
export function describeTimeline(p: TimelineItem): string {
  const title = titleOf(p);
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
type Side = 'in' | 'after' | 'before' | 'none';
/**
 * Where the names of one row go. A span alone has its name on it where that
 * fits, else after it, else before it, else on a line above. Spans that share
 * a row have their name on each of them, or once above when it does not fit on
 * all or they say more: then each shows what it says, where there is room.
 */
export function arrange(row: readonly Placed[], room: number) {
  const inside = 12;
  const beside = (span: Placed) => (span.to === span.from ? 12 : 6);
  const order = row.map((_, i) => i).sort((a, b) => row[a].from - row[b].from);
  const sides: { side: Side; name: boolean; detail: boolean }[] = row.map(() => ({ side: 'none', name: false, detail: false }));
  const alone = row.length === 1;
  const onAll = row.every((span) => !span.detail && span.to > span.from && span.name + inside <= span.to - span.from);
  if (!alone && onAll) return { above: false, sides: sides.map(() => ({ side: 'in' as Side, name: true, detail: false })) };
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
    const fit = (needs: number) => (needs ? rooms.find(([, has]) => needs <= has)?.[0] : undefined);
    // All it says where that fits. Else its name alone, or above where the line holds both.
    const all = Math.max(alone ? span.name : 0, span.detail);
    const whole = fit(all);
    const lifted = alone && !whole && span.detail > 0 && span.name + span.detail + 14 <= room;
    const side = whole ?? (alone && !lifted ? fit(span.name) : undefined) ?? 'none';
    sides[i] = { side, name: alone && side !== 'none', detail: !!whole && span.detail > 0 };
    if (alone && side === 'none') above = true;
    taken = Math.max(taken, span.to + (side === 'after' ? gap + (whole ? all : span.name) : 0));
  });
  return { above, sides };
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

  const ticks = timelineTicks(p);
  const lines = several(find(el, 'grid'), ticks.length, () => element('span'));
  const names = several(find(el, 'axis'), ticks.length, () => element('span'));
  ticks.forEach(([at, text], i) => {
    lines[i].style.left = percent(at) + '%';
    names[i].style.setProperty('--at', String(percent(at)));
    names[i].textContent = text;
  });

  const rows = rowsOf(p);
  const drawn = several(find(el, 'list'), rows.length, () => {
    const row = element('div', 'timeline-row');
    row.append(words('timeline-title'), element('div', 'timeline-line'));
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

  fitTo(find(el, 'list'), (room) => {
    rows.forEach((members, r) => {
      const [above, line] = Array.from(drawn[r].children) as HTMLElement[];
      const labels = members.map((_, k) => line.children[k * 2 + 1] as HTMLElement);
      const placed = members.map((i, k) => {
        const [b, small] = Array.from(labels[k].children) as HTMLElement[];
        // Measured as it will be shown: on its own line, at its own size.
        labels[k].setAttribute('data-side', 'none');
        labels[k].removeAttribute('data-part');
        return {
          from: (percent(spans[i][1]) / 100) * room,
          to: (percent(spans[i][2]) / 100) * room,
          name: widthOf(b, 13) + 1,
          detail: spans[i][4] ? widthOf(small, 11) + 1 : 0,
        };
      });
      const { above: titled, sides } = arrange(placed, room);
      above.toggleAttribute('data-off', !titled);
      // A span alone that has no room beside it says all of it above.
      above.children[1].textContent = (members.length === 1 && spans[members[0]][4]) || '';
      above.style.setProperty('--at', String(percent(spans[members[0]][1])));
      // Its whole width, to see whether both fit. A name too long alone is cut short.
      above.style.maxWidth = 'none';
      if (titled && widthOf(above, 12) + 8 > room) above.children[1].textContent = '';
      above.style.setProperty('--w', String(titled ? Math.min(room, widthOf(above, 12) + 8) : 0));
      above.style.maxWidth = '';
      sides.forEach(({ side, name, detail }, k) => {
        const [, from, to, paint] = spans[members[k]];
        const label = labels[k];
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
    // Names of ticks that would cover each other: every second one, or fewer.
    const widths = names.map((name) => {
      name.style.removeProperty('--w');
      return Math.min(room, widthOf(name, 12));
    });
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
    while (every < ticks.length && !clear(every)) every++;
    names.forEach((name, i) => {
      name.style.setProperty('--w', String(widths[i]));
      name.toggleAttribute('data-off', i % every > 0);
    });
    here.style.removeProperty('--w');
    here.style.setProperty('--w', String(Math.min(room, widthOf(here, 12) + 8)));
  });
}
