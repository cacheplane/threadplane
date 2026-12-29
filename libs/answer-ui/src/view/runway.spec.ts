// @vitest-environment jsdom
import { expect, test } from 'vitest';
import {
  besideBar,
  describeRunway,
  drawRunway,
  runwayKey,
  runwayLanes,
  runwayPlace,
  runwayRemaining,
  runwayStops,
  runwayWords,
  type RunwayAct,
  type RunwayItem,
} from './runway.js';
import { runwayStyles } from './runway-styles.js';

const base: RunwayItem = { label: 'Runway', length: 5850, unit: 'ft' };
const takeoff: RunwayItem = {
  label: 'Takeoff from runway 26',
  ends: ['26', '08'],
  length: 5850,
  unit: 'ft',
  spans: [[0, 1815, 'Ground roll', 'good'], [1815, 3215, 'To clear 50 ft', 'warn']],
  marks: [[2925, 'Abort point: half the runway'], [5850, 'End']],
  thirds: [5, 5, 3],
  displaced: 400,
  mark: 2925,
  scrub: true,
  step: 50,
};
const one = <E extends Element = HTMLElement>(el: Element, selector: string) => el.querySelector(selector) as E;
const all = <E extends Element = HTMLElement>(el: Element, selector: string) => Array.from(el.querySelectorAll<E>(selector));
const texts = (el: Element, selector: string) => all(el, selector).map((part) => part.textContent);
const at = (part: HTMLElement) => Number(Number(part.style.getPropertyValue('--at')).toFixed(2));
const share = (value: string) => Number(parseFloat(value).toFixed(2));
/** A runway whose answer keeps the place of the aircraft, as a block does: every move draws it again. */
function mount(first: RunwayItem, options?: Parameters<typeof drawRunway>[3]) {
  const el = document.createElement('figure');
  document.body.replaceChildren(el);
  const state = { p: first, sent: [] as number[] };
  const act: RunwayAct = {
    mark(mark) {
      state.sent.push(mark);
      state.p = { ...state.p, mark };
      drawRunway(el, state.p, act, options);
    },
  };
  drawRunway(el, first, act, options);
  return { el, state, act };
}
const draw = (p: RunwayItem) => {
  const el = document.createElement('figure');
  document.body.replaceChildren(el);
  drawRunway(el, p);
  return el;
};
const key = (el: Element, name: string, more: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more });
  one(el, '.runway-input').dispatchEvent(event);
  return event.defaultPrevented;
};
/** A pointer on the strip, which is 300 wide from 100. */
function pointer(el: HTMLElement) {
  const strip = one(el, '.runway-strip');
  let held = false;
  strip.setPointerCapture = () => void (held = true);
  strip.hasPointerCapture = () => held;
  strip.getBoundingClientRect = () => ({ left: 100, width: 300 }) as DOMRect;
  return (type: string, clientX: number, more: Record<string, unknown> = {}) => {
    const event = Object.assign(new MouseEvent(type, { bubbles: true, cancelable: true, clientX }), { pointerId: 1, isPrimary: true, ...more });
    strip.dispatchEvent(event);
    return event;
  };
}

test('a name, how long it is, the strip, its rows and a scale', () => {
  const el = draw(takeoff);
  expect(el.classList.contains('runway')).toBe(true);
  expect(Array.from(el.children, (child) => child.className)).toEqual(['runway-head', 'runway-plot', 'runway-said']);
  expect(texts(el, '.runway-head > *')).toEqual(['Takeoff from runway 26', '5,850 ft']);
  const plot = one(el, '.runway-plot');
  expect(Array.from(plot.children, (child) => child.className)).toEqual(['runway-names', 'runway-strip', 'runway-rows', 'runway-axis', 'runway-here']);
  // Distances grow from left to right on a page that reads the other way too.
  expect(plot.dir).toBe('ltr');
  // The picture is for the eye. The words under it say all of it.
  expect(Array.from(plot.children, (child) => child.getAttribute('aria-hidden'))).toEqual(['true', null, 'true', 'true', 'true']);
  expect(all(el, '.runway-strip > [aria-hidden]').map((part) => part.getAttribute('class'))).toEqual(['runway-road', 'runway-leads', 'runway-plane']);
  expect(one(el, '.runway-said').tagName).toBe('UL');
  expect(texts(el, '.runway-said li')).toEqual(runwayWords(takeoff));
});

test('the pavement is to scale, with its threshold, its numbers and its centerline', () => {
  const el = draw(takeoff);
  const road = one<SVGSVGElement>(el, '.runway-road');
  // A page that lays nothing out is a phone: 320 wide.
  expect(road.getAttribute('viewBox')).toBe('0 0 320 40');
  const pavement = one(road, '.runway-pavement');
  expect([pavement.getAttribute('x'), pavement.getAttribute('width'), pavement.getAttribute('height')]).toEqual(['0', '320', '40']);
  // The near number is read from the approach, and so is the far one from the other side.
  expect(all(road, 'text').map((text) => [text.getAttribute('class'), text.textContent, text.getAttribute('transform')?.split(' ').pop()])).toEqual([
    ['runway-number', '26', 'rotate(90)'],
    ['runway-letter', '', 'rotate(90)'],
    ['runway-number', '08', 'rotate(-90)'],
    ['runway-letter', '', 'rotate(-90)'],
  ]);
  // The landing threshold is a bar across at 400 of 5,850 ft, with an arrow up to it.
  const paint = one(road, '.runway-paint').getAttribute('d') ?? '';
  expect(paint.startsWith('M20.4 3h3v34h-3Z')).toBe(true);
  expect(paint).toContain('l5 4l-5 4');
  expect(one(road, '.runway-center').getAttribute('d')).toMatch(/^M[\d.]+ 20H[\d.]+$/);
  expect(all(road, '[data-none]').map((part) => part.getAttribute('class'))).toEqual(['runway-stopway', 'runway-clearway']);
  expect(one(road, '.runway-hold').getAttribute('d')).toBe('');
});

test('letters of parallel runways stand nearer the threshold than their numbers', () => {
  const el = draw({ ...base, ends: ['16R', '34L'] });
  const [near, nearLetter, far, farLetter] = all(el, '.runway-road text');
  const x = (text: Element) => Number(/translate\(([\d.]+)/.exec(text.getAttribute('transform') ?? '')?.[1]);
  expect([near.textContent, nearLetter.textContent, far.textContent, farLetter.textContent]).toEqual(['16', 'R', '34', 'L']);
  expect(x(nearLetter)).toBeLessThan(x(near));
  expect(x(farLetter)).toBeGreaterThan(x(far));
  // Without numbers there are bars and a centerline.
  const bare = draw(base);
  expect(texts(bare, '.runway-road text')).toEqual(['', '', '', '']);
  expect(one(bare, '.runway-paint').getAttribute('d')).toContain('h9v3h-9Z');
});

test('a stopway, a clearway and a hold-short line are drawn to scale and named', () => {
  const el = draw({ ...base, length: 2400, unit: 'm', stopway: 300, clearway: 600, holdShort: 1200 });
  const road = one(el, '.runway-road');
  // 3,000 m in all: the pavement takes 256 of 320, the stopway 32 more, the clearway 64.
  expect(one(road, '.runway-pavement').getAttribute('width')).toBe('256');
  const stopway = one(road, '.runway-stopway');
  expect([stopway.getAttribute('x'), stopway.getAttribute('width'), stopway.hasAttribute('data-none')]).toEqual(['256', '32', false]);
  expect(one(road, '.runway-chevrons').getAttribute('d')).toMatch(/^(M[\d.]+ 4L[\d.]+ 20L[\d.]+ 36)+$/);
  const clearway = one(road, '.runway-clearway');
  expect([clearway.getAttribute('x'), clearway.getAttribute('width')]).toEqual(['256.75', '62.5']);
  // Two solid lines where to stop, at 1,200 of 3,000 m, and two dashed ones behind them.
  expect(one(road, '.runway-paint').getAttribute('d')).toContain('M128 2h1.6v36h-1.6ZM131.2 2h1.6v36h-1.6Z');
  expect(one(road, '.runway-hold').getAttribute('d')).toBe('M135.2 2v36M138.4 2v36');
  expect(all(el, '.runway-name').map((name) => [name.children[0].textContent, name.children[1].textContent])).toEqual([
    ['Hold short', '1,200 m'],
    ['Stopway', '300 m'],
    ['Clearway', '600 m'],
  ]);
  // Their lines stop at the strip. Only a mark of the answer goes across.
  expect(all(el, '.runway-leads > span').map((lead) => [at(lead), lead.hasAttribute('data-across')])).toEqual([[40, false], [85, false], [90, false]]);
});

test('a short runway keeps what there is room for', () => {
  // 500 of 5,000 ft is 32 pixels of pavement: no numbers and no bars, only a centerline.
  const el = draw({ ...base, length: 500, ends: ['09', '27'], spans: [[0, 5000, 'Far', 'signal']] });
  expect(one(el, '.runway-pavement').getAttribute('width')).toBe('32');
  expect(texts(el, '.runway-road text')).toEqual(['', '', '', '']);
  expect([one(el, '.runway-paint').getAttribute('d'), one(el, '.runway-center').getAttribute('d')]).toEqual(['', 'M7 20H25']);
  // And on fewer pixels still, none.
  expect(one(draw({ ...base, length: 500, displaced: 300, spans: [[0, 5000, 'Far', 'signal']] }), '.runway-center').getAttribute('d')).toBe('');
});

test('each span is a bar on a row of its own, to scale, with its name and its length', () => {
  const el = draw(takeoff);
  const rows = all(el, '.runway-spans > .runway-row');
  expect(rows.map((row) => texts(row, '.runway-word > *'))).toEqual([['Ground roll', '1,815 ft'], ['To clear 50 ft', '1,400 ft']]);
  const bars = rows.map((row) => one(row, '.runway-bar'));
  expect(bars.map((bar) => [share(bar.style.marginLeft), share(bar.style.width), bar.getAttribute('data-paint')])).toEqual([
    [0, 31.03, 'good'],
    [31.03, 23.93, 'warn'],
  ]);
  // A color of its own is the color itself.
  const own = draw({ ...base, spans: [[0, 4000, 'A long way', '#102030']] });
  const bar = one(own, '.runway-bar');
  expect([bar.getAttribute('data-paint'), bar.style.backgroundColor]).toEqual(['own', 'rgb(16, 32, 48)']);
  // Its words are on it where they fit, in a color that reads there.
  const word = one(own, '.runway-word');
  expect([word.getAttribute('data-side'), word.style.color]).toEqual(['in', 'rgb(255, 255, 255)']);
});

test('a name that says its own number keeps it, and one that says another gets its own', () => {
  const el = draw({
    ...base,
    spans: [[0, 1000, 'Over 50 ft', 'signal'], [0, 2000, 'To V1', 'signal'], [0, 3000, 'Ground roll 3,000 ft', 'signal'], [0, 4000, '', 'signal'], [1000, 2500, 'Rolls for 1500', 'signal'], [1000, 2600, 'Stops by 2,600 ft', 'signal']],
    marks: [[2300, 'Decision point (V1)'], [4000, '1,850 ft to go'], [5000, 'Taxiway B2 at 5,000 ft'], [5850, '']],
  });
  // The height of an obstacle is no length along the runway: the bar still says how long it is.
  expect(all(el, '.runway-spans .runway-word').map((word) => word.children[1].textContent)).toEqual(['1,000 ft', '2,000 ft', '', '4,000 ft', '', '']);
  expect(all(el, '.runway-name').map((name) => name.children[1].textContent)).toEqual(['2,300 ft', '4,000 ft', '', '5,850 ft']);
  // Counted from a displaced threshold, the number a name says is counted from there too.
  const landing = draw({ ...base, displaced: 430, from: 'threshold', marks: [[1430, 'Aiming point, 1,000 ft'], [2430, 'Taxiway A']] });
  expect(all(landing, '.runway-name').map((name) => [name.children[0].textContent, name.children[1].textContent])).toEqual(
    expect.arrayContaining([['Aiming point, 1,000 ft', ''], ['Taxiway A', '2,000 ft']])
  );
});

test('the words of a bar go where there is room', () => {
  expect(besideBar(0, 200, 100, 320)).toBe('in');
  expect(besideBar(0, 100, 100, 320)).toBe('after');
  expect(besideBar(200, 300, 100, 320)).toBe('before');
  expect(besideBar(100, 250, 200, 320)).toBe('above');
  // What is left is striped, so its words stay off it.
  expect(besideBar(0, 200, 100, 320, false)).toBe('after');
  const el = draw({ ...base, spans: [[0, 5000, 'Roll', 'good'], [0, 600, 'Short', 'info'], [5000, 5850, 'Last', 'bad'], [2000, 4000, 'A name that is much too long to stand on or beside its bar', 'warn']] });
  expect(all(el, '.runway-spans .runway-word').map((word) => [word.getAttribute('data-side'), word.getAttribute('data-on')])).toEqual([
    ['in', 'good'],
    ['after', null],
    ['before', null],
    ['above', null],
  ]);
});

test('each mark is a line across the runway with its name above', () => {
  const el = draw({ ...takeoff, marks: [[2925, 'Abort point: half the runway', 'bad'], [5850, 'End'], [1000, 'Rotate', '#102030']] });
  expect(all(el, '.runway-name').map((name) => [name.children[0].textContent, name.children[1].textContent])).toEqual([
    ['Abort point: half the runway', '2,925 ft'],
    ['End', '5,850 ft'],
    ['Rotate', '1,000 ft'],
    ['Displaced threshold', '400 ft'],
  ]);
  const leads = all(el, '.runway-leads > span');
  expect(leads.map((lead) => [at(lead), lead.hasAttribute('data-across'), lead.getAttribute('data-paint'), lead.style.backgroundColor])).toEqual([
    [50, true, 'bad', ''],
    [100, true, null, ''],
    [17.09, true, 'own', 'rgb(16, 32, 48)'],
    [6.84, false, null, ''],
  ]);
  // Every name has a lane, and the room above the strip holds them all.
  const names = all(el, '.runway-name');
  expect(names.every((name) => name.style.getPropertyValue('--x') !== '' && name.style.getPropertyValue('--up') !== '')).toBe(true);
  expect(leads.map((lead) => lead.style.getPropertyValue('--up'))).toEqual(names.map((name) => name.style.getPropertyValue('--up')));
  expect(Number(one(el, '.runway-names').style.getPropertyValue('--tall'))).toBeGreaterThanOrEqual(19);
  // A mark of the answer at the threshold says it, so the host does not say it again.
  const said = draw({ ...base, displaced: 400, holdShort: 4000, marks: [[400, 'Threshold'], [4000, 'Hold here']] });
  expect(texts(said, '.runway-name > span')).toEqual(['Threshold', 'Hold here']);
});

test('names never cover each other, and no line runs through a name', () => {
  const clear = (names: { at: number; width: number }[], room: number) => {
    const spots = runwayLanes(names, room);
    names.forEach((a, i) => {
      const [left, right] = [spots[i].left, spots[i].left + Math.min(room, a.width)];
      // It stays above the strip.
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(room + 1e-9);
      names.forEach((b, j) => {
        if (i === j) return;
        const [l, r] = [spots[j].left, spots[j].left + Math.min(room, b.width)];
        if (spots[i].lane === spots[j].lane) expect(right <= l || r <= left, `${i} and ${j} share a lane`).toBe(true);
        // The line of a higher name comes down past the lower one.
        if (spots[j].lane > spots[i].lane) expect(b.at <= left + 1 || b.at >= right - 1, `the line of ${j} through ${i}`).toBe(true);
      });
    });
    return spots;
  };
  // One name is over its place.
  expect(runwayLanes([{ at: 160, width: 100 }], 320)).toEqual([{ left: 110, lane: 0 }]);
  // At an end it stops there.
  expect(runwayLanes([{ at: 0, width: 100 }, { at: 320, width: 80 }], 320)).toEqual([{ left: 0, lane: 0 }, { left: 240, lane: 0 }]);
  // Two that are close turn away from each other and share a lane.
  expect(clear([{ at: 150, width: 100 }, { at: 170, width: 100 }], 320)).toEqual([{ left: 50, lane: 0 }, { left: 170, lane: 0 }]);
  // The order they were given in does not matter.
  expect(clear([{ at: 170, width: 100 }, { at: 150, width: 100 }], 320)).toEqual([{ left: 170, lane: 0 }, { left: 50, lane: 0 }]);
  // The same place twice: side by side.
  expect(clear([{ at: 160, width: 60 }, { at: 160, width: 60 }], 320)).toEqual([{ left: 100, lane: 0 }, { left: 160, lane: 1 }]);
  // A wide one over a narrow one goes above it.
  const [wide, narrow] = clear([{ at: 160, width: 300 }, { at: 100, width: 40 }], 320);
  expect([wide.lane, narrow.lane]).toEqual([1, 0]);
  // Many in a row.
  const row = clear([0, 40, 86, 95, 144, 202, 259, 288].map((at) => ({ at, width: 96 })), 288);
  expect(new Set(row.map(({ lane }) => lane)).size).toBeGreaterThan(1);
  clear([10, 20, 30, 40, 50, 60].map((at) => ({ at, width: 70 })), 320);
  clear([300, 305, 310, 315].map((at) => ({ at, width: 90 })), 320);
  expect(runwayLanes([], 320)).toEqual([]);
  // A name wider than the page is as wide as the page.
  expect(runwayLanes([{ at: 100, width: 900 }], 320)).toEqual([{ left: 0, lane: 0 }]);
});

test('a long name takes two lines', () => {
  const el = draw({ ...base, marks: [[2000, 'A name that is far too long to stand on one line above a runway on a phone'], [5000, 'End']] });
  const [long, short] = all(el, '.runway-name');
  expect([long.hasAttribute('data-wrap'), short.hasAttribute('data-wrap')]).toEqual([true, false]);
  expect(Number(long.style.getPropertyValue('--w'))).toBeLessThanOrEqual(320);
  // Its lane is as high as two lines.
  expect(Number(one(el, '.runway-names').style.getPropertyValue('--tall'))).toBeGreaterThanOrEqual(34);
});

test('the condition of each third, in its color and in words', () => {
  const el = draw({ ...base, thirds: [6, 4, 1] });
  expect([one(el, '.runway-note').textContent, one(el, '.runway-note').hidden]).toEqual(['Runway condition by thirds', false]);
  expect(all(el, '.runway-third').map((third) => [third.children[0].textContent, third.children[1].textContent, third.getAttribute('data-paint')])).toEqual([
    ['6', 'Dry', 'good'],
    ['4', 'Good to medium', 'warn'],
    ['1', 'Poor', 'bad'],
  ]);
  const codes = (thirds: RunwayItem['thirds']) => all(draw({ ...base, thirds }), '.runway-third').map((third) => `${third.children[1].textContent}: ${third.getAttribute('data-paint')}`);
  expect(codes([5, 3, 2])).toEqual(['Good: good', 'Medium: warn', 'Medium to poor: bad']);
  expect(codes([0, 0, 0])).toEqual(['Nil: bad', 'Nil: bad', 'Nil: bad']);
  // They lie under the pavement, not under what is beyond it.
  const band = one(draw({ ...base, length: 2400, stopway: 600, thirds: [5, 5, 5] }), '.runway-thirds');
  expect([share(band.style.marginLeft), share(band.style.width)]).toEqual([0, 80]);
  const none = draw(base);
  expect([one(none, '.runway-note').hidden, one(none, '.runway-thirds').hidden, all(none, '.runway-third')]).toEqual([true, true, []]);
});

test('what remains is said in words, and whether it keeps the margin', () => {
  const spans: RunwayItem['spans'] = [[0, 3000, 'Used', 'signal']];
  const p: RunwayItem = { ...base, length: 5000, spans, remaining: true };
  // Without a margin nothing says how good it is.
  expect(runwayRemaining(p)).toEqual({ from: 3000, to: 5000, left: 2000, tone: undefined, text: '2,000 ft remaining', more: '' });
  // A share of the distance used: half of 3,000 ft is 1,500 ft.
  expect(runwayRemaining({ ...p, margin: 0.5 })).toMatchObject({ tone: 'good', more: 'keeps the 50% margin of 1,500 ft' });
  expect(runwayRemaining({ ...p, margin: 0.8 })).toMatchObject({ tone: 'warn', more: 'less than the 80% margin of 2,400 ft' });
  // Above 1 it is a distance. Just enough is enough.
  expect(runwayRemaining({ ...p, margin: 2000 })).toMatchObject({ tone: 'good', more: 'keeps the 2,000 ft margin' });
  expect(runwayRemaining({ ...p, margin: 2001 })).toMatchObject({ tone: 'warn', more: 'less than the 2,001 ft margin' });
  // Past the end is bad with any margin and with none.
  expect(runwayRemaining({ ...p, spans: [[0, 5200, 'Used', 'signal']] })).toEqual({ from: 5000, to: 5200, left: -200, tone: 'bad', text: '200 ft past the end', more: '' });
  expect(runwayRemaining({ ...p, spans: [[0, 5200, 'Used', 'signal']], margin: 0.15 })).toMatchObject({ tone: 'bad', more: '' });
  // The last span is the one that reaches furthest.
  expect(runwayRemaining({ ...p, spans: [[0, 4000, 'a', 'signal'], [0, 1000, 'b', 'signal']] })).toMatchObject({ left: 1000 });
  // A hold-short line is where it ends.
  expect(runwayRemaining({ ...p, holdShort: 3500 })).toMatchObject({ to: 3500, left: 500, text: '500 ft remaining before the hold-short line' });
  expect(runwayRemaining({ ...p, holdShort: 2500 })).toMatchObject({ tone: 'bad', text: '500 ft past the hold-short line' });
  // The share is of what is used from the threshold.
  expect(runwayRemaining({ ...p, displaced: 1000, from: 'threshold', margin: 0.5 })).toMatchObject({ left: 2000, tone: 'good', more: 'keeps the 50% margin of 1,000 ft' });
  // With no span all of it remains.
  expect(runwayRemaining({ ...base, remaining: true })).toMatchObject({ from: 0, to: 5850, text: '5,850 ft remaining' });
  expect(runwayRemaining(base)).toBeUndefined();

  const el = draw({ ...p, margin: 0.8 });
  const rest = one(el, '.runway-rest');
  expect([rest.hidden, rest.getAttribute('data-tone')]).toEqual([false, 'warn']);
  expect(texts(rest, '.runway-word > :not(i)')).toEqual(['2,000 ft remaining', 'less than the 80% margin of 2,400 ft']);
  // Not by its color alone: a sign stands before the words.
  expect(one(rest, '.runway-word i svg')).not.toBeNull();
  const bar = one(rest, '.runway-bar');
  expect([share(bar.style.marginLeft), share(bar.style.width), bar.getAttribute('data-paint')]).toEqual([60, 40, 'warn']);
  expect(one(draw(base), '.runway-rest').hidden).toBe(true);
  const plain = one(draw(p), '.runway-rest');
  expect([plain.getAttribute('data-tone'), one(plain, '.runway-word i').childElementCount, one(plain, '.runway-bar').getAttribute('data-paint')]).toEqual(['', 0, 'muted']);
});

test('a scale of round distances, with the unit once', () => {
  const el = draw(takeoff);
  const numbers = all(el, '.runway-numbers > span');
  expect(numbers.map((number) => number.children[0].textContent)).toEqual(['0', '1,000', '2,000', '3,000', '4,000', '5,000']);
  expect(numbers.map(at)).toEqual([0, 17.09, 34.19, 51.28, 68.38, 85.47]);
  expect(all(el, '.runway-ticks > span').map(at)).toEqual(numbers.map(at));
  expect(all(el, '.runway-grid > span').map(at)).toEqual(numbers.map(at));
  expect(numbers.every((number) => number.children[1].textContent === ' ft')).toBe(true);
  const shown = numbers.filter((number) => !number.hasAttribute('data-off'));
  expect(shown.filter((number) => number.hasAttribute('data-last'))).toEqual([shown[shown.length - 1]]);
  // On a narrow page numbers are left out before any covers another.
  Object.defineProperty(one(el, '.runway-strip'), 'clientWidth', { value: 150 });
  drawRunway(el, takeoff);
  expect(one(el, '.runway-road').getAttribute('viewBox')).toBe('0 0 150 40');
  expect(numbers.map((number) => number.hasAttribute('data-off'))).toEqual([false, true, false, true, false, true]);
  expect(numbers.map((number) => number.hasAttribute('data-last'))).toEqual([false, false, false, false, true, false]);
  // The picture reaches as far as what is measured.
  const past = all(draw({ ...base, length: 1200, spans: [[0, 1350, 'Over', 'bad']] }), '.runway-numbers > span');
  expect(past[past.length - 1].children[0].textContent).toBe('1,250');
  expect(one(draw({ ...base, length: 1200, spans: [[0, 1350, 'Over', 'bad']] }), '.runway-pavement').getAttribute('width')).toBe('284.4');
});

test('distances from the threshold are written from there', () => {
  const p: RunwayItem = { ...base, displaced: 400, from: 'threshold', spans: [[400, 1740, 'Landing', 'signal'], [0, 400, 'Before', 'muted']], marks: [[1400, 'Aim']], holdShort: 4400, mark: 1400 };
  const el = draw(p);
  expect(all(el, '.runway-name').map((name) => name.children[1].textContent)).toEqual(['1,000 ft', '400 ft', '4,000 ft']);
  // Zero of the scale is at the threshold, 400 of 5,850 ft along.
  const zero = all(el, '.runway-numbers > span')[0];
  expect([zero.children[0].textContent, at(zero)]).toEqual(['0', 6.84]);
  expect(texts(el, '.runway-here > *')).toEqual(['1,000 ft from the threshold', '3,000 ft remaining']);
  expect(runwayPlace(p, 200)).toBe('200 ft before the threshold, 4,200 ft remaining');
  expect(runwayPlace(p, 5000)).toBe('4,600 ft from the threshold, 600 ft past the hold-short line');
  expect(describeRunway(p)).toBe(
    'Runway: Runway, 5,850 ft long, threshold displaced 400 ft, distances from the threshold; Before from -400 to 0 ft; Aim at 1,000 ft; Landing to 1,340 ft; Hold short at 4,000 ft; Aircraft at 1,000 ft from the threshold, 3,000 ft remaining.'
  );
});

test('the aircraft is where it is, and words under the scale say so', () => {
  const el = draw({ ...base, mark: 2925 });
  const plane = one(el, '.runway-plane');
  expect([plane.hidden, at(plane)]).toEqual([false, 50]);
  expect(one(plane, 'svg path').getAttribute('d')).toMatch(/^M11\.5 0C/);
  expect(texts(el, '.runway-here > *')).toEqual(['2,925 ft from the start', '2,925 ft remaining']);
  expect(at(one(el, '.runway-here'))).toBe(50);
  // Nobody moves it: there is no slider.
  expect(one(el, 'input')).toBeNull();
  expect(one(el, '.runway-strip').hasAttribute('data-slide')).toBe(false);
  const none = draw(base);
  expect([one(none, '.runway-plane').hidden, one(none, '.runway-here').hidden]).toEqual([true, true]);
  // On the stopway it is past the end.
  expect(runwayPlace({ ...base, stopway: 300 }, 6000)).toBe('6,000 ft from the start, 150 ft past the end');
});

test('an aircraft to move is a slider that says where it is', () => {
  const { el } = mount(takeoff);
  const input = one<HTMLInputElement>(el, '.runway-input');
  expect([input.type, input.min, input.max, input.value]).toEqual(['range', '0', '5850', '2925']);
  expect(input.getAttribute('aria-label')).toBe('Takeoff from runway 26');
  expect(input.getAttribute('aria-valuetext')).toBe('2,925 ft from the start, 2,925 ft remaining');
  expect(input.disabled).toBe(false);
  expect(input.parentElement).toBe(one(el, '.runway-strip'));
  expect(one(el, '.runway-strip').hasAttribute('data-slide')).toBe(true);
  // The stopway is part of where it can stand.
  expect(one<HTMLInputElement>(mount({ ...takeoff, stopway: 300 }).el, '.runway-input').max).toBe('6150');
  // Without a function to tell there is nothing to move.
  const el2 = draw(takeoff);
  expect(one(el2, 'input')).toBeNull();
});

test('keys move it by a step, by ten, and to the ends', () => {
  const { el, state } = mount(takeoff);
  expect(key(el, 'ArrowRight')).toBe(true);
  expect(key(el, 'ArrowUp')).toBe(true);
  expect(key(el, 'ArrowLeft')).toBe(true);
  expect(key(el, 'ArrowDown')).toBe(true);
  expect(key(el, 'PageUp')).toBe(true);
  expect(key(el, 'PageDown')).toBe(true);
  expect(key(el, 'End')).toBe(true);
  expect(key(el, 'ArrowLeft')).toBe(true);
  expect(key(el, 'Home')).toBe(true);
  // It was between two steps: the first key takes it to the next one that way.
  expect(state.sent).toEqual([2950, 3000, 2950, 2900, 3400, 2900, 5850, 5800, 0]);
  const input = one<HTMLInputElement>(el, '.runway-input');
  expect([input.value, input.getAttribute('aria-valuetext')]).toEqual(['0', '0 ft from the start, 5,850 ft remaining']);
  expect(at(one(el, '.runway-plane'))).toBe(0);
  // At an end the key is still the slider's, and nothing is sent.
  expect(key(el, 'ArrowLeft')).toBe(true);
  expect(key(el, 'Home')).toBe(true);
  // Other keys, and keys of the browser, are left alone.
  expect(key(el, 'a')).toBe(false);
  expect(key(el, 'Tab')).toBe(false);
  expect(key(el, 'ArrowRight', { ctrlKey: true })).toBe(false);
  expect(key(el, 'ArrowRight', { metaKey: true })).toBe(false);
  expect(state.sent).toHaveLength(9);
  // The same in a pure function.
  expect(runwayKey(takeoff, 2925, 'ArrowRight')).toBe(2950);
  expect(runwayKey(takeoff, 2925, 'ArrowLeft')).toBe(2900);
  expect(runwayKey(takeoff, 2950, 'ArrowRight')).toBe(3000);
  expect(runwayKey(takeoff, 5850, 'ArrowRight')).toBeUndefined();
  expect(runwayKey(takeoff, 5850, 'End')).toBeUndefined();
  expect(runwayKey(takeoff, 100, 'PageDown')).toBe(0);
  expect(runwayKey(takeoff, 100, 'Enter')).toBeUndefined();
});

test('steps count from where the reader counts', () => {
  const p: RunwayItem = { ...base, displaced: 430, from: 'threshold', mark: 430, scrub: true, step: 100 };
  expect(runwayStops(p).near(500)).toBe(530);
  expect(runwayStops(p).near(10)).toBe(30);
  expect(runwayStops(p).near(-80)).toBe(0);
  expect(runwayStops(p).near(99999)).toBe(5850);
  expect(runwayStops({ ...base, stopway: 300, step: 0.1 })).toMatchObject({ max: 6150, step: 0.1 });
  expect(runwayStops({ ...base, step: 0.1 }).near(0.30000000000000004)).toBe(0.3);
  const { el, state } = mount(p);
  key(el, 'ArrowLeft');
  key(el, 'Home');
  key(el, 'ArrowRight');
  expect(state.sent).toEqual([330, 0, 30]);
  expect(one(el, '.runway-input').getAttribute('aria-valuetext')).toBe('400 ft before the threshold, 5,820 ft remaining');
});

test('a value set on the slider goes to the nearest step', () => {
  const { el, state } = mount(takeoff);
  const input = one<HTMLInputElement>(el, '.runway-input');
  input.value = '1234';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.value = '1240';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  expect(state.sent).toEqual([1250]);
  expect(input.value).toBe('1250');
});

test('the aircraft follows a pointer along the strip', () => {
  const { el, state } = mount(takeoff);
  const send = pointer(el);
  // Not before it is pressed.
  send('pointermove', 150);
  expect(state.sent).toEqual([]);
  const down = send('pointerdown', 200);
  // A third of the way along 5,850 ft.
  expect(state.sent).toEqual([1950]);
  expect(down.defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(one(el, '.runway-input'));
  send('pointermove', 250);
  // The same step is sent once.
  send('pointermove', 251);
  send('pointermove', 900);
  send('pointermove', -50);
  expect(state.sent).toEqual([1950, 2950, 5850, 0]);
  expect(at(one(el, '.runway-plane'))).toBe(0);
});

test('only the main button of the first pointer moves it', () => {
  const { el, state } = mount(takeoff);
  const send = pointer(el);
  send('pointerdown', 200, { isPrimary: false });
  one(el, '.runway-strip').dispatchEvent(Object.assign(new MouseEvent('pointerdown', { bubbles: true, clientX: 200, button: 2 }), { pointerId: 1, isPrimary: true }));
  send('pointermove', 250);
  expect(state.sent).toEqual([]);
});

test('switched off, it shows where the aircraft is and takes nothing', () => {
  const { el, state } = mount(takeoff, { disabled: true });
  const input = one<HTMLInputElement>(el, '.runway-input');
  expect(input.disabled).toBe(true);
  expect(one(el, '.runway-strip').hasAttribute('data-slide')).toBe(false);
  const send = pointer(el);
  send('pointerdown', 200);
  send('pointermove', 250);
  expect(state.sent).toEqual([]);
  expect(texts(el, '.runway-here > *')).toEqual(['2,925 ft from the start', '2,925 ft remaining']);
});

test('every frame goes into the same elements', () => {
  const { el, act } = mount(takeoff);
  const kept = [el, ...all(el, '.runway-head, .runway-plot, .runway-strip, .runway-road, .runway-pavement, .runway-plane, .runway-input, .runway-rows, .runway-axis, .runway-here, .runway-said, .runway-row, .runway-third, .runway-name, .runway-leads > span')];
  expect(kept.length).toBeGreaterThan(20);
  one<HTMLInputElement>(el, '.runway-input').focus();
  const next: RunwayItem = {
    ...takeoff,
    label: 'Takeoff, heavy',
    spans: [[0, 2400, 'Ground roll', 'warn'], [2400, 4300, 'To clear 50 ft', 'bad']],
    marks: [[2000, 'Abort point'], [5850, 'End']],
    thirds: [6, 4, 1],
    mark: 900,
  };
  drawRunway(el, next, act);
  expect(kept.every((part) => part.isConnected)).toBe(true);
  expect(document.activeElement).toBe(one(el, '.runway-input'));
  // And they say the new item.
  expect(texts(el, '.runway-head > *')).toEqual(['Takeoff, heavy', '5,850 ft']);
  expect(all(el, '.runway-spans .runway-bar').map((bar) => [share(bar.style.width), bar.getAttribute('data-paint')])).toEqual([[41.03, 'warn'], [32.48, 'bad']]);
  expect(texts(el, '.runway-third > b')).toEqual(['6', '4', '1']);
  expect(all(el, '.runway-name').map((name) => name.children[1].textContent)).toEqual(['2,000 ft', '5,850 ft', '400 ft']);
  expect(one<HTMLInputElement>(el, '.runway-input').value).toBe('900');
  expect(at(one(el, '.runway-plane'))).toBe(15.38);
  expect(texts(el, '.runway-said li')).toEqual(runwayWords(next));
});

test('a very different runway in the same element', () => {
  const { el, act, state } = mount({ ...takeoff, remaining: true, margin: 0.15, stopway: 300, clearway: 600, holdShort: 4000 });
  const [road, strip] = [one(el, '.runway-road'), one(el, '.runway-strip')];
  drawRunway(el, { label: 'Strip', length: 900, unit: 'm' }, act);
  expect([one(el, '.runway-road'), one(el, '.runway-strip')]).toEqual([road, strip]);
  expect(texts(el, '.runway-head > *')).toEqual(['Strip', '900 m']);
  expect(all(el, '.runway-name, .runway-leads > span, .runway-spans > *, .runway-third, input')).toEqual([]);
  expect(['rest', 'thirds', 'note', 'plane', 'here'].map((name) => one(el, '.runway-' + name).hidden)).toEqual([true, true, true, true, true]);
  expect(texts(el, '.runway-road text')).toEqual(['', '', '', '']);
  expect(all(el, '.runway-road [data-none]').map((part) => part.getAttribute('class'))).toEqual(['runway-stopway', 'runway-clearway']);
  expect([one(el, '.runway-hold').getAttribute('d'), one(el, '.runway-chevrons').getAttribute('d')]).toEqual(['', '']);
  expect(one(el, '.runway-names').style.getPropertyValue('--tall')).toBe('0');
  expect(texts(el, '.runway-said li')).toEqual(['Runway, 900 m long']);
  // A pointer on it moves nothing now.
  const send = pointer(el);
  send('pointerdown', 200);
  send('pointermove', 250);
  expect(state.sent).toEqual([]);
  // And back again.
  drawRunway(el, takeoff, act);
  expect(one(el, '.runway-road')).toBe(road);
  expect(one<HTMLInputElement>(el, '.runway-input').value).toBe('2925');
  expect(all(el, '.runway-name')).toHaveLength(3);
});

test('all of it in words, in order of distance', () => {
  expect(describeRunway(takeoff)).toBe(
    'Takeoff from runway 26: Runway 26/08, 5,850 ft long, threshold displaced 400 ft; Ground roll to 1,815 ft; Abort point: half the runway at 2,925 ft; To clear 50 ft from 1,815 to 3,215 ft; End at 5,850 ft; Condition by thirds: 5 good, 5 good, 3 medium; Aircraft at 2,925 ft from the start, 2,925 ft remaining.'
  );
  expect(describeRunway(base)).toBe('Runway: Runway, 5,850 ft long.');
  expect(runwayWords({ ...base, length: 2400, unit: 'm', ends: ['09L', '27R'], spans: [[0, 2550, '', 'warn']], marks: [[100, '']], remaining: true, margin: 300, stopway: 300, clearway: 600, holdShort: 2000 })).toEqual([
    'Runway 09L/27R, 2,400 m long',
    'Mark at 100 m',
    'Distance to 2,550 m',
    '550 m past the hold-short line',
    'Hold short at 2,000 m',
    'Stopway of 300 m beyond the end',
    'Clearway of 600 m beyond the end',
  ]);
  // Small numbers keep four digits, large ones their thousands.
  expect(describeRunway({ label: 'Model', length: 3.2, unit: 'km', mark: 1.23456 })).toBe('Model: Runway, 3.2 km long; Aircraft at 1.235 km from the start, 1.965 km remaining.');
  expect(describeRunway({ label: 'Long', length: 16000.4, unit: 'ft' })).toBe('Long: Runway, 16,000.4 ft long.');
});

test('odd items that passed the host are drawn without a throw', () => {
  const odd: RunwayItem[] = [
    { label: 'x', length: 0.001, unit: 'mm' },
    { label: 'x', length: 1e6, unit: 'ft', mark: 1e6, scrub: true, step: 50 },
    { label: 'x', length: 100, unit: 'ft', spans: [[-900, -800, 'a', 'paper'], [900, 1000, 'b', 'tint']], marks: [[-900, ''], [1000, '']] },
    { label: 'x', length: 100, unit: 'ft', displaced: 99.999, from: 'threshold', remaining: true, margin: 1e6 },
    { label: 'x', length: 100, unit: 'ft', marks: Array.from({ length: 8 }, () => [50, 'The same place and a long name for it, eight times over'] as const) },
    { label: 'x', length: 100, unit: 'ft', thirds: [0, 0, 0], holdShort: 0.001, stopway: 1e6, clearway: 1e6 },
  ];
  for (const p of odd) {
    const { el, state } = mount(p);
    drawRunway(el, takeoff);
    drawRunway(el, p);
    expect(describeRunway(p).startsWith('x: Runway, ')).toBe(true);
    expect(state.sent).toEqual([]);
  }
});

test('the style sheet is scoped to the runway, and covers every reader', () => {
  const rules = runwayStyles.split('\n').filter((line) => /^[^\s@}/]/.test(line));
  expect(rules.length).toBeGreaterThan(40);
  for (const rule of rules) expect(rule.startsWith('.tp-answer-ui-view .runway'), rule).toBe(true);
  for (const rule of runwayStyles.split('\n').filter((line) => /^\s+\.tp-/.test(line)))
    expect(rule.trimStart().startsWith('.tp-answer-ui-view .runway'), rule).toBe(true);
  expect(runwayStyles).toContain('@media (forced-colors: active)');
  expect(runwayStyles).toContain('@media (prefers-reduced-motion: no-preference)');
  // Nothing moves outside the rule for readers who have not asked for less motion.
  expect(runwayStyles.split('@media (prefers-reduced-motion: no-preference)')[0]).not.toMatch(/transition|animation/);
  // Only the theme's own paints.
  const paints = new Set(runwayStyles.match(/--tp-answer-ui-[a-z-]+/g));
  expect([...paints].sort()).toEqual(['bad', 'good', 'info', 'ink', 'line', 'mark', 'muted', 'on-mark', 'paper', 'sans', 'signal', 'tint', 'warn'].map((name) => `--tp-answer-ui-${name}-used`));
  // The strip is tall enough to touch, and a row is at least 24 pixels.
  expect(runwayStyles).toMatch(/runway-strip \{[^}]*height: 40px/);
  expect(runwayStyles).toMatch(/runway-row \{[^}]*min-height: 24px/);
  // Nothing depends on a pointer that hovers.
  expect(runwayStyles).not.toContain(':hover');
});
