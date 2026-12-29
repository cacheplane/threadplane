import { numberlinePlace, stepCount, stepOf } from './codes.js';
import { fillRange } from './range-fill.js';

export interface NumberlineItem {
  label: string;
  min: number;
  max: number;
  unit?: string;
  ticks?: [number, string][];
  interval?: [number, number, '[]' | '[)' | '(]' | '()'];
  mark?: number;
  step?: number;
  scrub?: true;
}

// Keep enough digits to distinguish nearby points. Repeating decimals are
// approximations on the label only. Geometry and callbacks use full precision.
function printed(p: NumberlineItem, n: number) {
  const others = [p.min, p.max, p.mark, p.interval?.[0], p.interval?.[1], ...(p.ticks ?? []).map(([x]) => x)];
  if (p.scrub && p.step && n === p.mark) others.push(n - p.step, n + p.step);
  // A computed endpoint can land one floating-point unit short of its
  // label. Preserve that difference when the axis is itself that small.
  const tidy = Number(n.toPrecision(12));
  if (Math.abs(tidy - n) <= Math.min(Math.abs(n) * Number.EPSILON, (p.max - p.min) * 1e-12) &&
      (tidy === p.min || tidy === p.max) && n !== p.mark && !p.interval?.slice(0, 2).includes(n)) return String(tidy);
  for (let digits = 6; digits <= 15; digits++) {
    const rounded = Number(n.toPrecision(digits));
    if (rounded === n) return String(n);
    if (!others.some((x) => x !== undefined && x !== n && Number(x.toPrecision(digits)) === rounded))
      return '≈' + rounded;
  }
  return String(n);
}
const value = (p: NumberlineItem, n: number) =>
  printed(p, n) + (p.unit ? ' ' + p.unit : '');
function tick(p: NumberlineItem, at: number, name: string) {
  const label = value(p, at);
  const numeric = name.replace(/^−/, '-');
  return name && numeric !== label && numeric !== String(at) ? name + ' · ' + label : label;
}
function intervalText(p: NumberlineItem, [lo, hi, ends]: NonNullable<NumberlineItem['interval']>) {
  return ends[0] + printed(p, lo) + ', ' + printed(p, hi) + ends[1] + (p.unit ? ' ' + p.unit : '');
}
export function describeNumberline(p: NumberlineItem) {
  return [
    p.label + ' from ' + value(p, p.min) + ' to ' + value(p, p.max),
    ...(p.ticks ?? []).map(([x, name]) => tick(p, x, name)),
    ...(p.interval ? ['Interval ' + intervalText(p, p.interval)] : []),
    ...(p.mark === undefined ? [] : ['Marked at ' + value(p, p.mark)]),
  ].join('\n');
}

function span(name: string, text = '') {
  const el = document.createElement('span');
  el.className = 'nl-' + name;
  el.textContent = text;
  return el;
}

/** Keep an exact common axis even for positions too close to label side by side.
 * Each named point gets its own row. Only the noninteractive drawing changes
 * while the native range keeps focus, keyboard handling and pointer capture. */
export function drawNumberline(el: HTMLElement, p: NumberlineItem, move: (step: number) => void, disabled: boolean) {
  const { min, max, mark, step } = p;
  const left = (x: number) => ((x - min) / (max - min)) * 100 + '%';
  el.classList.add('numberline');
  let page = el.firstElementChild;
  if (!page) {
    page = span('page');
    el.append(page);
  }
  const heading = span('heading', p.label);
  if (mark !== undefined) heading.append(span('value', value(p, mark)));
  const drawing = span('drawing');
  drawing.dir = 'ltr';
  const track = span('track');
  track.setAttribute('aria-hidden', 'true');
  const stops = step ? stepCount(min, max, step) : 0;
  if (step && stops <= 24) {
    for (let i = 1; i < stops; i++) {
      const division = span('division');
      division.style.left = left(numberlinePlace(min, max, step, i));
      track.append(division);
    }
  }
  if (p.interval) {
    const [lo, hi, ends] = p.interval;
    const band = span('interval');
    band.style.left = left(lo);
    band.style.width = ((hi - lo) / (max - min)) * 100 + '%';
    band.append(span(ends[0] === '[' ? 'closed' : 'open'), span(ends[1] === ']' ? 'closed' : 'open'));
    track.append(band);
    const text = span('bounds', intervalText(p, p.interval));
    text.dir = 'ltr';
    // Punctuation alone can leave a screen reader silent about inclusion.
    text.setAttribute('role', 'img');
    text.setAttribute('aria-label',
      'Interval from ' + value(p, lo) + (ends[0] === '[' ? ' included' : ' excluded') +
      ' to ' + value(p, hi) + (ends[1] === ']' ? ' included' : ' excluded'));
    heading.append(text);
  }
  const ends = span('ends');
  ends.append(span('min', value(p, min)), span('max', value(p, max)));
  drawing.append(track, ends);
  for (const [at, name] of p.ticks ?? []) {
    const row = span('row');
    const point = span('point');
    point.style.left = left(at);
    const label = span('name', tick(p, at, name));
    label.dir = 'auto';
    if (at > (max + min) / 2) {
      label.style.marginRight = 'calc(100% - ' + left(at) + ' + 10px)';
      row.style.textAlign = 'right';
    } else label.style.marginLeft = 'calc(' + left(at) + ' + 10px)';
    row.append(point, label);
    drawing.append(row);
  }
  if (mark !== undefined) {
    const cursor = span('cursor');
    cursor.style.left = left(mark);
    drawing.prepend(cursor);
  }
  page.replaceChildren(heading, drawing);
  let input = el.querySelector('input');
  if (!p.scrub || mark === undefined || !step) {
    input?.parentElement?.remove();
    return;
  }
  if (!input) {
    input = document.createElement('input');
    input.type = 'range';
    input.dir = 'ltr';
    input.min = '0';
    input.step = '1';
    const holder = document.createElement('label');
    holder.append(input);
    el.append(holder);
  }
  const slider = input;
  slider.disabled = disabled;
  // An initial value can sit between stops. Give it one temporary slot so
  // either arrow reaches the next real stop, even just below the maximum.
  const near = stepOf(min, max, step, mark);
  const position = numberlinePlace(min, max, step, near);
  const extra = position !== mark;
  const slot = position < mark ? near + 1 : near;
  slider.max = String(extra ? stops + 1 : stops);
  slider.value = String(slot);
  fillRange(slider);
  slider.setAttribute('aria-label', p.label);
  slider.setAttribute('aria-valuetext', value(p, mark));
  slider.oninput = () => {
    if (slider.disabled) return;
    fillRange(slider);
    const at = slider.valueAsNumber;
    if (extra && at === slot) return;
    move(extra && at > slot ? at - 1 : at);
  };
}
