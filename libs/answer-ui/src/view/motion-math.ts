type Point = readonly [time: number, value: number];

const reverses = (a: number, b: number) => (a < 0 && b > 0) || (a > 0 && b < 0);

/** The frame supplies strictly increasing times. Each pair of readings is joined by a straight line. */
export function motionData(
  mode: 'position' | 'velocity',
  points: readonly Point[]
) {
  const givenPosition = mode === 'position';
  const [start, initial] = points[0];
  const finish = points[points.length - 1][0];
  const segments = points.slice(1).map(([end, b], i) => {
    const [from, a] = points[i];
    const slope = (b - a) / (end - from);
    const turn = reverses(a, b)
      ? from + (end - from) * (a / (a - b))
      : undefined;
    return { from, end, a, b, slope, turn };
  });

  function at(time: number) {
    let distance = 0;
    let displacement = 0;
    let velocity: number | undefined;
    let position: number | undefined;
    for (const [i, { from, end, a, b, slope, turn }] of segments.entries()) {
      const dt = Math.min(time, end) - from;
      const value =
        time >= end ? b : time === turn ? 0 : a + (b - a) * (dt / (end - from));
      if (givenPosition) {
        position = value;
        displacement = position - initial;
        distance += Math.abs(position - a);
        velocity = slope;
        // Use the one-sided slope at either end, but neither at a corner.
        const next = segments[i + 1];
        if (
          time === end &&
          next &&
          Math.abs(slope - next.slope) >
            1e-12 * Math.max(Math.abs(slope), Math.abs(next.slope))
        )
          velocity = undefined;
      } else {
        velocity = value;
        const area = (dt * (a + value)) / 2;
        displacement += area;
        if (reverses(a, value)) {
          // The two triangles add for distance and cancel for displacement.
          const before = dt * (a / (a - value));
          distance +=
            (before * Math.abs(a) + (dt - before) * Math.abs(value)) / 2;
        } else distance += Math.abs(area);
      }
      if (time <= end) break;
    }
    // Opposite areas can cancel down to a rounding error.
    if (
      !givenPosition &&
      Math.abs(displacement) <= 16 * Number.EPSILON * distance
    )
      displacement = 0;
    return { position, velocity, displacement, distance };
  }

  const stops = points.map(([t]) => t);
  // Only the picture samples the quadratic. Include every turning point
  // exactly, and keep the longest path below the plot's 256 point limit.
  const path: Point[] = givenPosition ? [...points] : [[start, 0]];
  if (!givenPosition) {
    for (const { from, end, a, b, turn } of segments) {
      const times = [end];
      if (a !== b) {
        for (let i = 1; i < 20; i++) times.push(from + (end - from) * (i / 20));
      }
      if (turn !== undefined && turn > from && turn < end) {
        stops.push(turn);
        times.push(turn);
      }
      for (const t of new Set(times.sort((x, y) => x - y)))
        path.push([t, at(t).displacement]);
    }
    stops.sort((x, y) => x - y);
  }
  // Separate lines leave velocity jumps open, with no vertical connector.
  const velocities: (readonly Point[])[] = givenPosition
    ? segments.map(({ from, end, slope }) => [
        [from, slope],
        [end, slope],
      ])
    : [points];
  return { start, finish, stops, path, velocities, at };
}
