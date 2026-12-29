import { disable } from './part.js';

// Look from (4, -2, 3) relative to the centre. Movement is always direct,
// with no automatic spin, easing or momentum after a gesture.
const start = {
  azimuth: Math.atan(-0.5),
  elevation: Math.atan(3 / Math.sqrt(20)),
};
const step = Math.PI / 12;
const directions = [
  ['ArrowLeft', '←', 'Rotate cube left', step, 0],
  ['ArrowRight', '→', 'Rotate cube right', -step, 0],
  ['ArrowUp', '↑', 'Rotate cube up', 0, -step],
  ['ArrowDown', '↓', 'Rotate cube down', 0, step],
  ['Home', 'Reset view', 'Reset view', 0, 0],
] as const;

export function orbit(
  cube: SVGSVGElement,
  paint: (azimuth: number, elevation: number, disabled: boolean) => void,
  object: 'cube' | 'solid' = 'cube'
) {
  const controls = document.createElement('div');
  controls.className = 'slice-orbit';
  controls.dir = 'ltr';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Rotate ' + object);
  let { azimuth, elevation } = start;
  let off = false;
  let drag: { id: number; x: number; y: number; scale: number } | undefined;
  const draw = () => paint(azimuth, elevation, off);
  function move(horizontal: number, vertical: number) {
    azimuth = (azimuth + horizontal) % (2 * Math.PI);
    elevation = Math.max(
      -Math.PI / 2,
      Math.min(Math.PI / 2, elevation + vertical)
    );
    draw();
  }
  function stop(reset: boolean) {
    if (drag && cube.hasPointerCapture?.(drag.id))
      cube.releasePointerCapture(drag.id);
    drag = undefined;
    if (reset) ({ azimuth, elevation } = start);
  }

  const buttons = directions.map(([key, text, action, x, y]) => {
    const label = action.replace('cube', object);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-keyshortcuts', key);
    button.onclick = () => {
      if (off) return;
      if (key === 'Home') stop(true);
      move(x, y);
    };
    controls.append(button);
    return button;
  });
  cube.onkeydown = controls.onkeydown = (event) => {
    if (off || event.defaultPrevented) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const index = directions.findIndex(([key]) => key === event.key);
    if (index < 0) return;
    event.preventDefault();
    event.stopPropagation();
    buttons[index].click();
  };

  cube.onpointerdown = (e) => {
    if (off || drag || !e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    cube.focus({ preventScroll: true });
    cube.setPointerCapture?.(e.pointerId);
    const width = cube.getBoundingClientRect().width || 200;
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      scale: Math.PI / width,
    };
  };
  cube.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    move((drag.x - e.clientX) * drag.scale, (e.clientY - drag.y) * drag.scale);
    drag.x = e.clientX;
    drag.y = e.clientY;
  };
  function end(e: PointerEvent) {
    if (drag?.id === e.pointerId) drag = undefined;
  }
  cube.onpointerup = cube.onpointercancel = cube.onlostpointercapture = end;
  function update(disabled: boolean, fresh: boolean) {
    if (disabled || fresh) stop(fresh);
    const changed = disabled !== off;
    off = disabled;
    cube.tabIndex = off ? -1 : 0;
    buttons.forEach((button) => disable(button, off));
    if (changed && !fresh) draw();
  }
  return { controls, draw, update };
}
