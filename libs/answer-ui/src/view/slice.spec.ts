// @vitest-environment jsdom
import { assert, expect, test, vi } from 'vitest';
import type { ViewItem } from '../api.js';
import { section, slicePart } from './slice.js';

test('the boundary visits each point on the cube exactly once, even at a corner', () => {
  for (let i = 0; i <= 300; i++) {
    const offset = i / 100;
    const points = section(offset);
    expect(points).toHaveLength(
      i === 0 || i === 300 ? 1 : i <= 100 || i >= 200 ? 3 : 6
    );
    expect(new Set(points.map(String)).size).toBe(points.length);
    for (const point of points) {
      expect(point.every((c) => c >= 0 && c <= 1)).toBe(true);
      expect(
        point.filter((c) => c === 0 || c === 1).length
      ).toBeGreaterThanOrEqual(2);
      expect(point[0] + point[1] + point[2]).toBeCloseTo(offset, 14);
    }
  }
});

test('equal and alternating edge lengths follow from the intersection coordinates', () => {
  for (const offset of [0.5, 1, 1.25, 1.5, 1.75, 2, 2.5]) {
    const points = section(offset);
    const lengths = points.map(([x, y, z], i) => {
      const [a, b, c] = points[(i + 1) % points.length];
      return Math.hypot(x - a, y - b, z - c) / Math.SQRT2;
    });
    if (offset === 1.25 || offset === 1.75) {
      expect([...lengths].sort()).toEqual([0.25, 0.25, 0.25, 0.75, 0.75, 0.75]);
      lengths.forEach((side, i) =>
        expect(side).not.toBe(lengths[(i + 1) % lengths.length])
      );
    } else
      expect(
        lengths.every((n) => n === (Number.isInteger(offset) ? 1 : 0.5))
      ).toBe(true);
  }
});

function mount(offset?: number) {
  const el = slicePart.make();
  document.body.replaceChildren(el);
  const press = vi.fn();
  function draw(at = offset, disabled = false) {
    const p = {
      tag: 'slice',
      depth: 0,
      label: 'Slice a cube',
      offset: at,
    } as ViewItem;
    slicePart.draw(el, p, { i: 0, disabled, press });
  }
  draw();
  const range = el.querySelector('input');
  assert.isNotNull(range);
  const status = () => el.querySelector('[role=status]')?.textContent;
  function button(n: number) {
    const found = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent === String(n)
    );
    assert.isDefined(found);
    return found;
  }
  const drawings = () =>
    Array.from(el.querySelectorAll('svg'), (svg) => ({
      dots: svg.querySelectorAll('circle').length,
      points: svg.querySelector('.slice-section')?.getAttribute('points'),
      title: svg.getAttribute('aria-label'),
    }));
  return { el, press, draw, range, button, status, drawings };
}

test('distance measures the plane displacement from the opening cut, independent of rotation', () => {
  const { el, range, status, draw } = mount(1.4);
  const move = (offset: number) => {
    range.value = String(offset);
    range.dispatchEvent(new Event('input'));
  };
  expect(status()).not.toContain('Distance');
  move(1.6);
  expect(status()).toContain('Distance from 1.4 ≈ 0.1155 units.');
  const left = el.querySelector<HTMLButtonElement>('[aria-label="Rotate cube left"]');
  assert.isNotNull(left);
  left.click();
  expect(status()).toContain('0.1155');
  move(1.2);
  expect(status()).toContain('0.1155');
  move(1.4);
  expect(status()).not.toContain('Distance');
  draw(1.6);
  expect(status()).not.toContain('Distance');
  move(1.4);
  expect(status()).toContain('Distance from 1.6 ≈ 0.1155 units.');
});

test('one control updates the cutaway and true shape together', () => {
  const { el, range, button, drawings, status, press } = mount();
  expect(el.getAttribute('aria-label')).toBe('Slice a cube');
  expect(slicePart.focus?.(el)).toBe(range);
  expect(range.value).toBe('1.5');
  expect(status()).toMatch(/Regular hexagon.*0.5√2/);
  expect(drawings().map((view) => view.dots)).toEqual([6, 6]);
  expect(drawings()[0].points).not.toEqual(drawings()[1].points);
  const before = drawings();
  button(1.25).click();
  expect(range.value).toBe('1.25');
  expect(button(1.25).getAttribute('aria-pressed')).toBe('true');
  expect(status()).toMatch(/alternate.*0.25√2.*0.75√2/);
  drawings().forEach((view, i) => {
    expect(view.points).not.toEqual(before[i].points);
    expect(view.title).toMatch(/1.25/);
  });
  for (const n of [0, 0.5, 1, 2, 2.5, 3]) {
    range.value = String(n);
    range.dispatchEvent(new Event('input'));
    expect(button(n).getAttribute('aria-pressed')).toBe('true');
    const count = n === 0 || n === 3 ? 1 : 3;
    expect(drawings().map((view) => view.dots)).toEqual([count, count]);
    expect(status()).toMatch(count === 1 ? /point/i : /triangle/i);
  }
  expect(press).not.toHaveBeenCalled();
});

test('local position survives a pause, while a new offset replaces it without snapping', () => {
  const { el, draw, range, button, status } = mount(0.875);
  expect(range.value).toBe('0.875');
  button(1.5).click();
  draw(undefined, true);
  expect(range.disabled).toBe(true);
  expect(
    Array.from(el.querySelectorAll('button')).every((b) => b.disabled)
  ).toBe(true);
  expect(range.value).toBe('1.5');
  draw();
  expect(range.value).toBe('1.5');
  expect(range.disabled).toBe(false);
  draw(1.000001);
  expect(range.value).toBe('1.000001');
  expect(status()).toContain('0.000001√2');
});

function orbit() {
  const view = mount(1.25);
  const [cube, flat] = view.el.querySelectorAll('svg');
  const frame = () => {
    const path = cube.querySelector('path')?.getAttribute('d');
    if (!path) throw Error('Missing cube edges');
    return path;
  };
  const key = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, cancelable: true });
    cube.dispatchEvent(event);
    return event.defaultPrevented;
  };
  function control(label: string) {
    const button = view.el.querySelector<HTMLButtonElement>(
      'button[aria-label="' + label + '"]'
    );
    assert.isNotNull(button);
    return button;
  }
  function pointer(type: string, x: number, y: number, pointerId = 1) {
    const event = new MouseEvent(type, {
      clientX: x,
      clientY: y,
      cancelable: true,
    });
    cube.dispatchEvent(Object.assign(event, { pointerId, isPrimary: true }));
  }
  return { ...view, cube, flat, frame, key, control, pointer };
}

test('a quarter turn swaps projected x and y lengths and leaves the true section alone', () => {
  const { cube, flat, key, range, frame, status, drawings, press } = orbit();
  const before = drawings();
  const outline = flat.firstChild;
  const lengths = () => {
    // The first three frame segments run from (0,0,0) along the unit axes.
    const edges = frame().split('M').slice(1, 4);
    return edges.map((edge) => {
      const [x, y, a, b] = edge.split(/[,L]/).map(Number);
      return Math.hypot(x - a, y - b);
    });
  };
  expect(cube.tabIndex).toBe(0);
  expect(cube.getAttribute('aria-label')).toMatch(/arrow keys.*Home/i);
  const [x, y, z] = lengths();
  expect(x).not.toBeCloseTo(y);
  for (let i = 0; i < 6; i++) expect(key('ArrowRight')).toBe(true);
  [y, x, z].forEach((n, i) => expect(lengths()[i]).toBeCloseTo(n));
  expect(drawings()[0].points).not.toBe(before[0].points);
  expect(flat.firstChild).toBe(outline);
  expect(drawings()[1]).toEqual(before[1]);
  expect(range.value).toBe('1.25');
  expect(status()).toMatch(/0.25√2.*0.75√2/);
  expect(key('Tab')).toBe(false);
  expect(key('Home')).toBe(true);
  expect(drawings()).toEqual(before);
  expect(press).not.toHaveBeenCalled();
});

test('the near faces cover the back of the cut and the controls work without dragging', () => {
  const { cube, control, drawings, frame, button, range } = orbit();
  const initial = frame();
  const nearest = () => Array.from(cube.querySelectorAll('polygon')).at(-1);
  expect(nearest()?.classList.contains('slice-section')).toBe(true);
  const up = control('Rotate cube up');
  for (let i = 0; i < 9; i++) up.click();
  expect(nearest()?.classList.contains('slice-face')).toBe(true);
  expect(cube.querySelectorAll('.slice-face')).toHaveLength(1);
  const tilted = frame();
  expect(tilted).not.toBe(initial);
  button(2).click();
  expect(frame()).toBe(tilted);
  const flat = drawings()[1];
  control('Reset view').click();
  expect(frame()).toBe(initial);
  expect(drawings()[1]).toEqual(flat);
  expect(range.value).toBe('2');
});

test('dragging belongs to one pointer and ends on cancellation, pause or new props', () => {
  const { cube, frame, draw, key, pointer, press } = orbit();
  const initial = frame();
  pointer('pointerdown', 40, 40);
  pointer('pointermove', 70, 65, 2);
  expect(frame()).toBe(initial);
  pointer('pointermove', 70, 65);
  const turned = frame();
  expect(turned).not.toBe(initial);
  pointer('pointercancel', 70, 65);
  pointer('pointermove', 90, 90);
  expect(frame()).toBe(turned);
  pointer('pointerdown', 40, 40);
  draw(undefined, true);
  expect(cube.tabIndex).toBe(-1);
  expect(key('ArrowLeft')).toBe(false);
  draw();
  pointer('pointermove', 60, 70);
  expect(frame()).toBe(turned);
  pointer('pointerdown', 30, 50);
  draw(0);
  pointer('pointermove', 40, 10);
  expect(frame()).toBe(initial);
  expect(press).not.toHaveBeenCalled();
});

test('a paused camera releases the pointer and stops offering drag or key commands', () => {
  const { cube, draw, el, pointer } = orbit();
  const releasePointerCapture = vi.fn();
  Object.assign(cube, { hasPointerCapture: () => true, releasePointerCapture });
  pointer('pointerdown', 40, 40);
  draw(undefined, true);
  expect(releasePointerCapture).toHaveBeenCalledWith(1);
  expect(cube.getAttribute('aria-label')).not.toContain('arrow keys');
  expect(el.textContent).not.toContain('Drag');
  draw();
  expect(cube.getAttribute('aria-label')).toContain('arrow keys');
  expect(el.textContent).toContain('Drag');
});
