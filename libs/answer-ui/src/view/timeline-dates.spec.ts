import { expect, test } from 'vitest';
import { dateLabel, dateOf, dateText, dateTicks, dateTitle, daysOf, type DateAxis } from './timeline-dates';

const axis = (from: [number, number, number], to: [number, number, number]): DateAxis => ({ min: daysOf(...from), max: daysOf(...to), timed: false });
const texts = (a: DateAxis, most?: number) => dateTicks(a, most).map(([, text]) => text);

test('days are counted as the calendar of the page counts them, both ways', () => {
  // Every eleventh day over eight centuries, with leap years, centuries that are none and one that is.
  for (let days = daysOf(1580, 1, 1); days < daysOf(2420, 1, 1); days += 11) {
    const date = new Date(days * 864e5);
    const [year, month, day] = dateOf(days);
    if (year !== date.getUTCFullYear() || month !== date.getUTCMonth() + 1 || day !== date.getUTCDate()) expect(`${year}-${month}-${day}`).toBe(date.toISOString());
    if (daysOf(year, month, day) !== days) expect(daysOf(year, month, day)).toBe(days);
  }
  expect(daysOf(1970, 1, 1)).toBe(0);
});

test('a date is written in full, with its time of day where the axis has times', () => {
  expect(dateText(daysOf(2023, 9, 4))).toBe('Sep 4, 2023');
  expect(dateText(daysOf(2023, 9, 4) + 0.5, true)).toBe('Sep 4, 2023 12:00');
  // The last half minute of a day belongs to the next.
  expect(dateText(daysOf(2023, 12, 31) + 0.99999, true)).toBe('Jan 1, 2024 00:00');
});

test('under a tick a date leaves out what the whole axis shares', () => {
  const one = axis([2023, 2, 1], [2023, 11, 30]);
  expect([dateLabel(daysOf(2023, 6, 5), one), dateTitle(one)]).toEqual(['Jun 5', '2023']);
  const two = axis([2023, 2, 1], [2024, 11, 30]);
  expect([dateLabel(daysOf(2023, 6, 5), two), dateTitle(two)]).toEqual(['Jun 5, 2023', '2023–2024']);
  const day: DateAxis = { min: daysOf(2023, 6, 5) + 0.25, max: daysOf(2023, 6, 5) + 0.75, timed: true };
  expect([dateLabel(day.min, day), dateTitle(day)]).toEqual(['06:00', 'Jun 5, 2023']);
});

test('round ticks are days, weeks, months or years, as the range needs', () => {
  expect(texts(axis([2023, 6, 5], [2023, 6, 9]))).toEqual(['Jun 5', 'Jun 6', 'Jun 7', 'Jun 8', 'Jun 9']);
  expect(texts(axis([2023, 6, 5], [2023, 7, 6]))).toEqual(['Jun 5', 'Jun 12', 'Jun 19', 'Jun 26', 'Jul 3']);
  expect(texts(axis([2023, 1, 20], [2023, 7, 6]))).toEqual(['Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul']);
  // The year is said at the first tick, and again where a new one begins.
  expect(texts(axis([2022, 10, 1], [2023, 3, 20]))).toEqual(['Oct 2022', 'Nov', 'Dec', 'Jan 2023', 'Feb', 'Mar']);
  expect(texts(axis([2022, 12, 26], [2023, 1, 9]))).toEqual(['Dec 26, 2022', 'Jan 2, 2023', 'Jan 9']);
  expect(texts(axis([2020, 3, 9], [2025, 3, 9]))).toEqual(['2021', '2022', '2023', '2024', '2025']);
  expect(texts(axis([1903, 1, 1], [1999, 1, 1]))).toEqual(['1920', '1940', '1960', '1980']);
  // Each on the first of its month or year.
  expect(dateTicks(axis([2020, 3, 9], [2023, 3, 9])).every(([at]) => dateOf(at)[2] === 1)).toBe(true);
});

test('there are no more ticks than have room, and always some', () => {
  for (const [from, to] of [
    [[2023, 6, 5], [2023, 6, 6]],
    [[2023, 6, 5], [2023, 9, 20]],
    [[2023, 6, 5], [2025, 1, 2]],
    [[1492, 1, 1], [2023, 1, 1]],
  ] as [[number, number, number], [number, number, number]][])
    for (const most of [2, 3, 4, 5, 6, 7]) {
      const ticks = dateTicks(axis(from, to), most);
      expect(ticks.length, `${from} to ${to}, ${most}`).toBeLessThanOrEqual(most);
      expect(ticks.length, `${from} to ${to}, ${most}`).toBeGreaterThanOrEqual(1);
      const { min, max } = axis(from, to);
      for (const [at] of ticks) expect(at >= min && at <= max).toBe(true);
    }
});

test('an axis with times of day has ticks at round times, and the day where one begins', () => {
  const start = daysOf(2023, 6, 5);
  expect(texts({ min: start + 0.75, max: start + 1.25, timed: true })).toEqual(['18:00', '20:00', '22:00', 'Jun 6', '02:00', '04:00', '06:00']);
  expect(texts({ min: start + 0.5, max: start + 0.5 + 20 / 1440, timed: true })).toEqual(['12:00', '12:05', '12:10', '12:15', '12:20']);
});
