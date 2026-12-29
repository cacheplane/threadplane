// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { drawChart, valueWriter, type ChartData } from './chart';
import { chartStyles } from './chart-styles';

const written = (...values: number[]) => values.map(valueWriter([['', values]]));

test('the values of a chart share one count of decimals: the most any of them needs, and at most two', () => {
  expect(written(14, 9.5, 21.75, 0)).toEqual(['14.00', '9.50', '21.75', '0.00']);
  expect(written(14, 9.5, -3)).toEqual(['14.0', '9.5', '-3.0']);
  // Whole values stay whole, and what a sum of tenths leaves is no decimal.
  expect(written(14, 9, 2100)).toEqual(['14', '9', '2,100']);
  expect(written(0.1 + 0.2, 1.5)).toEqual(['0.3', '1.5']);
  expect(written(1400.5, 20)).toEqual(['1,400.5', '20.0']);
  // All the series of a chart are one list to the reader.
  const write = valueWriter([['Then', [14, 9]], ['Now', [8.25, 7]]]);
  expect([14, 9, 8.25, 7].map(write)).toEqual(['14.00', '9.00', '8.25', '7.00']);
});
test('values that were worked out have as many as leave the largest four figures', () => {
  expect(written(200 / 3, 25)).toEqual(['66.67', '25.00']);
  expect(written(2000 / 3, 250)).toEqual(['666.7', '250.0']);
  expect(written(20000 / 3, 250)).toEqual(['6,667', '250']);
});
test('a small value is never rounded to another one for the sake of the rest', () => {
  expect(written(0.0125, 0.5)).toEqual(['0.0125', '0.5']);
  expect(written(20000 / 3, 0.4)).toEqual(['6,667', '0.4']);
});
test.each(['bar', 'line'] as const)('a %s chart writes them that way, in its labels, its tips and its table', (kind) => {
  const host = document.createElement('figure');
  const chart: ChartData = { kind, title: 'Yield', unit: 't', labels: ['North', 'South', 'West'], series: [['', [14, 9.5, 21]]] };
  drawChart(host, chart);
  if (kind === 'bar') expect(host.querySelector('.bars')?.textContent).toBe('North14.0South9.5West21.0');
  else {
    expect(Array.from(host.querySelectorAll('td'), (td) => td.textContent)).toEqual(['14.0', '9.5', '21.0']);
    expect(host.querySelector<HTMLElement>('.dot')?.title).toBe('North · 14.0 t');
  }
});

const costs: ChartData = { kind: 'bar', title: 'Cost', unit: '$', labels: ['Input', 'Output', 'Tools'], series: [['', [17197.2, 9360, 12.5]]] };
const draw = (chart: ChartData) => {
  const host = document.createElement('figure');
  drawChart(host, chart);
  const texts = (selector: string) => Array.from(host.querySelectorAll(selector), (el) => el.textContent);
  return { host, texts };
};
test('the legend distinguishes the lines without relying on color and returns to swatches for bars', () => {
  const chart: ChartData = {
    kind: 'line', title: 'Counts', unit: '', labels: ['A', 'B'],
    series: [['One', [0, 4]], ['Two', [1, 3]], ['Three', [2, 1]], ['Four', [4, 0]]],
  };
  const { host, texts } = draw(chart);
  expect(texts('.legend > span')).toEqual(['One', 'Two', 'Three', 'Four']);
  expect(host.querySelector('.legend + .plot')).toBeTruthy();
  for (const [i, pattern] of ['7 4', '2 4', '10 4 2 4'].entries()) {
    const series = `[data-series='${i + 1}']`;
    expect(host.querySelector(`.legend > ${series}`)).toBeTruthy();
    expect(host.querySelector(`polyline${series}`)).toBeTruthy();
    expect(chartStyles).toContain(`polyline${series} { stroke-dasharray: ${pattern};`);
    const swatch = chartStyles.split(`.legend:has(+ .plot) ${series}::before`)[1].split('}')[0];
    const ends = [...new Set([...swatch.matchAll(/(\d+)px/g)].map(([, size]) => Number(size)))];
    expect(ends.map((end, n) => end - (ends[n - 1] ?? 0)).join(' ')).toBe(pattern);
  }
  drawChart(host, { ...chart, kind: 'bar' });
  expect(host.querySelector('.legend + .bars')).toBeTruthy();
  expect(host.querySelector('.plot')).toBeNull();
  expect(chartStyles.split('@media (forced-colors: active)')[1]).toMatch(/\.track > span[^{]+\{ forced-color-adjust: none/);
});
test('money has its sign before the number, and cents only below a thousand', () => {
  const bars = draw(costs);
  expect(bars.texts('.bar-row b')).toEqual(['$17,197', '$9,360', '$12.50']);
  expect(bars.host.querySelector<HTMLElement>('.bar-row b')?.title).toBe('$17,197');
  // Each bar has the sign, so it does not stand alone beside the title.
  expect(bars.texts('figcaption')).toEqual(['Cost']);
  expect(draw({ ...costs, unit: '$ per month' }).texts('figcaption span')).toEqual(['$ per month']);
  const line = draw({ ...costs, kind: 'line', unit: '€/day', series: [['', [-4.5, 9360, 12.5]]] });
  expect(line.texts('td')).toEqual(['-€4.50', '€9,360', '€12.50']);
  expect(line.host.querySelector<HTMLElement>('.dot')?.title).toBe('Input · -€4.50/day');
  expect(line.texts('figcaption span')).toEqual(['€/day']);
});
test('the amounts of all bars have room for the longest of them on one line', () => {
  const { host } = draw({ ...costs, unit: 'US$', series: [['', [171972000, 9360, 12.5]]] });
  expect(host.querySelector<HTMLElement>('.bars')?.style.getPropertyValue('--amount')).toBe('14ch');
  // It is the same wherever the hand moves a value.
  const edit = { min: 0, max: 20000, step: 0.5, disabled: false, change: () => undefined };
  for (const value of [0, 12000, 12000.5])
    expect(draw({ ...costs, series: [['', [value, 1, 2]]], edit }).host.querySelector<HTMLElement>('.bars')?.style.getPropertyValue('--amount')).toBe('10ch');
  expect(chartStyles).toMatch(/\.bar-row \{[^}]*max\(23%, var\(--amount, 0ch\)\)/);
  expect(chartStyles).toMatch(/\.bar-row b \{[^}]*white-space: nowrap/);
});
test('money the reader moves keeps its cents', () => {
  const edit = { min: 0, max: 20000, step: 0.05, disabled: false, change: () => undefined };
  const { host, texts } = draw({ ...costs, total: 26569.7, edit });
  expect(texts('.bar-row b')).toEqual(['$17,197.20', '$9,360', '$12.50']);
  expect(host.querySelector('input')?.getAttribute('aria-valuetext')).toBe('$17,197.20');
  expect(texts('figcaption span')).toEqual(['Total $26,569.70']);
  expect(draw({ ...costs, total: 30000, edit }).texts('figcaption span')).toEqual(['$26,569.70 / $30,000']);
});
