import type { ViewItem } from '../api.js';

export type Point = [number, number, number];
type Pair = [number, number];
const eps = 1e-9;
const minus = (a: Point, b: Point): Point => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
];
const times = ([x, y, z]: Point, k: number): Point => [x * k, y * k, z * k];
const length = (a: Point) => Math.hypot(...a);
export const dot = (a: Point, b: Point) =>
  a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = ([x, y, z]: Point, [i, j, k]: Point): Point => [
  y * k - z * j,
  z * i - x * k,
  x * j - y * i,
];
const unit = (a: Point) => times(a, 1 / length(a));

/** Two orthonormal axes in the plane. Distances and area are preserved. */
function project(normal: Point) {
  const u = unit(
    cross(Math.abs(normal[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1], normal)
  );
  const v = cross(normal, u);
  return (p: Point): Pair => [dot(p, u), dot(p, v)];
}

/** Monotone chain. Interior points and points on a straight edge add no sides. */
function boundary(points: Point[], normal: Point) {
  const flat = project(normal);
  const sorted = points
    .map((p) => ({ p, xy: flat(p) }))
    .sort((a, b) => a.xy[0] - b.xy[0] || a.xy[1] - b.xy[1]);
  if (sorted.length <= 1) return points;
  // Compare the signed perpendicular distance with the same tolerance
  // used on hull faces. A diagonal meeting an edge cannot add a corner.
  const left = ([x, y]: Pair, [i, j]: Pair, [a, b]: Pair) =>
    (i - x) * (b - y) - (j - y) * (a - x) > eps * Math.hypot(a - x, b - y);
  function half(list: typeof sorted) {
    const chain: typeof sorted = [];
    for (const item of list) {
      while (
        chain.length >= 2 &&
        !left(chain[chain.length - 2].xy, chain[chain.length - 1].xy, item.xy)
      )
        chain.pop();
      chain.push(item);
    }
    return chain.slice(0, -1).map(({ p }) => p);
  }
  return [...half(sorted), ...half(sorted.reverse())];
}

interface Face {
  points: Point[];
  normal: Point;
}

/** With at most 12 vertices there are at most 220 candidate supporting planes.
 * Find a plane from three points and keep it if no points straddle it. A
 * coplanar set contributes a single face, independently of the input order. */
function hull(points: Point[]) {
  const faces = new Map<string, Face>();
  for (let i = 0; i < points.length; i++) {
    const origin = points[i];
    const relative = points.map((p) => minus(p, origin));
    for (let j = i + 1; j < points.length; j++) {
      for (let k = j + 1; k < points.length; k++) {
        const n = cross(relative[j], relative[k]);
        if (length(n) <= eps) continue;
        const normal = unit(n);
        const distances = relative.map((v) => dot(v, normal));
        const ahead = Math.max(...distances) > eps;
        if (ahead && Math.min(...distances) < -eps) continue;
        const indices = distances.flatMap((d, at) =>
          Math.abs(d) <= eps ? [at] : []
        );
        const key = indices.join(',');
        if (faces.has(key)) continue;
        const outward = ahead ? times(normal, -1) : normal;
        faces.set(key, {
          points: boundary(
            indices.map((at) => points[at]),
            outward
          ),
          normal: outward,
        });
      }
    }
  }
  return [...faces.values()];
}

function section(points: Point[], normal: Point, offset: number) {
  const distance = points.map((p) => dot(p, normal) - offset);
  const cut = points.filter((_, i) => Math.abs(distance[i]) <= eps);
  // Every hull edge is among these pairs. All other intersections are
  // inside the section, so the planar boundary removes the diagonals.
  points.forEach((p, i) => {
    if (distance[i] <= eps) return;
    points.forEach((q, j) => {
      if (distance[j] >= -eps) return;
      const at = distance[i] / (distance[i] - distance[j]);
      cut.push(minus(p, times(minus(p, q), at)));
    });
  });
  const edge = boundary(cut, normal);
  const flat = edge.map(project(normal));
  const area = flat.reduce((sum, [x, y], i) => {
    const [a, b] = flat[(i + 1) % flat.length];
    return sum + x * b - y * a;
  }, 0);
  return { edge, flat, area: Math.abs(area) / 2 };
}

/** Geometry is computed once per answer edit, never on a camera movement.
 * Normalize to the bounding sphere so tolerances are relative to the model.
 * A singular matrix can legitimately flatten it to a polygon, segment or point. */
export function solidGeometry({ vertices = [], matrix, plane }: ViewItem) {
  const transformed = vertices.map(
    ([x, y, z]): Point =>
      matrix
        ? (matrix.map(([a, b, c, d]) => a * x + b * y + c * z + d) as Point)
        : [x, y, z]
  );
  const centre = [0, 1, 2].map((i) => {
    const values = transformed.map((p) => p[i]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  }) as Point;
  const relative = transformed.map((p) => minus(p, centre));
  const scale = Math.max(1e-8, ...relative.map(length));
  const points = relative
    .map((p) => times(p, 1 / scale))
    .filter(
      (p, i, list) => !list.slice(0, i).some((q) => length(minus(p, q)) <= eps)
    );
  const faces = hull(points);
  if (!faces.length && points.length > 1) {
    const axis = minus(points[1], points[0]);
    points.sort((p, q) => dot(minus(p, q), axis));
    points.splice(1, points.length - 2);
  }
  if (!plane) return { points, faces };
  const [a, b, c, d] = plane;
  const n: Point = [a, b, c];
  const distance = (d - dot(n, centre)) / length(n);
  const cut = section(points, unit(n), distance / scale);
  return { points, faces, cut: { ...cut, area: cut.area * scale ** 2 } };
}
