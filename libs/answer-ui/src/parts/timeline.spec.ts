import { expect, test, vi } from 'vitest';
import * as z from 'zod';
import type { ViewItem } from '../api';
import { stepPlace, viewChart, viewMark } from '../view/codes';
import type { TimelineItem } from '../view/timeline';
import { acceptsPartInput } from '.';
import { checkTimeline, timelineAttributes, timelineFields, timelineGuest } from './timeline';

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
type Handlers = Record<string, (...args: unknown[]) => unknown>;
const guest = new Function('word', 'list', 'color', 'read', 'return ' + timelineGuest)(word, list, color, read) as (
  rest: Record<string, unknown>,
  children: unknown[],
  handlers: Handlers
) => ((at: number) => unknown) | undefined;

const item = z.strictObject(timelineFields);
/** What the guest makes of the props a model wrote. It has to pass the host as well. */
function shaped(props: Record<string, unknown>, handlers: Handlers = {}) {
  const rest = structuredClone(props);
  const handler = guest(rest, [], handlers);
  const parsed = item.parse(rest) as TimelineItem;
  expect(checkTimeline(parsed)).toBeUndefined();
  return Object.assign(rest, { handler }) as Record<string, unknown> & { handler?: (at: number) => unknown };
}
const refused = (props: Record<string, unknown>) => () => guest(structuredClone(props), [], {});
const spans = (written: unknown, more = {}) => shaped({ label: 'a', spans: written, ...more }).spans;

test('spans, named ticks and a mark, as the contract writes them', () => {
  const made = shaped({
    label: 'KSEA forecast',
    unit: 'UTC',
    spans: [
      ['VFR', 18, 22, 'good'],
      ['MVFR', 22, 26, 'info'],
      ['IFR in rain', 26, 32, 'bad', 'Ceiling 600 ft'],
    ],
    ticks: [[18, '18Z'], [24, '00Z'], [30, '06Z'], [32]],
    mark: 23,
  });
  expect(made).toEqual({
    label: 'KSEA forecast',
    unit: 'UTC',
    spans: [
      ['VFR', 18, 22, 'good'],
      ['MVFR', 22, 26, 'info'],
      ['IFR in rain', 26, 32, 'bad', 'Ceiling 600 ft'],
    ],
    ticks: [[18, '18Z'], [24, '00Z'], [30, '06Z'], [32]],
    // The ends of the axis are those of what is on it.
    min: 18,
    max: 32,
    mark: 23,
    handler: undefined,
  });
});

test('the least a timeline needs is a label and one span', () => {
  expect(shaped({ label: 'Window', spans: [['Open', 2, 5]] })).toEqual({
    label: 'Window',
    spans: [['Open', 2, 5, 'signal']],
    min: 2,
    max: 5,
    handler: undefined,
  });
  // A moment alone has no length to make an axis of, so it gets one.
  expect(shaped({ label: 'Launch', spans: [['Go', 7]] })).toMatchObject({ spans: [['Go', 7, 7, 'signal']], min: 6, max: 8 });
});

test('a span is a name and where it lies, in the shapes people write it', () => {
  // A moment: no end, the same end, or a paint where the end would be.
  expect(spans([['Report', 5], ['Freeze', 6, 6], ['Cut', 8, 'red'], ['Done', 9, 'green', 'On time']])).toEqual([
    ['Report', 5, 5, 'signal'],
    ['Freeze', 6, 6, 'signal'],
    ['Cut', 8, 8, 'bad'],
    ['Done', 9, 9, 'good', 'On time'],
  ]);
  // The name after the numbers.
  expect(spans([[1, 4, 'Build'], [4, 'Ship'], [5, 9, 'Soak', 'amber']])).toEqual([
    ['Build', 1, 4, 'signal'],
    ['Ship', 4, 4, 'signal'],
    ['Soak', 5, 9, 'warn'],
  ]);
  // Records, with the names people give their fields.
  expect(
    spans([
      { $name: 'A', $from: 1, $to: 3, $paint: 'info', $detail: 'first' },
      { $label: 'B', $start: '3', $end: '4.5', $color: '#0af', $note: 'second' },
      { $title: 'C', $at: 6 },
    ])
  ).toEqual([
    ['A', 1, 3, 'info', 'first'],
    ['B', 3, 4.5, '#00aaff', 'second'],
    ['C', 6, 6, 'signal'],
  ]);
  // Ends the wrong way round are the same span.
  expect(spans([['Back', 9, 4]])).toEqual([['Back', 4, 9, 'signal']]);
  // Words where the paint goes say more about the span. One word that is no paint is dropped.
  expect(spans([['Leg 1', 1, 2, 'KSEA to KBOI'], ['Leg 2', 2, 3, 'sparkly']])).toEqual([
    ['Leg 1', 1, 2, 'signal', 'KSEA to KBOI'],
    ['Leg 2', 2, 3, 'signal'],
  ]);
  expect((spans([['n'.repeat(200), 1, 2, 'ink', 'd'.repeat(200)]]) as string[][])[0].map((v) => String(v).length)).toEqual([
    120, 1, 1, 3, 120,
  ]);
  // Spans of one name share a row. Two long names that begin alike are two rows.
  const [a, b, again] = (spans(['one', 'two', 'one'].map((end, i) => ['n'.repeat(130) + ' ' + end, i, i + 1])) as string[][]).map(([name]) => name);
  expect(a).toMatch(/^n+\u2026n+ one$/);
  expect(b).toMatch(/^n+\u2026n+ two$/);
  expect(again).toBe(a);
});

test('every prop goes by the other names people use for it', () => {
  expect(
    shaped({ title: 'Plan', units: 'week', events: [['Dev', 1, 6]], axis: [[1, 'Start']], start: 0, end: 10, now: 7 })
  ).toEqual({
    label: 'Plan',
    unit: 'week',
    spans: [['Dev', 1, 6, 'signal']],
    ticks: [[1, 'Start']],
    min: 0,
    max: 10,
    mark: 7,
    handler: undefined,
  });
  for (const name of ['items', 'bars', 'rows', 'data', 'segments', 'tasks'])
    expect(shaped({ name: 'a', [name]: [['b', 1, 2]] }).spans).toEqual([['b', 1, 2, 'signal']]);
  for (const name of ['at', 'cursor', 'current', 'value']) expect(shaped({ label: 'a', spans: [['b', 1, 3]], [name]: 2 }).mark).toBe(2);
  expect(shaped({ label: 'a', spans: [['b', 1, 3]], from: 0, to: 4, labels: [2] })).toMatchObject({ min: 0, max: 4, ticks: [[2]] });
  const seen = new Set(timelineAttributes);
  for (const name of ['label', 'unit', 'format', 'spans', 'ticks', 'min', 'max', 'mark', 'step', 'onMark', 'title', 'events', 'now', 'onChange'])
    expect(seen.has(name)).toBe(true);
  // None is left on the item for the host to refuse.
  const rest: Record<string, unknown> = Object.fromEntries(timelineAttributes.map((name) => [name, undefined]));
  Object.assign(rest, { label: 'a', spans: [['b', 1, 2]] });
  guest(rest, [], {});
  expect(Object.keys(rest).filter((name) => rest[name] !== undefined).sort()).toEqual(['label', 'max', 'min', 'spans']);
  expect(Object.keys(rest).filter((name) => !(name in timelineFields) && name !== 'onMark' && name !== 'onChange')).toEqual([]);
});

test('min and max make the axis longer, and never cut a span off', () => {
  const ends = (more: object) => {
    const { min, max } = shaped({ label: 'a', spans: [['b', 10, 20]], ...more });
    return [min, max];
  };
  expect(ends({ min: 0, max: 30 })).toEqual([0, 30]);
  expect(ends({ min: 15, max: 18 })).toEqual([10, 20]);
  expect(ends({ ticks: [[5], [40, 'Late']] })).toEqual([5, 40]);
  expect(ends({ mark: 25 })).toEqual([10, 25]);
  expect(ends({ min: '2', max: '22.5' })).toEqual([2, 22.5]);
});

test('ticks are a place and a name, a place alone, or a record', () => {
  const ticks = (written: unknown) => shaped({ label: 'a', spans: [['b', 0, 10]], ticks: written }).ticks;
  expect(ticks([[0, 'start'], ['frame', 10], 4, '6', { $at: 8, $label: 'late' }, [2, 5]])).toEqual([
    [0, 'start'],
    [10, 'frame'],
    [4],
    [6],
    [8, 'late'],
    [2, '5'],
  ]);
  expect(ticks([[1, 't'.repeat(90)]])).toEqual([[1, 't'.repeat(39) + '\u2026']]);
});

test('times of day are minutes since midnight, and run on into the next day', () => {
  const made = shaped({
    label: 'Night',
    unit: 'UTC',
    spans: [['A', '22:00', '02:00'], ['B', '02:00', '08:00', 'Low cloud'], ['C', '6:15Z']],
    ticks: ['22:00', '00:00', '06:00'],
    max: '09:00',
    mark: '03:00',
  });
  expect(made).toMatchObject({
    format: 'clock',
    spans: [
      ['A', 1320, 1560, 'signal'],
      ['B', 1560, 1920, 'signal', 'Low cloud'],
      ['C', 1815, 1815, 'signal'],
    ],
    ticks: [[1320], [1440], [1800]],
    min: 1320,
    max: 1980,
    mark: 1620,
  });
  // A day that does not pass midnight stays on its day.
  expect(spans([['Report', '06:15'], ['Leg', '07:00', '08:35'], ['Limit', '06:15', '20:15']])).toEqual([
    ['Report', 375, 375, 'signal'],
    ['Leg', 420, 515, 'signal'],
    ['Limit', 375, 1215, 'signal'],
  ]);
  // Numbers on a clock are minutes already. An end before its start is the next day.
  expect(shaped({ label: 'a', format: 'clock', spans: [['Upgrade', 1320, 90]] })).toMatchObject({
    format: 'clock',
    spans: [['Upgrade', 1320, 1530, 'signal']],
  });
  for (const format of ['clock', 'time', 'hh:mm', '24h', ' Clock '])
    expect(shaped({ label: 'a', format, spans: [['b', 1, 2]] }).format).toBe('clock');
  for (const kind of ['type', 'kind', 'scale']) expect(shaped({ label: 'a', [kind]: 'time', spans: [['b', 1, 2]] }).format).toBe('clock');
  expect(shaped({ label: 'a', format: 'gantt', spans: [['b', 1, 2]] }).format).toBeUndefined();
});

test('time that has passed is written with colons too, in the unit of the axis', () => {
  // Seconds, where the unit says nothing else: 1:30 is ninety of them.
  expect(shaped({ label: 'Lap', format: 'duration', spans: [['Warm up', 0, '1:30'], ['Run', '1:30', '1:02:05']] })).toMatchObject({
    format: 'duration',
    spans: [['Warm up', 0, 90, 'signal'], ['Run', 90, 3725, 'signal']],
  });
  // Minutes and hours: 1:30 is an hour and a half.
  expect(shaped({ label: 'Leg', format: 'elapsed', unit: 'min', spans: [['Cruise', '0:20', '1:30']] }).spans).toEqual([
    ['Cruise', 20, 90, 'signal'],
  ]);
  expect(shaped({ label: 'Leg', format: 'timer', unit: 'h', spans: [['Cruise', '0:30', '1:30']] }).spans).toEqual([
    ['Cruise', 0.5, 1.5, 'signal'],
  ]);
  // No time passes backwards: the ends were swapped.
  expect(shaped({ label: 'a', format: 'duration', spans: [['b', '2:00', '1:00']] }).spans).toEqual([['b', 60, 120, 'signal']]);
  for (const format of ['duration', 'elapsed', 'mm:ss', 'timer', 'stopwatch'])
    expect(shaped({ label: 'a', format, spans: [['b', 1, 2]] }).format).toBe('duration');
});

test('onMark makes the mark one a person can move, in steps that read well', () => {
  const onMark = vi.fn(() => 'done');
  const made = shaped({ label: 'a', spans: [['b', 18, 32]], mark: 23 }, { onMark });
  expect(made).toMatchObject({ mark: 23, scrub: true, step: 0.1 });
  // A mark comes in as the number of its step from the start, and the answer gets the place.
  expect(made.handler?.(65)).toBe('done');
  expect(onMark).toHaveBeenCalledWith(24.5);
  // Before the first step is the start of the axis, and past the last is its end.
  made.handler?.(-3);
  expect(onMark).toHaveBeenLastCalledWith(18);
  made.handler?.(9999);
  expect(onMark).toHaveBeenLastCalledWith(32);
  // No mark given: it starts where the axis does.
  expect(shaped({ label: 'a', spans: [['b', 18, 32]] }, { onMark })).toMatchObject({ mark: 18, scrub: true });
  // People also call it onChange.
  const onChange = vi.fn();
  shaped({ label: 'a', spans: [['b', 0, 10]] }, { onChange }).handler?.(30);
  expect(onChange).toHaveBeenCalledWith(3);
  // A hundredth of the axis, rounded down to 1, 2 or 5 of a power of ten.
  const step = (from: number, to: number, more = {}) => shaped({ label: 'a', spans: [['b', from, to]], ...more }, { onMark }).step;
  expect([step(0, 100), step(0, 610), step(0, 79), step(0, 10), step(0, 0.3), step(-50, 50)]).toEqual([1, 5, 0.5, 0.1, 0.002, 1]);
  // A clock moves by minutes, a duration by seconds, each in a size a clock shows.
  expect([step(360, 1215, { format: 'clock' }), step(0, 60, { format: 'clock' }), step(0, 2880, { format: 'clock' })]).toEqual([5, 1, 15]);
  expect([step(0, 420, { format: 'duration' }), step(0, 90, { format: 'duration', unit: 'min' })]).toEqual([2, 0.5]);
  // The answer's own step, as a number or as text.
  expect([step(0, 100, { step: 25 }), step(0, 100, { step: '0.5' }), step(0, 100, { step: -3 }), step(0, 100, { step: 'big' })]).toEqual([25, 0.5, 1, 1]);
  // Never so fine that a slider has more places than it can hold.
  expect(step(0, 1000, { step: 0.000001 })).toBe(0.01);
  // Without a handler nothing can be moved, whatever the step.
  expect(shaped({ label: 'a', spans: [['b', 0, 10]], mark: 3, step: 2 })).not.toHaveProperty('scrub');
  expect(shaped({ label: 'a', spans: [['b', 0, 10]], mark: 3, step: 2 })).not.toHaveProperty('step');
});

test('a mark on a clock comes back as the answer writes it: a time where that or the spans are times', () => {
  const told = (props: Record<string, unknown>, n: number) => {
    const onMark = vi.fn();
    const made = shaped({ label: 'a', ...props }, { onMark });
    made.handler?.(n);
    const [at] = onMark.mock.calls[0];
    // What the answer keeps is the same place when it writes it back.
    const again = shaped({ label: 'a', ...props, mark: at }, { onMark });
    const { min, max, step } = made as { min: number; max: number; step: number };
    expect(again.mark, String(at)).toBeCloseTo(Math.min(max, min + n * step), 6);
    return at;
  };
  const day = [['Work', '09:00', '10:00']];
  expect(told({ spans: day, mark: '09:30' }, 10)).toBe('09:10');
  expect(told({ spans: day }, 0)).toBe('09:00');
  expect(told({ spans: day, mark: null }, 999)).toBe('10:00');
  // A mark written as a number of minutes stays one, and so do places that all are.
  expect(told({ spans: day, mark: 570 }, 10)).toBe(550);
  expect(told({ format: 'clock', spans: [['Work', 540, 600]] }, 10)).toBe(550);
  // The spans say which it is, and not a tick or an end of the axis.
  expect(told({ format: 'clock', spans: [['Work', 540, 600]], ticks: [['09:30', 'Break']], min: '09:00' }, 10)).toBe(550);
  // Past midnight it is a time of the next day.
  const night = [['Night', '22:00', '06:00']];
  expect(told({ spans: night, step: 30 }, 7)).toBe('01:30');
  expect(told({ spans: [['Night', '22:00', '02:00']], max: '06:00', step: 30 }, 14)).toBe('05:00');
  // On an axis with that time twice, the hours count on.
  expect(told({ spans: [['All day', '00:00', '30:00']], step: 30 }, 51)).toBe('25:30');
  expect(told({ spans: [['All day', '00:00', '24:00']], step: 30 }, 48)).toBe('24:00');
  expect(told({ spans: day, step: 0.5 }, 3)).toBe('09:01:30');
  // Time that has passed stays a number.
  const onMark = vi.fn();
  shaped({ label: 'a', format: 'duration', spans: [['b', '0:00', '1:30']], step: 10 }, { onMark }).handler?.(3);
  expect(onMark).toHaveBeenCalledWith(30);
});

/** The count of days from 1970-01-01 to a day, as the page's own calendar has it. */
const day = (iso: string) => Date.parse(iso + 'T00:00Z') / 864e5;

test('a place can be a date, which travels as days from the start of 1970', () => {
  const made = shaped({
    label: 'Lease',
    spans: [['Term', '2019-11-05', '2022-11-04'], ['Notice', '2022-08-04', '2022-11-04', 'warn'], ['Survey', '2021-02-28']],
    ticks: [['2020-02-29', 'Leap day'], '2022-08-04'],
    min: '2019-10-01',
    max: '2022-12-31',
    mark: '2021-06-15',
  });
  expect(made).toMatchObject({
    format: 'date',
    spans: [
      ['Term', day('2019-11-05'), day('2022-11-04'), 'signal'],
      ['Notice', day('2022-08-04'), day('2022-11-04'), 'warn'],
      ['Survey', day('2021-02-28'), day('2021-02-28'), 'signal'],
    ],
    ticks: [[day('2020-02-29'), 'Leap day'], [day('2022-08-04')]],
    min: day('2019-10-01'),
    max: day('2022-12-31'),
    mark: day('2021-06-15'),
  });
  // The sums hold before 1970, in a leap year, in a century that is none and in one that is.
  const place = (written: string) => (spans([['a', written]]) as [string, number][])[0][1];
  for (const iso of ['1969-12-31', '1970-01-01', '1900-03-01', '2000-02-29', '2100-03-01', '1600-12-31', '2024-12-31'])
    expect(place(iso), iso).toBe(day(iso));
  // A time of day is a part of a day, and its zone is left out: a date is the day it names.
  expect(place('1970-01-03T06:00')).toBe(2.25);
  for (const written of ['1970-01-03T18:00:00Z', '1970-01-03 18:00', '1970-01-03T18:00+02:00', '1970-01-03T18:00:59.5']) expect(place(written)).toBe(2.75);
});

test('dates are read in the ways people write them', () => {
  const place = (written: string) => (spans([['a', written]]) as [string, number][])[0][1];
  for (const written of ['2023-07-09', '2023/7/9', 'Jul 9, 2023', 'July 9 2023', '9 July 2023', '9th Jul. 2023', ' 2023-07-09 '])
    expect(place(written), written).toBe(day('2023-07-09'));
  // A month is its first day. A day past the end of its month is the last one of it.
  for (const written of ['2023-07', 'July 2023']) expect(place(written), written).toBe(day('2023-07-01'));
  expect([place('2023-02-31'), place('2024-02-30'), place('2023-12-31')]).toEqual([day('2023-02-28'), day('2024-02-29'), day('2023-12-31')]);
  for (const written of ['2023-13-01', '2023-00-10', '2023-07-00', '2023-07-32', '2023-07-09T24:00', 'Jux 9, 2023', '9 July 9 2023', 'July'])
    expect(refused({ label: 'a', spans: [['b', written]] }), written).toThrow('timeline: the start of a span must be a number');
});

test('one axis holds dates or numbers, and never both', () => {
  const both = 'timeline: some places are dates and some are not. Write every place as a date such as "2022-09-17", or every place as a number';
  expect(refused({ label: 'a', spans: [['b', '2023-07-09', 40]] })).toThrow(both);
  expect(refused({ label: 'a', spans: [['b', '2023-07-09', '2023-08-01']], ticks: [[3, 'c']] })).toThrow(both);
  expect(refused({ label: 'a', spans: [['b', '2023-07-09', '2023-08-01']], mark: '14:30' })).toThrow(both);
  expect(refused({ label: 'a', spans: [['b', 1, 5]], max: '2023-08-01' })).toThrow(both);
});

test('a mark on dates moves by whole days, and the answer gets a date as it would write one', () => {
  const onMark = vi.fn();
  const made = shaped({ label: 'a', spans: [['b', '2023-12-20', '2024-03-05']], mark: '2024-01-10' }, { onMark });
  expect(made).toMatchObject({ mark: day('2024-01-10'), scrub: true, step: 1 });
  made.handler?.(12);
  expect(onMark).toHaveBeenLastCalledWith('2024-01-01');
  made.handler?.(71);
  expect(onMark).toHaveBeenLastCalledWith('2024-02-29');
  made.handler?.(9999);
  expect(onMark).toHaveBeenLastCalledWith('2024-03-05');
  // By the days the answer gives, and never by a part of one.
  const step = (more: object) => shaped({ label: 'a', spans: [['b', '2023-12-20', '2024-03-05']], ...more }, { onMark }).step;
  expect([step({ step: 7 }), step({ step: '14' }), step({ step: -1 })]).toEqual([7, 14, 1]);
  // An axis with times of day moves by a part of a day that a clock shows, and says the time.
  const timed = shaped({ label: 'a', spans: [['b', '2024-01-01T22:00', '2024-01-02T04:00']] }, { onMark });
  expect(timed.step).toBe(2 / 1440);
  timed.handler?.(0);
  expect(onMark).toHaveBeenLastCalledWith('2024-01-01T22:00');
  timed.handler?.(68);
  expect(onMark).toHaveBeenLastCalledWith('2024-01-02T00:16');
});

test('what cannot be drawn is refused in words that name the tag and the prop', () => {
  // Without a name it says what it is.
  expect(shaped({ spans: [['a', 1, 2]] }).label).toBe('Timeline');
  expect(shaped({ label: ' ', spans: [['a', 1, 2]] }).label).toBe('Timeline');
  expect(refused({ label: 'a' })).toThrow('Expected a list of spans');
  expect(refused({ label: 'a', spans: 'VFR' })).toThrow('Expected a list of spans');
  expect(refused({ label: 'a', spans: [[null, 1, 2]] })).toThrow('timeline: spans are [name, from, to]');
  expect(refused({ label: 'a', spans: [['b']] })).toThrow('timeline: the start of a span must be a number, a time such as "14:30" or a date such as "2022-09-17"');
  expect(refused({ label: 'a', spans: [['b', 'soon']] })).toThrow('timeline: the start of a span must be a number');
  expect(refused({ label: 'a', spans: [['b', NaN, 2]] })).toThrow('timeline: the start of a span must be a number');
  expect(refused({ label: 'a', spans: [['b', 1, Infinity]] })).toThrow('timeline: the end of a span must be a number');
  expect(refused({ label: 'a', spans: [['b', 1, 2]], ticks: 4 })).toThrow('Expected a list of ticks');
  expect(refused({ label: 'a', spans: [['b', 1, 2]], ticks: [['noon']] })).toThrow('timeline: the place of a tick must be a number');
  expect(refused({ label: 'a', spans: [['b', 1, 2]], mark: 'here' })).toThrow('timeline: mark must be a number');
  expect(refused({ label: 'a', spans: [['b', 1, 2]], min: 'x' })).toThrow('timeline: min must be a number');
  expect(refused({ label: 'a', spans: [['b', 1, 2]], max: [] })).toThrow('timeline: max must be a number');
  // A date in milliseconds is past what a mark can carry.
  expect(refused({ label: 'a', spans: [['b', 1767225600000, 1767312000000]] })).toThrow('timeline: the start of a span is too far from zero');
  // 25:99 is no time.
  expect(refused({ label: 'a', spans: [['b', '25:99']] })).toThrow('timeline: the start of a span must be a number');
});

test('what is not there yet is left out, and the rest is drawn', () => {
  const plain = shaped({ label: 'a', spans: [['b', 1, 2]] });
  for (const none of [null, false]) expect(shaped({ label: 'a', spans: [none, ['b', 1, 2]], ticks: none, mark: none })).toEqual(plain);
  expect(shaped({ label: 'a', spans: [['b', 1, 2]], ticks: [[1, 'Start'], [null, 'Now'], false, { $at: null, $text: 'Now' }] }).ticks).toEqual([[1, 'Start']]);
  // None of them is there: then neither is the timeline. A name that was not written right is a mistake.
  for (const spans of [[], [null], [false]]) expect(refused({ label: 'a', spans })()).toBeNull();
  expect(refused({ label: 'a', spans: [undefined] })).toThrow('timeline: spans are empty');
});

test('it stops at twenty-four spans and twelve ticks', () => {
  const many = (count: number) => Array.from({ length: count }, (_, i) => ['s' + i, i, i + 1]);
  expect(spans(many(24))).toHaveLength(24);
  expect(refused({ label: 'a', spans: many(25) })).toThrow('timeline: at most 24 spans');
  const ticks = (count: number) => Array.from({ length: count }, (_, i) => i);
  expect(shaped({ label: 'a', spans: many(2), ticks: ticks(12) }).ticks).toHaveLength(12);
  expect(refused({ label: 'a', spans: many(2), ticks: ticks(13) })).toThrow('timeline: at most 12 ticks');
});

const plain: TimelineItem = { label: 'Plan', min: 0, max: 10, spans: [['Dev', 1, 6, 'signal']] };
const ok = (over: object) => item.safeParse({ ...plain, ...over }).success;

test('the host takes only the fields of a timeline, each of its own kind', () => {
  expect(ok({})).toBe(true);
  expect(ok({ format: 'date' })).toBe(true);
  expect(
    ok({ unit: 'week', format: 'clock', ticks: [[1], [2, 'two']], mark: 3, scrub: true, step: 0.5, spans: [['Dev', 1, 6, '#aabbcc', 'Build']] })
  ).toBe(true);
  for (const over of [
    { label: '' },
    { label: 'x'.repeat(121) },
    { unit: '' },
    { format: 'gantt' },
    { min: '0' },
    { max: 1e9 },
    { max: Infinity },
    { spans: [] },
    { spans: [['Dev', 1, 6]] },
    { spans: [['', 1, 6, 'signal']] },
    { spans: [['Dev', '1', 6, 'signal']] },
    { spans: [['Dev', 1, 6, 'red']] },
    { spans: [['Dev', 1, 6, '#ABCDEF']] },
    { spans: [['Dev', 1, 6, 'url(#a)']] },
    { spans: [['Dev', 1, 6, 'signal', '']] },
    { spans: [['Dev', 1, 6, 'signal', 'd'.repeat(121)]] },
    { spans: Array.from({ length: 25 }, () => ['Dev', 1, 6, 'signal']) },
    { ticks: [] },
    { ticks: [[1, '']] },
    { ticks: [[1, 't'.repeat(41)]] },
    { ticks: [1] },
    { ticks: Array.from({ length: 13 }, (_, i) => [i]) },
    { mark: '3' },
    { mark: NaN },
    { scrub: false },
    { step: 0 },
    { step: -1 },
    { onMark: 1 },
    { style: 'color: red' },
  ])
    expect(ok(over), JSON.stringify(over)).toBe(false);
  for (const missing of ['label', 'min', 'max', 'spans'] as const) {
    const rest: Record<string, unknown> = { ...plain };
    delete rest[missing];
    expect(item.safeParse(rest).success).toBe(false);
  }
});

test('fields that are each right can still make no timeline', () => {
  const check = (over: object) => checkTimeline({ ...plain, ...over } as TimelineItem);
  expect(check({})).toBeUndefined();
  expect(check({ ticks: [[0], [10]], mark: 10, spans: [['Dev', 0, 10, 'ink'], ['Go', 4, 4, 'bad']] })).toBeUndefined();
  expect(check({ max: 0 })).toBe('timeline: max must be above min');
  expect(check({ spans: [['Dev', 6, 1, 'signal']] })).toBe('timeline: spans must run forward, from min to max');
  expect(check({ spans: [['Dev', -1, 6, 'signal']] })).toBe('timeline: spans must run forward, from min to max');
  expect(check({ spans: [['Dev', 1, 11, 'signal']] })).toBe('timeline: spans must run forward, from min to max');
  expect(check({ ticks: [[11]] })).toBe('timeline: ticks must lie from min to max');
  expect(check({ mark: -1 })).toBe('timeline: mark must lie from min to max');
  expect(check({ scrub: true })).toBe('timeline: a mark to move needs mark and step');
  expect(check({ scrub: true, mark: 3 })).toBe('timeline: a mark to move needs mark and step');
  expect(check({ scrub: true, mark: 3, step: 1 })).toBeUndefined();
  expect(check({ step: 0.00001 })).toBe('timeline: step is too small for the axis');
});

test('a mark a person sends is taken only on a step of an axis they may move', () => {
  const moving: TimelineItem = { ...plain, mark: 3, scrub: true, step: 0.5 };
  // It travels as the number of its step.
  const takes = (p: TimelineItem, code: number) =>
    acceptsPartInput({ tag: 'timeline', depth: 0, ...p } as unknown as ViewItem, code);
  const steps = (p: TimelineItem) =>
    [0, 1, 3, 4, 5, 19, 20, 21, 1000].filter((n) => takes(p, viewMark(0, n)));
  expect(steps(moving)).toEqual([0, 1, 3, 4, 5, 19, 20]);
  for (const n of [-1, 0.5, 2.25]) expect(takes(moving, viewMark(0, n))).toBe(false);
  // The end of the axis is the last step, also where the steps do not come out even.
  expect(steps({ ...moving, step: 3 })).toEqual([0, 1, 3, 4]);
  expect(stepPlace(0, 10, 3, 4)).toBe(10);
  // A mark is at place 0. Nothing else of it can be moved, and no key or press is one.
  expect(takes(moving, viewChart(0, 1, 3))).toBe(false);
  expect(takes(moving, 1)).toBe(false);
  expect(steps({ ...plain, mark: 3, step: 0.5 })).toEqual([]);
});
