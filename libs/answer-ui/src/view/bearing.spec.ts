// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { awayFrom, bearingTo, boxAt, covers, crosses, near, nearestOn, reaches, sizer, spread, three, tied, toward, turnBetween, turnTo, wrap } from './bearing';

test('bearings wrap, and the short way round is at most half a turn', () => {
  expect([0, 360, 365, -10, 720.5].map(wrap)).toEqual([0, 0, 5, 350, 0.5]);
  expect(turnBetween(185, 176)).toBe(-9);
  expect(turnBetween(350, 10)).toBe(20);
  expect(turnBetween(10, 350)).toBe(-20);
  expect(turnBetween(0, 180)).toBe(-180);
  expect(turnBetween(90, 90)).toBe(0);
});

test('a bearing is clockwise from the top of the page, and back again', () => {
  const at = (degrees: number) => toward(degrees, 10).map((n) => near(n) + 0);
  expect([0, 90, 180, 270].map(at)).toEqual([[0, -10], [10, 0], [0, 10], [-10, 0]]);
  for (const at of [0, 45, 90, 169, 185, 270, 359]) expect(bearingTo(...toward(at, 7))).toBeCloseTo(at, 9);
  expect(bearingTo(-1, -1)).toBeCloseTo(315, 9);
});

test('a bearing is said in three digits, and north is 000', () => {
  expect([0, 5, 88, 185, 359.4, 359.6, 360, -90].map(three)).toEqual(['360°', '005°', '088°', '185°', '359°', '360°', '360°', '270°']);
});

test('a number stays with the unit after it', () => {
  expect(tied('240° at 18 kt')).toBe('240° at 18\u00a0kt');
  expect(tied('Odd thousands + 500')).toBe('Odd thousands + 500');
  expect(tied('2 000 lb')).toBe('2 000\u00a0lb');
});

test('boxes: what covers, reaches and crosses what', () => {
  const box = boxAt(10, 20, 20, 10);
  expect(box).toEqual([0, 15, 20, 25]);
  expect(covers(box, boxAt(25, 20, 20, 10), 0)).toBe(true);
  expect(covers(box, boxAt(31, 20, 20, 10), 0)).toBe(false);
  // With room asked for between them, near is too near.
  expect(covers(box, boxAt(31, 20, 20, 10), 4)).toBe(true);
  expect(covers(box, boxAt(10, 40, 20, 10), 4)).toBe(false);
  // A circle about the center.
  expect(reaches(boxAt(30, 0, 10, 10), 26)).toBe(true);
  expect(reaches(boxAt(30, 0, 10, 10), 25)).toBe(false);
  expect(reaches(boxAt(20, 20, 10, 10), 21)).toBe(false);
  expect(reaches(boxAt(20, 20, 10, 10), 22)).toBe(true);
  // A line through it, beside it, and ending short of it.
  expect(crosses(box, [-10, 20, 30, 20], 0)).toBe(true);
  expect(crosses(box, [-10, 30, 30, 30], 0)).toBe(false);
  expect(crosses(box, [-10, 30, 30, 30], 6)).toBe(true);
  expect(crosses(box, [-30, 20, -5, 20], 0)).toBe(false);
  expect(crosses(box, [5, 0, 5, 40], 0)).toBe(true);
  expect(crosses(box, [-5, 10, 25, 30], 0)).toBe(true);
  expect(nearestOn(box, -5, 20)).toEqual([0, 20]);
  expect(nearestOn(box, 30, 40)).toEqual([20, 25]);
  expect(nearestOn(box, 10, 20)).toEqual([10, 20]);
});

test('boxes side by side keep their order and their room', () => {
  // Each where it wants to be, where there is room for that.
  expect(spread([{ at: -50, width: 40 }, { at: 50, width: 40 }], -100, 100)).toEqual([-50, 50]);
  // Two that want the same place share the room around it.
  expect(spread([{ at: 0, width: 40 }, { at: 4, width: 40 }], -100, 100)).toEqual([-22, 26]);
  // In the order of what they want, whatever order they come in.
  expect(spread([{ at: 10, width: 20 }, { at: -10, width: 20 }, { at: 0, width: 20 }], -100, 100)).toEqual([28, -28, 0]);
  // None leaves the room.
  const centers = spread([{ at: 95, width: 40 }, { at: 99, width: 40 }], -100, 100);
  expect(centers).toEqual([32, 80]);
  expect(spread([{ at: -99, width: 40 }], -100, 100)).toEqual([-80]);
  expect(spread([], -100, 100)).toEqual([]);
});

test('a thing turns the short way round from where it was', () => {
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  expect(turnTo(g, 350)).toBe(350);
  expect(g.style.transform).toBe('rotate(350deg)');
  expect(turnTo(g, 10)).toBe(370);
  expect(g.style.transform).toBe('rotate(370deg)');
  expect(turnTo(g, 350)).toBe(350);
  expect(turnTo(g, 349.5)).toBe(349.5);
});

test('words are measured, and made as wide as they may be', () => {
  const el = document.createElement('span');
  el.textContent = 'Course 185°';
  document.body.append(el);
  // A page that lays nothing out gets about what the letters take.
  const sizes = sizer([el]);
  /** All of its turns, as nothing else is drawn. */
  const sizeOf = (most: number) => {
    const turns = sizes([[0, most]]);
    for (;;) {
      const { done, value } = turns.next();
      if (done) return value[0];
    }
  };
  const [width, height] = sizeOf(170);
  expect(width).toBeGreaterThan(30);
  expect(width).toBeLessThan(120);
  expect(height).toBe(15);
  expect(el.style.width).toBe(width + 'px');
  const [narrow, high] = sizeOf(30);
  expect(narrow).toBe(30);
  expect(high).toBeGreaterThan(15);
  // It is known from before, and made that wide again.
  expect(sizeOf(170)).toEqual([width, height]);
  expect(el.style.width).toBe(width + 'px');
  el.remove();
});

test('how far a place is from a stroke, past its ends as well', () => {
  expect(awayFrom(5, 3, [0, 0, 10, 0])).toBe(3);
  expect(awayFrom(13, 4, [0, 0, 10, 0])).toBe(5);
  expect(awayFrom(-3, -4, [0, 0, 10, 0])).toBe(5);
  // One of no length is a place.
  expect(awayFrom(3, 4, [0, 0, 0, 0])).toBe(5);
});
