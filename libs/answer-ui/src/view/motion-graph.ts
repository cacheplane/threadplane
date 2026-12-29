import type { ViewItem } from '../api.js';
import { motionData } from './motion-math.js';
import type { Part } from './part.js';
import { drawPlot, type PlotItem, type PlotSeries } from './plot.js';
import { fillRange, showValue } from './range-fill.js';

function amount(value: number | undefined, unit: string) {
  if (value === undefined) return 'Undefined';
  const n = Math.abs(value);
  const rounded = Number(n < 0.01 ? n.toPrecision(3) : n.toFixed(2));
  return (value < 0 ? '−' : '') + rounded + ' ' + unit;
}

function mount(el: HTMLElement, item: ViewItem) {
  const { mode = 'position', points = [], label } = item;
  const { start, finish, stops, path, velocities, at } = motionData(
    mode,
    points
  );
  const givenPosition = mode === 'position';
  const title = document.createElement('b');
  title.textContent = label ?? '';
  title.hidden = !label;
  const control = document.createElement('label');
  control.className = 'amount';
  const caption = document.createElement('span');
  caption.textContent = 'Time';
  const input = document.createElement('input');
  input.type = 'range';
  input.dir = 'ltr';
  input.min = String(start);
  input.max = String(finish);
  input.step = 'any';
  input.setAttribute('aria-label', 'Time');
  const output = document.createElement('output');
  output.setAttribute('aria-hidden', 'true');
  control.append(caption, output, input);

  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  function reading(name: string, unit: string) {
    const cell = document.createElement('div');
    const value = document.createElement('b');
    cell.append(name + ' ', value);
    status.append(cell);
    return (n: number | undefined) => {
      const text = amount(n, unit);
      if (value.textContent !== text) value.textContent = text;
    };
  }
  const displacement = reading('Displacement', 'm');
  const distance = reading('Distance', 'm');
  const velocity = reading('Velocity', 'm/s');
  const other = givenPosition
    ? reading('Position', 'm')
    : reading('Speed', 'm/s');
  const averageVelocity = reading('Average velocity', 'm/s');
  const averageSpeed = reading('Average speed', 'm/s');

  const plots = document.createElement('div');
  plots.className = 'motion-plots';
  const pathPlot = document.createElement('div');
  const velocityPlot = document.createElement('div');
  if (givenPosition) plots.append(pathPlot, velocityPlot);
  else plots.append(velocityPlot, pathPlot);
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', label || 'Motion');
  el.replaceChildren(title, control, status, plots);

  function graph(
    container: HTMLElement,
    name: string,
    lines: readonly PlotSeries[]
  ) {
    const values = lines.flatMap(([, line]) => line.map(([, y]) => y));
    const low = Math.min(0, ...values);
    const high = Math.max(0, ...values);
    const pad = (high - low) / 8 || 1;
    const plot: PlotItem = {
      label: name,
      xTitle: 'Time (s)',
      xMin: start,
      xMax: finish,
      xTicks: stops.length > 2 ? stops : undefined,
      yMin: low - pad,
      yMax: high + pad,
      lines,
    };
    return (t: number, value: number | undefined) =>
      drawPlot(container, {
        ...plot,
        rules: [['', 'x', t, 'muted']],
        dots: value === undefined ? [] : [['', t, value, 'ink']],
      });
  }
  const showPath = graph(
    pathPlot,
    givenPosition ? 'Position (m)' : 'Displacement (m)',
    [['', path, 'signal']]
  );
  const showVelocity = graph(
    velocityPlot,
    'Velocity (m/s)',
    velocities.map((line) => ['', line, 'info'])
  );

  let time = finish;
  function show(t: number) {
    time = t;
    const now = at(time);
    const elapsed = time - start;
    const seconds = Number(time.toPrecision(10)) + ' s';
    input.value = String(time);
    input.setAttribute('aria-valuetext', seconds);
    fillRange(input);
    showValue(output, seconds);
    displacement(now.displacement);
    distance(now.distance);
    velocity(now.velocity);
    other(
      now.position ??
        (now.velocity === undefined ? undefined : Math.abs(now.velocity))
    );
    averageVelocity(elapsed ? now.displacement / elapsed : undefined);
    averageSpeed(elapsed ? now.distance / elapsed : undefined);
    showPath(time, now.position ?? now.displacement);
    showVelocity(time, now.velocity);
  }
  input.oninput = () => {
    if (input.disabled) input.value = String(time);
    else show(input.valueAsNumber);
  };
  // A uniform step can skip a corner or a reversal. Keep seconds as the
  // native range value and stop at any such time that an arrow would cross.
  const step = 10 ** Math.floor(Math.log10((finish - start) / 10));
  input.onkeydown = (event) => {
    if (input.disabled) return;
    const forward = event.key === 'ArrowRight' || event.key === 'ArrowUp';
    if (!forward && event.key !== 'ArrowLeft' && event.key !== 'ArrowDown')
      return;
    event.preventDefault();
    const next = Number((time + (forward ? step : -step)).toPrecision(14));
    show(
      forward
        ? Math.min(next, finish, ...stops.filter((t) => t > time))
        : Math.max(next, start, ...stops.filter((t) => t < time))
    );
  };
  show(time);
  return input;
}

const mounted = new WeakMap<
  HTMLElement,
  { source: string; input: HTMLInputElement }
>();

export const motionPart: Part = {
  make: () => document.createElement('div'),
  draw(el, item, { disabled }) {
    const source = JSON.stringify([item.label, item.mode, item.points]);
    let state = mounted.get(el);
    if (state?.source !== source)
      mounted.set(el, (state = { source, input: mount(el, item) }));
    state.input.disabled = disabled || !!item.disabled;
  },
  focus: (el) => mounted.get(el)?.input ?? null,
};
