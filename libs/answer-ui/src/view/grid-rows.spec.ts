// @vitest-environment jsdom
import { afterEach, assert, expect, test, vi } from 'vitest';
import type { ViewItem } from '../api.js';
import { drawCells, type CellsItem } from './cells.js';
import { drawChart, type ChartData } from './chart.js';
import { viewMark } from './codes.js';
import { createAnswerUiView } from './dom.js';
import { fillTable, makeTable } from './table.js';

afterEach(() => {
  vi.unstubAllGlobals();
  document.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
});

test('a vertically scrollable sheet can be reached with the keyboard', () => {
  let measure: () => void = () => undefined;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(look: () => void) {
        measure = look;
      }
      observe() {
        return;
      }
    }
  );
  const { table, draw } = plans();
  draw({ label: 'Rows', rows: [['One', '10']] });
  const box = table.parentElement;
  assert.isNotNull(box);
  Object.defineProperties(box, {
    clientHeight: { value: 100 },
    scrollHeight: { value: 300 },
  });
  measure();
  expect(box.tabIndex).toBe(0);
  expect(box.getAttribute('aria-label')).toBe('Rows');
  expect(box.hasAttribute('data-more')).toBe(false);
  // The width and height stay the same across both label changes.
  draw({ label: 'Plans', rows: [['One', '10']] });
  expect(box.getAttribute('aria-label')).toBe('Plans');
  draw({ rows: [['One', '10']] });
  expect(box.getAttribute('aria-label')).toBe('Scrollable table');
});

test('align quantities across missing values without treating identifiers as amounts', () => {
  const { table, draw } = plans();
  draw({
    head: ['No.', 'Ref', 'Area', 'Cost', 'Shift', 'Pending'],
    rows: [
      ['1', 'Q1', '12 cm²', '$4,250', '−1.2e-5', '—'],
      ['2', 'v2', '—', '', '+0.5%', ''],
    ],
  });
  for (const row of table.rows)
    expect(Array.from(row.cells, (c) => c.hasAttribute('data-number'))).toEqual([
      false, false, true, true, true, false,
    ]);
});

function plans() {
  const root = document.body.appendChild(makeTable());
  const table = root.querySelector('table');
  assert.isNotNull(table);
  const press = vi.fn();
  const draw = (next: Partial<ViewItem>) =>
    fillTable(
      root,
      { tag: 'table', depth: 0, head: ['Plan', 'Price'], scrub: true, ...next },
      { i: 2, press, disabled: false }
    );
  return { table, draw, press };
}

test('a streaming table appends rows without replacing headings, selected text or focused controls', () => {
  const { table, draw, press } = plans();
  draw({
    rows: [
      ['One', '10'],
      ['Two', '20'],
    ],
  });
  const [heading, one, two] = Array.from(table.rows);
  const button = two.querySelector('button');
  assert.isNotNull(button);
  button.focus();
  const selected = document.createRange();
  selected.selectNodeContents(one.cells[1]);
  document.getSelection()?.removeAllRanges();
  document.getSelection()?.addRange(selected);
  expect(document.getSelection()?.toString()).toBe('10');
  draw({
    rows: [
      ['One', '10'],
      ['Two', '21'],
      ['Three', 'TBD'],
    ],
  });
  expect(table.rows[0]).toBe(heading);
  expect(table.rows[1]).toBe(one);
  expect(table.rows[2]).toBe(two);
  expect(document.activeElement).toBe(button);
  expect(document.getSelection()?.toString()).toBe('10');
  expect(two.cells[1].textContent).toBe('21');
  expect(one.cells[1].hasAttribute('data-number')).toBe(false);
  button.click();
  expect(press).not.toHaveBeenCalled();
  document.getSelection()?.removeAllRanges();
  button.click();
  expect(press).toHaveBeenCalledWith(viewMark(2, 1));
});

test('row keys survive a reorder with duplicate names and changing values, then removal and append', () => {
  const { table, draw, press } = plans();
  draw({
    rowKeys: ['a', '__proto__'],
    rows: [
      ['Same', '10'],
      ['Same', '20'],
    ],
  });
  const [first, second] = Array.from(table.tBodies[0].rows);
  const button = second.querySelector('button');
  assert.isNotNull(button);
  button.focus();
  draw({
    rowKeys: ['__proto__', 'a'],
    rows: [
      ['Updated', '21'],
      ['Same', '10'],
    ],
    marks: [0],
    tones: [[0, 1, 'good']],
  });
  expect(table.rows[1]).toBe(second);
  expect(table.rows[2]).toBe(first);
  expect(document.activeElement).toBe(button);
  expect(button.textContent).toBe('Updated');
  expect(button.getAttribute('aria-pressed')).toBe('true');
  expect(second.cells[1].getAttribute('data-tone')).toBe('good');
  button.click();
  expect(press).toHaveBeenCalledWith(viewMark(2, 0));
  draw({
    rowKeys: ['__proto__', 'c'],
    rows: [
      ['Updated', '22'],
      ['New', '30'],
    ],
  });
  expect(table.rows[1]).toBe(second);
  expect(first.isConnected).toBe(false);
  expect(second.cells[1].hasAttribute('data-tone')).toBe(false);
  expect(table.rows[2].textContent).toBe('New30');
  draw({ rowKeys: [], rows: [] });
  expect(table.rows.length).toBe(1);
});

test('calculated values keep their existing rows when the answer adds a result', () => {
  const host = document.body.appendChild(document.createElement('div'));
  const view = createAnswerUiView(host);
  const draw = (revision: number, rows: [string, string][]) =>
    view.render(
      { revision, nodes: [{ type: 'table', rows }] },
      () => undefined
    );
  draw(1, [['Base', '10']]);
  const row = host.querySelector('tbody tr');
  assert.isNotNull(row);
  draw(2, [
    ['Base', '15'],
    ['Tax', '3'],
  ]);
  expect(host.querySelector('tbody tr')).toBe(row);
  expect(row.textContent).toBe('Base15');
  expect(host.querySelectorAll('tbody tr')).toHaveLength(2);
  view.destroy();
});

test('an open chart data table keeps its first value as points and another series arrive', () => {
  const host = document.body.appendChild(document.createElement('figure'));
  const chart: ChartData = {
    kind: 'line',
    title: 'Output',
    unit: 't',
    labels: ['Jan'],
    series: [['A', [1]]],
  };
  drawChart(host, chart);
  const details = host.querySelector('details');
  assert.isNotNull(details);
  details.open = true;
  const value = details.querySelector('td');
  assert.isNotNull(value);
  const summary = details.querySelector('summary');
  assert.isNotNull(summary);
  summary.focus();
  drawChart(host, {
    ...chart,
    labels: ['Jan', 'Feb'],
    series: [
      ['A', [3, 4]],
      ['B', [5, 6]],
    ],
  });
  expect(host.querySelector('details')).toBe(details);
  expect(details.open).toBe(true);
  expect(document.activeElement).toBe(summary);
  expect(details.querySelector('td')).toBe(value);
  expect(value.textContent).toBe('3');
  expect(details.querySelector('thead')?.textContent).toBe('AB');
  expect(details.querySelector('tbody')?.textContent).toBe('Jan35Feb46');
});

test('a named row of cells keeps its focused button when a new row arrives above it', () => {
  const host = document.body.appendChild(document.createElement('div'));
  const press = vi.fn();
  const draw = (rows: CellsItem['rows']) =>
    drawCells(host, { rows, press: true }, { press });
  draw([['Two', [['2']]]]);
  const two = host.querySelector('button');
  assert.isNotNull(two);
  two.focus();
  draw([
    ['One', [['1']]],
    ['Two', [['22'], ['23']]],
  ]);
  expect(host.querySelectorAll('button')[1]).toBe(two);
  expect(document.activeElement).toBe(two);
  expect(two.querySelector('.cell-value')?.textContent).toBe('22');
  two.click();
  expect(press).toHaveBeenCalledWith(0, 1);
});
