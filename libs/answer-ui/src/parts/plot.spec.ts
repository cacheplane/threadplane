import variant from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { describe, expect, test, vi } from 'vitest';
import * as z from 'zod';
import { chartValue, viewChart, viewMark } from '../view/codes';
import { plotPlace, plotTicks } from '../view/plot';
import { within } from '../view/within';
import {
  checkPlot,
  plotAttributes,
  plotBase,
  plotFields,
  plotGuest,
  plotSlides,
  plotSteps,
  type PlotFields,
} from './plot';

// The helpers of the JSX runtime that the guest code uses.
const word = (v: unknown) => {
  if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean')
    throw Error('Expected text');
  return String(v);
};
const color = (v: unknown) => {
  if (typeof v !== 'string' || !/^#[0-9a-f]+$/i.test(v)) return v;
  const hex = v.toLowerCase();
  return hex.length === 4 || hex.length === 5
    ? '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3]
    : hex.length === 9
    ? hex.slice(0, 7)
    : hex;
};
function must<T>(value: T | null | undefined): T {
  if (value == null) throw Error('Missing value');
  return value;
}
type Props = Record<string, unknown>;
type Act = (at: number, value: number) => unknown;
const guest = new Function('word', 'color', 'read', 'return ' + plotGuest)(
  word,
  color,
  (v: unknown) => v
) as (rest: Props, children: unknown[], handlers: Props) => Act | undefined;
const shape = z.strictObject(plotFields);

/** What the guest makes of the props a model wrote, as the host checks it. */
function run(props: Props) {
  const { onMark, onDrag, onChange, ...rest } = props;
  const act = guest(rest, [], { onMark, onDrag, onChange });
  const item = shape.parse(rest);
  expect(checkPlot(item)).toBeUndefined();
  return { item, act };
}
const item = (props: Props) => run(props).item;
const refused = (props: Props) => {
  try {
    run(props);
  } catch (error) {
    return (error as Error).message;
  }
  return undefined;
};
const curve: [number, number][] = [
  [0, 48],
  [30, 51.6],
  [60, 67.9],
];
const base = { label: 'Stall speed', lines: [['Vs', curve]] };

describe('what a model writes', () => {
  test('lines, areas, dots and rules become the fixed fields', () => {
    expect(
      item({
        label: 'Stall speed against bank',
        x: 'Bank (°)',
        y: 'Stall speed (kt)',
        lines: [['Stall speed', curve]],
        areas: [['Envelope', [[0, 40], [60, 40], [60, 70]], 'tint']],
        dots: [['Now', 45, 57]],
        rules: [['Max', 'y', 65, 'bad'], ['Va', 'x', 50]],
      })
    ).toEqual({
      label: 'Stall speed against bank',
      xTitle: 'Bank (°)',
      yTitle: 'Stall speed (kt)',
      lines: [['Stall speed', curve]],
      areas: [['Envelope', [[0, 40], [60, 40], [60, 70]], 'tint']],
      dots: [['Now', 45, 57]],
      rules: [['Max', 'y', 65, 'bad'], ['Va', 'x', 50]],
      xMin: 0,
      xMax: 60,
      yMin: 40,
      yMax: 70,
    });
  });

  test('a plot is a picture until it has a handler', () => {
    expect(run(base).act).toBeUndefined();
    expect(run({ ...base, mark: 30 }).item).toMatchObject({ mark: 30 });
    expect(run({ ...base, mark: 30 }).item).not.toHaveProperty('scrub');
  });

  test.each([
    ['title', { title: 'Speed', lines: [curve] }, { label: 'Speed' }],
    ['xLabel and yLabel', { ...base, xLabel: 'Bank', yLabel: 'Speed' }, { xTitle: 'Bank', yTitle: 'Speed' }],
    ['xTitle and yAxis', { ...base, xTitle: 'Bank', yAxis: 'Speed' }, { xTitle: 'Bank', yTitle: 'Speed' }],
    ['units', { ...base, x: 'Bank', xUnit: '°', y: 'Speed', yUnit: 'kt' }, { xTitle: 'Bank (°)', yTitle: 'Speed (kt)' }],
    ['a unit that is already there', { ...base, y: 'Speed (kt)', yUnit: 'kt' }, { yTitle: 'Speed (kt)' }],
    ['a unit alone, as on a chart', { ...base, unit: 'kt' }, { yTitle: 'kt' }],
    ['series', { label: 'A', series: [['Vs', curve]] }, { lines: [['Vs', curve]] }],
    ['points', { label: 'A', points: curve }, { lines: [['', curve]] }],
    ['points with names', { label: 'A', points: [['Now', 1, 2]] }, { dots: [['Now', 1, 2]] }],
    ['regions', { label: 'A', regions: [['R', curve]] }, { areas: [['R', curve]] }],
    ['markers', { label: 'A', markers: [['M', 1, 2]] }, { dots: [['M', 1, 2]] }],
    ['limits', { ...base, limits: [['Max', 'y', 60]] }, { rules: [['Max', 'y', 60]] }],
    ['minX and maxY', { ...base, minX: -10, maxX: 90, minY: 0, maxY: 100 }, { xMin: -10, xMax: 90, yMin: 0, yMax: 100 }],
    ['xRange and yRange', { ...base, xRange: [0, 90], yRange: [40, 80] }, { xMin: 0, xMax: 90, yMin: 40, yMax: 80 }],
    ['log="x"', { ...base, lines: [[1, 2], [10, 3]], log: 'x' }, { logX: true }],
    ['log', { ...base, log: true }, { logY: true }],
    ['log="both"', { ...base, lines: [[1, 2], [10, 3]], log: 'both' }, { logX: true, logY: true }],
    ['yScale="log"', { ...base, yScale: 'log' }, { logY: true }],
    ['xScale="logarithmic"', { ...base, lines: [[1, 2], [10, 3]], xScale: 'logarithmic' }, { logX: true }],
  ])('the habit %s', (_, props, fields) => {
    expect(item(props)).toMatchObject(fields);
  });

  test.each([
    ['one series without the list around it', ['Vs', curve]],
    ['a list of points without a name', curve],
    ['lists of points without names', [curve]],
    ['records', [{ $name: 'Vs', $points: curve }]],
    ['points as records', [['Vs', curve.map(([x, y]) => ({ $x: x, $y: y }))]]],
    ['numbers in texts', [['Vs', curve.map(([x, y]) => [String(x), y.toFixed(1)])]]],
  ])('lines given as %s', (_, lines) => {
    expect(item({ label: 'A', lines }).lines?.[0][1]).toEqual(curve);
  });

  test('heights alone are one point for each place', () => {
    expect(item({ label: 'A', lines: [['Heap', [10, 12, 15]]] }).lines).toEqual([
      ['Heap', [[0, 10], [1, 12], [2, 15]]],
    ]);
    expect(item({ label: 'A', lines: [10, 12, 15] }).lines).toEqual([
      ['', [[0, 10], [1, 12], [2, 15]]],
    ]);
  });

  test.each([
    ['success', 'good'], ['OK', 'good'], ['green', 'good'], ['positive', 'good'],
    ['warning', 'warn'], ['caution', 'warn'], ['amber', 'warn'], ['yellow', 'warn'], ['orange', 'warn'],
    ['danger', 'bad'], ['error', 'bad'], ['red', 'bad'], ['critical', 'bad'], ['negative', 'bad'],
    ['note', 'info'], ['blue', 'info'], ['neutral', 'info'],
    [' Signal ', 'signal'], ['accent', 'signal'], ['gray', 'muted'], ['black', 'ink'], ['white', 'paper'],
    ['#ABC', '#aabbcc'], ['#12345678', '#123456'],
  ])('the paint %s is %s', (written, paint) => {
    const got = item({
      label: 'A',
      lines: [['a', curve, written]],
      areas: [['b', curve, written]],
      dots: [['c', 1, 50, written]],
      rules: [['d', 'y', 50, written]],
    });
    expect([got.lines?.[0][2], got.areas?.[0][2], got.dots?.[0][3], got.rules?.[0][3]]).toEqual([
      paint, paint, paint, paint,
    ]);
  });

  test.each(['chartreuse', 'constructor', '#12', 7, null])(
    'the paint %s is no paint, and the host picks one',
    (paint) => {
      const got = item({ label: 'A', lines: [['a', curve, paint]], dots: [['c', 1, 50, paint]] });
      expect(got.lines).toEqual([['a', curve]]);
      expect(got.dots).toEqual([['c', 1, 50]]);
    }
  );

  test.each([
    ['with the name first', [['Now', 45, 57, 'good']]],
    ['with the place first', [[45, 57, 'Now', 'good']]],
    ['as a record', [{ $name: 'Now', $x: 45, $y: 57, $color: 'green' }]],
    ['without the list around it', ['Now', '45', 57, 'good']],
  ])('a dot %s', (_, dots) => {
    expect(item({ ...base, dots }).dots).toEqual([['Now', 45, 57, 'good']]);
  });

  test.each([
    ['with its axis', [['Va', 'x', 99]], ['Va', 'x', 99]],
    ['without one is a height', [['Max gross', 2550, 'bad']], ['Max gross', 'y', 2550, 'bad']],
    ['with the axis first', [['x', 99, 'Va']], ['Va', 'x', 99]],
    ['said to be vertical', [['Va', 'vertical', 99]], ['Va', 'x', 99]],
    ['said to be horizontal', [['Max', 'Horizontal', '65']], ['Max', 'y', 65]],
    ['as a record', [{ $label: 'Va', $axis: 'x', $value: 99, $color: 'red' }], ['Va', 'x', 99, 'bad']],
    ['as a record with x', [{ $name: 'Va', $x: 99 }], ['Va', 'x', 99]],
    ['without the list around it', ['Va', 'x', 99], ['Va', 'x', 99]],
  ])('a rule %s', (_, rules, rule) => {
    expect(item({ ...base, rules }).rules).toEqual([rule]);
  });

  const two = { label: 'A', lines: [['Stall', curve], ['You', [[0, 65], [60, 65]]]], rules: [['Va', 'x', 50], ['Limit', 'y', 70]] };
  test.each([
    ['by name', ['Stall', 'You', 'Margin'], [0, 1, 'Margin']],
    ['without a name of its own', ['Stall', 'You'], [0, 1, '']],
    ['to a rule across', ['You', 'Limit', 'Left'], [1, 3, 'Left']],
    ['in another case, and with spaces', [' stall ', 'YOU'], [0, 1, '']],
    ['in a list', [['You', 'Stall', 'Margin']], [1, 0, 'Margin']],
    ['as a record', { $from: 'Stall', $to: 'You', $label: 'Margin' }, [0, 1, 'Margin']],
  ])('a gap %s', (_, gap, got) => {
    expect(item({ ...two, gap, mark: 30 }).gap).toEqual(got);
    expect(item({ ...two, gap, onMark: () => undefined }).gap).toEqual(got);
  });

  test('a gap that cannot be drawn says why', () => {
    const why = (gap: unknown, more: Props = { mark: 30 }) => refused({ ...two, gap, ...more });
    expect(why(['Stall', 'Me'])).toBe('plot gap: "Me" is not the name of a line or of a rule across the plot');
    expect(why(['Stall', 'Va'])).toBe('plot gap: "Va" is not the name of a line or of a rule across the plot');
    expect(why(['Stall', 'stall'])).toBe('plot gap: needs two lines, and has one twice');
    expect(why('Margin')).toBe('plot gap: needs the names of two lines, as in [from, to, name]');
    expect(why(['Stall'])).toBe('plot gap: needs the names of two lines, as in [from, to, name]');
    // A mark that is off the axes is not drawn, and neither is its gap.
    expect(item({ ...two, gap: ['Stall', 'You'], mark: 99 })).not.toHaveProperty('gap');
    expect(item({ ...two, gap: null, mark: 30 })).not.toHaveProperty('gap');
    // Neither is one before there is a mark.
    const { gap, ...plain } = item({ ...two, gap: ['Stall', 'You'], mark: 30 });
    expect(gap).toEqual([0, 1, '']);
    delete plain.mark;
    for (const none of [{}, { mark: null }, { mark: undefined }, { mark: false }]) expect(item({ ...two, gap: ['Stall', 'You', 'Margin'], ...none })).toEqual(plain);
  });

  test.each([
    ['numbers', [5, 1, 3], [1, 3, 5]],
    ['numbers as text, and one twice', ['1', 3, 3], [1, 3]],
    ['with words', [[1, 'IFR'], ['MVFR', 3], 5], [[1, 'IFR'], [3, 'MVFR'], 5]],
    ['records', [{ $value: 1, $label: 'IFR' }, { $at: 3 }], [[1, 'IFR'], 3]],
    ['one without the list around it', [3, 'MVFR'], [[3, 'MVFR']]],
    ['one with long words', [[3, 'a'.repeat(30)]], [[3, 'a'.repeat(23) + '\u2026']]],
    ['those past an end the answer gave', [-1, 3, 8], [3]],
  ])('ticks: %s', (_, ticks, got) => {
    const axes = { xMin: 0, xMax: 7, yMin: 0, yMax: 7 };
    const { xTicks, yTicks } = item({ label: 'A', dots: [['Now', 1, 1]], ...axes, xTicks: ticks, yTicks: ticks });
    expect([xTicks, yTicks]).toEqual([got, got]);
  });

  test('ticks widen an axis that is free, a number of them is left to the page, and too many are thinned', () => {
    expect(item({ ...base, yTicks: [0, 50] })).toMatchObject({ yMin: 0, yTicks: [0, 50] });
    expect(item({ ...base, xTicks: 5, yTicks: [] })).not.toHaveProperty('xTicks');
    expect(item({ ...base, xTicks: 5, yTicks: [] })).not.toHaveProperty('yTicks');
    expect(item({ ...base, xTicks: Array.from({ length: 61 }, (_, i) => i) }).xTicks).toEqual(Array.from({ length: 21 }, (_, i) => i * 3));
    expect(refused({ ...base, xTicks: [1, 2, 'late'] })).toBe('plot xTicks: each one is a number or [number, text], and number 3 is not');
    expect(refused({ ...base, xTicks: 'all' })).toBe('plot xTicks: expected a list');
    expect(refused({ ...base, logY: true, yTicks: [0, 10] })).toBe('plot logY: a tick has the value 0, and a log axis has no place for zero or less');
  });

  test('what is not a field of a plot is left out', () => {
    const got = item({ ...base, className: 'big', style: 'color: red', kind: 'line', step: 5, width: 300 });
    expect(Object.keys(got).sort()).toEqual(['label', 'lines', 'xMax', 'xMin', 'yMax', 'yMin']);
  });

  test('a plot without a label is named after its axes, or its first line', () => {
    expect(item({ lines: [['Vs', curve]], x: 'Bank', y: 'Speed' }).label).toBe('Speed against Bank');
    expect(item({ lines: [['Vs', curve]], y: 'Speed' }).label).toBe('Speed');
    expect(item({ lines: [['Vs', curve]] }).label).toBe('Vs');
    expect(item({ lines: [curve] }).label).toBe('Plot');
  });

  test('every prop it reads is one the compiler lets through', () => {
    const read = new Set<string>();
    for (const [, names] of plotGuest.matchAll(/take\(([^)]*)\)/g))
      for (const [, name] of names.matchAll(/"(\w+)"/g)) read.add(name);
    expect([...read].filter((name) => !plotAttributes.includes(name))).toEqual([]);
    expect(
      plotAttributes.filter((name) => !read.has(name) && !name.startsWith('on'))
    ).toEqual([]);
    expect(new Set(plotAttributes).size).toBe(plotAttributes.length);
  });
});

describe('what is not there yet', () => {
  const two = { label: 'A', lines: [['Stall', curve], ['You', [[0, 65], [60, 65]]]], rules: [['Va', 'x', 50], ['Limit', 'y', 70]], mark: 30 };
  test('an entry that is not shown is left out, and so is a gap to it', () => {
    const whole = item(two);
    expect(item({ ...two, lines: [false, ...two.lines, null], rules: [null, ...two.rules], areas: [false], dots: [undefined] })).toEqual(whole);
    expect(item({ ...two, lines: [two.lines[0], false], gap: ['Stall', 'You', 'Margin'] })).not.toHaveProperty('gap');
    expect(item({ ...two, rules: [two.rules[0], ['Limit', 'y', null]], gap: ['Stall', 'Limit'] })).not.toHaveProperty('gap');
    for (const gap of [[null, 'You', 'Margin'], ['Stall', undefined], { $from: 'Stall', $to: null }]) expect(item({ ...two, gap })).not.toHaveProperty('gap');
  });
  test('a place where a line has no value is a gap in it, and one without a place is left out', () => {
    const line = (points: unknown) => item({ label: 'A', lines: [['l', points]] }).lines?.[0][1];
    // Several that are missing in a row are one gap.
    expect(line([[0, 0], [10, null], null, [20, undefined], false, [null, 4], { $x: 25, $y: null }, [30, 9]])).toEqual([[0, 0], [10, null], [30, 9]]);
    expect(line([[0, 0], ['10', null], [20, 3], { $x: 25, $y: null }, [30, 9]])).toEqual([[0, 0], [10, null], [20, 3], [25, null], [30, 9]]);
    // Among heights alone the place is the one in the list. Among pairs a null has none.
    expect(line([1, null, 3])).toEqual([[0, 1], [1, null], [2, 3]]);
    expect(line([[0, 0], null, [30, 9]])).toEqual([[0, 0], [30, 9]]);
    expect(line([[0, 0], [null, null], [null, 4], [30, 9]])).toEqual([[0, 0], [30, 9]]);
    // A line begins and ends at a value.
    expect(line([null, [0, null], [10, 2], [20, 3], [30, null], [40, null]])).toEqual([[10, 2], [20, 3]]);
    expect(line([[0, null], [10, 2], [20, null]])).toEqual([[10, 2]]);
    // Also where the points are all there is.
    expect(item({ label: 'A', lines: [1, null, 3] }).lines).toEqual([['', [[0, 1], [1, null], [2, 3]]]]);
    expect(item({ label: 'A', lines: [[0, null], [10, 2], [30, 9]] }).lines).toEqual([['', [[10, 2], [30, 9]]]]);
    expect(item({ label: 'A', areas: [['a', [[0, 0], [1, 1], [2, null], [2, 0]]]] }).areas).toEqual([['a', [[0, 0], [1, 1], [2, 0]]]]);
    expect(refused({ label: 'A', areas: [['a', [[0, 0], [1, 1], [2, null]]]] })).toBe('plot areas: "a" needs 3 points or more, and has 2');
    // Neither a line nor an area that a control has only begun to build costs the others.
    expect(item({ ...two, lines: [...two.lines, ['Path', []]], areas: [['Swept', [[0, 0]]]] })).toEqual(item(two));
    // Two points are a line that someone meant to fill under.
    expect(refused({ ...two, areas: [['Swept', [[0, 0], [1, 1]]]] })).toBe('plot areas: "Swept" needs 3 points or more, and has 2');
    // A line with no value yet is not there, and neither is a gap to it.
    expect(item({ ...two, lines: [two.lines[0], ['You', [[0, null], [60, null]]]], gap: ['Stall', 'You'] })).toEqual(item({ ...two, lines: [two.lines[0]] }));
    // What is no point at all is still a mistake.
    for (const wrong of [[5], [5, 'high'], [NaN, 5], 'here', { $x: 5, $value: 3 }]) expect(refused({ label: 'A', lines: [['l', [[0, 0], wrong]]] })).toMatch(/at place 2\. Write null for a value that is missing$/);
  });
  test('a height that a sum, a file or a record leaves out is a gap, and does not cost the plot', () => {
    const line = (points: unknown[]) => item({ label: 'A', lines: [['l', points]] }).lines?.[0][1];
    // 1/x where x is zero, the root of what is below zero, an empty column, and a record without the field.
    for (const none of [NaN, Infinity, -Infinity, false, '', ' ', '-', '\u2014', 'n/a', 'N/A', 'null', 'NaN', '...'])
      expect(line([[-1, 1], [0, none], [1, 2]]), String(none)).toEqual([[-1, 1], [0, null], [1, 2]]);
    expect(line([{ $x: 0, $y: 1 }, { $x: 1 }, { $x: 2, $y: 3 }])).toEqual([[0, 1], [1, null], [2, 3]]);
    expect(item({ label: 'A', lines: [1, NaN, 3] }).lines).toEqual([['', [[0, 1], [1, null], [2, 3]]]]);
    // A line that has no height anywhere is a mistake, and a region is no line.
    expect(refused({ label: 'A', lines: [['l', [[0, NaN], [1, NaN]]]] })).toMatch(/at place 1\. Write null/);
    expect(refused({ label: 'A', lines: [['l', [[0, null], [1, NaN]]]] })).toMatch(/at place 2\. Write null/);
    expect(refused({ label: 'A', areas: [['l', [[0, 1], [1, Infinity], [2, 0], [3, 0]]]] })).toMatch(/at place 2\. Write null/);
  });
  test('the axes and the mark go by the values, not by the gaps', () => {
    const onMark = vi.fn();
    const { item: got } = run({ label: 'A', logX: true, logY: true, lines: [['l', [[1, 10], [0, null], [100, 1000]]]], onMark });
    expect(got).toMatchObject({ xMin: 1, xMax: 100, yMin: 10, yMax: 1000, slide: [1, 100, 100] });
    // Each line is one of the six, however many gaps it has.
    const holed = Array.from({ length: 40 }, (_, i) => [i, i % 2 ? null : i]);
    expect(item({ label: 'A', lines: Array(6).fill(['l', holed]) }).lines).toHaveLength(6);
  });
  test('a point, a rule and a tick without a place are left out', () => {
    const dots = [['A', 5, 5], ['You', null, null], ['You', 5, undefined], [null, 5, 'You'], { $name: 'You', $x: null, $y: 5 }];
    expect(item({ ...base, dots }).dots).toEqual([['A', 5, 5]]);
    expect(item({ ...base, dots: ['You', null, 5] })).toEqual(item(base));
    expect(item({ ...base, rules: [['You', 'x', null], ['You', null], { $name: 'You', $y: null }, ['Va', 'x', 50]] }).rules).toEqual([['Va', 'x', 50]]);
    expect(item({ ...base, xTicks: [0, null, false, [null, 'You'], 50] }).xTicks).toEqual([0, 50]);
    // What is missing without a word may be a mistake, and a rule may be a limit.
    expect(refused({ ...base, rules: [['Limit', 'y', undefined]] })).toBe('plot rules: "Limit" needs a finite number, as in [name, "y", value]');
    expect(refused({ ...base, dots: [['You', 5]] })).toBe('plot dots: "You" needs two finite numbers, as in [name, x, y]');
    expect(refused({ ...base, dots: [['You', NaN, 5]] })).toBe('plot dots: "You" needs two finite numbers, as in [name, x, y]');
  });
  test('a handler that is null or false is none', () => {
    for (const none of [null, false]) expect(item({ ...base, onMark: none, onDrag: none, onChange: none })).toEqual(item(base));
  });
});

describe('limits', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => ['L' + i, curve]);
  test('twelve lines, six areas, twelve dots and eight rules', () => {
    const rules = Array.from({ length: 8 }, (_, i) => ['R' + i, 'y', 50 + i]);
    const plot = item({ label: 'A', lines: many(12), areas: many(6), rules, mark: 30, gap: ['L11', 'R7'] });
    expect(plot.lines).toHaveLength(12);
    expect(plot.areas).toHaveLength(6);
    expect(plot.gap).toEqual([11, 19, '']);
    expect(refused({ label: 'A', lines: many(13) })).toBe('plot lines: takes at most 12, and this has 13');
    expect(refused({ label: 'A', areas: many(7) })).toBe('plot areas: takes at most 6, and this has 7');
    expect(refused({ ...base, dots: Array.from({ length: 13 }, (_, i) => ['d', i, i]) })).toBe(
      'plot dots: takes at most 12, and this has 13'
    );
    expect(refused({ ...base, rules: Array.from({ length: 9 }, (_, i) => ['r', 'y', i]) })).toBe(
      'plot rules: takes at most 8, and this has 9'
    );
  });

  test('the guest and host keep the same total point budget across all lines', () => {
    const lines = Array.from({ length: 12 }, (_, i) =>
      ['L' + i, Array.from({ length: 128 }, (_, x) => [x, i + x])] as const
    );
    const plot = item({ label: 'A', lines });
    expect(plot.lines).toEqual(lines);
    lines[0][1].push([128, 128]);
    const message = 'plot lines: takes at most 1536 points in total, and this has 1537';
    expect(refused({ label: 'A', lines })).toBe(message);
    expect(checkPlot(shape.parse({ ...plot, lines }))).toBe(message);
  });

  test('a line of more than 256 points keeps its ends and its peaks', () => {
    // A sawtooth with a peak every 20 points.
    const points = Array.from({ length: 500 }, (_, i) => [i, i % 20 === 19 ? 100 + i : i % 20]);
    const [[, kept]] = item({ label: 'A', lines: [['Heap', points]] }).lines ?? [];
    expect(kept.length).toBeLessThanOrEqual(256);
    expect(kept[0]).toEqual([0, 0]);
    expect(kept[kept.length - 1]).toEqual([499, 599]);
    for (let i = 19; i < 500; i += 20) expect(kept).toContainEqual([i, 100 + i]);
    expect(kept.map(([x]) => x)).toEqual([...kept.map(([x]) => x)].sort((a, b) => a - b));
    expect(item({ label: 'A', lines: [['L', points.slice(0, 256)]] }).lines?.[0][1]).toHaveLength(256);
  });

  test('so does one with gaps, and no two points are joined over one of them', () => {
    const size = 2000;
    for (const missing of [(i: number) => i === 700, (i: number) => i % 2 === 1, (i: number) => i % 9 === 4 || (i > 300 && i < 900)]) {
      const points = Array.from({ length: size }, (_, i) => [i, missing(i) ? null : Math.sin(i / 50) * (i === 1000 ? 9 : 1)]);
      const [[, kept]] = must(item({ label: 'A', lines: [['l', points]] }).lines);
      expect(kept.length).toBeLessThanOrEqual(256);
      expect(kept.length).toBeGreaterThan(80);
      expect(kept[0][0]).toBe(0);
      expect(kept.some(([x]) => x === 1000)).toBe(true);
      kept.forEach(([x, y], i) => {
        const next = kept[i + 1];
        if (y === null || !next || next[1] === null) return;
        for (let at = x; at <= next[0]; at++) expect(missing(at), `${x} to ${next[0]}`).toBe(false);
      });
    }
  });
  test('a region of more than 256 corners keeps every so many', () => {
    const ring = Array.from({ length: 400 }, (_, i) => [Math.cos(i / 63.7), Math.sin(i / 63.7)]);
    const [[, kept]] = item({ label: 'A', areas: [['Ring', ring]] }).areas ?? [];
    expect(kept).toHaveLength(256);
    expect(kept[0]).toEqual(ring[0]);
    expect(kept[255]).toEqual(ring[399]);
  });

  test('names are cut to 120 characters', () => {
    const got = item({ label: 'x'.repeat(200), x: 'y'.repeat(200), lines: [['n'.repeat(200), curve]] });
    expect([got.label?.length, got.xTitle?.length, got.lines?.[0][0].length]).toEqual([120, 120, 120]);
  });
});

describe('what cannot be drawn', () => {
  test.each([
    [{ label: 'A' }, 'plot lines: there is nothing to draw: give lines, areas or dots'],
    [{ label: 'A', rules: [['Max', 'y', 5]] }, 'plot lines: there is nothing to draw: give lines, areas or dots'],
    [{ label: 'A', lines: 'up' }, 'plot lines: expected a list'],
    [{ label: 'A', lines: [['Vs', 5]] }, 'plot lines: each one is [name, points], and number 1 is not'],
    [{ label: 'A', lines: [['Vs', [[0, 1], [1, 'high']]]] }, 'plot lines: "Vs" has a point that is not two finite numbers, at place 2. Write null for a value that is missing'],
    [{ label: 'A', lines: [['Vs', [[0, 1], [Infinity, 2]]]] }, 'plot lines: "Vs" has a point that is not two finite numbers, at place 2. Write null for a value that is missing'],
    [{ label: 'A', lines: [['Vs', [[0, 1]]], ['', [[0, 'high']]]] }, 'plot lines: number 2 has a point that is not two finite numbers, at place 1. Write null for a value that is missing'],
    [{ label: [1, 2], lines: [curve] }, 'plot label: a name is text'],
    [{ ...base, dots: [[{ $no: 1 }, 1, 2]] }, 'plot dots: a name is text'],
    [{ label: 'A', areas: [['Envelope', [[0, 0], [1, 1]]]] }, 'plot areas: "Envelope" needs 3 points or more, and has 2'],
    [{ ...base, dots: [['Now', 45]] }, 'plot dots: "Now" needs two finite numbers, as in [name, x, y]'],
    [{ ...base, dots: [['Now', 45, 57], 7] }, 'plot dots: each one is [name, x, y], and number 2 is not'],
    [{ ...base, rules: [['Max', 'y', 'high']] }, 'plot rules: "Max" needs a finite number, as in [name, "y", value]'],
    [{ ...base, handle: [1] }, 'plot handle: needs two finite numbers, [x, y]'],
    [{ ...base, handle: 'here' }, 'plot handle: needs two finite numbers, [x, y]'],
    [{ ...base, onMark: 5 }, 'plot onMark: expected a function'],
    [{ ...base, handle: [1, 50], onDrag: 'move' }, 'plot onDrag: expected a function'],
  ])('%j is refused', (props, message) => {
    expect(refused(props)).toBe(message);
  });

  test('a number too far off to draw is as far off as a place can be', () => {
    const far = 1e100;
    expect(item({ label: 'A', lines: [['e', [[0, 1], [1, Math.exp(231)], [2, -1e300], [3, '1e200']]]], yMin: 0, yMax: 10 })).toMatchObject({
      lines: [['e', [[0, 1], [1, far], [2, -far], [3, far]]]], yMin: 0, yMax: 10,
    });
    // Everything with a place, and an axis that has to fit it.
    const all = item({ ...base, dots: [['Far', 1e101, -1e300]], rules: [['Top', 'y', 1e200]], areas: [['a', [[0, 0], [1e250, 1], [0, 1]]]] });
    expect(all).toMatchObject({ dots: [['Far', far, -far]], rules: [['Top', 'y', far]], areas: [['a', [[0, 0], [far, 1], [0, 1]]]] });
    expect(item({ label: 'A', handle: [1e200, 5], onDrag: () => undefined }).handle).toEqual([far, 5]);
    expect(item({ ...base, mark: 1e200, onMark: () => undefined }).mark).toBe(60);
  });

  test.each([
    [{ label: 'A', logY: true, lines: [['n log n', [[1, 0], [2, 2]]]] }, 'plot logY: "n log n" has the value 0, and a log axis has no place for zero or less'],
    [{ label: 'A', logX: true, lines: [[[-1, 5], [2, 2]]] }, 'plot logX: line 1 has the value -1, and a log axis has no place for zero or less'],
    [{ label: 'A', logY: true, lines: [[[1, 5]]], areas: [[[1, 1], [2, 2], [3, -4]]] }, 'plot logY: area 1 has the value -4, and a log axis has no place for zero or less'],
    [{ label: 'A', logY: true, lines: [[[1, 5]]], dots: [['Zero', 1, 0]] }, 'plot logY: "Zero" has the value 0, and a log axis has no place for zero or less'],
    [{ label: 'A', logY: true, lines: [[[1, 5]]], rules: [['Floor', 'y', 0]] }, 'plot logY: "Floor" has the value 0, and a log axis has no place for zero or less'],
    [{ label: 'A', logX: true, lines: [[[1, 5]]], handle: [0, 5] }, 'plot logX: the handle has the value 0, and a log axis has no place for zero or less'],
  ])('zero or less on a log axis is refused: %j', (props, message) => {
    expect(refused(props)).toBe(message);
  });
});

describe('the axes', () => {
  const axes = (props: Props) => {
    const { xMin, xMax, yMin, yMax } = item({ label: 'A', ...props });
    return [xMin, xMax, yMin, yMax];
  };
  test.each([
    ['to round numbers', [[3, 52], [57, 71]], [0, 60, 50, 75]],
    ['to zero when it is near', [[10, 120], [100, 480]], [0, 100, 0, 500]],
    ['not to zero when it is far', [[35, 1500], [47.3, 2550]], [35, 47.5, 1500, 2750]],
    ['below zero', [[0, 15], [36089, -56.5]], [0, 40000, -60, 20]],
    ['to zero from below', [[0, -8], [10, -100]], [0, 10, -100, 0]],
    ['on both sides of zero', [[-30, -1.52], [30, 3.8]], [-40, 40, -2, 4]],
    ['small numbers', [[0.002, 0.02], [0.0041, 0.05]], [0.002, 0.0045, 0.02, 0.05]],
    ['large numbers', [[0, 0], [8e11, 9.3e14]], [0, 8e11, 0, 1e15]],
  ])('go %s', (_, points, range) => {
    expect(axes({ lines: [points] })).toEqual(range);
  });

  test('every end of an axis is one of its ticks, and there are four to six', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 400; i++) {
      const size = 10 ** Math.floor(random() * 12 - 6);
      const a = (random() * 20 - 10) * size;
      const b = a + random() * 20 * size;
      const [, , low = 0, high = 0] = axes({ lines: [[[0, a], [1, b]]] });
      const { values } = plotTicks(low, high);
      expect([values[0], values[values.length - 1]], `${a} to ${b}`).toEqual([low, high]);
      expect(values.length, `${a} to ${b}`).toBeGreaterThanOrEqual(4);
      expect(values.length, `${a} to ${b}`).toBeLessThanOrEqual(6);
      expect(low).toBeLessThanOrEqual(Math.min(a, b));
      expect(high).toBeGreaterThanOrEqual(Math.max(a, b));
    }
  });

  test('one amount lies in the middle, between zero and twice as much', () => {
    expect(axes({ lines: [[[3, 42]]] })).toEqual([0, 6, 0, 100]);
    expect(axes({ lines: [[[0, 8000], [6, 8000]]] })).toEqual([0, 6, 0, 20000]);
    expect(axes({ lines: [[[0, -5], [6, -5]]] })).toEqual([0, 6, -10, 0]);
    expect(axes({ lines: [[[0, 0], [6, 0]]] })).toEqual([0, 6, 0, 1]);
    expect(axes({ dots: [['Here', 0, 0]] })).toEqual([0, 1, 0, 1]);
  });

  test('amounts and limits that are hardly apart have axes too, and a mark on them', () => {
    const least = 5e-324;
    const near = 0.1 + 0.2;
    for (const [a, b] of [[0, least], [-least, 0], [0, 1e-322], [0.3, near], [1e6, 1e6 + 1e-9]]) {
      const [, , low = 0, high = 0] = within(5000, () => axes({ lines: [[[0, a], [1, b]]] }));
      expect(low, `${a} to ${b}`).toBeLessThan(high);
      const { slide } = within(5000, () => item({ lines: [[[a, 0], [b, 1]]], xMin: a, xMax: b, mark: a, onMark: () => undefined }));
      expect(slide?.[0], `${a} to ${b}`).toBeLessThan(slide?.[1] ?? 0);
    }
  });

  test('limits the model gave stay as they are', () => {
    expect(axes({ lines: [curve], xMin: 0, xMax: 90, yMin: 40, yMax: 80 })).toEqual([0, 90, 40, 80]);
    expect(axes({ lines: [curve], yMin: 0 })).toEqual([0, 60, 0, 80]);
    expect(axes({ lines: [curve], yMax: 123 })).toEqual([0, 60, 40, 123]);
    expect(axes({ lines: [curve], xMin: '5', xMax: '55.5' })).toEqual([5, 55.5, 45, 70]);
  });

  test('limits that are no range are put right', () => {
    expect(axes({ lines: [curve], xMin: 90, xMax: 0 })).toEqual([0, 90, 45, 70]);
    expect(axes({ lines: [curve], yMin: 50, yMax: 50 })).toEqual([0, 60, 45, 70]);
    expect(axes({ lines: [curve], yMin: 'low', yMax: NaN })).toEqual([0, 60, 45, 70]);
    // A start past all there is to draw.
    expect(axes({ lines: [curve], yMin: 100 })).toEqual([0, 60, 100, 200]);
    expect(axes({ lines: [curve], yMax: 10 })).toEqual([0, 60, 0, 10]);
  });

  test('a log axis goes from one power of ten to another', () => {
    expect(axes({ logY: true, lines: [[[20, 20], [1000, 1e6]]] })).toEqual([0, 1000, 10, 1e6]);
    expect(axes({ logX: true, logY: true, lines: [[[3, 0.02], [4000, 0.7]]] })).toEqual([1, 10000, 0.01, 1]);
    expect(axes({ logY: true, lines: [[[0, 100], [5, 100]]] })).toEqual([0, 5, 100, 1000]);
    expect(axes({ logY: true, lines: [[[0, 7]]] })).toEqual([0, 1, 1, 10]);
  });

  test('a limit of zero or less on a log axis is not one', () => {
    expect(axes({ logY: true, lines: [[[0, 5], [5, 500]]], yMin: 0, yMax: 2000 })).toEqual([0, 5, 1, 2000]);
    expect(axes({ logY: true, lines: [[[0, 5], [5, 500]]], yMin: 2, yMax: -1 })).toEqual([0, 5, 2, 1000]);
  });

  test('everything with a place is on the axes', () => {
    expect(
      axes({ lines: [[[10, 10], [20, 20]]], dots: [['Far', 80, 5]], rules: [['Top', 'y', 95], ['Edge', 'x', -40]], handle: [50, 70] })
    ).toEqual([-50, 100, 0, 100]);
  });
});

describe('the mark', () => {
  test('one that points something out stays where it is, on the axes', () => {
    expect(item({ ...base, mark: 45 }).mark).toBe(45);
    expect(item({ ...base, mark: '45' }).mark).toBe(45);
    expect(item({ ...base, mark: 75 })).not.toHaveProperty('mark');
    expect(item({ ...base, mark: 'here' })).not.toHaveProperty('mark');
    expect(item({ ...base, mark: 45 })).not.toHaveProperty('slide');
  });

  test('with onMark it slides along the lines in round hundredths', () => {
    const onMark = vi.fn();
    const { item: got, act } = run({ ...base, mark: 45, onMark });
    expect(got).toMatchObject({ mark: 45, scrub: true, slide: [0, 60, 120] });
    act?.(0, 90);
    expect(onMark).toHaveBeenLastCalledWith(45);
    act?.(0, 0);
    expect(onMark).toHaveBeenLastCalledWith(0);
    act?.(0, 121);
    expect(onMark).toHaveBeenLastCalledWith(60);
    act?.(0, -3);
    expect(onMark).toHaveBeenLastCalledWith(0);
    act?.(0, 1);
    expect(onMark).toHaveBeenLastCalledWith(0.5);
    // Nothing else moves a plot without a handle.
    act?.(1, 5);
    expect(onMark).toHaveBeenCalledTimes(5);
  });

  test.each([
    [[[0, 1], [60, 2]], undefined, [0, 60, 120]],
    [[[0, 1], [60, 2]], 5, [0, 60, 12]],
    [[[0, 1], [60, 2]], '2.5', [0, 60, 24]],
    [[[0, 1], [100, 2]], undefined, [0, 100, 100]],
    [[[0, 1], [47, 2]], undefined, [0, 47, 188]],
    [[[20, 1], [1000, 2]], 20, [20, 1000, 49]],
    // On whole numbers of the step, and at both ends.
    [[[3.7, 1], [57.2, 2]], undefined, [3.7, 57.2, 108, 0.5]],
    [[[3, 1], [57, 2]], 10, [3, 57, 6, 10]],
    [[[0.2, 1], [0.9, 2]], 1, [0.2, 0.9, 1]],
    [[[0, 1], [1, 2]], 0.3, [0, 1, 4, 0.3]],
    // As fine as asked for up to as many places as a slider has. Past that so many steps at a time.
    [[[0, 1], [20000, 2]], 1, [0, 20000, 20000]],
    [[[0, 1], [100000, 2]], 1, [0, 100000, 100000]],
    [[[0, 1], [250000, 2]], 1, [0, 250000, 83334, 3]],
    [[[0.5, 1], [100000.5, 2]], 1, [0.5, 100000.5, 50001, 2]],
    [[[0, 1], [0.05, 2]], undefined, [0, 0.05, 100]],
    [[[5, 1]], undefined, [5, 5, 0]],
    [[[0, 1], [10, 2]], -1, [0, 10, 100]],
  ])('the steps of %j with step %j are %j', (points, step, slide) => {
    const got = item({ label: 'A', lines: [points], step, onMark: () => undefined });
    expect(got.slide).toEqual(slide);
    expect(got.slide?.[2]).toBeLessThanOrEqual(plotSlides);
  });

  test('every place the steps give is one the answer hears, up to the end of the line', () => {
    const onMark = vi.fn();
    const heard = (props: Props, steps: number[]) => {
      onMark.mockClear();
      const { act } = run({ label: 'A', ...props, onMark });
      for (const n of steps) act?.(0, n);
      return onMark.mock.calls.map(([x]) => x as number);
    };
    expect(heard({ lines: [[[0, 0], [20000, 4]]], step: 1 }, [100, 101, 19999, 20000])).toEqual([100, 101, 19999, 20000]);
    expect(heard({ lines: [[[3, 1], [57, 2]]], step: 10 }, [0, 1, 2, 5, 6, 9])).toEqual([3, 10, 20, 50, 57, 57]);
    expect(heard({ lines: [[[-7, 1], [7, 2]]], step: 5 }, [0, 1, 2, 3, 4])).toEqual([-7, -5, 0, 5, 7]);
  });

  test('with onMark there is always one to take hold of', () => {
    const onMark = () => undefined;
    for (const mark of [null, undefined, false, NaN, 'here']) expect(item({ label: 'A', lines: [[[1, 5], [4, 4]]], mark, onMark })).toMatchObject({ mark: 1, scrub: true });
    // Without a handler, none is none.
    for (const none of [undefined, null, false]) expect(item({ label: 'A', lines: [[[1, 5], [4, 4]]], mark: null, onMark: none })).not.toHaveProperty('mark');
  });

  test('it starts at the first step, and stays within them', () => {
    const onMark = () => undefined;
    expect(item({ ...base, onMark }).mark).toBe(0);
    expect(item({ ...base, mark: 99, onMark }).mark).toBe(60);
    expect(item({ ...base, mark: -5, onMark }).mark).toBe(0);
    expect(item({ label: 'A', lines: [[[10, 1], [20, 2]]], dots: [['Far', 90, 1]], onMark })).toMatchObject({
      mark: 10,
      slide: [10, 20, 100],
      xMax: 100,
    });
  });

  test('a line that goes straight up does not say where it slides', () => {
    const onMark = () => undefined;
    const up = ['Margin', [[90, 1], [90, 2]]];
    expect(item({ label: 'A', lines: [[[10, 1], [20, 2]], up], onMark }).slide).toEqual([10, 20, 100]);
    expect(item({ label: 'A', lines: [up], onMark }).slide).toEqual([90, 90, 0]);
  });

  test('with no line it slides along the axis', () => {
    expect(
      item({ label: 'A', areas: [['R', [[0, 0], [40, 10], [40, 0]]]], onMark: () => undefined }).slide
    ).toEqual([0, 40, 160]);
  });

  test('on a log axis it takes a hundred equal ratios', () => {
    const onMark = vi.fn();
    const { item: got, act } = run({ label: 'A', logX: true, lines: [[[1, 5], [10000, 9]]], step: 7, mark: 100, onMark });
    expect(got).toMatchObject({ mark: 100, slide: [1, 10000, 100] });
    act?.(0, 50);
    expect(onMark).toHaveBeenLastCalledWith(100);
    act?.(0, 25);
    expect(onMark).toHaveBeenLastCalledWith(10);
    act?.(0, 1);
    expect(onMark).toHaveBeenLastCalledWith(1.096);
    act?.(0, 100);
    expect(onMark).toHaveBeenLastCalledWith(10000);
  });

  test('onChange alone moves the mark', () => {
    const onChange = vi.fn();
    const { item: got, act } = run({ ...base, mark: 30, onChange });
    expect(got.scrub).toBe(true);
    act?.(0, 20);
    expect(onChange).toHaveBeenLastCalledWith(10);
  });
});

describe('the handle', () => {
  const envelope = { label: 'Loading', areas: [['Envelope', [[35, 1500], [41, 2550], [47.3, 2550], [47.3, 1500]]]] };
  test('one without a handler is a point on the axes', () => {
    const { item: got, act } = run({ ...envelope, handle: [41.2, 2300] });
    expect(got.handle).toEqual([41.2, 2300]);
    expect(got).not.toHaveProperty('drag');
    expect(got).not.toHaveProperty('grid');
    expect(act).toBeUndefined();
    expect(item({ ...envelope, handle: { $x: '41.2', $y: 2300 } }).handle).toEqual([41.2, 2300]);
  });

  test('it widens the axes, and stays inside limits the model gave', () => {
    expect(item({ ...envelope, handle: [60, 3100] })).toMatchObject({ xMax: 60, yMax: 3500, handle: [60, 3100] });
    expect(item({ ...envelope, handle: [60, 3100], xMax: 48, yMax: 2700 }).handle).toEqual([48, 2700]);
  });

  test('with onDrag it moves over the whole plot, in steps', () => {
    const onDrag = vi.fn();
    const { item: got, act } = run({
      ...envelope, handle: [41.2, 2300], onDrag, stepX: 0.1, stepY: 10, xMin: 34, xMax: 48, yMin: 1400, yMax: 2700,
    });
    expect(got).toMatchObject({ drag: true, grid: [34, 48, 140, 1400, 2700, 130] });
    act?.(1, 72 + plotBase * 90);
    expect(onDrag).toHaveBeenLastCalledWith(41.2, 2300);
    act?.(1, 0);
    expect(onDrag).toHaveBeenLastCalledWith(34, 1400);
    act?.(1, 140 + plotBase * 130);
    expect(onDrag).toHaveBeenLastCalledWith(48, 2700);
    act?.(1, 3 + plotBase * 1);
    expect(onDrag).toHaveBeenLastCalledWith(34.3, 1410);
    // The mark has no handler here.
    act?.(0, 5);
    expect(onDrag).toHaveBeenCalledTimes(4);
  });

  test.each([
    [{}, [35, 47.5, 125, 1500, 2750, 125]],
    [{ step: 1 }, [35, 47.5, 13, 1500, 2750, 1250, 1, 0]],
    [{ step: 1, stepY: 50 }, [35, 47.5, 13, 1500, 2750, 25, 1, 0]],
    [{ stepX: 4 }, [35, 47.5, 4, 1500, 2750, 125, 4, 0]],
    [{ stepX: 0.001 }, [35, 47.5, 6250, 1500, 2750, 125]],
    // Two numbers travel as one here, so there are fewer steps than a mark has.
    [{ stepX: 0.0005, stepY: 400 }, [35, 47.5, 8334, 1500, 2750, 4, 0.0015, 400]],
  ])('its steps with %j are %j', (steps, grid) => {
    expect(item({ ...envelope, handle: [41, 2300], onDrag: () => undefined, ...steps }).grid).toEqual(grid);
  });

  test('it reaches both ends of both axes, and the answer hears whole steps between', () => {
    const onDrag = vi.fn();
    const { act } = run({ ...envelope, handle: [41, 2300], onDrag, stepX: 4, stepY: 400 });
    for (const [nx, ny] of [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]]) act?.(1, nx + plotBase * ny);
    expect(onDrag.mock.calls).toEqual([[35, 1500], [36, 1600], [40, 2000], [44, 2400], [47.5, 2750]]);
  });

  test('the codes of a chart carry every step of a mark and of a handle', () => {
    expect(plotSteps + plotBase * plotSteps).toBeLessThan(1e8);
    for (const n of [0, 1, 4567, plotSlides]) expect(chartValue(viewMark(127, n))).toEqual([0, n]);
    const onDrag = vi.fn();
    const { act } = run({
      label: 'Fine', dots: [['Here', 0, 0]], handle: [0, 0], onDrag, step: 1, xMin: 0, xMax: plotSteps, yMin: 0, yMax: plotSteps,
    });
    for (const [nx, ny] of [[0, 0], [plotSteps, 0], [0, plotSteps], [plotSteps, plotSteps], [1234, 5678]]) {
      const [at, value] = chartValue(viewChart(127, 1, nx + plotBase * ny));
      expect([at, value]).toEqual([1, nx + plotBase * ny]);
      act?.(at, value);
      expect(onDrag).toHaveBeenLastCalledWith(nx, ny);
    }
  });

  test('on log axes it takes a hundred equal ratios each way', () => {
    const onDrag = vi.fn();
    const { item: got, act } = run({ label: 'A', log: 'both', lines: [[[1, 10], [1000, 1e5]]], handle: [10, 100], onDrag });
    expect(got.grid).toEqual([1, 1000, 100, 10, 1e5, 100]);
    act?.(1, 50 + plotBase * 25);
    expect(onDrag).toHaveBeenLastCalledWith(31.62, 100);
  });

  test('onDrag without a handle is dropped, and onChange with one drags it', () => {
    expect(run({ ...base, onDrag: () => undefined }).act).toBeUndefined();
    const onChange = vi.fn();
    const { item: got, act } = run({ ...envelope, handle: [40, 2000], onChange });
    expect(got.drag).toBe(true);
    expect(got).not.toHaveProperty('scrub');
    act?.(1, 0);
    expect(onChange).toHaveBeenLastCalledWith(35, 1500);
  });

  test('a plot can have a mark and a handle', () => {
    const onMark = vi.fn();
    const onDrag = vi.fn();
    const { item: got, act } = run({ ...base, mark: 30, handle: [45, 57], onMark, onDrag });
    expect(got).toMatchObject({ scrub: true, drag: true });
    act?.(0, 2);
    act?.(1, 2 + plotBase * 3);
    expect(onMark).toHaveBeenCalledExactlyOnceWith(1);
    expect(onDrag).toHaveBeenCalledExactlyOnceWith(1, 45.75);
  });

  test('disabled is kept, and nothing else of that kind', () => {
    expect(item({ ...base, disabled: true, onMark: () => undefined })).toMatchObject({ disabled: true, scrub: true });
    expect(item({ ...base, disabled: false })).not.toHaveProperty('disabled');
  });
});

describe('the page and the guest count steps alike', () => {
  test.each<[Props]>([
    [base],
    [{ ...base, step: 0.3 }],
    [{ ...base, step: 7 }],
    [{ label: 'A', lines: [[[-3.3, 1], [8.1, 2]]], step: 0.7 }],
    [{ label: 'A', lines: [[[3.7, 1], [57.2, 2]]] }],
    [{ label: 'A', logX: true, lines: [[[2, 1], [70000, 2]]] }],
    [{ label: 'A', lines: [[[0.001, 1], [0.004, 2]]] }],
    [{ label: 'A', lines: [[[-1e9, 1], [1e9, 2]]], step: 1 }],
  ])('%j', (props) => {
    const seen: number[] = [];
    const { item: got, act } = run({ ...props, onMark: (x: number) => seen.push(x) });
    const [from, to, count, step] = got.slide ?? [0, 0, 0];
    for (let n = 0; n <= count; n++) act?.(0, n);
    expect(seen).toEqual(
      Array.from({ length: count + 1 }, (_, n) => plotPlace(from, to, count, n, got.logX, step))
    );
    expect(seen[0]).toBe(from);
    expect(seen[count]).toBe(to);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });
});

describe('the item the host takes', () => {
  const good: PlotFields = { label: 'A', lines: [['Vs', curve]], xMin: 0, xMax: 60, yMin: 40, yMax: 70 };
  const parses = (value: unknown) => shape.safeParse(value).success;
  test('holds what the guest made and nothing else', () => {
    expect(parses(good)).toBe(true);
    expect(parses({ ...good, tag: 'plot' })).toBe(false);
    expect(parses({ ...good, style: 'x' })).toBe(false);
    expect(parses({ ...good, label: ' ' })).toBe(false);
    expect(parses({ ...good, lines: Array(13).fill(['a', curve]) })).toBe(false);
    expect(parses({ ...good, areas: Array(7).fill(['a', curve]) })).toBe(false);
    expect(parses({ ...good, lines: [['a', []]] })).toBe(false);
    expect(parses({ ...good, lines: [['a', Array(257).fill([0, 0])]] })).toBe(false);
    expect(parses({ ...good, lines: [['a', curve, 'red']] })).toBe(false);
    expect(parses({ ...good, lines: [['a', curve, '#AABBCC']] })).toBe(false);
    expect(parses({ ...good, lines: [['a', curve, '#aabbcc']] })).toBe(true);
    expect(parses({ ...good, lines: [['a', [[0, Infinity]]]] })).toBe(false);
    expect(parses({ ...good, lines: [['n'.repeat(121), curve]] })).toBe(false);
    expect(parses({ ...good, areas: [['a', curve.slice(0, 2)]] })).toBe(false);
    expect(parses({ ...good, dots: Array(13).fill(['a', 0, 0]) })).toBe(false);
    expect(parses({ ...good, rules: [['a', 'z', 0]] })).toBe(false);
    expect(parses({ ...good, rules: Array(9).fill(['a', 'x', 0]) })).toBe(false);
    expect(parses({ ...good, handle: [1, 2, 3] })).toBe(false);
    expect(parses({ ...good, logX: false })).toBe(false);
    expect(parses({ ...good, gap: [0, 1] })).toBe(false);
    expect(parses({ ...good, gap: [0, 20, ''] })).toBe(false);
    expect(parses({ ...good, gap: [0, 0.5, ''] })).toBe(false);
    expect(parses({ ...good, xTicks: [] })).toBe(false);
    expect(parses({ ...good, xTicks: [[1, '']] })).toBe(false);
    expect(parses({ ...good, xTicks: [[1, 'a'.repeat(25)]] })).toBe(false);
    expect(parses({ ...good, xTicks: Array.from({ length: 25 }, (_, i) => i) })).toBe(false);
    expect(parses({ ...good, scrub: true, slide: [0, 60, plotSlides] })).toBe(true);
    expect(parses({ ...good, scrub: true, slide: [0, 60, plotSlides + 1] })).toBe(false);
    expect(parses({ ...good, scrub: true, slide: [0, 60, 4, 0] })).toBe(false);
    expect(parses({ ...good, scrub: true, slide: [0, 60, 4, 17, 1] })).toBe(false);
    expect(parses({ ...good, grid: [0, 60, 10000, 40, 70, 10] })).toBe(false);
    expect(parses({ ...good, grid: [0, 60, 10, 40, 70, 10, 6] })).toBe(false);
    expect(parses({ ...good, grid: [0, 60, 10, 40, 70, 10, -6, 0] })).toBe(false);
    // Only a line has gaps, and only up.
    expect(parses({ ...good, lines: [['a', [[0, 1], [1, null], [2, 1]]]] })).toBe(true);
    expect(parses({ ...good, lines: [['a', [[0, 1], [null, 1], [2, 1]]]] })).toBe(false);
    expect(parses({ ...good, lines: [['a', [[0, 1], null, [2, 1]]]] })).toBe(false);
    expect(parses({ ...good, areas: [['a', [[0, 1], [1, null], [2, 1], [3, 1]]]] })).toBe(false);
    expect(parses({ ...good, scrub: true, slide: [0, 60, 1.5] })).toBe(false);
  });

  test.each<[Partial<PlotFields>, string]>([
    [{ label: undefined }, 'plot label: a plot needs a name'],
    [{ lines: undefined }, 'plot lines: there is nothing to draw'],
    ...[[[0, null]], [[0, null], [1, 5]], [[0, 5], [1, null]], [[0, 5], [1, null], [2, null], [3, 5]]].map(
      (points): [Partial<PlotFields>, string] => [{ lines: [['a', points as [number, number | null][]]] }, 'plot lines: a gap in a line is one entry between two values']
    ),
    [{ xMin: undefined }, 'plot xMin: the x axis needs a start below its end'],
    [{ xMin: 60 }, 'plot xMin: the x axis needs a start below its end'],
    [{ yMax: 30 }, 'plot yMin: the y axis needs a start below its end'],
    [{ logX: true }, 'plot logX: a log axis has no place for zero or less'],
    [{ logY: true, rules: [['Floor', 'y', 0]] }, 'plot logY: a log axis has no place for zero or less'],
    [{ logY: true, dots: [['Zero', 5, -1]] }, 'plot logY: a log axis has no place for zero or less'],
    [{ logY: true, handle: [5, 0] }, 'plot logY: a log axis has no place for zero or less'],
    [{ mark: 61 }, 'plot mark: the mark is outside the x axis'],
    [{ mark: -1 }, 'plot mark: the mark is outside the x axis'],
    [{ gap: [0, 1, ''], rules: [['Max', 'y', 65]] }, 'plot gap: a gap is at the mark, and there is none'],
    [{ gap: [0, 1, ''], mark: 5 }, 'plot gap: a gap is between two lines, or a line and a rule across the plot'],
    [{ gap: [0, 0, ''], mark: 5 }, 'plot gap: a gap is between two lines, or a line and a rule across the plot'],
    [{ gap: [0, 1, ''], mark: 5, rules: [['Va', 'x', 50]] }, 'plot gap: a gap is between two lines, or a line and a rule across the plot'],
    [{ xTicks: [10, 61] }, 'plot xTicks: ticks must lie on the axis, each past the one before'],
    [{ yTicks: [50, [50, 'a']] }, 'plot yTicks: ticks must lie on the axis, each past the one before'],
    [{ handle: [61, 50] }, 'plot handle: the handle is outside the axes'],
    [{ handle: [30, 39] }, 'plot handle: the handle is outside the axes'],
    [{ scrub: true }, 'plot onMark: a mark to slide needs its place and its steps'],
    [{ slide: [0, 60, 10], mark: 5 }, 'plot onMark: a mark to slide needs its place and its steps'],
    [{ scrub: true, slide: [0, 60, 10] }, 'plot onMark: a mark to slide needs its place and its steps'],
    [{ scrub: true, slide: [60, 0, 10], mark: 5 }, 'plot onMark: the steps of the mark do not fit its range'],
    [{ scrub: true, slide: [0, 60, 0], mark: 5 }, 'plot onMark: the steps of the mark do not fit its range'],
    // The page and the guest count alike.
    [{ scrub: true, slide: [0, 60, 5, 17], mark: 5 }, 'plot onMark: the steps of the mark do not fit its range'],
    [{ drag: true, grid: [0, 60, 10, 40, 70, 10, 0, 7], handle: [1, 50] }, 'plot onDrag: the steps of the handle do not fit its axes'],
    [{ scrub: true, slide: [10, 50, 10], mark: 55 }, 'plot mark: the mark is outside the range it slides in'],
    [{ drag: true }, 'plot onDrag: a handle to drag needs its place and its steps'],
    [{ drag: true, grid: [0, 60, 10, 40, 70, 10] }, 'plot onDrag: a handle to drag needs its place and its steps'],
    [{ grid: [0, 60, 10, 40, 70, 10], handle: [1, 50] }, 'plot onDrag: a handle to drag needs its place and its steps'],
    [{ drag: true, grid: [0, 60, 10, 70, 40, 10], handle: [1, 50] }, 'plot onDrag: the steps of the handle do not fit its axes'],
  ])('%j cannot be drawn', (change, message) => {
    const item = { ...good, ...change };
    expect(parses(item)).toBe(true);
    expect(checkPlot(item)).toBe(message);
  });

  test('an item that holds together passes', () => {
    expect(checkPlot(good)).toBeUndefined();
    expect(checkPlot({ ...good, logY: true })).toBeUndefined();
    expect(checkPlot({ label: 'A', dots: [['Here', 1, 2]], xMin: 0, xMax: 2, yMin: 0, yMax: 4 })).toBeUndefined();
    expect(checkPlot({ ...good, scrub: true, slide: [5, 5, 0], mark: 5 })).toBeUndefined();
    expect(checkPlot({ ...good, scrub: true, slide: [3, 60, 4, 17], mark: 5 })).toBeUndefined();
    expect(checkPlot({ ...good, drag: true, grid: [0, 60, 10, 40, 70, 5, 0, 7], handle: [1, 50] })).toBeUndefined();
    // A gap needs no place on a log axis.
    expect(checkPlot({ ...good, logX: true, logY: true, xMin: 1, lines: [['a', [[1, 50], [0, null], [2, 60]]]] })).toBeUndefined();
  });
});

describe('in the engine that runs an answer', () => {
  const helpers =
    'const word=' + word + ';const color=' + color + ';const read=v=>v;const guest=' + plotGuest + ';';
  const props = {
    title: 'Latency against load',
    x: 'Load',
    xUnit: 'requests/s',
    y: 'Latency (ms)',
    log: 'y',
    series: [
      { $name: 'p50', $points: [[100, 12], [1000, 130]] },
      ['p99', [{ $x: 100, $y: '70' }, { $x: 1000, $y: 2800 }], 'red'],
    ],
    regions: [['Over', [[800, 500], [1000, 500], [1000, 2800]], 'warning']],
    markers: [[900, 310, 'Now']],
    limits: [['SLO', 500, 'danger']],
    handle: [500, 100],
    mark: 800,
    gap: ['p99', 'SLO', 'Over by'],
    yTicks: [500, [100, 'fast']],
    step: 50,
  };

  test('the guest code is one function, and gives what it gives here', async () => {
    const engine = await newQuickJSWASMModuleFromVariant(variant);
    const there = engine.evalCode(
      '(()=>{' +
        helpers +
        'const rest=' +
        JSON.stringify(props) +
        ';const heard=[];' +
        'const act=guest(rest,[],{onMark:x=>heard.push(x),onDrag:(x,y)=>heard.push([x,y])});' +
        'act(0,3);act(1,7+10000*2);act(1,1e9);' +
        'return JSON.stringify([rest,heard])})()'
    );
    const heard: unknown[] = [];
    const { item: here, act } = run({
      ...structuredClone(props),
      onMark: (x: number) => heard.push(x),
      onDrag: (x: number, y: number) => heard.push([x, y]),
    });
    act?.(0, 3);
    act?.(1, 7 + plotBase * 2);
    act?.(1, 1e9);
    expect(JSON.parse(String(there))).toEqual([here, heard]);
    expect(here).toMatchObject({
      label: 'Latency against load',
      xTitle: 'Load (requests/s)',
      logY: true,
      scrub: true,
      drag: true,
      slide: [100, 1000, 18],
      mark: 800,
      gap: [1, 2, 'Over by'],
      yTicks: [[100, 'fast'], 500],
    });
    expect(heard).toHaveLength(3);
  });

  test('a refusal is an error with the tag and the prop, there as here', async () => {
    const engine = await newQuickJSWASMModuleFromVariant(variant);
    const there = engine.evalCode(
      '(()=>{' + helpers + 'try{guest({label:"A",logY:true,lines:[["n",[[1,0]]]]},[],{})}catch(e){return e.message}})()'
    );
    expect(there).toBe('plot logY: "n" has the value 0, and a log axis has no place for zero or less');
  });

  test('it is written for an engine of 2020', () => {
    // No syntax later than optional chaining and `??`, and nothing of the page.
    expect(plotGuest).not.toMatch(/\?\?=|\|\|=|&&=|\.at\(|Object\.hasOwn|structuredClone|\bdocument\b|\bwindow\b|\bglobalThis\b|\bFunction\b|\beval\b/);
    expect(plotGuest.trimStart().startsWith('(rest,children,handlers)=>')).toBe(true);
  });
});
