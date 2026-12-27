import { expect, test } from 'vitest';
import type { ViewItem } from '../api';
import { boxIn, groupsOf, grown, inGroup, outOf, wordsBox } from './group';
import { arcPoints, pathEnds, pathPoints, readPath } from './path';

const near = (all: readonly number[]) => all.map((n) => expect.closeTo(n, 6));
const dot: ViewItem = { tag: 'circle', depth: 0, cx: 1, cy: 1, r: 1 };

test('each item is in the groups around it, and a group is not in itself', () => {
  const groups = groupsOf([
    { tag: 'svg', depth: 0, width: 9, height: 9, label: 'S' },
    { tag: 'g', depth: 1, x: 10, y: 20 },
    { ...dot, depth: 2 },
    { tag: 'g', depth: 2, rotate: 90 },
    { ...dot, depth: 3 },
    { tag: 'g', depth: 3, scale: 2 },
    { ...dot, depth: 4 },
    { ...dot, depth: 2 },
    { ...dot, depth: 1 },
  ]);
  expect(groups).toEqual(
    [
      [1, 0, 0, 0],
      [1, 0, 0, 0],
      [1, 0, 10, 20],
      [1, 0, 10, 20],
      [0, 1, 10, 20],
      [0, 1, 10, 20],
      [0, 2, 10, 20],
      [1, 0, 10, 20],
      [1, 0, 0, 0],
    ].map(near)
  );
  expect(inGroup(groups[6], 5, 1)).toEqual(near([8, 30]));
  expect(outOf(groups[6], 8, 30)).toEqual(near([5, 1]));
  expect(grown(groups[6])).toBeCloseTo(2);
});
test('a group turns about its own place, which stays where it is', () => {
  const [, inside] = groupsOf([
    { tag: 'g', depth: 0, x: 100, rotate: 90, cx: 10, cy: 0, scale: 2 },
    { ...dot, depth: 1 },
  ]);
  // Put, then turned about the place, then sized: as the page writes its transform.
  expect(inGroup(inside, 5, 0)).toEqual(near([110, 0]));
  expect(inGroup(inside, 10, 0)).toEqual(near([110, 10]));
  expect(inGroup(inside, 0, 0)).toEqual(near([110, -10]));
  expect(boxIn(inside, [0, 0, 10, 5])).toEqual(near([100, -10, 110, 10]));
});
test('words take room from where they begin, end or have their middle, and turn with it', () => {
  const words: ViewItem = { tag: 'text', depth: 0, x: 50, y: 40, text: 'abcd' };
  expect(wordsBox(words, 6, 9, 2)).toEqual([38, 31, 62, 42]);
  expect(wordsBox({ ...words, anchor: 'start' }, 6, 9, 2)).toEqual([50, 31, 74, 42]);
  expect(wordsBox({ ...words, anchor: 'end' }, 6, 9, 2)).toEqual([26, 31, 50, 42]);
  expect(wordsBox({ ...words, anchor: 'start', rotate: 90 }, 6, 9, 2)).toEqual(near([48, 40, 59, 64]));
  expect(wordsBox({ ...words, rotate: 180 }, 6, 9, 2)).toEqual(near([38, 38, 62, 49]));
  expect(wordsBox({ ...words, size: 'large' }, 6, 9, 2)).toEqual(near([33.8, 27.85, 66.2, 42.7]));
  expect(wordsBox({ ...words, size: 'small', weight: 'bold' }, 6, 9, 2)).toEqual(
    near([50 - 11.13, 40 - 7.875, 50 + 11.13, 41.75])
  );
});
test('a path and an arc are known by places along them', () => {
  expect(pathPoints('M0 0L10 0')).toEqual([
    [0, 0],
    [10, 0],
  ]);
  expect(pathPoints('M0 0h10v10z')).toEqual([
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 0],
  ]);
  const bend = pathPoints('M0 0Q5 10 10 0');
  expect(bend).toHaveLength(9);
  expect(bend[4]).toEqual([5, 5]);
  expect(bend.at(-1)).toEqual([10, 0]);
  const curve = pathPoints('M0 0C0 10 10 10 10 0');
  expect(curve[4]).toEqual([5, 7.5]);
  // Half a circle over the top, and the other way round under it.
  for (const [sweep, y] of [
    [1, -10],
    [0, 10],
  ]) {
    const half = pathPoints(`M0 0A10 10 0 0 ${sweep} 20 0`);
    expect(half).toHaveLength(9);
    for (const [px, py] of half) expect(Math.hypot(px - 10, py)).toBeCloseTo(10);
    expect(half[4]).toEqual(near([10, y]));
    expect(half[8]).toEqual(near([20, 0]));
  }
  // Too small a circle for its ends is made as large as they need.
  expect(pathPoints('M0 0A1 1 0 0 1 20 0')[4]).toEqual(near([10, -10]));
  expect(pathPoints('M0 0A0 5 0 0 1 20 0')).toEqual([
    [0, 0],
    [20, 0],
  ]);
  expect(pathPoints('L0 0')).toEqual([]);
  expect(pathPoints()).toEqual([]);
  const quarter = arcPoints({ tag: 'arc', depth: 0, cx: 50, cy: 50, r: 40, from: 0, to: 90 });
  expect(quarter).toHaveLength(7);
  expect(quarter[0]).toEqual(near([50, 10]));
  expect(quarter[6]).toEqual(near([90, 50]));
  const back = arcPoints({ tag: 'arc', depth: 0, cx: 50, cy: 50, r: 40, from: 90, to: 0 });
  expect(back[0]).toEqual(near([90, 50]));
  expect(back[6]).toEqual(near([50, 10]));
  expect(arcPoints({ tag: 'arc', depth: 0, cx: 5, cy: 5, r: 4, from: 30, to: 30 })).toHaveLength(2);
});
test('the ends of a path are where it begins to draw and where it stops', () => {
  const ends = (d: string, at: ViewItem['arrow'] = 'both') => pathEnds(readPath(d) ?? [], 5, at);
  // A move draws nothing, so the last line before it is the end.
  expect(ends('M0 0L20 0M50 50')).toMatchObject({ start: near([0, 0, -20, 0]), end: near([20, 0, 20, 0]) });
  expect(ends('M9 9')).toEqual({ start: [0, 0, 0, 0], end: [0, 0, 0, 0], steps: [['M', 9, 9]] });
  expect(ends('M0 0L20 0L20 20').steps).toEqual([
    ['M', 5, 0],
    ['L', 20, 0],
    ['L', 20, 15],
  ]);
  expect(ends('M0 0L20 0L20 20', 'end').steps).toEqual([
    ['M', 0, 0],
    ['L', 20, 0],
    ['L', 20, 15],
  ]);
  expect(ends('M0 0L20 0L20 20', 'start').steps).toEqual([
    ['M', 5, 0],
    ['L', 20, 0],
    ['L', 20, 20],
  ]);
  // A line shorter than two heads keeps its middle.
  expect(ends('M0 0L4 0').steps).toEqual([
    ['M', 2, 0],
    ['L', 2, 0],
  ]);
});
