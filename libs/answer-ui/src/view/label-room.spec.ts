// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { fitTo, inLine, lanesFor, several, widthOf } from './label-room';

afterEach(() => vi.unstubAllGlobals());

const sized = (width: number, text = '') => {
  const el = document.createElement('span');
  el.textContent = text;
  Object.defineProperty(el, 'offsetWidth', { get: () => width });
  Object.defineProperty(el, 'clientWidth', { get: () => width, configurable: true });
  return el;
};

test('words are as wide as the page draws them, or about what their letters take', () => {
  expect(widthOf(sized(73, 'whatever'))).toBe(73);
  // No layout: 0.56 of the size for each letter.
  expect(widthOf(sized(0, 'Crosswind'))).toBe(Math.ceil(9 * 13 * 0.56));
  expect(widthOf(sized(0, 'Crosswind'), 20)).toBe(Math.ceil(9 * 20 * 0.56));
  expect(widthOf(sized(0))).toBe(0);
});

test('names that would cover each other take lanes, and stop at the ends', () => {
  const lanes = (names: [at: number, width: number][], room = 300, most?: number) =>
    lanesFor(names.map(([at, width]) => ({ at, width })), room, most);
  expect(lanes([[50, 40], [250, 40]])).toEqual([0, 0]);
  expect(lanes([[100, 80], [120, 80], [140, 80]])).toEqual([0, 1, 2]);
  // In the order of their places, whatever order they were given in.
  expect(lanes([[140, 80], [100, 80], [120, 80]])).toEqual([2, 0, 1]);
  // Six pixels apart is far enough. Five is not.
  expect(lanes([[50, 100], [156, 100]])).toEqual([0, 0]);
  expect(lanes([[50, 100], [155, 100]])).toEqual([0, 1]);
  // One at an end is pushed in, and takes its room there.
  expect(lanes([[0, 100], [104, 100]])).toEqual([0, 1]);
  expect(lanes([[300, 100], [196, 100]])).toEqual([1, 0]);
  // No lane left is -1. A name wider than the room is as wide as the room.
  expect(lanes([[10, 50], [11, 50], [12, 50]], 300, 2)).toEqual([0, 1, -1]);
  expect(lanes([[150, 900], [150, 20]])).toEqual([0, 1]);
  expect(lanes([])).toEqual([]);
});

test('names stand on one line where each can touch its own place, and else there is no line', () => {
  const line = (names: [at: number, width: number][], room = 300) => inLine(names.map(([at, width]) => ({ at, width })), room);
  // Centered, and stopped at the ends.
  expect(line([[150, 40], [0, 40], [300, 40]])).toEqual([130, 0, 260]);
  // Two that would cover each other move apart, eight pixels at least.
  expect(line([[140, 60], [170, 60]])).toEqual([96, 164]);
  // Whatever order they were given in.
  expect(line([[170, 60], [140, 60]])?.slice().reverse()).toEqual(line([[140, 60], [170, 60]]));
  // Too close, too many or too long.
  expect(line([[290, 60], [300, 90]])).toBeUndefined();
  expect(line([[140, 60], [150, 60], [160, 60]])).toBeUndefined();
  expect(line([[150, 301]])).toBeUndefined();
  expect(line([])).toEqual([]);
});

test('a list of children grows and shrinks, and those that stay are the ones they were', () => {
  const parent = document.createElement('div');
  const make = vi.fn(() => document.createElement('i'));
  const three = several(parent, 3, make);
  expect(three).toHaveLength(3);
  expect(several(parent, 2, make)).toEqual(three.slice(0, 2));
  expect(parent.children).toHaveLength(2);
  expect(several(parent, 4, make).slice(0, 2)).toEqual(three.slice(0, 2));
  expect(make).toHaveBeenCalledTimes(5);
  expect(several(parent, 0, make)).toEqual([]);
});

test('names are laid out for the width of the page now, and again when it changes', () => {
  const watched: [Element, () => void][] = [];
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly changed: () => void) {}
      observe(el: Element) {
        watched.push([el, this.changed]);
      }
      disconnect = disconnect;
    }
  );
  let width = 440;
  const el = document.createElement('div');
  Object.defineProperty(el, 'clientWidth', { get: () => width });
  document.body.replaceChildren(el);
  const first = vi.fn();
  fitTo(el, first);
  expect(first).toHaveBeenLastCalledWith(440);
  expect(watched.map(([seen]) => seen)).toEqual([el]);
  const changed = watched[0][1];
  // The same width again lays nothing out.
  changed();
  expect(first).toHaveBeenCalledTimes(1);
  width = 320;
  changed();
  expect(first).toHaveBeenLastCalledWith(320);
  // A later frame replaces what is laid out, and is not watched twice.
  const second = vi.fn();
  fitTo(el, second);
  expect(second).toHaveBeenLastCalledWith(320);
  expect(watched).toHaveLength(1);
  width = 500;
  changed();
  expect(second).toHaveBeenLastCalledWith(500);
  expect(first).toHaveBeenCalledTimes(2);
  // Hidden, it has no width to lay out for.
  width = 0;
  changed();
  expect(second).toHaveBeenCalledTimes(2);
  // Once it has left the page nobody watches it.
  el.remove();
  changed();
  expect(disconnect).toHaveBeenCalledTimes(1);
});

test('a page that has no width yet, and cannot say when it gets one, is laid out for a phone', () => {
  const el = document.createElement('div');
  const place = vi.fn();
  fitTo(el, place);
  expect(place).toHaveBeenCalledWith(320);
});

test('one drawn before it is on the page is laid out again once it is, also at the width it was guessed to have', () => {
  let changed = () => undefined as void;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(told: () => void) {
        changed = told;
      }
      observe = vi.fn();
      disconnect = vi.fn();
    }
  );
  let width = 0;
  const el = document.createElement('div');
  Object.defineProperty(el, 'clientWidth', { get: () => width });
  document.body.replaceChildren(el);
  const place = vi.fn();
  fitTo(el, place);
  width = 320;
  changed();
  expect(place.mock.calls).toEqual([[320], [320]]);
  changed();
  expect(place).toHaveBeenCalledTimes(2);
});
