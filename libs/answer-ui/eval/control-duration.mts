/** Compare one complete metric when its fixture specifies elapsed seconds.
 * A bare value inherits that unit. For a clock display require a visible
 * minutes/seconds format hint so a time of day cannot pass by coincidence. */
export function matchesControlDuration(
  value: string | number,
  expectedSeconds: number,
  detail = ''
) {
  if (!Number.isSafeInteger(expectedSeconds) || expectedSeconds < 0)
    return false;
  if (typeof value === 'number') return value === expectedSeconds;

  const text = value.trim().replace(/[ \u00a0\u202f]+/g, ' ');
  const seconds = /^(\d+)(?: ?(?:s|secs?|seconds?))?$/i.exec(text);
  if (seconds) return Number(seconds[1]) === expectedSeconds;

  const duration =
    /^(\d+) ?(?:m|mins?|minutes?) ([0-5]?\d) ?(?:s|secs?|seconds?)$/i.exec(
      text
    ) ??
    (/^(?:mm?:ss|minutes?:seconds?|mins?:secs?)(?:$|[,.;])/i.test(detail.trim())
      ? /^(\d+):([0-5]\d)$/.exec(text)
      : null);
  return (
    duration !== null &&
    Number(duration[1]) * 60 + Number(duration[2]) === expectedSeconds
  );
}
