import { expect, test } from 'vitest';
import * as z from 'zod';
import type { MeterItem } from '../view/meter';
import { checkMeter, meterAttributes, meterFields, meterGuest } from './meter';

// The guest's own helpers, as `jsxRuntime` has them.
const word = (v: unknown) => {
  if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') throw Error('Expected text');
  return String(v);
};
const list = (v: unknown, what: string) => {
  if (!Array.isArray(v)) throw Error('Expected a list of ' + what);
  return v;
};
const color = (v: unknown) => {
  if (typeof v !== 'string' || !/^#[0-9a-f]+$/i.test(v)) return v;
  const hex = v.toLowerCase();
  return hex.length === 4 ? '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3] : hex;
};
const read = (v: unknown) => v;
const guest = new Function('word', 'list', 'color', 'read', 'return ' + meterGuest)(word, list, color, read) as (
  rest: Record<string, unknown>,
  children: unknown[],
  handlers: Record<string, unknown>
) => unknown;

const item = z.strictObject(meterFields);
/** What the guest makes of the props a model wrote. It has to pass the host as well. */
function shaped(props: Record<string, unknown>) {
  const rest = structuredClone(props);
  expect(guest(rest, [], {})).toBeUndefined();
  const parsed = item.parse(rest) as MeterItem;
  expect(checkMeter(parsed)).toBeUndefined();
  return rest;
}
const refused = (props: Record<string, unknown>) => () => guest(structuredClone(props), [], {});

test('a value on a scale of zones and marks, as the contract writes it', () => {
  expect(
    shaped({
      label: 'Crosswind',
      value: 9,
      max: 15,
      unit: 'kt',
      zones: [[10, 'good'], [15, 'warn'], [25, 'bad']],
      marks: [[15, 'Max demonstrated']],
    })
  ).toEqual({
    label: 'Crosswind',
    kind: 'bar',
    value: 9,
    unit: 'kt',
    min: 0,
    // The scale holds every zone, so it ends where the last one does.
    max: 25,
    zones: [[0, 10, 'good'], [10, 15, 'warn'], [15, 25, 'bad']],
    marks: [[15, 'Max demonstrated']],
  });
});

test('the least a meter needs is a label and a value: a bar from 0 to 100', () => {
  expect(shaped({ label: 'Battery', value: 23 })).toEqual({ label: 'Battery', kind: 'bar', value: 23, min: 0, max: 100 });
  expect(shaped({ label: 'Trim', value: 2, min: -10 })).toMatchObject({ min: -10, max: 90 });
  // Ends the wrong way round are the same scale.
  expect(shaped({ label: 'Trim', value: 2, min: 10, max: -10 })).toMatchObject({ min: -10, max: 10 });
  expect(shaped({ label: 'Flat', value: 5, min: 5, max: 5 })).toMatchObject({ min: 5, max: 6 });
});

test('every prop goes by the other names people use for it', () => {
  expect(shaped({ title: 'Oil', current: '68', type: 'gauge', total: 115, units: 'psi', valueText: '68 psi, normal' })).toEqual({
    label: 'Oil',
    kind: 'dial',
    value: 68,
    unit: 'psi',
    display: '68 psi, normal',
    min: 0,
    max: 115,
  });
  for (const kind of ['dial', 'gauge', 'arc', 'radial', 'circular', 'round', ' Dial '])
    expect(shaped({ label: 'a', value: 1, kind }).kind).toBe('dial');
  for (const kind of ['bar', 'linear', 'progress', 7, undefined])
    expect(shaped({ label: 'a', value: 1, kind }).kind).toBe('bar');
  expect(shaped({ name: 'a', now: 3, capacity: 9, suffix: '%', text: 'three' })).toMatchObject({
    label: 'a',
    value: 3,
    max: 9,
    unit: '%',
    display: 'three',
  });
  expect(shaped({ label: 'a', value: 1, limit: 8, bands: [[4, 'ok']], markers: [[8, 'Top']] })).toMatchObject({
    max: 8,
    zones: [[0, 4, 'good']],
    marks: [[8, 'Top']],
  });
  // Every name a model may write is one the tag knows.
  const seen = new Set(meterAttributes);
  for (const name of ['label', 'kind', 'value', 'min', 'max', 'unit', 'display', 'zones', 'marks', 'parts'])
    expect(seen.has(name)).toBe(true);
  for (const name of ['title', 'type', 'current', 'capacity', 'units', 'valueText', 'bands', 'markers', 'segments'])
    expect(seen.has(name)).toBe(true);
  // None is left on the item for the host to refuse.
  const rest: Record<string, unknown> = Object.fromEntries(meterAttributes.map((name) => [name, undefined]));
  Object.assign(rest, { label: 'a', value: 1 });
  guest(rest, [], {});
  expect(Object.keys(rest).sort()).toEqual(['kind', 'label', 'max', 'min', 'value']);
});

test('zones in the shapes people write them become bands that follow each other', () => {
  const zones = (written: unknown, more = {}) => shaped({ label: 'a', value: 1, zones: written, ...more }).zones;
  // From and to, in any order, with the color before or after.
  expect(zones([[55, 95, 'green'], ['red', 25]])).toEqual([[0, 25, 'bad'], [55, 95, 'good']]);
  expect(zones([{ $from: 55, $to: 95, $color: 'green' }, { $upTo: 25, $paint: 'danger' }])).toEqual([
    [0, 25, 'bad'],
    [55, 95, 'good'],
  ]);
  // One that starts inside the one before it starts where that ends.
  expect(zones([[0, 30, 'good'], [20, 50, 'warn']])).toEqual([[0, 30, 'good'], [30, 50, 'warn']]);
  // One wholly inside another is left out, and an empty one too.
  expect(zones([[0, 30, 'good'], [10, 20, 'warn'], [30, 30, 'bad']], { max: 40 })).toEqual([[0, 30, 'good']]);
  // Numbers as text, a color of its own, and a word that is no paint.
  expect(zones([['10', '#0A0'], [20, 'sparkly']])).toEqual([[0, 10, '#00aa00'], [10, 20, 'tint']]);
  expect(zones([[20, 'info'], [10, 'blue']])).toEqual([[0, 10, 'info'], [10, 20, 'info']]);
  // The scale grows to hold them: only the value may lie past it.
  expect(shaped({ label: 'a', value: 1, min: 10, max: 20, zones: [[5, 30, 'good']] })).toMatchObject({ min: 5, max: 30 });
});

test('paints go by their names, by what they mean and by the color people call them', () => {
  const paint = (name: unknown) => (shaped({ label: 'a', value: 1, zones: [[10, name]] }).zones as unknown[][])[0][2];
  for (const [written, means] of Object.entries({
    good: 'good', success: 'good', ok: 'good', positive: 'good', green: 'good',
    warn: 'warn', warning: 'warn', caution: 'warn', amber: 'warn', yellow: 'warn', orange: 'warn',
    bad: 'bad', danger: 'bad', error: 'bad', negative: 'bad', red: 'bad', critical: 'bad',
    info: 'info', note: 'info', blue: 'info', neutral: 'info',
    white: 'paper', black: 'ink', gray: 'muted', grey: 'muted', accent: 'signal', primary: 'signal',
    ink: 'ink', muted: 'muted', signal: 'signal', tint: 'tint', paper: 'paper', ' RED ': 'bad', '#ABCDEF': '#abcdef',
  }))
    expect(paint(written)).toBe(means);
  for (const none of ['url(x)', 'javascript:1', '#12', 'rgb(1,2,3)', 4, null]) expect(paint(none)).toBe('tint');
});

test('marks are a place and a name, a number alone, or a record', () => {
  const marks = (written: unknown) => shaped({ label: 'a', value: 1, max: 200, marks: written }).marks;
  expect(marks([[163, 'Vne', 'red'], ['Va', 99], 85, { $at: '40', $label: 'Vs', $color: '#f00' }])).toEqual([
    [163, 'Vne', 'bad'],
    [99, 'Va'],
    [85, ''],
    [40, 'Vs', '#ff0000'],
  ]);
  expect(marks(115)).toEqual([[115, '']]);
  expect(shaped({ label: 'a', value: 1, mark: '15' }).marks).toEqual([[15, '']]);
  // A mark past the scale makes it longer.
  expect(shaped({ label: 'a', value: 1, max: 10, marks: [[25, 'Far'], [-5, 'Low']] })).toMatchObject({ min: -5, max: 25 });
  expect(marks([[1, 'x'.repeat(200)]])).toEqual([[1, 'x'.repeat(79) + '\u2026']]);
});

test('parts make a stack from zero, and a capacity only where the answer gave one', () => {
  expect(
    shaped({
      label: 'Fuel',
      capacity: 48,
      units: 'gal',
      kind: 'dial',
      segments: [['Taxi', 1.1], [22.4, 'Trip'], { $name: 'Reserve', $value: '6.4', $color: 'amber' }],
    })
  ).toEqual({
    label: 'Fuel',
    unit: 'gal',
    kind: 'stack',
    min: 0,
    max: 48,
    parts: [['Taxi', 1.1], ['Trip', 22.4], ['Reserve', 6.4, 'warn']],
  });
  expect(shaped({ label: 'Disk', parts: [['Apps', 96.5]] })).toEqual({ label: 'Disk', kind: 'stack', min: 0, parts: [['Apps', 96.5]] });
  // A value, zones and marks say nothing about parts, so they go.
  const rest = shaped({ label: 'Disk', parts: [['Apps', 1]], value: 3, min: 5, zones: [[1, 'good']], marks: [[1, 'a']] });
  expect(Object.keys(rest).sort()).toEqual(['kind', 'label', 'min', 'parts']);
  // Two numbers are a name and an amount, in that order.
  expect(shaped({ label: 'a', parts: [[2024, 3]] }).parts).toEqual([['2024', 3]]);
  for (const name of ['items', 'stack', 'breakdown', 'data'])
    expect(shaped({ label: 'a', [name]: [['b', 2]] }).parts).toEqual([['b', 2]]);
});

test('text is cut to what the host takes', () => {
  const made = shaped({ label: ' ' + 'L'.repeat(300), value: 1, unit: 'u'.repeat(100), display: 'd'.repeat(100) });
  expect([made.label, made.unit, made.display]).toEqual(['L'.repeat(119) + '\u2026', 'u'.repeat(63) + '\u2026', 'd'.repeat(59) + '\u2026']);
  expect(shaped({ label: 'a', value: 1, unit: '  ', display: '' })).toEqual({ label: 'a', kind: 'bar', value: 1, min: 0, max: 100 });
  expect(shaped({ label: 42, value: 1 }).label).toBe('42');
});

test('what cannot be drawn is refused in words that name the tag and the prop', () => {
  // Without a name it says what it is: a value, or the total of its parts.
  expect(shaped({ value: 1 }).label).toBe('Value');
  expect(shaped({ label: '  ', value: 1 }).label).toBe('Value');
  expect(shaped({ parts: [['a', 1], ['b', 2]] }).label).toBe('Total');
  expect(refused({ label: {}, value: 1 })).toThrow('Expected text');
  expect(refused({ label: 'a' })).toThrow('meter: value is missing. Give value, or parts');
  expect(refused({ label: 'a', value: 'high' })).toThrow('meter: value must be a number');
  expect(refused({ label: 'a', value: NaN })).toThrow('meter: value must be a number');
  expect(refused({ label: 'a', value: 1, max: 'lots' })).toThrow('meter: max must be a number');
  expect(refused({ label: 'a', value: 1, min: {} })).toThrow('meter: min must be a number');
  expect(refused({ label: 'a', value: 1, zones: 'green' })).toThrow('Expected a list of zones');
  expect(refused({ label: 'a', value: 1, zones: [['good', 'bad']] })).toThrow('meter: the end of a zone must be a number');
  expect(refused({ label: 'a', value: 1, zones: [['x', 5, 'good']] })).toThrow('meter: the start of a zone must be a number');
  expect(refused({ label: 'a', value: 1, marks: [['Vne']] })).toThrow('meter: the place of a mark must be a number');
  expect(refused({ label: 'a', value: 1, marks: {} })).toThrow('Expected a list of marks');
  expect(refused({ label: 'a', parts: 'Taxi' })).toThrow('Expected a list of parts');
  expect(refused({ label: 'a', parts: [] })()).toBeNull();
  expect(refused({ label: 'a', value: null })()).toBeNull();
  expect(refused({ label: 'a', parts: [[null, 2]] })).toThrow('meter: parts are [name, amount]');
  expect(refused({ label: 'a', parts: [['Taxi', 'some']] })).toThrow('meter: the amount of a part must be a number');
  expect(refused({ label: 'a', parts: [['Taxi', -1]] })).toThrow('meter: the amount of a part cannot be negative');
});

test('it stops at eight zones, eight marks and ten parts', () => {
  const upTo = (count: number) => Array.from({ length: count }, (_, i) => [i + 1, 'good']);
  expect(shaped({ label: 'a', value: 1, zones: upTo(8) }).zones).toHaveLength(8);
  expect(refused({ label: 'a', value: 1, zones: upTo(9) })).toThrow('meter: at most 8 zones');
  const marks = (count: number) => Array.from({ length: count }, (_, i) => [i, 'm']);
  expect(shaped({ label: 'a', value: 1, marks: marks(8) }).marks).toHaveLength(8);
  expect(refused({ label: 'a', value: 1, marks: marks(9) })).toThrow('meter: at most 8 marks');
  const parts = (count: number) => Array.from({ length: count }, (_, i) => ['p' + i, 1]);
  expect(shaped({ label: 'a', parts: parts(10) }).parts).toHaveLength(10);
  expect(refused({ label: 'a', parts: parts(11) })).toThrow('meter: at most 10 parts');
});

const bar: MeterItem = { label: 'Crosswind', kind: 'bar', min: 0, max: 25, value: 9 };
const ok = (over: object) => item.safeParse({ ...bar, ...over }).success;

test('the host takes only the fields of a meter, each of its own kind', () => {
  expect(ok({})).toBe(true);
  expect(ok({ unit: 'kt', display: '9 kt', zones: [[0, 10, 'good']], marks: [[15, ''], [20, 'Top', '#aabbcc']] })).toBe(true);
  expect(item.safeParse({ label: 'Fuel', kind: 'stack', min: 0, parts: [['Trip', 22.4], ['Reserve', 6, 'warn']] }).success).toBe(true);
  for (const over of [
    { label: '' },
    { label: 'x'.repeat(121) },
    { kind: 'gauge' },
    { min: '0' },
    { max: Infinity },
    { value: 1e101 },
    { value: NaN },
    { unit: '' },
    { unit: 'u'.repeat(65) },
    { display: 'd'.repeat(61) },
    { zones: [] },
    { zones: [[0, 10]] },
    { zones: [[0, 10, 'green']] },
    { zones: [[0, 10, '#ABCDEF']] },
    { zones: [[0, 10, 'url(#a)']] },
    { zones: Array.from({ length: 9 }, (_, i) => [i, i + 1, 'good']) },
    { marks: [[15]] },
    { marks: [[15, 'x'.repeat(81)]] },
    { marks: [[15, 'a', 'red']] },
    { marks: Array.from({ length: 9 }, (_, i) => [i, 'm']) },
    { parts: [['', 1]] },
    { parts: [['a', -1]] },
    { parts: Array.from({ length: 11 }, () => ['a', 1]) },
    { style: 'color: red' },
    { onChange: 1 },
  ])
    expect(ok(over), JSON.stringify(over)).toBe(false);
  for (const missing of ['label', 'kind', 'min'] as const) {
    const rest: Record<string, unknown> = { ...bar };
    delete rest[missing];
    expect(item.safeParse(rest).success).toBe(false);
  }
});

test('fields that are each right can still make no meter', () => {
  const check = (over: object) => checkMeter({ ...bar, ...over } as MeterItem);
  expect(check({})).toBeUndefined();
  // A value past the scale is drawn at its end, so it is no fault.
  expect(check({ value: 90 })).toBeUndefined();
  expect(check({ zones: [[0, 10, 'good'], [15, 25, 'bad']], marks: [[0, ''], [25, '']] })).toBeUndefined();
  expect(check({ value: undefined })).toBe('meter: value is missing');
  expect(check({ max: undefined })).toBe('meter: max must be above min');
  expect(check({ max: 0 })).toBe('meter: max must be above min');
  expect(check({ zones: [[5, 10, 'good'], [8, 12, 'bad']] })).toBe('meter: zones must follow each other from min to max');
  expect(check({ zones: [[10, 10, 'good']] })).toBe('meter: zones must follow each other from min to max');
  expect(check({ zones: [[-1, 10, 'good']] })).toBe('meter: zones must follow each other from min to max');
  expect(check({ zones: [[0, 26, 'good']] })).toBe('meter: zones must follow each other from min to max');
  expect(check({ marks: [[26, 'Far']] })).toBe('meter: marks must lie from min to max');
  expect(check({ parts: [['a', 1]] })).toBe('meter: parts need kind "stack"');
  const stack: MeterItem = { label: 'Fuel', kind: 'stack', min: 0, parts: [['Trip', 22]] };
  expect(checkMeter(stack)).toBeUndefined();
  // More than there is room for is drawn as an overrun.
  expect(checkMeter({ ...stack, max: 10 })).toBeUndefined();
  expect(checkMeter({ ...stack, parts: undefined })).toBe('meter: parts are missing');
  expect(checkMeter({ ...stack, value: 3 })).toBe('meter: parts take no value, zones or marks');
  expect(checkMeter({ ...stack, marks: [[1, 'a']] })).toBe('meter: parts take no value, zones or marks');
  expect(checkMeter({ ...stack, min: 2 })).toBe('meter: parts are measured from 0 to max');
  expect(checkMeter({ ...stack, max: -1 })).toBe('meter: parts are measured from 0 to max');
});
