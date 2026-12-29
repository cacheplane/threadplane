import type { ViewItem } from '../api.js';
import { disable, type Part } from './part.js';
import { fillRange } from './range-fill.js';
import { orbit } from './slice-orbit.js';

type Point = [number, number, number];
type Screen = [number, number];
type Item = ViewItem & { offset?: number };
const sum = ([x, y, z]: Point) => x + y + z;
const corners: Point[] = Array.from({ length: 8 }, (_, i) => [
  i & 1,
  (i >> 1) & 1,
  i >> 2,
]);

// Orthogonal unit axes in the plane of the section. Both views use the
// same scale, but the true shape never rotates with the solid.
const straight = ([x, y, z]: Point): Screen => [
  (x - y) / Math.SQRT2,
  (x + y - 2 * z) / Math.sqrt(6),
];
const angle = ([x, y]: Screen) => Math.atan2(y, x);

/** On each cube edge two coordinates are fixed, so the plane determines the third. */
export function section(offset: number): Point[] {
  const points = new Map<string, Point>();
  for (const corner of corners) {
    for (let axis = 0; axis < 3; axis++) {
      if (corner[axis]) continue;
      const t = offset - sum(corner);
      if (t < 0 || t > 1) continue;
      const point: Point = [...corner];
      point[axis] = t;
      points.set(String(point), point);
    }
  }
  return [...points.values()].sort(
    (a, b) => angle(straight(a)) - angle(straight(b))
  );
}

/** Every side is a diagonal in a cube face, with two equal coordinate changes. */
function describe(points: Point[], offset: number) {
  if (points.length === 1) return 'A single point. The plane touches a corner.';
  const sides = points.map((point, i) => {
    const next = points[(i + 1) % points.length];
    return Math.max(...point.map((c, axis) => Math.abs(c - next[axis])));
  });
  const places = String(offset).split('.')[1]?.length ?? 0;
  const length = (n: number) =>
    (n === 1 ? '' : String(offset < 1 ? n : Number(n.toFixed(places)))) + '√2';
  if (points.length === 3)
    return 'Equilateral triangle. Each side is ' + length(sides[0]) + '.';
  if (offset === 1.5)
    return (
      'Regular hexagon. All six sides are ' +
      length(sides[0]) +
      ' and the vertices are edge midpoints.'
    );
  return (
    'Hexagon. Side lengths alternate between ' +
    length(Math.min(...sides)) +
    ' and ' +
    length(Math.max(...sides)) +
    '.'
  );
}

function svg<K extends keyof SVGElementTagNameMap>(name: K, className: string) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  el.setAttribute('class', 'slice-' + className);
  return el;
}
const project = ([x, y]: Screen): Screen => [100 + 96 * x, 90 + 96 * y];
export function polygon(points: Screen[], name: string) {
  const shape = svg('polygon', name);
  shape.setAttribute('points', points.join(' '));
  return shape;
}

/** Project about the cube centre onto a camera with z up and no roll. */
function cutaway(
  cube: SVGSVGElement,
  points: Point[],
  offset: number,
  azimuth: number,
  elevation: number
) {
  const a = Math.cos(azimuth);
  const b = Math.sin(azimuth);
  const c = Math.cos(elevation);
  const d = Math.sin(elevation);
  const eye: Point = [a * c, b * c, d];
  const right: Point = [-b, a, 0];
  const down: Point = [a * d, b * d, -c];
  function position([x, y, z]: Point) {
    const dot = ([i, j, k]: Point) =>
      i * (x - 0.5) + j * (y - 0.5) + k * (z - 0.5);
    return project([dot(right), dot(down)]);
  }
  const frame = svg('path', 'frame');
  const vertices = corners.map(position);
  const edges: string[] = [];
  corners.forEach((corner, i) => {
    corner.forEach((c, axis) => {
      if (!c) edges.push('M' + vertices[i] + 'L' + vertices[i + (1 << axis)]);
    });
  });
  frame.setAttribute('d', edges.join(''));
  cube.replaceChildren(frame);
  // The retained solid is convex. Looking at the back of the cut, see
  // its outline through the near faces instead of painting over them.
  const behind = sum(eye) < 0;
  const cut = points.map(position);
  if (behind) outline(cube, cut);
  const kept = [...corners.filter((point) => sum(point) < offset), ...points];
  for (const [axis, facing] of eye.entries()) {
    if (Math.abs(facing) < 1e-10) continue;
    const side = facing > 0 ? 1 : 0;
    const face = kept.filter((point) => point[axis] === side).map(position);
    if (face.length < 3) continue;
    const centre = (i: number) =>
      face.reduce((s, p) => s + p[i], 0) / face.length;
    const x = centre(0);
    const y = centre(1);
    const direction = (p: Screen) => Math.atan2(p[1] - y, p[0] - x);
    const surface = polygon(
      face.sort((u, v) => direction(u) - direction(v)),
      'face'
    );
    // A light above and to the left stays fixed as the reader turns the cube.
    const light =
      Math.sign(facing) * (0.6 * facing - 0.4 * right[axis] - 0.7 * down[axis]);
    const shade = Math.round(24 - 22 * Math.max(0, light));
    surface.style.setProperty('--shade', shade + '%');
    if (behind) surface.setAttribute('fill-opacity', '0.56');
    cube.append(surface);
  }
  if (!behind) outline(cube, cut);
}

export function outline(view: SVGSVGElement, points: Screen[]) {
  if (points.length > 1) view.append(polygon(points, 'section'));
  for (const [x, y] of points) {
    const dot = svg('circle', 'vertex');
    dot.setAttribute('cx', String(x));
    dot.setAttribute('cy', String(y));
    dot.setAttribute('r', points.length === 1 ? '5' : '3.5');
    view.append(dot);
  }
}

export function solidViews(el: HTMLElement) {
  el.className = 'slice';
  el.setAttribute('role', 'group');
  const title = document.createElement('b');
  title.setAttribute('aria-hidden', 'true');
  const pair = document.createElement('div');
  pair.className = 'slice-pair';
  function drawing(name: string) {
    const figure = document.createElement('figure');
    const graphic = svg('svg', 'view');
    graphic.setAttribute('role', 'img');
    graphic.setAttribute('viewBox', '0 0 200 180');
    const caption = document.createElement('figcaption');
    caption.textContent = name;
    figure.append(graphic, caption);
    pair.append(figure);
    return { graphic, caption };
  }
  const { graphic: cube, caption } = drawing('Cube cutaway');
  const { graphic: flat } = drawing('True shape');
  return { title, pair, cube, caption, flat };
}

function mount(el: HTMLElement) {
  const { title, pair, cube, caption, flat } = solidViews(el);
  let points: Point[];
  let offset: number;
  const camera = orbit(cube, (azimuth, elevation, disabled) => {
    const degrees = (n: number) => Math.round((n * 180) / Math.PI);
    const angle = (degrees(azimuth) + 360) % 360;
    const help = disabled
      ? ''
      : ' Use arrow keys to rotate. Home resets the view.';
    cube.setAttribute(
      'aria-label',
      `Unit cube cut at x + y + z = ${offset}. ` +
        `Azimuth ${angle}°, elevation ${degrees(elevation)}°.${help}`
    );
    cutaway(cube, points, offset, azimuth, elevation);
  });
  const track = document.createElement('label');
  track.dir = 'ltr';
  const output = document.createElement('b');
  const input = document.createElement('input');
  input.type = 'range';
  input.min = '0';
  input.max = '3';
  input.setAttribute('aria-label', 'Plane offset, x + y + z');
  track.append('x + y + z =', output, input);
  const row = document.createElement('div');
  row.className = 'slice-presets';
  row.dir = 'ltr';
  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  el.append(title, pair, camera.controls, track, row, status);

  const buttons = [0, 0.5, 1, 1.25, 1.5, 2, 2.5, 3].map((at) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = String(at);
    button.setAttribute('aria-label', 'Set offset to ' + at);
    button.onclick = () => {
      if (!input.disabled) show(at);
    };
    row.append(button);
    return button;
  });
  function show(at: number) {
    // Retain precise supplied offsets. Reader edits move in hundredths.
    input.step = Number(at.toFixed(2)) === at ? '0.01' : 'any';
    input.value = output.textContent = String(at);
    fillRange(input);
    buttons.forEach((button) =>
      button.setAttribute(
        'aria-pressed',
        String(button.textContent === String(at))
      )
    );
    offset = at;
    points = section(at);
    const description = describe(points, at);
    flat.setAttribute(
      'aria-label',
      'True shape at offset ' + at + '. ' + description
    );
    camera.draw();
    flat.replaceChildren();
    outline(flat, points.map(straight).map(project));
    // The unit normal is (1, 1, 1) / √3. Camera motion never changes this distance.
    const start = seed?.offset ?? 1.5;
    const distance = Math.abs(at - start) / Math.sqrt(3);
    status.textContent = distance
      ? description + ` Distance from ${start} ≈ ${Number(distance.toPrecision(4))} units.`
      : description;
  }
  input.oninput = () => {
    if (!input.disabled) show(Number(input.valueAsNumber.toFixed(2)));
  };
  let seed: Item | undefined;
  return (p: Item, disabled: boolean) => {
    disabled = disabled || !!p.disabled;
    input.disabled = disabled;
    caption.textContent = disabled ? 'Cube cutaway' : 'Drag to rotate';
    buttons.forEach((button) => disable(button, disabled));
    const fresh = !seed || seed.offset !== p.offset || seed.label !== p.label;
    camera.update(disabled, fresh);
    if (!fresh) return;
    seed = p;
    el.setAttribute('aria-label', p.label || 'Slice a unit cube');
    title.textContent = p.label ?? '';
    title.hidden = !p.label;
    show(p.offset ?? 1.5);
  };
}

const mounted = new WeakMap<HTMLElement, ReturnType<typeof mount>>();
export const slicePart: Part = {
  make: () => document.createElement('div'),
  draw(el, item, { disabled }) {
    let update = mounted.get(el);
    if (!update) mounted.set(el, (update = mount(el)));
    update(item, disabled || !!item.disabled);
  },
  focus: (el) => el.querySelector('input'),
};
