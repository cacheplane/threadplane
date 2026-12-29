import type { ViewItem } from '../api.js';
import type { Part } from './part.js';
import { orbit } from './slice-orbit.js';
import { outline, polygon, solidViews } from './slice.js';
import { dot, solidGeometry, type Point } from './solid-math.js';

type Geometry = ReturnType<typeof solidGeometry>;
type Pair = [number, number];
const screen = ([x, y]: Pair): Pair => [100 + x * 80, 90 + y * 80];

function summary({ faces, points, cut }: Geometry) {
  if (!cut) {
    if (!faces.length) return points.length === 1 ? 'Point' : 'Line segment';
    return faces.length === 1
      ? 'Flat polygon'
      : `Convex solid · ${faces.length} faces`;
  }
  const sides = cut.edge.length;
  if (!sides) return 'The plane misses the solid.';
  if (sides === 1) return 'Point · Area 0';
  if (sides === 2) return 'Line segment · Area 0';
  return `${sides} sides · Area ≈ ${Number(
    cut.area.toPrecision(5)
  )} square units`;
}

export function describeSolid(p: ViewItem) {
  return (p.label ?? 'Solid') + '\n' + summary(solidGeometry(p));
}

/** An orthographic view of a transparent solid. Draw the far edges dashed,
 * the front faces with directional lighting and the section on top. */
function draw(
  view: SVGSVGElement,
  { faces, points, cut }: Geometry,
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
  const position = (p: Point) => screen([dot(p, right), dot(p, down)]);
  view.replaceChildren();
  if (!faces.length) outline(view, points.map(position));
  const visible: SVGPolygonElement[] = [];
  for (const face of faces) {
    const normal = face.normal;
    const facing = dot(normal, eye);
    const vertices = face.points.map(position);
    if (faces.length > 1 && facing < 0) {
      view.append(polygon(vertices, 'frame'));
      continue;
    }
    const surface = polygon(vertices, 'face');
    const light =
      0.6 * facing - 0.4 * dot(normal, right) - 0.7 * dot(normal, down);
    surface.style.setProperty(
      '--shade',
      Math.round(28 - 24 * Math.max(0, light)) + '%'
    );
    surface.setAttribute('fill-opacity', '0.78');
    visible.push(surface);
  }
  view.append(...visible);
  if (cut) outline(view, cut.edge.map(position));
}

function mount(el: HTMLElement) {
  const { title, pair, cube: model, caption, flat } = solidViews(el);
  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  let geometry: Geometry;
  const camera = orbit(
    model,
    (azimuth, elevation, disabled) => {
      const degrees = (r: number) => Math.round((r * 180) / Math.PI);
      const help = disabled ? '' : ' Arrow keys rotate. Home resets the view.';
      model.setAttribute(
        'aria-label',
        `Solid. Azimuth ${(degrees(azimuth) + 360) % 360}°, elevation ${degrees(
          elevation
        )}°.${help}`
      );
      draw(model, geometry, azimuth, elevation);
    },
    'solid'
  );
  el.append(title, pair, camera.controls, status);
  return (p: ViewItem, disabled: boolean) => {
    const fresh = !geometry;
    geometry = solidGeometry(p);
    title.textContent = p.label ?? '';
    title.hidden = !p.label;
    el.setAttribute('aria-label', p.label ?? 'Convex solid');
    caption.textContent = disabled ? 'Solid' : 'Drag to rotate';
    if (flat.parentElement) flat.parentElement.hidden = !geometry.cut;
    pair.className = geometry.cut ? 'slice-pair' : '';
    const description = summary(geometry);
    flat.setAttribute('aria-label', 'True section. ' + description);
    flat.replaceChildren();
    if (geometry.cut) outline(flat, geometry.cut.flat.map(screen));
    if (status.textContent !== description) status.textContent = description;
    camera.update(disabled, fresh);
    camera.draw();
  };
}

const mounted = new WeakMap<HTMLElement, ReturnType<typeof mount>>();
export const solidPart: Part = {
  make: () => document.createElement('div'),
  draw(el, p, { disabled }) {
    let update = mounted.get(el);
    if (!update) mounted.set(el, (update = mount(el)));
    update(p, disabled || !!p.disabled);
  },
  focus: (el) => el.querySelector('button'),
};
