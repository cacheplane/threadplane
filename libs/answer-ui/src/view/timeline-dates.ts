// Dates on the axis of a timeline. A place is a count of days from
// 1970-01-01, and a time of day is a part of one. There are no zones: a date
// is the day it names, wherever it is read. The sums are those of the guest,
// which has no clock, so both say the same day for the same number.

const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n: number) => String(n).padStart(2, '0');

/** The year, the month from 1 and the day of a count of whole days. */
export function dateOf(days: number): [year: number, month: number, day: number] {
  const n = days + 719468;
  const era = Math.floor(n / 146097);
  const doe = n - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const month = mp < 10 ? mp + 3 : mp - 9;
  return [yoe + era * 400 + (month < 3 ? 1 : 0), month, doy - Math.floor((153 * mp + 2) / 5) + 1];
}
/** The count of days of a day of the calendar. */
export function daysOf(year: number, month: number, day = 1): number {
  const y = month < 3 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month > 2 ? month - 3 : month + 9) + 2) / 5) + day - 1;
  return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468;
}

/** A place as its day and the whole minutes into it. */
function parts(at: number) {
  const all = Math.round(at * 1440);
  const day = Math.floor(all / 1440);
  const [year, month, date] = dateOf(day);
  return { day, year, month, date, minutes: all - day * 1440 };
}
const yearOf = (at: number) => parts(at).year;
const time = (minutes: number) => `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;

/** A date in full, such as `Sep 17, 2022`, and with `timed` its time of day after it. */
export function dateText(at: number, timed = false): string {
  const { year, month, date, minutes } = parts(at);
  return `${names[month - 1]} ${date}, ${year}${timed ? ' ' + time(minutes) : ''}`;
}

/** What a date axis needs to know of itself to write a place on it. */
export interface DateAxis {
  readonly min: number;
  readonly max: number;
  /** Some place on it has a time of day. */
  readonly timed: boolean;
}

/**
 * A date as short as the axis lets it be: without the year where the whole
 * axis lies in one, and as a time of day alone where it lies in one day.
 */
export function dateLabel(at: number, { min, max, timed }: DateAxis): string {
  const { day, year, month, date, minutes } = parts(at);
  const days = `${names[month - 1]} ${date}${yearOf(min) === yearOf(max) ? '' : ', ' + year}`;
  if (!timed || !minutes) return days;
  return parts(min).day === parts(max).day && day === parts(min).day ? time(minutes) : `${days} ${time(minutes)}`;
}

/** What stands for the year above an axis whose places leave it out: the year, the years, or the day. */
export function dateTitle({ min, max }: DateAxis): string {
  const [from, to] = [parts(min), parts(max)];
  if (from.day === to.day) return dateText(min);
  return from.year === to.year ? String(from.year) : `${from.year}–${to.year}`;
}

/** One way to step along the calendar: how many ticks it leaves, and where and what each is. */
interface Plan {
  count: number;
  tick(i: number): [at: number, text: string, year: number];
}
/**
 * Round places on a date axis, `most` at most: minutes and hours where it has
 * times, then days and weeks from its first day, the first of every month or
 * of some, and the first of January. The first one says its year where the
 * axis has more than one, and so does the first in every later year.
 */
export function dateTicks(axis: DateAxis, most = 7): [at: number, text: string][] {
  const { min, max, timed } = axis;
  const plans: Plan[] = [];
  const within = (first: number, last: number, step: number) => Math.max(0, Math.floor((last - first) / step + 1e-9) + 1);
  if (timed)
    for (const step of [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720]) {
      const first = Math.ceil(Math.round(min * 1440) / step - 1e-9) * step;
      plans.push({
        count: within(first, Math.round(max * 1440), step),
        tick(i) {
          const at = (first + i * step) / 1440;
          const { year, month, date, minutes } = parts(at);
          return [at, minutes ? time(minutes) : `${names[month - 1]} ${date}`, year];
        },
      });
    }
  const start = Math.ceil(min - 1e-9);
  for (const step of [1, 2, 7, 14])
    plans.push({
      count: within(start, max, step),
      tick(i) {
        const { year, month, date } = parts(start + i * step);
        return [start + i * step, `${names[month - 1]} ${date}`, year];
      },
    });
  // Months count on from year 0, so every third one is January, April, July and October.
  const [year, month, date] = dateOf(Math.floor(min));
  const low = year * 12 + month - 1 + (date > 1 || min > Math.floor(min) ? 1 : 0);
  const [endYear, endMonth] = dateOf(Math.floor(max));
  const high = endYear * 12 + endMonth - 1;
  for (const step of [1, 2, 3, 6, ...[1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].map((years) => years * 12)]) {
    const first = Math.ceil(low / step) * step;
    plans.push({
      count: within(first, high, step),
      tick(i) {
        const n = first + i * step;
        const [y, m] = [Math.floor(n / 12), (n % 12) + 1];
        return [daysOf(y, m), step < 12 ? names[m - 1] : String(y), y];
      },
    });
  }
  const plan = plans.find(({ count }) => count <= most);
  // An axis too short for any round place says where it starts and ends.
  if (!plan?.count) return [min, max].map((at) => [at, dateLabel(at, axis)]);
  const years = plan.tick(0)[1] === String(plan.tick(0)[2]);
  let said = yearOf(min) === yearOf(max) ? plan.tick(0)[2] : NaN;
  return Array.from({ length: plan.count }, (_, i) => {
    const [at, text, y] = plan.tick(i);
    // A time of day belongs to a day, and a year says itself.
    const named = !years && y !== said && !/^\d\d:/.test(text);
    if (named) said = y;
    return [at, named ? text + (/\d$/.test(text) ? ', ' : ' ') + y : text];
  });
}
