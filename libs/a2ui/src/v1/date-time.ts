type Kind = 'date' | 'time' | 'datetime-local';

const date = /^\d{4}-\d{2}-\d{2}$/;
const clock = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/;
const zone = /(?:Z|[+-]\d{2}:?\d{2})$/;
const pad = (value: number, size = 2) => String(value).padStart(size, '0');

function format(value: unknown, kind: Kind): string {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  const parts = text.split('T');
  if (parts.length > 2) return '';
  let day = parts[0];
  let time = parts[1] ?? '';
  if (parts.length === 1 && clock.test(day)) {
    time = day;
    day = '';
  } else {
    if (!date.test(day) || day.startsWith('0000-')) return '';
    const midnight = new Date(day + 'T00:00:00Z');
    if (
      Number.isNaN(midnight.getTime()) ||
      !midnight.toISOString().startsWith(day)
    )
      return '';
    if (parts.length === 2) {
      if (!clock.test(time.replace(zone, ''))) return '';
      // Only instants have a zone. Keep local dates and wall-clock times
      // out of Date parsing so a DST change cannot move them.
      if (zone.test(time)) {
        const instant = new Date(text);
        if (Number.isNaN(instant.getTime())) return '';
        day = [
          pad(instant.getFullYear(), 4),
          pad(instant.getMonth() + 1),
          pad(instant.getDate()),
        ].join('-');
        time =
          [instant.getHours(), instant.getMinutes(), instant.getSeconds()]
            .map((n) => pad(n))
            .join(':') +
          '.' +
          pad(instant.getMilliseconds(), 3);
      }
    }
  }
  time = time
    .replace(/\.(\d{1,3})\d*$/, '.$1')
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '')
    .replace(/^(\d\d:\d\d):00$/, '$1');
  if (kind === 'date') return day;
  if (kind === 'time') return time;
  return day ? day + 'T' + (time || '00:00') : '';
}

/** Map Basic DateTimeInput values and bounds to the viewer's native local input. */
export function a2uiDateTimeInput(props: {
  readonly value?: unknown;
  readonly min?: unknown;
  readonly max?: unknown;
  readonly enableTime?: unknown;
  readonly enableDate?: unknown;
}) {
  const { value, min, max, enableDate, enableTime } = props;
  // Keep the combined control for existing date-time messages while
  // accepting a clock-only binding with the date flag omitted.
  const timeOnly =
    enableDate === false ||
    (enableDate === undefined &&
      [value, min, max].some(
        (part) => typeof part === 'string' && clock.test(part.trim())
      ));
  const type: Kind =
    enableTime !== true ? 'date' : timeOnly ? 'time' : 'datetime-local';
  return {
    type,
    value: format(value, type),
    min: format(min, type) || undefined,
    max: format(max, type) || undefined,
  };
}
