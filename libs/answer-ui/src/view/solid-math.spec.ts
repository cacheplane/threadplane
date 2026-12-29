import { expect, test } from 'vitest';
import type { ViewItem } from '../api';
import { acceptsViewInput, view } from '../primitives';
import { viewChart, viewMark } from './codes';
import { solidGeometry, type Point } from './solid-math';

const cube: ViewItem = {
  tag: 'solid',
  depth: 0,
  vertices: Array.from({ length: 8 }, (_, i) => [i & 1, (i >> 1) & 1, i >> 2]),
};
const accepts = (item: object) =>
  view.safeParse({ type: 'view', items: [item] }).success;

test('deduplicates coplanar faces, tangent edges and vertices of a convex hull', () => {
  const vertices: Point[] = [
    ...(cube.vertices ?? []),
    [0, 0, 0],
    [0.5, 0, 0],
    [0.5, 0.5, 0.5],
  ];
  const { faces } = solidGeometry({ ...cube, vertices: vertices.reverse() });
  expect(faces).toHaveLength(6);
  for (const face of faces) expect(face.points).toHaveLength(4);
  const section = (plane: ViewItem['plane']) =>
    solidGeometry({ ...cube, vertices, plane }).cut;
  expect(section([1, 0, 0, -1])?.edge).toHaveLength(0);
  expect(section([1, 1, 1, 0])?.edge).toHaveLength(1);
  expect(section([1, 1, 0, 0])?.edge).toHaveLength(2);
  expect(section([0, 0, 1, 0])?.edge).toHaveLength(4);
  expect(section([0, 0, 1, 0])?.area).toBeCloseTo(1, 12);
  expect(section([1, 1, 1, 1])?.edge).toHaveLength(3);
  expect(section([1, 1, 1, 1])?.area).toBeCloseTo(Math.sqrt(3) / 2, 12);
  expect(section([1, 1, 1, 1.5])?.edge).toHaveLength(6);
  expect(section([-2, -2, -2, -3])?.area).toBeCloseTo(
    (3 * Math.sqrt(3)) / 4,
    12
  );
});

test('applies an affine map before cutting and supports collapsed dimensions', () => {
  const section = (matrix: ViewItem['matrix']) =>
    solidGeometry({ ...cube, matrix, plane: [0, 0, 1, 5] });
  const stretched = section([
    [0, 2, 0, 0],
    [-3, 0, 1, 0],
    [0, 0, 1, 4.5],
  ]);
  expect(stretched.cut?.area).toBeCloseTo(6, 12);
  expect(stretched.cut?.edge).toHaveLength(4);
  const flat = section([
    [1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, 0, 0, 5],
  ]);
  expect(flat.faces).toHaveLength(1);
  expect(flat.cut?.area).toBeCloseTo(1, 12);
  expect(
    section([
      [1, 1, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 5],
    ]).cut?.edge
  ).toHaveLength(2);
  expect(
    section([
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 5],
    ]).cut?.edge
  ).toHaveLength(1);
});

test('refuses unbounded and malformed geometry, plane normals and matrices', () => {
  expect(accepts(cube)).toBe(true);
  for (const extra of [
    { vertices: [[0, 0, 0]] },
    { vertices: Array(13).fill([0, 0, 0]) },
    { vertices: Array(4).fill([0, 0, Infinity]) },
    {
      matrix: [
        [1, 0, 0, 0],
        [0, 1, 0, 0],
      ],
    },
    {
      matrix: [
        [1, 0, 0, 0],
        [0, 1, 0, 0],
        [0, 0, 1, 10001],
      ],
    },
    { plane: [0, 0, 0, 1] },
    { plane: [0, 1, 1] },
    { plane: [0, 1, 1, NaN] },
    { press: true },
  ])
    expect(accepts({ ...cube, ...extra })).toBe(false);
});

test('limits stack data and accepts only real caller positions', () => {
  const entry: NonNullable<ViewItem['calls']>[number] = [
    'main',
    1,
    [['x', null]],
  ];
  const stack: ViewItem = {
    tag: 'frames',
    depth: 0,
    calls: [entry],
    mark: 0,
    scrub: true,
  };
  expect(accepts(stack)).toBe(true);
  expect(acceptsViewInput([stack], viewMark(0, 0))).toBe(true);
  for (const code of [viewMark(0, 1), viewMark(0, -1), viewChart(0, 1, 0)])
    expect(acceptsViewInput([stack], code)).toBe(false);
  for (const extra of [
    { mark: 1 },
    { calls: [] },
    { calls: Array(17).fill(entry) },
    { calls: [['main', 0, []]] },
    {
      calls: [
        [
          'fn',
          1,
          [
            ['x', 1],
            ['x', 2],
          ],
        ],
      ],
    },
    { calls: [['fn', 1, [['x', { value: 2 }]]]] },
    { calls: [['fn', 1, [['x', 'a'.repeat(257)]]]] },
    { source: 'f@1' },
  ])
    expect(accepts({ ...stack, ...extra })).toBe(false);
});
