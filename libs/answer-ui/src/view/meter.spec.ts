// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { describeMeter, drawMeter, type MeterItem } from './meter';
import { meterStyles } from './meter-styles';

function mount(p: MeterItem) {
  const el = document.createElement('figure');
  document.body.replaceChildren(el);
  drawMeter(el, p);
  return el;
}
const one = <E extends Element = HTMLElement>(el: Element, selector: string) => el.querySelector(selector) as E;
const all = <E extends Element = HTMLElement>(el: Element, selector: string) => Array.from(el.querySelectorAll<E>(selector));
const texts = (el: Element, selector: string) => all(el, selector).map((part) => part.textContent);
/** What assistive technology is told about the meter. */
const told = (el: Element) => {
  const meter = one(el, '[role="meter"]');
  return ['aria-label', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext'].map((name) => meter.getAttribute(name));
};

const crosswind: MeterItem = {
  label: 'Crosswind',
  kind: 'bar',
  min: 0,
  max: 25,
  value: 9,
  unit: 'kt',
  zones: [[0, 10, 'good'], [10, 15, 'warn'], [15, 25, 'bad']],
  marks: [[15, 'Max demonstrated']],
};

test('a bar is one meter with its name, its range and its value in words', () => {
  const el = mount(crosswind);
  expect(el.className).toBe('meter');
  expect(el.getAttribute('data-kind')).toBe('bar');
  expect(all(el, '[role="meter"]')).toHaveLength(1);
  expect(told(el)).toEqual(['Crosswind', '0', '25', '9', '9 kt']);
  // What the meter says is not read a second time from the picture.
  expect(one(el, '.meter-head span').textContent).toBe('Crosswind');
  for (const part of ['.meter-head span', '.meter-value', '.meter-end']) expect(one(el, part).getAttribute('aria-hidden')).toBe('true');
  expect(texts(el, '.meter-value > *')).toEqual(['9', ' kt']);
  expect(texts(el, '.meter-end')).toEqual(['0', '25']);
  // Numbers run from left to right on a page that reads the other way too.
  expect(one(el, '.meter-scale').dir).toBe('ltr');
  expect(one(el, '.meter-scale').style.getPropertyValue('--at')).toBe('36');
  // Nothing in it can be pressed or focused.
  expect(all(el, 'button, input, a, [tabindex]')).toEqual([]);
});

test('zones are bands along the scale, in the paint the answer gave', () => {
  const el = mount({ ...crosswind, zones: [[0, 10, 'good'], [10, 15, '#aa5500'], [15, 25, 'tint']] });
  const bands = all(el, '.meter-zone');
  expect(bands.map((band) => [band.style.left, band.style.width, band.getAttribute('data-paint')])).toEqual([
    ['0%', '40%', 'good'],
    ['40%', '20%', 'own'],
    ['60%', '40%', 'tint'],
  ]);
  // Only a color of the answer's own is written on the element, and only as a color.
  expect(bands.map((band) => band.style.backgroundColor)).toEqual(['', 'rgb(170, 85, 0)', '']);
  expect(el.innerHTML).not.toContain('style="background-color: good');
  // The value has the color of its zone where that zone means something.
  expect(one(el, '.meter-value').getAttribute('data-zone')).toBe('good');
  drawMeter(el, { ...crosswind, value: 20, zones: [[0, 10, 'good'], [15, 25, 'tint']] });
  expect(one(el, '.meter-value').hasAttribute('data-zone')).toBe(false);
  drawMeter(el, { ...crosswind, value: 13 });
  expect(one(el, '.meter-value').getAttribute('data-zone')).toBe('warn');
});

test('without zones the bar is filled up to the value', () => {
  const el = mount({ label: 'Battery', kind: 'bar', min: 0, max: 100, value: 23, unit: '%' });
  const fill = one(el, '.meter-fill');
  expect([fill.style.left, fill.style.width]).toEqual(['0%', '23%']);
  expect(all(el, '.meter-zone')).toEqual([]);
  // A sign stands against its number.
  expect(texts(el, '.meter-value > *')).toEqual(['23', '%']);
  expect(told(el)[4]).toBe('23%');
  expect(describeMeter({ label: 'Battery', kind: 'bar', min: 0, max: 100, value: 23, unit: '%' })).toBe('Battery: 23%. Scale 0 to 100%.');
});

test('marks are ticks with their name and number under the scale', () => {
  const el = mount({
    ...crosswind,
    marks: [[15, 'Max demonstrated'], [25, 'Limit', 'bad'], [10, ''], [20, 'Gust 20 kt', '#112233']],
  });
  expect(all(el, '.meter-tick').map((tick) => tick.style.getPropertyValue('--at'))).toEqual(['60', '100', '40', '80']);
  expect(all(el, '.meter-tick').map((tick) => tick.getAttribute('data-paint'))).toEqual([null, 'bad', null, 'own']);
  // The number follows the name, at an end of the scale too, and not where the name says it.
  expect(all(el, '.meter-mark').map((mark) => texts(mark, 'span, b'))).toEqual([
    ['Max demonstrated', '15'],
    ['Limit', '25'],
    ['', '10'],
    ['Gust 20 kt', ''],
  ]);
});

test('names move apart on one line, and are a list under the scale where they cannot', () => {
  const landing = { label: 'Landing', kind: 'bar', min: 0, max: 4000, value: 100 } as const;
  const el = mount({ ...landing, marks: [[500, 'A'], [3500, 'B']] });
  const names = all(el, '.meter-mark');
  const listed = () => one(el, '.meter-marks').hasAttribute('data-list');
  expect(listed()).toBe(false);
  expect(names.map((name) => Number.parseFloat(name.style.left) >= 0)).toEqual([true, true]);
  // All of the names, in order, each after a piece of its tick and with its number.
  const marks = Array.from({ length: 6 }, (_, i) => [2000 + i * 10, 'A long name for a mark number ' + i, i ? undefined : 'bad'] as const);
  drawMeter(el, { ...landing, marks: marks as unknown as MeterItem['marks'] });
  expect(listed()).toBe(true);
  expect(all(el, '.meter-mark').map((name) => texts(name, 'span, b'))).toEqual(marks.map(([at, text]) => [text, (at / 1000).toFixed(3).replace('.', ',')]));
  expect(all(el, '.meter-mark i').map((tick) => tick.getAttribute('data-paint'))).toEqual(['bad', null, null, null, null, null]);
  expect(all(el, '.meter-mark').every((name) => !name.style.left)).toBe(true);
  expect(all(el, '.meter-tick')).toHaveLength(6);
  // One at the end of the scale beside another keeps its number as well.
  drawMeter(el, { ...landing, max: 8, marks: [[7, 'Seats in the van'], [8, 'Most the permit allows']] });
  expect(listed()).toBe(true);
  expect(texts(el, '.meter-mark b')).toEqual(['7', '8']);
  // A single name longer than the scale has room as well.
  drawMeter(el, { ...landing, marks: [[500, 'n'.repeat(90)]] });
  expect(listed()).toBe(true);
  drawMeter(el, { ...landing, marks: [[500, 'A'], [3500, 'B']] });
  expect(listed()).toBe(false);
  expect(all(el, '.meter-mark')[0]).toBe(names[0]);
});

test('a mark says its number unless its name does', () => {
  const said = (text: string) => texts(mount({ ...crosswind, marks: [[15, text]] }), '.meter-mark b')[0];
  expect([said('Limit'), said('Limit 15 kt'), said('Limit (15)'), said('Limit 15.'), said('Runway 150')]).toEqual(['15', '', '', '', '15']);
});

test('names of a dial that would be cut or cover each other are a list under it', () => {
  const el = mount({ ...oil, marks: [[60, 'Normal'], [61, 'Lowest that the makers of the engine allow in a climb'], [115, 'Red line', 'bad']] });
  expect(one(el, '.meter-marks').parentElement).toBe(el);
  expect(one(el, '.meter-marks').hasAttribute('data-list')).toBe(true);
  expect(texts(el, '.meter-mark b')).toEqual(['60', '61', '115']);
  drawMeter(el, oil);
  expect(one(el, '.meter-marks').parentElement).toBe(one(el, '.meter-dial'));
  expect(one(el, '.meter-marks').hasAttribute('data-list')).toBe(false);
});

test('a value past the scale stays at its end and says which way it went', () => {
  const el = mount({ ...crosswind, value: 30 });
  expect(el.getAttribute('data-beyond')).toBe('high');
  expect(one(el, '.meter-scale').style.getPropertyValue('--at')).toBe('100');
  expect(told(el)).toEqual(['Crosswind', '0', '25', '25', '30 kt, above the scale']);
  drawMeter(el, { ...crosswind, value: -4 });
  expect(el.getAttribute('data-beyond')).toBe('low');
  expect(one(el, '.meter-scale').style.getPropertyValue('--at')).toBe('0');
  expect(told(el).slice(3)).toEqual(['0', '-4 kt, below the scale']);
  drawMeter(el, crosswind);
  expect(el.hasAttribute('data-beyond')).toBe(false);
});

test('the answer can say the value in its own words', () => {
  const el = mount({ ...crosswind, display: '9 kt from the left' });
  expect(texts(el, '.meter-value > *')).toEqual(['9 kt from the left', '']);
  expect(told(el)[4]).toBe('9 kt from the left');
  expect(describeMeter({ ...crosswind, display: '9 kt from the left' })).toMatch(/^Crosswind: 9 kt from the left\. Scale 0 to 25 kt\./);
});

test('a new frame moves what is there: no element is made again', () => {
  const el = mount(crosswind);
  const kept = ['.meter-head', '.meter-scale', '.meter-track', '.meter-pointer', '.meter-value', '.meter-zone', '.meter-tick', '.meter-mark'].map(
    (selector) => one(el, selector)
  );
  const bands = all(el, '.meter-zone');
  drawMeter(el, { ...crosswind, label: 'Crosswind now', value: 18, zones: [[0, 12, 'good'], [12, 25, 'bad']], marks: [[12, 'Limit'], [20, 'Gust']] });
  expect(['.meter-head', '.meter-scale', '.meter-track', '.meter-pointer', '.meter-value', '.meter-zone', '.meter-tick', '.meter-mark'].map((selector) => one(el, selector))).toEqual(kept);
  // One band fewer, one mark more: those that stay are the ones they were.
  expect(all(el, '.meter-zone')).toEqual(bands.slice(0, 2));
  expect(all(el, '.meter-zone').map((band) => band.style.width)).toEqual(['48%', '52%']);
  expect(all(el, '.meter-mark')).toHaveLength(2);
  expect(one(el, '.meter-scale').style.getPropertyValue('--at')).toBe('72');
  expect(told(el)).toEqual(['Crosswind now', '0', '25', '18', '18 kt']);
  expect(one(el, '.meter-head span').textContent).toBe('Crosswind now');
  // Zones come and go without the scale being made again.
  drawMeter(el, { ...crosswind, zones: undefined, marks: undefined });
  expect(one(el, '.meter-scale')).toBe(kept[1]);
  expect(all(el, '.meter-zone, .meter-tick, .meter-mark')).toEqual([]);
  expect(one(el, '.meter-fill').style.width).toBe('36%');
  expect(one(el, '.meter-fill').hasAttribute('data-paint')).toBe(false);
});

const oil: MeterItem = {
  label: 'Oil pressure',
  kind: 'dial',
  min: 0,
  max: 115,
  value: 68,
  unit: 'psi',
  zones: [[0, 25, 'bad'], [55, 95, 'good']],
  marks: [[115, 'Red line', 'bad'], [60, 'Normal']],
};

test('a dial is the same meter on an arc', () => {
  const el = mount(oil);
  expect(el.getAttribute('data-kind')).toBe('dial');
  const face = one<SVGSVGElement>(el, 'svg.meter-face');
  expect(face.getAttribute('role')).toBe('meter');
  expect(told(el)).toEqual(['Oil pressure', '0', '115', '68', '68 psi']);
  expect(texts(el, '.meter-value > *')).toEqual(['68', ' psi']);
  expect(one(el, '.meter-value').getAttribute('data-zone')).toBe('good');
  expect(texts(el, '.meter-end')).toEqual(['0', '115']);
  // 240 degrees from the lower left to the lower right.
  expect(one(el, '.meter-arc').getAttribute('d')).toBe('M-69.28 40A80 80 0 1 1 69.28 40');
  expect(all(el, 'path.meter-zone').map((band) => band.getAttribute('data-paint'))).toEqual(['bad', 'good']);
  for (const band of all(el, 'path.meter-zone')) expect(band.getAttribute('d')).toMatch(/^M-?[\d.]+ -?[\d.]+A80 80 0 [01] 1 -?[\d.]+ -?[\d.]+$/);
  // The needle is turned, never drawn again: 68 of 115 is a little right of the top.
  expect(one(el, '.meter-needle').style.transform).toMatch(/^rotate\(21\.9\d*deg\)$/);
  expect(all(el, 'line.meter-tick').map((line) => line.getAttribute('data-paint'))).toEqual(['bad', null]);
  expect(all(el, '.meter-mark').map((mark) => [texts(mark, 'span, b'), mark.getAttribute('data-side')])).toEqual([
    [['Red line', '115'], 'right'],
    [['Normal', '60'], 'top'],
  ]);
  expect(face.getAttribute('viewBox')).toMatch(/^-110 -\d+ 220 \d+$/);
});

test('a dial takes new values in place, and its hand stops at the end of the arc', () => {
  const el = mount(oil);
  const kept = ['svg', '.meter-needle', '.meter-arc', '.meter-value', 'path.meter-zone', 'line.meter-tick', '.meter-mark'].map((selector) => one(el, selector));
  drawMeter(el, { ...oil, value: 140, zones: undefined });
  expect(['svg', '.meter-needle', '.meter-arc', '.meter-value', 'path.meter-fill', 'line.meter-tick', '.meter-mark'].map((selector) => one(el, selector))).toEqual(kept);
  expect(one(el, '.meter-needle').style.transform).toBe('rotate(120deg)');
  expect(el.getAttribute('data-beyond')).toBe('high');
  expect(told(el).slice(3)).toEqual(['115', '140 psi, above the scale']);
  drawMeter(el, { ...oil, value: -5 });
  expect(one(el, '.meter-needle').style.transform).toBe('rotate(-120deg)');
  expect(el.getAttribute('data-beyond')).toBe('low');
});

test('another kind is another picture in the same element', () => {
  const el = mount(crosswind);
  drawMeter(el, { ...crosswind, kind: 'dial' });
  expect(el.getAttribute('data-kind')).toBe('dial');
  expect(all(el, '.meter-scale')).toEqual([]);
  expect(all(el, '[role="meter"]')).toHaveLength(1);
  drawMeter(el, { label: 'Fuel', kind: 'stack', min: 0, parts: [['Trip', 22]] });
  expect(all(el, 'svg')).toEqual([]);
  expect(all(el, '[role="meter"]')).toHaveLength(1);
  expect(all(el, '.meter-head')).toHaveLength(1);
});

const fuel: MeterItem = {
  label: 'Fuel',
  kind: 'stack',
  min: 0,
  max: 48,
  unit: 'gal',
  parts: [['Taxi', 1.1], ['Trip', 22.4], ['Alternate', 9.4, 'info'], ['Reserve', 6.4, '#884400'], ['Extra', 2], ['Spare', 1]],
};

test('a stack is parts end to end, their sum and what there is room for', () => {
  const el = mount(fuel);
  expect(el.getAttribute('data-kind')).toBe('stack');
  expect(texts(el, '.meter-sum > *')).toEqual(['42.3', ' of 48 gal']);
  expect(one(el, '.meter-sum').hasAttribute('data-over')).toBe(false);
  // The meter is named by all that it shows, so no part is lost to someone who cannot see it.
  expect(told(el)).toEqual([
    'Fuel: 42.3 of 48 gal. Taxi 1.1, Trip 22.4, Alternate 9.4, Reserve 6.4, Extra 2, Spare 1.',
    '0',
    '48',
    '42.3',
    '42.3 of 48 gal',
  ]);
  const parts = all(el, '.meter-part');
  expect(parts).toHaveLength(6);
  expect(parts.map((part) => Number(parseFloat(part.style.left).toFixed(2)))).toEqual([0, 2.29, 48.96, 68.54, 81.88, 86.04]);
  expect(Number(parseFloat(parts[1].style.width).toFixed(2))).toBe(46.67);
  // Parts without a paint take the colors of the charts in turn, paler the second time round.
  expect(parts.map((part) => [part.getAttribute('data-paint'), part.getAttribute('data-series'), part.getAttribute('data-shade')])).toEqual([
    [null, '1', null],
    [null, '2', null],
    ['info', null, null],
    ['own', null, null],
    [null, '2', '1'],
    [null, '3', '1'],
  ]);
  expect(parts[3].style.backgroundColor).toBe('rgb(136, 68, 0)');
  expect(one(el, '.meter-cap').style.left).toBe('100%');
  expect(one(el, '.meter-track').hasAttribute('data-over')).toBe(false);
  expect(all(el, '.meter-name').map((name) => texts(name, '*'))).toEqual([
    ['Taxi', '1.1'],
    ['Trip', '22.4'],
    ['Alternate', '9.4'],
    ['Reserve', '6.4'],
    ['Extra', '2'],
    ['Spare', '1'],
  ]);
});

test('a part too narrow for its name is named below, beside its color', () => {
  const el = mount(fuel);
  expect(all(el, '.meter-name').map((name) => name.hasAttribute('data-off'))).toEqual([true, false, true, true, true, false]);
  const entries = all(el, '.meter-entry');
  expect(entries.map((entry) => texts(entry, 'span, b'))).toEqual([
    ['Taxi', '1.1'],
    ['Alternate', '9.4'],
    ['Reserve', '6.4'],
    ['Extra', '2'],
  ]);
  expect(entries.map((entry) => one(entry, 'i').getAttribute('data-series') ?? one(entry, 'i').getAttribute('data-paint'))).toEqual(['1', 'info', 'own', '2']);
  expect(one(entries[2], 'i').style.backgroundColor).toBe('rgb(136, 68, 0)');
  // With room for every name there is no key.
  drawMeter(el, { ...fuel, parts: [['Trip', 30], ['Reserve', 18]] });
  expect(all(el, '.meter-entry')).toEqual([]);
  expect(all(el, '.meter-name').map((name) => name.hasAttribute('data-off'))).toEqual([false, false]);
});

test('narrow parts of one color have a number, over the part and beside the name', () => {
  const sprint: MeterItem = {
    label: 'Points',
    kind: 'stack',
    min: 0,
    parts: [['AUTH-12', 8, 'signal'], ['PAY-7', 5, 'signal'], ['UI-33', 3, 'signal'], ['OPS-4', 6, 'signal'], ['API-21', 6, 'signal'], ['DOC-2', 2, 'signal'], ['SEARCH-9', 7, 'signal']],
  };
  const el = mount(sprint);
  const over = () => all(el, '.meter-tags > *').map((tag) => tag.textContent);
  const entries = () => all(el, '.meter-entry').map((entry) => texts(entry, 'em, span, b').join(' '));
  expect(entries()).toEqual(['1 UI-33 3', '2 DOC-2 2']);
  expect(over()).toEqual(['1', '2']);
  // Each stands over the middle of its part: 14.5 and 29 of 37, on 320 px.
  expect(all(el, '.meter-tags > *').map((tag) => Math.round(parseFloat(tag.style.left)))).toEqual([117, 243]);
  // They are for the eye: the meter says all of its parts by itself.
  expect(one(el, '.meter-tags').getAttribute('aria-hidden')).toBe('true');
  expect(all(el, '.meter-entry em').every((tag) => tag.getAttribute('aria-hidden') === 'true')).toBe(true);

  // Parts that are next to each other and very narrow: the numbers are in their order, and none covers another.
  drawMeter(el, { ...sprint, parts: [['Large', 95, 'good'], ...['a', 'b', 'c', 'd'].map((name) => [name.repeat(9), 1, 'bad'] as const), ['Large too', 95, 'good']] });
  const lefts = all(el, '.meter-tags > *').map((tag) => parseFloat(tag.style.left));
  expect(over()).toEqual(['1', '2', '3', '4']);
  expect(lefts.slice(1).every((left, i) => left - lefts[i] >= 16)).toBe(true);

  // A narrow part alike with a wide one could be taken for it.
  drawMeter(el, { ...sprint, parts: [['Trip', 95, 'info'], ['Reserve', 5, 'info'], ['Alternate', 95, 'good']] });
  expect([over(), entries()]).toEqual([['1'], ['1 Reserve 5']]);
  // The color is enough where no other part has it.
  drawMeter(el, { ...sprint, parts: [['Trip', 95, 'info'], ['Reserve', 5, 'warn'], ['Alternate', 95, 'info']] });
  expect([over(), entries()]).toEqual([[], [' Reserve 5']]);
  // A part of nothing is not on the bar. A number for it would stand over another part.
  drawMeter(el, { ...sprint, parts: [['None', 0, 'bad'], ['Late', 1, 'bad'], ['Large', 95, 'good'], ['Later', 1, 'bad'], ['Large too', 95, 'good']] });
  expect([over(), entries()]).toEqual([['1', '2'], [' None 0', '1 Late 1', '2 Later 1']]);
  drawMeter(el, { ...sprint, parts: [['None', 0, 'bad'], ['Failed', 95, 'bad'], ['Large', 95, 'good']] });
  expect([over(), entries()]).toEqual([[], [' None 0']]);
  // Parts without a paint have a color of their own each.
  expect(all(mount(fuel), '.meter-tags > *')).toEqual([]);
  expect(meterStyles).toMatch(/\.meter-tags:empty[^{]*\{ display: none; \}/);
});

test('parts past what there is room for show how far, in the color of a fault', () => {
  const el = mount({ ...fuel, max: 40 });
  expect(one(el, '.meter-sum').hasAttribute('data-over')).toBe(true);
  expect(one(el, '.meter-track').hasAttribute('data-over')).toBe(true);
  // The scale is as long as the parts, and the cap stands where the room ends.
  expect(Number(parseFloat(one(el, '.meter-cap').style.left).toFixed(2))).toBe(94.56);
  expect(Number(parseFloat(one(el, '.meter-over').style.width).toFixed(2))).toBe(5.44);
  expect(told(el).slice(1)).toEqual(['0', '42.3', '42.3', '42.3 of 40 gal']);
  expect(describeMeter({ ...fuel, max: 40 })).toMatch(/^Fuel: 42\.3 of 40 gal\. Taxi 1\.1, /);
});

test('parts that fill all there is say the total once', () => {
  const full: MeterItem = { ...fuel, max: 87, parts: [['Needed', 39.43], ['Remaining', 47.57]] };
  const el = mount(full);
  expect(texts(el, '.meter-sum > *')).toEqual(['87', ' gal']);
  expect(told(el)).toEqual(['Fuel: 87 gal. Needed 39.43, Remaining 47.57.', '0', '87', '87', '87 gal']);
  // Also where a sum that was worked out is a hair away from it.
  drawMeter(el, { ...full, parts: [['Needed', 39.4286], ['Remaining', 47.571]] });
  expect(texts(el, '.meter-sum > *')).toEqual(['87', ' gal']);
  drawMeter(el, { ...full, parts: [['Needed', 39.43], ['Remaining', 47]] });
  expect(texts(el, '.meter-sum > *')).toEqual(['86.43', ' of 87 gal']);
  // Red says that they are more than there is, so there are as many digits as show it.
  const over: MeterItem = { ...full, parts: [['Needed', 40.001], ['Remaining', 47]] };
  drawMeter(el, over);
  expect(texts(el, '.meter-sum > *')).toEqual(['87.001', ' of 87 gal']);
  expect(describeMeter(over)).toMatch(/^Fuel: 87\.001 of 87 gal\./);
  const spent: MeterItem = { ...over, unit: '$', max: 29212.92, parts: [['Input', 17197.2], ['Output', 12016]] };
  drawMeter(el, spent);
  expect(texts(el, '.meter-sum > *')).toEqual(['$29,213.20', ' of $29,212.92']);
  // So little that no digits show it is no fault.
  drawMeter(el, { ...full, parts: [['Needed', 40.00004], ['Remaining', 47]] });
  expect(texts(el, '.meter-sum > *')).toEqual(['87', ' gal']);
  expect(one(el, '.meter-sum').hasAttribute('data-over')).toBe(false);
});

test('an amount too long for the inside of a dial is set smaller, and one that is not has its size', () => {
  const el = mount({ label: 'Balance', kind: 'dial', min: 0, max: 3e7, value: 26557200, unit: 'US$' });
  const figure = one(el, '.meter-value b');
  expect(parseFloat(figure.style.fontSize)).toBeLessThan(1.9);
  expect(figure.style.fontSize).toMatch(/em$/);
  drawMeter(el, { label: 'Balance', kind: 'dial', min: 0, max: 100, value: 12, unit: 'US$' });
  expect(figure.style.fontSize).toBe('');
});

test('the name in a head keeps its words where the amount is long', () => {
  expect(meterStyles).toMatch(/\.meter-head \{ display: flex; flex-wrap: wrap;/);
  expect(meterStyles).toMatch(/\.meter-head > :first-child \{ flex: 1 1 min-content;/);
});

test('money has its sign before every number, and cents only below a thousand', () => {
  const cost: MeterItem = { label: 'Cost', kind: 'stack', min: 0, max: 29212.92, unit: '$', parts: [['Input', 17197.2], ['Output', 9360], ['Tools', 12.5]] };
  const el = mount(cost);
  expect(texts(el, '.meter-sum > *')).toEqual(['$26,570', ' of $29,213']);
  expect(texts(el, '.meter-name b')).toEqual(['$17,197', '$9,360', '$12.50']);
  expect(texts(el, '.meter-entry b')).toContain('$12.50');
  expect(describeMeter(cost)).toBe('Cost: $26,570 of $29,213. Input $17,197, Output $9,360, Tools $12.50.');
  drawMeter(el, { ...cost, unit: '€ per month' });
  expect(texts(el, '.meter-sum > *')).toEqual(['€26,570', ' of €29,213 per month']);

  const spent: MeterItem = { label: 'Spent', kind: 'bar', min: -10, max: 50, value: -4.5, unit: 'US$', zones: [[-10, 30, 'good'], [30, 50, 'bad']], marks: [[30, 'Budget'], [45, '$45 cap']] };
  for (const kind of ['bar', 'dial'] as const) {
    const el = mount({ ...spent, kind });
    expect(texts(el, '.meter-value > *')).toEqual(['-US$4.50', '']);
    expect(texts(el, '.meter-end')).toEqual(['-US$10', 'US$50']);
    // A name that says the amount says it once.
    expect(texts(el, '.meter-mark b')).toEqual(['US$30', '']);
    expect(told(el)[4]).toBe('-US$4.50');
  }
  expect(describeMeter(spent)).toBe(
    'Spent: -US$4.50. Scale -US$10 to US$50. Bands: -US$10 to US$30 (good), US$30 to US$50 (bad). Marks: Budget at US$30, $45 cap at US$45.'
  );
});

test('a stack without a capacity is its sum, and takes new parts in place', () => {
  const el = mount({ label: 'Disk', kind: 'stack', min: 0, unit: 'GB', parts: [['Apps', 96.5], ['Photos', 301.7]] });
  expect(texts(el, '.meter-sum > *')).toEqual(['398.2', ' GB']);
  expect(told(el).slice(1)).toEqual(['0', '398.2', '398.2', '398.2 GB']);
  const kept = ['.meter-track', '.meter-part', '.meter-name', '.meter-sum'].map((selector) => one(el, selector));
  const second = all(el, '.meter-part')[1];
  drawMeter(el, { label: 'Disk', kind: 'stack', min: 0, unit: 'GB', parts: [['Apps', 100], ['Photos', 300], ['Other', 1600, 'muted']] });
  expect(['.meter-track', '.meter-part', '.meter-name', '.meter-sum'].map((selector) => one(el, selector))).toEqual(kept);
  expect(all(el, '.meter-part')[1]).toBe(second);
  expect(all(el, '.meter-part').map((part) => part.style.width)).toEqual(['5%', '15%', '80%']);
  // Thousands are kept apart.
  expect(texts(el, '.meter-sum > *')).toEqual(['2,000', ' GB']);
});

test('all that a meter shows can be said in words', () => {
  expect(describeMeter(crosswind)).toBe(
    'Crosswind: 9 kt. Scale 0 to 25 kt. Bands: 0 to 10 (good), 10 to 15 (warn), 15 to 25 (bad). Marks: Max demonstrated at 15 kt.'
  );
  expect(describeMeter({ ...crosswind, value: 30 })).toMatch(/^Crosswind: 30 kt, above the scale\. /);
  // A band in a color that means nothing is a band all the same. A mark without a name is its number.
  expect(describeMeter({ ...oil, zones: [[0, 25, 'tint']], marks: [[60, '']] })).toBe(
    'Oil pressure: 68 psi. Scale 0 to 115 psi. Bands: 0 to 25. Marks: 60 psi.'
  );
  expect(describeMeter(fuel)).toBe('Fuel: 42.3 of 48 gal. Taxi 1.1, Trip 22.4, Alternate 9.4, Reserve 6.4, Extra 2, Spare 1.');
  expect(describeMeter({ label: 'Lift', kind: 'bar', min: 0, max: 1, value: 0.123456 })).toBe('Lift: 0.1235. Scale 0 to 1.');
});

test('text from an answer is only ever text', () => {
  const sly = '<img src=x onerror=alert(1)>';
  const el = mount({ ...crosswind, label: sly, unit: sly, display: sly, marks: [[15, sly]] });
  expect(all(el, 'img')).toEqual([]);
  expect(one(el, '.meter-head span').textContent).toBe(sly);
  drawMeter(el, { label: sly, kind: 'stack', min: 0, unit: sly, parts: [[sly, 1]] });
  expect(all(el, 'img')).toEqual([]);
  expect(one(el, '.meter-name span').textContent).toBe(sly);
});

test('its styles keep to the view, the theme and what a person asked of the page', () => {
  // Every rule is inside the view, so no page is styled by it.
  for (const rule of meterStyles.split('}\n')) {
    const selector = rule.split('{')[0].trim();
    if (selector && !selector.startsWith('@') && !selector.startsWith('/*')) expect(selector).toContain('.tp-answer-ui-view .meter');
  }
  // The four colors with a meaning come from the theme, each with a color for a page that has none yet.
  for (const name of ['good', 'warn', 'bad', 'info']) expect(meterStyles).toMatch(new RegExp(`var\\(--tp-answer-ui-${name}-used, #[0-9a-f]{6}\\)`));
  expect(meterStyles).toContain('@media (forced-colors: active)');
  // Nothing moves for someone who asked for that.
  const still = meterStyles.split('@media (prefers-reduced-motion: no-preference)')[0];
  expect(still).not.toMatch(/transition|animation/);
  expect(meterStyles).toContain('@media (prefers-reduced-motion: no-preference)');
  expect(meterStyles).not.toMatch(/url\(|@import|expression\(/);
});
