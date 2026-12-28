// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import type { ViewItem } from '../api';
import { motionPart } from './motion-graph';
import { motionData } from './motion-math';

afterEach(() => document.body.replaceChildren());

const walk: [number, number][] = [
  [0, 0],
  [4, 8],
  [7, 8],
  [11, 0],
  [15, -8],
];

test('a sharp corner has no single slope, a point on the same line does', () => {
  const { at } = motionData('position', walk);
  expect(at(0).velocity).toBe(2);
  expect(at(4).velocity).toBeUndefined();
  expect(at(5).velocity).toBe(0);
  expect(at(7).velocity).toBeUndefined();
  expect(at(9)).toMatchObject({ position: 4, velocity: -2, distance: 12 });
  expect(at(11)).toMatchObject({ velocity: -2, displacement: 0, distance: 16 });
  expect(at(15)).toMatchObject({
    velocity: -2,
    displacement: -8,
    distance: 24,
  });
});

test('a velocity reversal splits the area at zero, even on a partial segment', () => {
  const { at, path } = motionData('velocity', [
    [2, -4],
    [8, 2],
    [10, 2],
  ]);
  expect(at(2)).toMatchObject({ velocity: -4, displacement: 0, distance: 0 });
  expect(at(4)).toMatchObject({ velocity: -2, displacement: -6, distance: 6 });
  expect(at(6)).toMatchObject({ velocity: 0, displacement: -8, distance: 8 });
  expect(at(7)).toMatchObject({
    velocity: 1,
    displacement: -7.5,
    distance: 8.5,
  });
  expect(at(10)).toMatchObject({ velocity: 2, displacement: -2, distance: 14 });
  expect(path).toContainEqual([6, -8]);
});

test('an out-and-back velocity triangle has positive distance and zero net change', () => {
  const { at } = motionData('velocity', [
    [0, 3],
    [5, -3],
  ]);
  expect(at(5)).toMatchObject({ displacement: 0, distance: 7.5 });
});

test('fractional times do not leave a spurious velocity at rest or displacement after a return', () => {
  const { stops, at } = motionData('velocity', [
    [0, 1],
    [0.1, 1],
    [0.2, -1],
    [0.3, -1],
  ]);
  expect(stops).toHaveLength(5);
  expect(at(stops[2]).velocity).toBe(0);
  expect(at(0.3).displacement).toBe(0);
});

test('eleven reversals fit a single plot and every turn can be reached', () => {
  const points: [number, number][] = Array.from({ length: 12 }, (_, i) => [
    (i / 11) * 10000,
    i % 2 ? -10000 : 10000,
  ]);
  const { path, stops, at } = motionData('velocity', points);
  expect(path.length).toBeLessThanOrEqual(256);
  expect(stops).toHaveLength(23);
  for (const t of stops) expect(path).toContainEqual([t, at(t).displacement]);
  expect(at(10000).distance).toBeCloseTo(5e7);
});

const sample: ViewItem = {
  tag: 'motion',
  depth: 0,
  mode: 'position',
  points: walk,
};
function mount(item = sample) {
  const el = document.body.appendChild(motionPart.make());
  const press = vi.fn();
  const draw = (disabled = false, p = item) =>
    motionPart.draw(el, p, { disabled, i: 0, press });
  draw();
  const input = el.querySelector<HTMLInputElement>('input[aria-label="Time"]');
  if (!input) throw Error('Missing time slider');
  const change = (time: number) => {
    input.value = String(time);
    input.dispatchEvent(new Event('input'));
  };
  const result = () => el.querySelector('[role=status]')?.textContent;
  return { el, input, result, change, draw, press };
}

test('the same time moves both plots and updates the totals without a guest action', () => {
  const { el, input, result, change, press } = mount();
  expect(motionPart.focus?.(el)).toBe(input);
  expect(input.type).toBe('range');
  expect(input.value).toBe('15');
  expect(result()).toContain('Distance 24 m');
  expect(result()).toContain('Displacement −8 m');
  expect(result()).toContain('Average speed 1.6 m/s');
  expect(result()).toContain('Average velocity −0.53 m/s');
  const cursors = () =>
    Array.from(el.querySelectorAll('.xy-rules line'), (line) =>
      line.getAttribute('x1')
    );
  const end = cursors();
  expect(end).toHaveLength(2);
  change(4);
  expect(cursors().every((x, i) => x !== end[i])).toBe(true);
  expect(result()).toContain('Velocity Undefined');
  expect(el.querySelectorAll('.xy-dots circle')).toHaveLength(1);
  change(5);
  expect(result()).toContain('Velocity 0 m/s');
  expect(el.querySelectorAll('.xy-dots circle')).toHaveLength(2);
  change(0);
  expect(result()).toContain('Average velocity Undefined');
  expect(result()).toContain('Average speed Undefined');
  expect(press).not.toHaveBeenCalled();
});

test('uses elapsed time and initial position, including fractional knots reachable with keys', () => {
  const { input, result, change } = mount({
    ...sample,
    points: [
      [2, 17],
      [2.375, 20],
      [12, 20],
    ],
  });
  expect([input.min, input.max]).toEqual(['2', '12']);
  change(2);
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  expect(input.valueAsNumber).toBe(2.375);
  expect(input.getAttribute('aria-valuetext')).toBe('2.375 s');
  expect(result()).toContain('Position 20 m');
  expect(result()).toContain('Displacement 3 m');
  expect(result()).toContain('Average velocity 8 m/s');
  expect(result()).toContain('Velocity Undefined');
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
  expect(input.valueAsNumber).toBe(2);
});

test('velocity input shows the integrated displacement and speed without assuming an initial position', () => {
  const { input, result, change, el } = mount({
    ...sample,
    mode: 'velocity',
    points: [
      [0, 4],
      [3, -2],
    ],
  });
  expect(result()).toContain('Displacement 3 m');
  expect(result()).toContain('Distance 5 m');
  expect(result()).toContain('Speed 2 m/s');
  expect(el.textContent).not.toContain('Position');
  change(2.1);
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
  expect(input.valueAsNumber).toBe(2);
  expect(result()).toContain('Velocity 0 m/s');
  expect(result()).toContain('Displacement 4 m');
});

test('a disabled view keeps its local time, and a new source starts at the end', () => {
  const { el, input, result, change, draw } = mount();
  change(9);
  const was = result();
  draw(true);
  expect(input.disabled).toBe(true);
  change(6);
  expect(result()).toBe(was);
  draw();
  expect(input.valueAsNumber).toBe(9);
  expect(input.disabled).toBe(false);
  draw(false, { ...sample, disabled: true });
  expect(input.disabled).toBe(true);
  draw(false, {
    ...sample,
    label: '<img>',
    mode: 'velocity',
    points: [
      [0, 0],
      [1, 0],
    ],
  });
  expect(el.querySelector('img')).toBeNull();
  expect(el.textContent).toContain('<img>');
  expect(el.textContent).not.toMatch(/NaN|Infinity/);
  expect(result()).toContain('Distance 0 m');
  expect(result()).toContain('Velocity 0 m/s');
  expect(motionPart.focus?.(el)?.getAttribute('aria-valuetext')).toBe('1 s');
});
