import type { Chart } from '../api.js';

// Only the host creates markup and geometry. Point labels and units are text.
function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = '',
  className = ''
) {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = className;
  return el;
}

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>
) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attrs))
    el.setAttribute(name, value);
  return el;
}

const format = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 6 });
const tick = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumSignificantDigits: 3,
});

export function scale(points: Chart['points']) {
  const values = points.map(([, value]) => value);
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const span = high - low || 1;
  const percent = (value: number) => ((value - low) / span) * 100;
  return { low, high: low + span, percent };
}

function bars(chart: Chart) {
  const list = element('div', '', 'bars');
  const { percent } = scale(chart.points);
  const zero = percent(0);
  for (const [label, value] of chart.points) {
    const row = element('div', '', 'bar-row');
    const track = element('div', '', 'track');
    const fill = element('span', '', value < 0 ? 'negative' : '');
    fill.style.left = Math.min(zero, percent(value)) + '%';
    fill.style.width = Math.abs(percent(value) - zero) + '%';
    track.style.setProperty('--zero', zero + '%');
    track.append(fill);
    const number = element('b', format.format(value));
    number.title = String(value);
    row.append(element('span', label), track, number);
    list.append(row);
  }
  return list;
}

function line(chart: Chart) {
  const { points } = chart;
  const { low, high, percent } = scale(points);
  const plot = element('div', '', 'plot');
  const ticks = element('div', '', 'ticks');
  for (const value of [high, (high + low) / 2, low])
    ticks.append(element('span', tick.format(value)));
  const graph = svg('svg', {
    viewBox: '0 0 100 100',
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
  });
  const coords = points.map(([, value], i) => ({
    x: (i * 100) / (points.length - 1),
    y: 100 - percent(value),
  }));
  const path = coords.map(({ x, y }) => x + ',' + y).join(' ');
  const baseline = 100 - percent(0);
  graph.append(
    svg('polygon', {
      points: '0,' + baseline + ' ' + path + ' 100,' + baseline,
    }),
    svg('line', {
      x1: '0',
      y1: String(baseline),
      x2: '100',
      y2: String(baseline),
    }),
    svg('polyline', { points: path })
  );
  const field = element('div', '', 'field');
  field.append(graph);
  const table = element('table');
  table.setAttribute('aria-label', chart.title + ' ' + chart.unit);
  coords.forEach(({ x, y }, i) => {
    const [label, value] = points[i];
    const marker = element('span', '', 'dot');
    marker.style.left = x + '%';
    marker.style.top = y + '%';
    marker.title = label + ' · ' + value + ' ' + chart.unit;
    field.append(marker);
    const row = table.insertRow();
    const heading = element('th', label);
    heading.scope = 'row';
    row.append(heading, element('td', String(value)));
  });
  const labels = element('div', '', 'axis');
  labels.append(
    element('span', points[0][0]),
    element('span', points[points.length - 1][0])
  );
  plot.append(ticks, field, labels);
  return { plot, table };
}

export function drawChart(host: HTMLElement, chart: Chart) {
  const caption = element('figcaption', chart.title);
  caption.append(element('span', chart.unit));
  if (chart.kind === 'bar') {
    host.replaceChildren(caption, bars(chart));
    return;
  }
  const { plot, table } = line(chart);
  const description = 'View ' + chart.points.length + ' values';
  const summary = host.querySelector('summary');
  if (summary) {
    // Keep keyboard focus and the disclosure state through local recalculations.
    summary.textContent = description;
    host.querySelector('table')?.replaceWith(table);
    host.querySelector('figcaption')?.replaceWith(caption);
    host.querySelector('.plot')?.replaceWith(plot);
  } else {
    const details = element('details');
    details.append(element('summary', description), table);
    host.replaceChildren(caption, plot, details);
  }
}
