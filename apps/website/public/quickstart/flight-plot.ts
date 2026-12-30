const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function plot(values: unknown) {
  if (
    !Array.isArray(values) ||
    values.length !== days.length ||
    !values.every((n) => Number.isSafeInteger(n) && n >= 0)
  )
    return null;
  const scale = 96 / Math.max(24, ...values);
  const points = days.map((day, index) => ({
    day,
    value: values[index] as number,
    x: 20 + index * 40,
    y: 108 - values[index] * scale,
  }));
  return {
    points,
    line: points.map(({ x, y }) => x + ',' + y).join(' '),
    total: points.reduce((sum, p) => sum + p.value, 0),
  };
}
