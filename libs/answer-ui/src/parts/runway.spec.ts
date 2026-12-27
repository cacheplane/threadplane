import external from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { expect, test } from 'vitest';
import * as z from 'zod';
import type { RunwayItem } from '../view/runway.js';
import { acceptsRunwayMark, checkRunway, runwayAttributes, runwayFields, runwayGuest, runwayLongest, runwayMost } from './runway.js';
import { guest, record } from './try-guest.js';

const shape = guest(runwayGuest);
const keep = (at: number) => at;
const whole = z.strictObject(runwayFields);
/** What the guest makes of the props a model wrote. It has to pass the host as well. */
function item(props: Record<string, unknown>, handlers: Parameters<typeof shape>[1] = {}) {
  const { rest } = shape(props, handlers);
  const parsed = whole.parse(rest) as RunwayItem;
  expect(checkRunway(parsed)).toBeUndefined();
  return rest;
}
const refused = (props: Record<string, unknown>) => {
  try {
    shape(props);
  } catch (e) {
    return (e as Error).message;
  }
  return undefined;
};
const takeoff = {
  label: 'Takeoff from runway 26',
  name: '26',
  length: 5850,
  unit: 'ft',
  spans: [[0, 1815, 'Ground roll', 'good'], [1815, 3215, 'To clear 50 ft', 'warn']],
  marks: [[2925, 'Abort point: half the runway'], [5850, 'End']],
  thirds: [5, 5, 3],
  displaced: 400,
  mark: 2925,
};

test('the props of the contract become the fields of the item', () => {
  expect(item(takeoff, { onMark: keep })).toEqual({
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
  });
  // Every prop of the contract is one a model may write.
  for (const name of ['label', 'name', 'length', 'unit', 'spans', 'marks', 'remaining', 'margin', 'displaced', 'from', 'stopway', 'clearway', 'thirds', 'holdShort', 'mark', 'step', 'onMark'])
    expect(runwayAttributes, name).toContain(name);
  expect(new Set(runwayAttributes).size).toBe(runwayAttributes.length);
});

test('a length is all it needs', () => {
  expect(item({ length: 3000 })).toEqual({ label: 'Runway', length: 3000, unit: 'ft' });
  // Its number names it where nothing else does.
  expect(item({ length: 3000, name: '08L' })).toMatchObject({ label: 'Runway 08L' });
  expect(item({ title: '  Landing  ', len: 900, units: 'm' })).toEqual({ label: 'Landing', length: 900, unit: 'm' });
  expect(item({ caption: 'x'.repeat(200), runwayLength: 900 }).label).toHaveLength(120);
});

test('a length is a number, or one written with its thousands and its unit', () => {
  expect(item({ length: '5,850' })).toMatchObject({ length: 5850, unit: 'ft' });
  expect(item({ length: '2,400 m' })).toMatchObject({ length: 2400, unit: 'm' });
  expect(item({ tora: '1800.5m' })).toMatchObject({ length: 1800.5, unit: 'm' });
  // A unit that is given wins, and the long names of the two usual ones are shortened.
  expect(item({ length: '2400 m', unit: 'yd' })).toMatchObject({ unit: 'yd' });
  expect([item({ length: 1, unit: 'Feet' }).unit, item({ length: 1, unit: 'meters' }).unit, item({ length: 1, units: 'metre' }).unit]).toEqual(['ft', 'm', 'm']);
  expect(item({ length: 1, unit: 'a very long unit of length' }).unit).toHaveLength(12);
});

test('the number at the near end gives the one at the far end', () => {
  const ends = (name: unknown) => item({ length: 5000, name }).ends;
  expect(ends('26')).toEqual(['26', '08']);
  expect(ends('08')).toEqual(['08', '26']);
  // As it was written: 9 stays 9, and 27 has no zero to take.
  expect(ends(9)).toEqual(['9', '27']);
  expect(ends(36)).toEqual(['36', '18']);
  expect(ends('18')).toEqual(['18', '36']);
  expect(ends('01')).toEqual(['01', '19']);
  // Left there is right here. The middle one stays in the middle.
  expect(ends('26L')).toEqual(['26L', '08R']);
  expect(ends('08r')).toEqual(['08R', '26L']);
  expect(ends('18C')).toEqual(['18C', '36C']);
  // Both ends as they are written. The first is the near one.
  expect(ends('08/26')).toEqual(['08', '26']);
  expect(ends('16R/34L')).toEqual(['16R', '34L']);
  expect(ends('09-27')).toEqual(['09', '27']);
  expect(ends(['9', '27'])).toEqual(['9', '27']);
  expect(ends('RWY 26')).toEqual(['26', '08']);
  // No runway has these numbers, so none is painted.
  for (const name of ['Main', '37', '0', '', null, {}, true]) expect(ends(name), String(name)).toBeUndefined();
  for (const habit of ['runway', 'number', 'id', 'designator', 'ends']) expect(item({ length: 5000, [habit]: '26' }).ends, habit).toEqual(['26', '08']);
  // A heading says the number where no name does. The rest of what it says is for a map.
  expect(item({ length: 5000, heading: 264 }).ends).toEqual(['26', '08']);
  expect(item({ length: 5000, heading: 3 }).ends).toEqual(['36', '18']);
  expect(item({ length: 5000, heading: 264, name: '08' }).ends).toEqual(['08', '26']);
  expect(item({ length: 5000, wind: [270, 12], lights: true, width: 150, direction: 80 })).toEqual({ label: 'Runway 08', ends: ['08', '26'], length: 5000, unit: 'ft' });
});

test('spans in the orders people write them', () => {
  const spans = (list: unknown, more: Record<string, unknown> = {}) => item({ length: 5000, spans: list, ...more }).spans;
  expect(spans([[0, 1815, 'Ground roll', 'good']])).toEqual([[0, 1815, 'Ground roll', 'good']]);
  // Without a paint it is the color of the answer's own marks.
  expect(spans([[0, 1815, 'Ground roll']])).toEqual([[0, 1815, 'Ground roll', 'signal']]);
  // One distance is measured from the start.
  expect(spans([[1815, 'Ground roll', 'warn']])).toEqual([[0, 1815, 'Ground roll', 'warn']]);
  expect(spans([['Go', 0, 3000, '#ABC'], ['Stop', 2500]])).toEqual([[0, 3000, 'Go', '#aabbcc'], [0, 2500, 'Stop', 'signal']]);
  // Backwards is the same stretch.
  expect(spans([[3000, 1000, 'Back']])).toEqual([[1000, 3000, 'Back', 'signal']]);
  expect(spans([['1,815 ft', '3,215 ft', 'Climb']])).toEqual([[1815, 3215, 'Climb', 'signal']]);
  expect(spans([record({ from: 100, to: 600, label: 'A', paint: 'info' }), record({ start: 100, length: 500, name: 'B', color: 'red' }), record({ end: 700, text: 'C', tone: 'success' })])).toEqual([
    [100, 600, 'A', 'info'],
    [100, 600, 'B', 'bad'],
    [0, 700, 'C', 'good'],
  ]);
  // A name is one line of at most so many characters. One that is missing is empty.
  expect(spans([[0, 100, ' a \n b '], [0, 200], [0, 300, 'x'.repeat(200)]])).toEqual([[0, 100, 'a b', 'signal'], [0, 200, '', 'signal'], [0, 300, 'x'.repeat(runwayLongest - 1) + '\u2026', 'signal']]);
  // A word that is no paint is left out.
  expect(spans([[0, 100, 'a', 'sparkly'], [0, 100, 'b', 7]])).toEqual([[0, 100, 'a', 'signal'], [0, 100, 'b', 'signal']]);
  for (const habit of ['bars', 'distances', 'segments', 'sections']) expect(item({ length: 5000, [habit]: [[0, 100, 'a']] }).spans, habit).toEqual([[0, 100, 'a', 'signal']]);
  // None is none.
  for (const none of [[], null, false, '']) expect(item({ length: 5000, spans: none }).spans).toBeUndefined();
  // Nothing long is a place: a mark.
  expect(item({ length: 5000, spans: [[2000, 2000, 'Point', 'bad'], [0, 100, 'a']] })).toMatchObject({ spans: [[0, 100, 'a', 'signal']], marks: [[2000, 'Point', 'bad']] });
  expect(spans(Array.from({ length: runwayMost }, (_, i) => [0, 100 + i, 'x']))).toHaveLength(runwayMost);
});

test('marks in the orders people write them', () => {
  const marks = (list: unknown) => item({ length: 5000, marks: list }).marks;
  expect(marks([[2925, 'Abort point'], [5000, 'End', 'bad']])).toEqual([[2925, 'Abort point'], [5000, 'End', 'bad']]);
  expect(marks([['Half', 2500], 2500, '3,000 ft', [100, 'a', 'green'], [200]])).toEqual([[2500, 'Half'], [2500, ''], [3000, ''], [100, 'a', 'good'], [200, '']]);
  expect(marks([record({ at: 1000, label: 'K', tone: 'warning' }), record({ distance: 2000, name: 'L' }), record({ position: 3000, text: 'M', color: '#123456' })])).toEqual([
    [1000, 'K', 'warn'],
    [2000, 'L'],
    [3000, 'M', '#123456'],
  ]);
  // One mark written without its list, and one place alone.
  expect(marks([2925, 'Abort point'])).toEqual([[2925, 'Abort point']]);
  expect(marks(['Abort point', 2925, 'bad'])).toEqual([[2925, 'Abort point', 'bad']]);
  expect(marks(2500)).toEqual([[2500, '']]);
  // Two places are two marks.
  expect(marks([1000, 2000])).toEqual([[1000, ''], [2000, '']]);
  expect(marks([[100, 'x'.repeat(200)]])).toEqual([[100, 'x'.repeat(runwayLongest - 1) + '\u2026']]);
  for (const habit of ['markers', 'points', 'lines']) expect(item({ length: 5000, [habit]: [[100, 'a']] }).marks, habit).toEqual([[100, 'a']]);
  expect(marks([])).toBeUndefined();
  expect(marks(Array.from({ length: runwayMost }, (_, i) => [i, 'x']))).toHaveLength(runwayMost);
});

test('what remains, and the margin it should keep', () => {
  const base = { length: 5000, spans: [[0, 3000, 'x']] };
  expect(item({ ...base, remaining: true })).toMatchObject({ remaining: true });
  expect(item({ ...base, remaining: false }).remaining).toBeUndefined();
  for (const habit of ['rest', 'left']) expect(item({ ...base, [habit]: true }).remaining, habit).toBe(true);
  // A margin asks for what remains. A share, a share in percent, or a distance.
  expect(item({ ...base, margin: 0.15 })).toMatchObject({ remaining: true, margin: 0.15 });
  expect(item({ ...base, margin: '15%' })).toMatchObject({ remaining: true, margin: 0.15 });
  expect(item({ ...base, buffer: 1000 })).toMatchObject({ remaining: true, margin: 1000 });
  expect(item({ ...base, reserve: '1,000 ft' })).toMatchObject({ margin: 1000 });
  for (const none of [0, -1, 'some', null, true]) expect(item({ ...base, margin: none }), String(none)).not.toHaveProperty('margin');
});

test('a displaced threshold, a stopway and a clearway', () => {
  expect(item({ length: 5850, displaced: 400, stopway: 300, clearway: '600 ft' })).toMatchObject({ displaced: 400, stopway: 300, clearway: 600 });
  for (const habit of ['displacedThreshold', 'threshold', 'displacement']) expect(item({ length: 5850, [habit]: 400 }).displaced, habit).toBe(400);
  // None of it is none of it.
  for (const none of [0, null, false, '']) expect(item({ length: 5850, displaced: none, stopway: none, clearway: none })).toEqual({ label: 'Runway', length: 5850, unit: 'ft' });
  // Declared distances say the same: less to land on, more to stop on, more to climb over.
  expect(item({ tora: 2400, unit: 'm', lda: 2200, asda: 2700, toda: 3000 })).toEqual({ label: 'Runway', length: 2400, unit: 'm', displaced: 200, stopway: 300, clearway: 600 });
  expect(item({ length: 2400, lda: 2400, asda: 2400, toda: 2000 })).toEqual({ label: 'Runway', length: 2400, unit: 'ft' });
  // What is written by name wins.
  expect(item({ length: 2400, displaced: 100, lda: 2200 }).displaced).toBe(100);
});

test('distances from the threshold are kept from the start of the pavement', () => {
  const landing = { length: 5850, displaced: 400, from: 'threshold', spans: [[0, 1340, 'Landing'], [-400, 0, 'Before']], marks: [[1000, 'Aim']], holdShort: 4000, mark: 1000 };
  const { rest, handler } = shape({ ...landing }, { onMark: keep });
  expect(rest).toMatchObject({
    from: 'threshold',
    displaced: 400,
    spans: [[400, 1740, 'Landing', 'signal'], [0, 400, 'Before', 'signal']],
    marks: [[1400, 'Aim']],
    holdShort: 4400,
    mark: 1400,
  });
  // The page sends the number of a step, alone or after a position. The
  // answer gets the place back as it wrote it: step 28 is 1,400 ft along.
  expect(handler?.(28)).toBe(1000);
  expect(handler?.(0, 28)).toBe(1000);
  expect(handler?.(0)).toBe(-400);
  expect(handler?.(117)).toBe(5450);
  for (const wrong of [118, -1, NaN]) expect(handler?.(wrong)).toBeUndefined();
  // Steps count from the threshold. The near end is step 0, however near the first whole step is.
  const odd = shape({ length: 5850, displaced: 430, from: 'threshold', mark: 0 }, { onMark: keep }).handler;
  expect([0, 1, 2, 9, 10, 118].map((n) => odd?.(n))).toEqual([-430, -400, -350, 0, 50, 5420]);
  // A step that is no whole number of thousandths is rounded for the answer.
  const third = shape({ length: 100, unit: 'm', mark: 0, step: 100 / 3 }, { onMark: keep }).handler;
  expect([1, 2, 3].map((n) => third?.(n))).toEqual([33.333, 66.667, 100]);
  for (const [habit, word] of [['origin', 'Threshold'], ['measureFrom', 'landing threshold'], ['reference', 'thr'], ['zero', 'threshold']])
    expect(item({ length: 5850, displaced: 400, [habit]: word }).from, habit).toBe('threshold');
  // From the start is how it is, and without a displaced threshold there is none to count from.
  expect(item({ length: 5850, displaced: 400, from: 'start' })).not.toHaveProperty('from');
  expect(item({ length: 5850, from: 'threshold', marks: [[100, 'a']] })).toEqual({ label: 'Runway', length: 5850, unit: 'ft', marks: [[100, 'a']] });
});

test('the condition of the thirds', () => {
  const thirds = (codes: unknown) => item({ length: 5000, thirds: codes }).thirds;
  expect(thirds([5, 5, 3])).toEqual([5, 5, 3]);
  expect(thirds('5/5/3')).toEqual([5, 5, 3]);
  expect(thirds('6, 4, 0')).toEqual([6, 4, 0]);
  expect(thirds(['5', 4.2, 3])).toEqual([5, 4, 3]);
  // One code is the code of all of it.
  expect(thirds(6)).toEqual([6, 6, 6]);
  expect(thirds([2])).toEqual([2, 2, 2]);
  expect(thirds('3')).toEqual([3, 3, 3]);
  for (const habit of ['condition', 'conditions', 'rcc', 'rwycc', 'codes']) expect(item({ length: 5000, [habit]: [5, 5, 3] }).thirds, habit).toEqual([5, 5, 3]);
  for (const none of [null, false, '']) expect(thirds(none)).toBeUndefined();
});

test('a hold-short line', () => {
  expect(item({ length: 8000, holdShort: 5200 }).holdShort).toBe(5200);
  for (const habit of ['lahso', 'holdshort', 'hold', 'holdLine']) expect(item({ length: 8000, [habit]: '5,200 ft' }).holdShort, habit).toBe(5200);
  for (const none of [null, false, '']) expect(item({ length: 8000, holdShort: none })).not.toHaveProperty('holdShort');
});

test('the aircraft, and the steps a reader moves it in', () => {
  // Shown where it is. Without a function nobody moves it.
  expect(item({ length: 5850, mark: 2925 })).toEqual({ label: 'Runway', length: 5850, unit: 'ft', mark: 2925 });
  expect(shape({ length: 5850, mark: 2925 }).handler).toBeUndefined();
  expect(item({ length: 5850, mark: 2925, step: 100 })).not.toHaveProperty('step');
  for (const habit of ['at', 'position', 'aircraft', 'value']) expect(item({ length: 5850, [habit]: '2,925' }).mark, habit).toBe(2925);
  // It stays on the pavement and the stopway.
  expect(item({ length: 5850, mark: 9999 }).mark).toBe(5850);
  expect(item({ length: 5850, stopway: 300, mark: 9999 }).mark).toBe(6150);
  expect(item({ length: 5850, mark: -5 }).mark).toBe(0);
  // One that can be moved starts where distances do.
  expect(item({ length: 5850 }, { onMark: keep })).toMatchObject({ mark: 0, scrub: true, step: 50 });
  expect(item({ length: 5850, displaced: 400, from: 'threshold' }, { onMark: keep })).toMatchObject({ mark: 400 });
  for (const name of ['onMark', 'onChange', 'onDrag'] as const) {
    const { rest, handler } = shape({ length: 5850, mark: 100 }, { [name]: keep });
    expect([rest.scrub, handler?.(3)], name).toEqual([true, 150]);
  }
  // Fifty feet on a runway in feet. Elsewhere about a hundredth of it, as a number that reads well.
  const step = (props: Record<string, unknown>) => item({ mark: 0, ...props }, { onMark: keep }).step;
  expect(step({ length: 5850 })).toBe(50);
  expect(step({ length: 16000 })).toBe(50);
  expect(step({ length: 800 })).toBe(5);
  expect(step({ length: 2400, unit: 'm' })).toBe(20);
  expect(step({ length: 900, unit: 'm' })).toBe(5);
  expect(step({ length: 3.2, unit: 'km' })).toBe(0.02);
  expect(step({ length: 5850, step: 100 })).toBe(100);
  expect(step({ length: 5850, step: '25 ft' })).toBe(25);
  expect(step({ length: 5850, step: 0 })).toBe(50);
  expect(step({ length: 5850, step: -3 })).toBe(50);
  // Never more stops than a slider has.
  expect(step({ length: 500000, step: 0.001 })).toBe(5);
});

test('data that cannot be drawn truthfully is refused in words', () => {
  expect(refused({})).toBe('runway length: expected the length of the runway in ft, like length={5850}');
  expect(refused({ length: 'long', unit: 'm' })).toBe('runway length: expected the length of the runway in m, like length={5850}');
  expect(refused({ length: 0 })).toBe('runway length: 0 ft cannot be drawn. Write how long the runway is, above 0, like length={5850}');
  expect(refused({ length: -5 })).toMatch(/^runway length: -5 ft cannot be drawn/);
  expect(refused({ length: 2e6 })).toMatch(/^runway length: 2000000 ft cannot be drawn/);
  expect(refused({ length: 5000, displaced: 5000 })).toBe('runway displaced: 5000 ft is not before the end of a runway of 5000 ft. Write how far the threshold lies from the near end');
  expect(refused({ length: 5000, displaced: -1 })).toBe('runway displaced: expected a length in ft, like displaced={400}');
  expect(refused({ length: 5000, stopway: 'some' })).toBe('runway stopway: expected a length in ft, like stopway={300}');
  expect(refused({ length: 5000, clearway: {} })).toBe('runway clearway: expected a length in ft, like clearway={600}');
  expect(refused({ length: 5000, spans: 'x' })).toBe('runway spans: expected a list of [from, to, label], like spans={[[0, 1815, "Ground roll"]]}');
  expect(refused({ length: 5000, spans: [['a', 'b']] })).toBe('runway spans[0]: expected [from, to, label], like spans={[[0, 1815, "Ground roll"]]}');
  expect(refused({ length: 5000, spans: [[0, 100, 'a'], 7] })).toMatch(/^runway spans\[1\]: expected \[from, to, label\]/);
  expect(refused({ length: 5000, spans: [record({ from: 'here', to: 100 })] })).toBe('runway spans[0]: expected a distance in ft, like spans={[[0, 1815, "Ground roll"]]}');
  expect(refused({ length: 5000, spans: Array.from({ length: 9 }, (_, i) => [0, 100 + i, 'x']) })).toBe('runway spans: 9 bars are too many to read. Draw 8 or fewer');
  expect(refused({ length: 5000, marks: {} })).toBe('runway marks: expected a list of [at, label], like marks={[[2925, "Abort point"]]}');
  expect(refused({ length: 5000, marks: [[100, 'a'], ['b', 'c']] })).toBe('runway marks[1]: expected a distance in ft, like marks={[[2925, "Abort point"]]}');
  expect(refused({ length: 5000, marks: Array.from({ length: 9 }, (_, i) => [i, 'x']) })).toBe('runway marks: 9 marks are too many to read. Draw 8 or fewer');
  const codes = 'runway thirds: expected three runway condition codes from 0 (nil) to 6 (dry), like thirds={[5, 5, 3]}';
  for (const thirds of [[5, 5], [5, 5, 7], [5, 5, -1], 'wet', [5, 5, 3, 3], {}, 9]) expect(refused({ length: 5000, thirds }), JSON.stringify(thirds)).toBe(codes);
  expect(refused({ length: 5000, holdShort: 6000 })).toBe('runway holdShort: 6000 ft is not on the runway. Write where the line crosses, like holdShort={4200}');
  expect(refused({ length: 5000, holdShort: 0 })).toMatch(/^runway holdShort: 0 ft is not on the runway/);
  expect(refused({ length: 5000, holdShort: 'x' })).toBe('runway holdShort: expected a distance in ft, like holdShort={4200}');
  // A runway of a few pixels says nothing: most often two units were mixed.
  expect(refused({ length: 5000, spans: [[0, 150000, 'x']] })).toBe(
    'runway: its distances reach from 0 to 150000 ft, too far to draw a runway of 5000 ft to scale. Write every distance in ft'
  );
  expect(refused({ length: 1500, unit: 'm', marks: [[-1e7, 'x']] })).toMatch(/^runway: its distances reach from -10000000 to 1500 m/);
  // Ten times the length is still drawn.
  expect(item({ length: 500, spans: [[0, 5000, 'x']] }).spans).toEqual([[0, 5000, 'x', 'signal']]);
});

test('the host takes the fields of an item, and nothing else', () => {
  const good = item({ ...takeoff, remaining: true, margin: 0.15, stopway: 300, clearway: 600, holdShort: 4000, from: 'threshold' }, { onMark: keep });
  expect(whole.safeParse(good).success).toBe(true);
  const bad: Record<string, unknown>[] = [
    { ...good, label: '' },
    { ...good, label: 'x'.repeat(121) },
    { ...good, ends: ['26'] },
    { ...good, ends: ['26', '37'] },
    { ...good, ends: ['26', '08X'] },
    { ...good, length: 0 },
    { ...good, length: 1e6 + 1 },
    { ...good, unit: '' },
    { ...good, unit: 'x'.repeat(13) },
    { ...good, from: 'start' },
    { ...good, spans: [] },
    { ...good, spans: [[0, 100, 'a']] },
    { ...good, spans: [[0, 100, 'a', 'sparkly']] },
    { ...good, spans: [[0, 100, 'x'.repeat(81), 'good']] },
    { ...good, spans: Array.from({ length: 9 }, () => [0, 100, 'a', 'good']) },
    { ...good, marks: [[100]] },
    { ...good, marks: [[100, 'a', '#12']] },
    { ...good, marks: Array.from({ length: 9 }, () => [100, 'a']) },
    { ...good, remaining: false },
    { ...good, margin: 0 },
    { ...good, displaced: 0 },
    { ...good, stopway: -1 },
    { ...good, clearway: Infinity },
    { ...good, thirds: [5, 5] },
    { ...good, thirds: [5, 5, 7] },
    { ...good, thirds: [5, 5, 2.5] },
    { ...good, holdShort: 0 },
    { ...good, mark: NaN },
    { ...good, scrub: false },
    { ...good, step: 0 },
    { ...good, href: 'https://example.com' },
    { length: 5000, unit: 'ft' },
  ];
  for (const p of bad) expect(whole.safeParse(p).success, JSON.stringify(p).slice(0, 90)).toBe(false);
  // Fields that do not fit together are refused in words.
  const p: RunwayItem = { label: 'Runway', length: 5000, unit: 'ft' };
  expect(checkRunway(p)).toBeUndefined();
  expect(checkRunway({ ...p, displaced: 5000 })).toBe('runway displaced: the threshold must lie before the end of the runway');
  expect(checkRunway({ ...p, from: 'threshold' })).toBe('runway from: distances from the threshold need a displaced threshold');
  expect(checkRunway({ ...p, spans: [[100, 100, 'a', 'good']] })).toBe('runway spans: each must run forward, from a distance to a greater one');
  expect(checkRunway({ ...p, holdShort: 5000 })).toBe('runway holdShort: the line must lie on the runway');
  expect(checkRunway({ ...p, margin: 0.5 })).toBe('runway margin: a margin is for what remains');
  expect(checkRunway({ ...p, marks: [[60000, 'a']] })).toBe('runway: its distances reach more than ten times the length of the runway');
  expect(checkRunway({ ...p, mark: 5001 })).toBe('runway mark: the aircraft must be on the runway or its stopway');
  expect(checkRunway({ ...p, stopway: 300, mark: 5300 })).toBeUndefined();
  expect(checkRunway({ ...p, scrub: true, step: 50 })).toBe('runway mark: an aircraft to move needs mark and step');
  expect(checkRunway({ ...p, scrub: true, mark: 0 })).toBe('runway mark: an aircraft to move needs mark and step');
  expect(checkRunway({ ...p, scrub: true, mark: 0, step: 0.01 })).toBe('runway step: too small for the runway');
});

test('a reader may move the aircraft to a step on the pavement, and nowhere else', () => {
  const p: RunwayItem = { label: 'Runway', length: 5850, unit: 'ft', mark: 0, scrub: true, step: 50 };
  // It travels as the number of its step: 117 steps of 50 ft in 5,850 ft.
  expect([0, 1, 59, 116, 117].every((n) => acceptsRunwayMark(p, n))).toBe(true);
  expect([-1, 0.5, 118, NaN, Infinity].some((n) => acceptsRunwayMark(p, n))).toBe(false);
  // The stopway is pavement too.
  expect(acceptsRunwayMark({ ...p, stopway: 300 }, 123)).toBe(true);
  expect(acceptsRunwayMark({ ...p, stopway: 300 }, 124)).toBe(false);
  // Steps count from the threshold when distances do: 30 ft, then every 50, and the end.
  const landing: RunwayItem = { ...p, displaced: 430, from: 'threshold' };
  expect(acceptsRunwayMark(landing, 118)).toBe(true);
  expect(acceptsRunwayMark(landing, 119)).toBe(false);
  // One that only shows where the aircraft is takes nothing, and neither does one that is switched off.
  expect(acceptsRunwayMark({ ...p, scrub: undefined }, 1)).toBe(false);
  expect(acceptsRunwayMark({ ...p, disabled: true }, 1)).toBe(false);
});

test('the guest is one function expression that a 2020 engine reads', () => {
  expect(runwayGuest.startsWith('(rest,children,handlers)=>{')).toBe(true);
  expect(runwayGuest).not.toMatch(/\?\?=|\|\|=|&&=|\.at\(|\.replaceAll\(|structuredClone|#\w+\s*[=(;]|\(\?<[=!]/);
  expect(runwayGuest).not.toMatch(/\b(document|window|globalThis|eval|Function|import)\b/);
});

test('runs in the engine of the guest as it does here', async () => {
  const helpers = `const read=v=>v;const word=String;const list=v=>v;const color=v=>v;`;
  const engine = await newQuickJSWASMModuleFromVariant(external);
  const context = engine.newContext();
  const props = {
    title: 'Landing',
    runway: '08L',
    length: '5,850 ft',
    threshold: 400,
    origin: 'threshold',
    bars: [[1340, 'Landing distance'], { $from: 0, $to: 2233, $label: 'Factored', $color: 'blue' }],
    markers: [['Aim', 1000], 2000],
    margin: '15%',
    rcc: '5/5/3',
    lahso: 4000,
    asda: 6150,
    at: 500,
  };
  const result = context.evalCode(
    `${helpers}const rest=${JSON.stringify(props)};const call=(${runwayGuest})(rest,[],{onMark:at=>at*2});JSON.stringify([rest,call(18)])`
  );
  const handle = context.unwrapResult(result);
  expect(JSON.parse(context.dump(handle))).toEqual([item(props, { onMark: keep }), 1000]);
  expect(item(props, { onMark: keep })).toEqual({
    label: 'Landing',
    ends: ['08L', '26R'],
    length: 5850,
    unit: 'ft',
    displaced: 400,
    stopway: 300,
    from: 'threshold',
    spans: [[400, 1740, 'Landing distance', 'signal'], [400, 2633, 'Factored', 'info']],
    marks: [[1400, 'Aim'], [2400, '']],
    remaining: true,
    margin: 0.15,
    thirds: [5, 5, 3],
    holdShort: 4400,
    mark: 900,
    scrub: true,
    step: 50,
  });
  handle.dispose();
  // The helpers are still there.
  const failed = context.evalCode(`(${runwayGuest})({length:5000,thirds:[5,5,9]},[],{})`);
  expect(failed.error && context.dump(failed.error).message).toBe(
    'runway thirds: expected three runway condition codes from 0 (nil) to 6 (dry), like thirds={[5, 5, 3]}'
  );
  failed.error?.dispose();
  context.dispose();
});
