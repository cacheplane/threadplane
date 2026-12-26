import { motionIn } from './motion.js';
import { moneyIn } from './money.js';
import { cell, sheet } from './sheet.js';
import { vast } from './vast.js';

/** A chart of either kind of node: one or more series over shared categories. */
export interface ChartData {
  readonly kind: 'bar' | 'line';
  readonly title: string;
  readonly unit: string;
  readonly labels: readonly string[];
  readonly series: readonly (readonly [string, readonly number[]])[];
  /** The position of the category to point out. */
  readonly mark?: number;
  /** What the values of the first series add up to while the person moves one. */
  readonly total?: number;
  /** The person can change the values of the first series. */
  readonly edit?: ChartEdit;
  /** The person can move the mark. */
  readonly slide?: ChartSlide;
}
export interface ChartSlide {
  readonly disabled: boolean;
  move(mark: number): void;
}
export interface ChartEdit {
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly disabled: boolean;
  change(at: number, value: number): void;
}
/** A bar or a point to take hold of. */
export interface ChartHandle {
  readonly at: number;
  readonly value: number;
  readonly upright: boolean;
  readonly edit: ChartEdit;
  /** What a pixel is worth, and where on the screen the value is. */
  measure(): { perPixel: number; end: number };
}
export const chartHandles = new WeakMap<Element, ChartHandle>();

// Only the host creates markup and geometry. Point labels and units are text.
function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = '',
  className = ''
) {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = className;
  return el;
}

/** A name reads in its own direction, wherever the chart puts it. */
function nameTag(text: string, className = '') {
  const el = element('span', text, className);
  el.dir = 'auto';
  return el;
}
/**
 * Bars and lines go from left to right on every page, and with them the
 * names below, the grips and the arrow keys of the range inputs inside.
 */
function plotted(className: string) {
  const el = element('div', '', className);
  el.dir = 'ltr';
  return el;
}

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>
) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attrs))
    el.setAttribute(name, value);
  return el;
}

const fine = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 });
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
/** Four digits say enough about a small number, and every digit of a large one. */
const written = (value: number) =>
  vast(value) ?? (Math.abs(value) >= 1000 ? whole : fine).format(value);
/** One count of decimals for every value, or none that would suit them all. */
const alike = [0, 1, 2].map(
  (digits) => new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
);
const rounded = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;
/** Whether so many decimals still say a value. Rounded further, a small one would be another. */
const says = (value: number, digits: number) =>
  Math.abs(rounded(value, digits) - value) <= 0.02 * Math.abs(value);
/**
 * How a chart writes its values: all of them with as many decimals as any of
 * them needs, and at most two. Amounts that were worked out have as many as
 * leave the largest four figures. Where a small value would not survive that,
 * each has the figures it needs.
 */
export function valueWriter(series: ChartData['series']): (value: number) => string {
  const values = series.flatMap(([, list]) => list);
  const exact = (digits: number) =>
    values.every((value) => Math.abs(rounded(value, digits) - value) <= 1e-9 * Math.max(1, Math.abs(value)));
  const largest = Math.max(1, ...values.map(Math.abs));
  const digits = [0, 1, 2].find(exact) ?? Math.max(0, Math.min(2, 3 - Math.floor(Math.log10(largest))));
  return values.every((value) => says(value, digits) && !vast(value)) ? (value) => vast(value) ?? alike[digits].format(value || 0) : written;
}
const tick = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumSignificantDigits: 3,
});

export function scale(series: ChartData['series'], edit?: ChartEdit) {
  const values = series.flatMap(([, list]) => list);
  // Limits that stand still, so the scale does not move under the hand.
  if (edit) values.push(edit.min, edit.max);
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const span = high - low || 1;
  const percent = (value: number) => ((value - low) / span) * 100;
  return { low, high: low + span, percent };
}
/**
 * The places between the ends of a line chart that get their names too: every
 * one, or every second, or as few as fit a phone beside the two ends. A reader
 * then knows where 40 is without counting points.
 */
export function namedBetween(labels: readonly string[]) {
  const last = labels.length - 1;
  for (const stride of [1, 2, 3, 4, 5, 6, 10, 12, 20, 25, 50]) {
    const at: number[] = [];
    for (let i = stride; i <= last - stride; i += stride) at.push(i);
    if (!at.length) break;
    const letters = [0, ...at, last].reduce((sum, i) => sum + labels[i].length + 2, 0);
    if (at.length <= 5 && letters <= 34) return at;
  }
  return [];
}
/** Round values for an axis that covers low to high, highest first. */
export function axisTicks(low: number, high: number) {
  const rough = (high - low) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5].find((n) => n * power >= rough) ?? 10) * power;
  // Values so close to zero, or so far apart, that no number is the step.
  if (!(step > 0 && step < Infinity)) return low < 0 ? [1, 0, -1] : [1, 0];
  const first = Math.floor(low / step + 1e-9);
  const last = Math.ceil(high / step - 1e-9);
  return Array.from({ length: last - first + 1 }, (_, i) => (last - i) * step || 0);
}
/**
 * A value of a chart, alone and with the unit. Money has the sign of its
 * currency before every number, and the decimals of money. Where the person
 * moves the values each keeps its cents.
 */
function writerOf({ series, unit, edit }: ChartData, write = valueWriter(series)) {
  const money = moneyIn(unit, write);
  const say = (value: number) => (money ? money.write(value, !!edit) : write(value));
  const amount = (value: number) => say(value) + (money ? money.after : unit && ' ' + unit);
  return { say, amount, signed: !!money && !money.after };
}

const totalText = (chart: ChartData) =>
  'Total ' + writerOf(chart, written).amount(chart.total ?? 0);

/** Names the series by color. One series needs no key: the title names it. */
function legend({ series }: ChartData) {
  const list = element('div', '', 'legend');
  series.forEach(([name], s) => {
    const entry = element('span', name);
    entry.setAttribute('data-series', String(s));
    list.append(entry);
  });
  return list;
}

/**
 * Let a person move one value. A real range input answers keys and assistive
 * technology. It is out of sight: the bar or the point is what one sees and
 * drags, and only the pointer code knows how to move that. `amount` writes the
 * values of the chart, and has looked at all of them for that, once.
 */
function handle(
  holder: HTMLElement,
  chart: ChartData,
  amount: (value: number) => string,
  edit: ChartEdit,
  handled: Omit<ChartHandle, 'edit' | 'value'>
) {
  const { at } = handled;
  const value = chart.series[0][1][at];
  holder.setAttribute('data-at', String(at));
  let input = holder.querySelector('input');
  if (!input) {
    input = element('input');
    input.type = 'range';
    const grip = element('span', '', handled.upright ? 'dot' : 'grip');
    holder.append(grip, input);
  }
  const range = input;
  range.min = String(edit.min);
  range.max = String(edit.max);
  range.step = String(edit.step);
  range.value = String(value);
  range.disabled = edit.disabled;
  range.setAttribute('aria-label', chart.labels[at] + ', ' + chart.title);
  range.setAttribute('aria-valuetext', amount(value));
  // The others change with it. Say what stays.
  if (chart.total === undefined) range.removeAttribute('aria-description');
  else range.setAttribute('aria-description', totalText(chart));
  range.oninput = () => edit.change(at, range.valueAsNumber);
  chartHandles.set(holder, { ...handled, edit, value });
}

function valuesAt(chart: ChartData, at: number) {
  const { amount } = writerOf(chart);
  return chart.series
    .map(([name, values]) => (name ? name + ' ' : '') + amount(values[at]))
    .join(', ');
}

/**
 * Let a person slide along the names of a chart. As with a value, a range
 * input answers keys and assistive technology. `reach` is how far along the
 * chart a pointer is, from 0 to 1.
 */
function slider(
  holder: HTMLElement,
  chart: ChartData,
  slide: ChartSlide,
  reach: (e: PointerEvent) => number
) {
  const { labels, mark = 0 } = chart;
  let input = holder.querySelector<HTMLInputElement>(':scope > .mark-input');
  if (!input) {
    input = element('input', '', 'mark-input');
    input.type = 'range';
    input.min = '0';
    input.step = '1';
    holder.append(input);
  }
  const range = input;
  range.max = String(labels.length - 1);
  range.value = String(mark);
  range.disabled = slide.disabled;
  range.setAttribute('aria-label', chart.title);
  range.setAttribute('aria-valuetext', labels[mark] + ', ' + valuesAt(chart, mark));
  range.oninput = () => slide.move(range.valueAsNumber);
  holder.toggleAttribute('data-slide', !slide.disabled);
  let sent = mark;
  const follow = (e: PointerEvent) => {
    const at = Math.round(Math.min(1, Math.max(0, reach(e))) * (labels.length - 1));
    if (at !== sent) slide.move((sent = at));
  };
  holder.onpointerdown = (e) => {
    if (slide.disabled || !e.isPrimary || e.button) return;
    holder.setPointerCapture(e.pointerId);
    range.focus({ preventScroll: true });
    // Keep the focus on the input, and select no text.
    e.preventDefault();
    follow(e);
  };
  holder.onpointermove = (e) => {
    if (holder.hasPointerCapture(e.pointerId)) follow(e);
  };
}

// Rows are kept across recalculations, so a bar moves to its new length.
function bars(host: HTMLElement, chart: ChartData) {
  const { labels, series, mark, edit, slide } = chart;
  const { percent, low, high } = scale(series, edit);
  const { say, amount } = writerOf(chart);
  const zero = percent(0);
  let list = host.querySelector<HTMLElement>('.bars');
  if (
    !list ||
    list.querySelectorAll('.bar-row').length !== labels.length ||
    !!list.querySelector('.mark-input') !== !!slide ||
    !!list.querySelector('.grip') !== !!edit ||
    list.querySelectorAll('.track').length !== labels.length * series.length
  ) {
    list = plotted('bars');
    for (let i = 0; i < labels.length; i++) {
      const row = element('div', '', 'bar-row');
      row.append(nameTag(''));
      series.forEach((_, s) => {
        const track = element('div', '', 'track');
        track.setAttribute('data-series', String(s));
        track.append(element('span'));
        row.append(track, element('b'));
      });
      list.append(row);
    }
  }
  labels.forEach((label, i) => {
    const row = list?.children[i];
    if (!row) return;
    if (i === mark) row.setAttribute('data-mark', '');
    else row.removeAttribute('data-mark');
    row.children[0].textContent = label;
    series.forEach(([name, values], s) => {
      const value = values[i];
      const track = row.children[1 + 2 * s] as HTMLElement;
      const fill = track.children[0] as HTMLElement;
      const number = row.children[2 + 2 * s] as HTMLElement;
      fill.className = value < 0 && series.length === 1 ? 'negative' : '';
      fill.style.left = Math.min(zero, percent(value)) + '%';
      fill.style.width = Math.abs(percent(value) - zero) + '%';
      track.style.setProperty('--zero', zero + '%');
      if (edit && s === 0) {
        track.style.setProperty('--at', percent(value) + '%');
        handle(track, chart, amount, edit, {
          at: i,
          upright: false,
          measure() {
            const { left, width } = track.getBoundingClientRect();
            return {
              perPixel: (high - low) / width,
              end: left + (percent(value) / 100) * width,
            };
          },
        });
      }
      // The key is color. Say the name to a reader who cannot see it.
      number.replaceChildren(
        ...(series.length > 1 ? [element('span', name + ' ', 'series-name')] : []),
        say(value)
      );
      number.title = (name ? name + ' · ' : '') + amount(value);
    });
  });
  const rows = list;
  // Every row has room for the longest amount on one line, also one the hand can
  // get to, so that the bars keep their length while it moves.
  const reach = edit ? [edit.min, edit.min + edit.step, edit.max, edit.max - edit.step] : [];
  const longest = Math.max(0, ...[...series.flatMap(([, values]) => values), ...reach].map((value) => say(value).length));
  rows.style.setProperty('--amount', longest + 'ch');
  if (edit) rows.style.setProperty('--held', longest + 'ch');
  if (slide)
    slider(rows, chart, slide, (e) => {
      const boxes = [rows.children[0], rows.children[labels.length - 1]].map((row) =>
        row.getBoundingClientRect()
      );
      const [from, to] = boxes.map((box) => box.top + box.height / 2);
      return to > from ? (e.clientY - from) / (to - from) : 0;
    });
  return list;
}

/** Each line of a chart, by its place. The elements are new every time. */
const lines = new WeakMap<HTMLElement, object[]>();
function line(host: HTMLElement, chart: ChartData, handles?: HTMLElement) {
  const { labels, series, mark, unit, edit, slide } = chart;
  const range = scale(series, edit);
  const { say, amount } = writerOf(chart);
  const steps = axisTicks(range.low, range.high);
  const high = steps[0];
  const low = steps[steps.length - 1];
  const percent = (value: number) => ((value - low) / (high - low)) * 100;
  const plot = plotted('plot');
  const ticks = element('div', '', 'ticks');
  for (const value of steps)
    ticks.append(element('span', vast(value, 3) ?? tick.format(value)));
  const graph = svg('svg', {
    viewBox: '0 0 100 100',
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
  });
  const across = (i: number) =>
    labels.length > 1 ? (i * 100) / (labels.length - 1) : 50;
  const baseline = String(100 - percent(0));
  graph.append(svg('line', { x1: '0', y1: baseline, x2: '100', y2: baseline }));
  if (mark !== undefined)
    graph.append(
      svg('line', {
        x1: String(across(mark)),
        y1: '0',
        x2: String(across(mark)),
        y2: '100',
      })
    );
  const field = element('div', '', 'field');
  field.append(graph);
  const motion = motionIn(host, { off: !!edit });
  const keys = lines.get(host) ?? [];
  lines.set(host, keys);
  series.forEach(([name, values], s) => {
    // Area under one line shows quantity. Under several it hides the others.
    const area =
      series.length === 1 && values.length > 1 ? svg('polygon', {}) : undefined;
    if (area) graph.prepend(area);
    const path = svg('polyline', { 'data-series': String(s) });
    graph.append(path);
    const dots = new Map<number, HTMLElement>();
    values.forEach((value, i) => {
      // Many dots become a second, thicker line. Keep the one that matters.
      if ((edit && s === 0) || (labels.length > 24 && i !== mark)) return;
      const marker = element('span', '', 'dot');
      marker.setAttribute('data-series', String(s));
      if (i === mark) marker.setAttribute('data-mark', '');
      marker.style.left = across(i) + '%';
      dots.set(i, marker);
      marker.title =
        labels[i] + ' · ' + (name ? name + ' ' : '') + amount(value);
      field.append(marker);
    });
    motion.move(
      (keys[s] ??= {}),
      values.map((value) => 100 - percent(value)),
      (tops) => {
        const points = tops.map((top, i) => across(i) + ',' + top).join(' ');
        path.setAttribute('points', points);
        area?.setAttribute('points', `0,${baseline} ${points} 100,${baseline}`);
        for (const [i, dot] of dots) dot.style.top = tops[i] + '%';
      }
    );
  });
  if (edit && handles)
    labels.forEach((_, i) => {
      const value = series[0][1][i];
      const point = (handles.children[i] ??
        handles.appendChild(element('span', '', 'handle'))) as HTMLElement;
      if (i === mark) point.setAttribute('data-mark', '');
      else point.removeAttribute('data-mark');
      point.style.left = across(i) + '%';
      point.style.top = 100 - percent(value) + '%';
      point.style.setProperty('--room', 100 / labels.length + '%');
      // The axis names few points. Say which one this is while it is in use.
      point.style.setProperty('--across', String(across(i)));
      point.setAttribute('data-tip', labels[i] + ' · ' + amount(value));
      handle(point, chart, amount, edit, {
        at: i,
        upright: true,
        measure() {
          const { top, height } = (
            handles.parentElement as HTMLElement
          ).getBoundingClientRect();
          return {
            perPixel: (high - low) / height,
            end: top + ((100 - percent(value)) / 100) * height,
          };
        },
      });
    });
  if (slide && handles && mark !== undefined) {
    slider(handles, chart, slide, (e) => {
      const { left, width } = handles.getBoundingClientRect();
      return width ? (e.clientX - left) / width : 0;
    });
    let knob = handles.querySelector<HTMLElement>('.knob');
    if (!knob) handles.append((knob = element('span', '', 'knob')));
    knob.style.left = across(mark) + '%';
    knob.style.top = 100 - percent(series[0][1][mark]) + '%';
    // Beside the knob it would hide another line. With several it says only
    // where one is, above all of them. The legend and the table have the values.
    const several = series.length > 1;
    const [tip, none] = several ? [handles, knob] : [knob, handles];
    none.removeAttribute('data-tip');
    tip.style.setProperty('--across', String(across(mark)));
    tip.setAttribute(
      'data-tip',
      labels[mark] + (several ? '' : ' · ' + amount(series[0][1][mark]))
    );
  }
  const table = element('table');
  table.setAttribute('aria-label', (chart.title + ' ' + unit).trim());
  if (series.length > 1) {
    const head = table.createTHead().insertRow();
    for (const name of ['', ...series.map(([name]) => name)]) {
      const el = cell('th', name);
      el.scope = 'col';
      head.append(el);
    }
  }
  const body = table.createTBody();
  labels.forEach((label, i) => {
    const row = body.insertRow();
    const heading = cell('th', label);
    heading.scope = 'row';
    row.append(
      heading,
      ...series.map(([, values]) => cell('td', say(values[i])))
    );
  });
  const axis = element('div', '', 'axis');
  axis.append(nameTag(labels[0]));
  if (labels.length > 1) axis.append(nameTag(labels[labels.length - 1]));
  else axis.style.justifyContent = 'center';
  for (const i of namedBetween(labels)) {
    const name = nameTag(labels[i], 'between');
    name.style.left = across(i) + '%';
    axis.append(name);
  }
  // Below the end labels, which it would cover on a narrow screen.
  if (!slide && mark !== undefined && mark > 0 && mark < labels.length - 1) {
    const here = nameTag(labels[mark], 'here');
    here.style.left = across(mark) + '%';
    here.style.transform = 'translateX(-' + across(mark) + '%)';
    axis.append(here);
  }
  plot.append(ticks, field, axis);
  return { plot, table, parts: [ticks, field, axis] };
}

export function drawChart(host: HTMLElement, chart: ChartData) {
  const caption = element('figcaption', chart.title);
  const { unit, total } = chart;
  const { say, amount, signed } = writerOf(chart, written);
  if (total !== undefined) {
    // Values the program gave may not add up to it yet, as far as one can read.
    const sum = chart.series[0][1].reduce((all, value) => all + value, 0);
    const whole =
      Math.abs(sum - total) <= 1e-6 * total || written(sum) === written(total);
    caption.append(
      element('span', whole ? totalText(chart) : say(sum) + ' / ' + amount(total))
    );
    // The sign of a currency is at every bar already.
  } else if (unit && !(signed && chart.kind === 'bar')) caption.append(element('span', unit));
  const key = chart.series.length > 1 ? [legend(chart)] : [];
  if (chart.kind === 'bar') {
    const list = bars(host, chart);
    if (list.parentElement === host) {
      host.querySelector('figcaption')?.replaceWith(caption);
      host.querySelector('.legend')?.replaceWith(...key);
    } else host.replaceChildren(caption, ...key, list);
    return;
  }
  const old = host.querySelector('.plot');
  const held = host.querySelector<HTMLElement>('.handles');
  // What a person holds stays in the page. The rest is drawn again around it.
  const stays = chart.slide
    ? !!held?.querySelector('.knob')
    : !!chart.edit && !held?.querySelector('.knob') && held?.children.length === chart.labels.length;
  const handles = (chart.edit || chart.slide) && (stays && held ? held : element('div', '', 'handles'));
  const { plot, table, parts } = line(host, chart, handles);
  const field = parts[1];
  const description = 'View ' + chart.labels.length + ' values';
  const summary = host.querySelector('summary');
  if (summary && !!host.querySelector('.legend') === !!key.length) {
    // Keep keyboard focus and the disclosure state through local recalculations.
    summary.textContent = description;
    // The same table, where the reader has scrolled it to.
    const shown = host.querySelector('table');
    shown?.replaceChildren(...Array.from(table.children));
    shown?.setAttribute('aria-label', table.getAttribute('aria-label') ?? '');
    host.querySelector('figcaption')?.replaceWith(caption);
    host.querySelector('.legend')?.replaceWith(...key);
    if (stays && old && held?.parentElement) {
      const [ticks, area, axis] = Array.from(old.children);
      ticks.replaceWith(parts[0]);
      axis.replaceWith(parts[2]);
      for (const el of Array.from(area.children)) if (el !== held) el.remove();
      held.before(...Array.from(field.children));
      return;
    }
    if (handles) field.append(handles);
    old?.replaceWith(plot);
  } else {
    if (handles) field.append(handles);
    const details = element('details');
    details.append(element('summary', description), sheet(table));
    host.replaceChildren(caption, ...key, plot, details);
  }
}
