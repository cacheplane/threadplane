/** Compare one complete metric when its fixture specifies elapsed seconds.
 * A bare value inherits that unit. A compound display must label both parts. */
export function matchesControlDuration(
  value: string | number,
  expectedSeconds: number
) {
  if (!Number.isSafeInteger(expectedSeconds) || expectedSeconds < 0)
    return false;
  if (typeof value === 'number') return value === expectedSeconds;

  const text = value.trim().replace(/[ \u00a0\u202f]+/g, ' ');
  const seconds = /^(\d+)(?: ?(?:s|secs?|seconds?))?$/i.exec(text);
  if (seconds) return Number(seconds[1]) === expectedSeconds;

  const duration =
    /^(\d+) ?(?:mins?|minutes?) ([0-5]?\d) ?(?:s|secs?|seconds?)$/i.exec(text);
  return (
    duration !== null &&
    Number(duration[1]) * 60 + Number(duration[2]) === expectedSeconds
  );
}
