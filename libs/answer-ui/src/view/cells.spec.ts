// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { describeCells, drawCells, type Cell, type CellsAct, type CellsItem } from './cells.js';
import { cellsStyles } from './cells-styles.js';

function mount(p?: CellsItem, act?: CellsAct, options?: { disabled?: boolean }) {
  const el = document.createElement('div');
  document.body.replaceChildren(el);
  if (p) drawCells(el, p, act, options);
  return el;
}
const all = <E extends HTMLElement = HTMLElement>(el: Element, selector: string) => Array.from(el.querySelectorAll<E>(selector));
const one = <E extends HTMLElement = HTMLElement>(el: Element, selector: string) => el.querySelector(selector) as E;
const texts = (el: Element, selector: string) => all(el, selector).map((part) => part.textContent);
/** The cells that are drawn, without the two the page measures with. */
const cells = (el: Element) => all(el, '.cells-rows .cell');
const said = (el: Element) => cells(el).map((cell) => one(cell, '.cell-said').textContent);
const left = (el: HTMLElement) => parseFloat(el.style.left);
const top = (el: HTMLElement) => parseFloat(el.style.top);
/** How wide the page draws a cell: the layout says it once for all of them. */
const width = (el: Element) => Number(one(el, '.cells-grid').style.getPropertyValue('--cw'));
const row = (...values: (string | number)[]): Cell[] => values.map((value) => [String(value)] as const);
const key = (el: Element, name: string, more: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more });
  el.dispatchEvent(event);
  return event.defaultPrevented;
};
const focused = () => document.activeElement as HTMLElement;

const search: CellsItem = {
  label: 'Binary search for 23',
  rows: [['', row(2, 5, 8, 12, 16, 23, 38)]],
  index: 0,
  pointers: [
    [0, 0, 'lo'],
    [0, 3, 'mid', 'signal'],
    [0, 6, 'hi'],
  ],
  mark: [3],
};
const next: CellsItem = {
  ...search,
  pointers: [
    [0, 4, 'lo'],
    [0, 5, 'mid', 'signal'],
    [0, 6, 'hi'],
  ],
  spans: [[0, 0, 3, 'discarded', 'muted']],
  dim: [0, 1, 2, 3],
  mark: [5],
};
const board: CellsItem = {
  label: 'Board',
  rows: [['', Array.from({ length: 81 }, (_, i): Cell => [i % 4 ? '' : String((i % 9) + 1)])]],
  columns: 9,
  press: true,
};

test('a list of cells with a name, each said with its index and what points at it', () => {
  const el = mount(search);
  expect(el.classList.contains('cells')).toBe(true);
  const head = one(el, '.cells-head');
  expect(head.textContent).toBe('Binary search for 23');
  // One row without a name takes the name of all of it, which is then said once.
  expect(head.getAttribute('aria-hidden')).toBe('true');
  const list = one(el, '.cells-row');
  expect(list.getAttribute('role')).toBe('list');
  expect(list.getAttribute('aria-label')).toBe('Binary search for 23');
  expect(cells(el)).toHaveLength(7);
  for (const cell of cells(el)) {
    expect(cell.localName).toBe('span');
    expect(cell.getAttribute('role')).toBe('listitem');
    expect(cell.hasAttribute('tabindex')).toBe(false);
    expect(one(cell, '.cell-value').getAttribute('aria-hidden')).toBe('true');
    expect(one(cell, '.cell-caption').getAttribute('aria-hidden')).toBe('true');
  }
  expect(texts(el, '.cells-rows .cell-value')).toEqual(['2', '5', '8', '12', '16', '23', '38']);
  expect(said(el)).toEqual(['index 0: 2, lo', 'index 1: 5', 'index 2: 8', 'index 3: 12, mid, marked', 'index 4: 16', 'index 5: 23', 'index 6: 38, hi']);
  // The numbers, the brackets and the arrows are for the eye. The cells have said them.
  for (const part of ['.cells-nums', '.cells-spans', '.cells-points', '.cells-probe']) expect(one(el, part).getAttribute('aria-hidden')).toBe('true');
  expect(texts(el, '.cells-nums .cells-num')).toEqual(['0', '1', '2', '3', '4', '5', '6']);
  expect(one(el, '.cells-grid').dir).toBe('ltr');
});

test('without an index a cell is said by its place among the others', () => {
  const el = mount({ rows: [['', [['v2', 'Ready', 'good'], ['v1', 'Terminating', 'bad'], ['']]]] });
  expect(said(el)).toEqual(['cell 1 of 3: v2, Ready, good', 'cell 2 of 3: v1, Terminating, problem', 'cell 3 of 3: empty']);
  expect(one(el, '.cells-head').hidden).toBe(true);
  expect(one(el, '.cells-row').getAttribute('aria-label')).toBe('Cells');
  expect(all(el, '.cells-nums .cells-num')).toHaveLength(0);
  const [ready, , empty] = cells(el);
  expect(one(ready, '.cell-caption').textContent).toBe('Ready');
  expect(one(ready, '.cell-caption').hidden).toBe(false);
  expect(one(empty, '.cell-caption').hidden).toBe(true);
  expect(one(empty, '.cell-value').textContent).toBe('');
});

test('names over the cells, numbers from any start, and bits that count down', () => {
  expect(said(mount({ rows: [['', row('a', 'b')]], index: ['x', 'y'] }))).toEqual(['x: a', 'y: b']);
  expect(said(mount({ rows: [['', row('a', 'b')]], index: 1 }))).toEqual(['index 1: a', 'index 2: b']);
  const bits = mount({ rows: [['', row(1, 0, 1, 0)]], index: 3, reverse: true });
  expect(said(bits)).toEqual(['bit 3: 1', 'bit 2: 0', 'bit 1: 1', 'bit 0: 0']);
  expect(texts(bits, '.cells-nums .cells-num')).toEqual(['3', '2', '1', '0']);
  // The names of the columns of a grid are over its first line, and said on every line.
  const month = mount({ rows: [['', row(1, 2, 3, 4)]], index: ['Mon', 'Tue'], columns: 2 });
  expect(said(month)).toEqual(['Mon: 1', 'Tue: 2', 'Mon, line 2: 3', 'Tue, line 2: 4']);
  expect(texts(month, '.cells-nums .cells-num')).toEqual(['Mon', 'Tue']);
});

test('a value shows twelve characters, and the words have all of it', () => {
  const el = mount({ rows: [['', row('GET /api/orders/1234', 'exactly12chr', '\u{1f6eb}'.repeat(13))]] });
  expect(texts(el, '.cells-rows .cell-value')).toEqual(['GET /api/or\u2026', 'exactly12chr', '\u{1f6eb}'.repeat(11) + '\u2026']);
  expect(said(el)[0]).toBe('cell 1 of 3: GET /api/orders/1234');
  expect(describeCells({ rows: [['', row('GET /api/orders/1234')]] })).toContain('GET /api/orders/1234');
});

test('mark, dim, hatch and paint are on the cell, and never a color alone', () => {
  const el = mount({
    rows: [['', [['a', '', 'good'], ['b', '', '#8a2be2'], ['c'], ['d'], ['e']]]],
    spans: [
      [0, 2, 4, 'window', 'signal'],
      [0, 4, 4, 'last', '#ffaa00'],
    ],
    mark: [2],
    dim: [3],
    hatch: [4],
  });
  const [a, b, c, d, e] = cells(el);
  expect(a.getAttribute('data-paint')).toBe('good');
  expect(a.style.getPropertyValue('--paint')).toBe('');
  // A color of the answer's own is a value the style sheet mixes, and nothing else of it reaches the page.
  expect(b.getAttribute('data-paint')).toBe('own');
  expect(b.style.getPropertyValue('--paint')).toBe('#8a2be2');
  expect(c.hasAttribute('data-mark')).toBe(true);
  expect(c.getAttribute('data-wash')).toBe('signal');
  expect(d.hasAttribute('data-dim')).toBe(true);
  expect(e.hasAttribute('data-hatch')).toBe(true);
  // The last span over a cell colors it.
  expect(e.getAttribute('data-wash')).toBe('own');
  expect(e.style.getPropertyValue('--wash')).toBe('#ffaa00');
  expect(a.hasAttribute('data-wash')).toBe(false);
  expect(said(el)).toEqual(['cell 1 of 5: a, good', 'cell 2 of 5: b', 'cell 3 of 5: c, window, marked', 'cell 4 of 5: d, window, dimmed', 'cell 5 of 5: e, window, last, hatched']);
  // All of it goes when the next frame has none.
  drawCells(el, { rows: [['', row('a', 'b', 'c', 'd', 'e')]] });
  for (const cell of cells(el)) {
    expect(cell.getAttributeNames().filter((name) => /^data-(mark|dim|hatch|paint|wash)$/.test(name))).toEqual([]);
    expect(cell.style.getPropertyValue('--paint') + cell.style.getPropertyValue('--wash')).toBe('');
  }
  expect([a, b, c, d, e]).toEqual(cells(el));
});

test('a pointer is an arrow under its cell with its name, and those on one cell share the arrow', () => {
  const el = mount({
    rows: [['', row(2, 5, 8, 12)]],
    index: 0,
    pointers: [
      [0, 2, 'lo'],
      [0, 2, 'mid', 'signal'],
      [0, 2, 'hi', '#8a2be2'],
      [0, 4, 'end'],
      [0, -1, 'start'],
    ],
  });
  const points = all(el, '.cells-pointer');
  expect(points.map((point) => one(point, 'b').textContent)).toEqual(['lo', 'mid', 'hi', 'end', 'start']);
  expect(points.map((point) => point.getAttribute('data-paint'))).toEqual([null, 'signal', 'own', null, null]);
  expect(points[2].style.getPropertyValue('--paint')).toBe('#8a2be2');
  // One arrow for the three, and their names under each other.
  expect(points.map((point) => point.hasAttribute('data-more'))).toEqual([false, true, true, false, false]);
  expect(new Set(points.slice(0, 3).map(left)).size).toBe(1);
  expect(new Set(points.slice(0, 3).map((point) => top(one(point, 'b')))).size).toBe(3);
  // Under the middle of the third cell, and at the two edges of the row.
  const third = cells(el)[2];
  expect(left(points[0])).toBeCloseTo(left(third) + width(el) / 2, 0);
  expect(left(points[3])).toBeCloseTo(left(cells(el)[3]) + width(el), 0);
  expect(left(points[4])).toBeLessThanOrEqual(5);
  expect(top(points[0])).toBe(top(third) + Number(one(el, '.cells-grid').style.getPropertyValue('--ch')));
  // The cell says what points at it. What points at an edge is said after the cells.
  expect(said(el)[2]).toBe('index 2: 8, lo, mid, hi');
  const more = one(el, '.cells-row > .cell-said');
  expect(more.textContent).toBe('end past the last cell, start before the first cell');
  expect(more.getAttribute('role')).toBe('listitem');
  expect(more.hidden).toBe(false);
});

test('a span is a bracket over its cells with its name, in rows where they overlap', () => {
  const el = mount({
    rows: [['', row(0, 1, 0, 0, 0, 1, 0, 1)]],
    spans: [
      [0, 0, 3, 'version'],
      [0, 4, 7, 'length', 'info'],
      [0, 0, 7, 'first byte'],
      [0, 5, 6, ''],
    ],
  });
  const spans = all(el, '.cells-span');
  expect(spans.map((span) => one(span, '.cells-span-name').textContent)).toEqual(['version', 'length', 'first byte', '']);
  expect(spans.map((span) => span.getAttribute('data-paint'))).toEqual([null, 'info', null, null]);
  expect(one(spans[3], '.cells-span-name').hidden).toBe(true);
  expect(one(spans[0], '.cells-span-name').hidden).toBe(false);
  expect(spans.every((span) => !span.hasAttribute('data-open'))).toBe(true);
  // From the first cell to the last of each.
  const cw = width(el);
  expect(left(spans[0])).toBeCloseTo(left(cells(el)[0]) + 2, 0);
  expect(parseFloat(spans[0].style.width)).toBeCloseTo(4 * (cw - 1) - 3, 0);
  // The shortest is nearest to the cells, the one around it is over it, and the one around them all is on top.
  expect(top(spans[3])).toBe(top(spans[0]));
  expect(top(spans[1])).toBeLessThan(top(spans[3]));
  expect(top(spans[2])).toBeLessThan(top(spans[1]));
  // Two side by side share a row.
  const beside = all(mount({ rows: [['', row(0, 1, 0, 0, 0, 1, 0, 1)]], spans: [[0, 0, 3, 'version'], [0, 4, 7, 'length']] }), '.cells-span');
  expect(top(beside[0])).toBe(top(beside[1]));
  expect(Math.max(...spans.map(top))).toBeLessThan(top(cells(el)[0]));
});

test('a span that goes on to the next line is open there, and one around a ring has two parts', () => {
  const el = mount({ rows: [['', row(1, 2, 3, 4, 5, 6)]], columns: 3, spans: [[0, 1, 4, 'window']] });
  const parts = all(el, '.cells-span');
  expect(parts.map((part) => part.getAttribute('data-open'))).toEqual(['2', '1']);
  expect(top(parts[1])).toBeGreaterThan(top(parts[0]));
  const ring = mount({ rows: [['', row('e', 'f', '', '', 'c', 'd')]], ring: true, index: 0, spans: [[0, 4, 1, 'queued', 'info']] });
  expect(all(ring, '.cells-span').map((part) => part.getAttribute('data-open'))).toEqual(['2', '1']);
  expect(all(ring, '.cells-span').map(left)).toEqual([left(cells(ring)[4]) + 2, left(cells(ring)[0]) + 2]);
  expect(cells(ring).map((cell) => cell.getAttribute('data-wash'))).toEqual(['info', 'info', null, null, 'info', 'info']);
  expect(said(ring)).toEqual(['index 0: e, queued', 'index 1: f, queued', 'index 2: empty', 'index 3: empty', 'index 4: c, queued', 'index 5: d, queued']);
});

test('rows have their names, and an empty one says so', () => {
  const el = mount({
    label: 'Hash table',
    rows: [
      ['0', row('cat')],
      ['1', []],
      ['', row('dog', 'emu')],
    ],
    pointers: [[1, 0, 'next']],
    mark: [2],
  });
  const rows = all(el, '.cells-row');
  expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual(['0', '1', 'Row 3']);
  expect(rows.map((r) => r.getAttribute('role'))).toEqual(['list', 'list', 'list']);
  // The name of all of it is not the name of a row, and is read.
  expect(one(el, '.cells-head').hasAttribute('aria-hidden')).toBe(false);
  expect(texts(el, '.cells-name')).toEqual(['0', '1', '']);
  expect(all(el, '.cells-name').map((name) => name.hidden)).toEqual([false, false, true]);
  expect(all(el, '.cells-none').map((none) => none.hidden)).toEqual([true, false, true]);
  expect(one(rows[1], '.cells-none').textContent).toBe('empty');
  expect(one(rows[1], '.cells-none').getAttribute('role')).toBe('listitem');
  expect(one(rows[1], '.cell-said').textContent).toBe('next at the empty row');
  // Marks count through all rows.
  expect(cells(el).map((cell) => cell.hasAttribute('data-mark'))).toEqual([false, false, true]);
  expect(said(el)).toEqual(['cell 1 of 1: cat', 'cell 1 of 2: dog', 'cell 2 of 2: emu, marked']);
  // Each row is under the one before.
  expect(top(cells(el)[1])).toBeGreaterThan(top(one(rows[1], '.cells-none')));
  expect(top(one(rows[1], '.cells-none'))).toBeGreaterThan(top(cells(el)[0]));
});

test('cells are equal, wrap where the page ends, and never leave it', () => {
  // A page in a test is 320 wide.
  const many = mount({ rows: [['', Array.from({ length: 128 }, (_, i): Cell => [String(i % 10)])]], index: 0, group: 8 });
  const cw = width(many);
  const lines = new Set(cells(many).map(top));
  expect(lines.size).toBeGreaterThan(1);
  for (const cell of cells(many)) expect(left(cell) + cw).toBeLessThanOrEqual(320);
  // Whole groups on every line, and as many on each.
  const first = cells(many).filter((cell) => top(cell) === top(cells(many)[0])).length;
  expect(first % 8).toBe(0);
  expect(128 % first).toBe(0);
  // A gap after every eight.
  expect(left(cells(many)[8]) - left(cells(many)[7])).toBe(left(cells(many)[1]) - left(cells(many)[0]) + 6);
  // Numbers that do not fit over every cell stand over fewer, and none leaves the grid.
  const numbers = all(many, '.cells-nums .cells-num');
  expect(numbers.length).toBeLessThan(128);
  expect(numbers[0].textContent).toBe('0');
  for (const number of numbers) expect(left(number)).toBeLessThanOrEqual(320);
  expect(parseFloat(one(many, '.cells-grid').style.height)).toBeGreaterThan(top(cells(many)[127]));

  // Long values: fewer to a line, and still inside.
  const wide = mount({ rows: [['', row('0x46', '0x72', '0x61', '0x6E', '0xC3', '0xA7', '0x6F', '0x69', '0x73')]] });
  expect(new Set(cells(wide).map(top)).size).toBe(2);
  for (const cell of cells(wide)) expect(left(cell) + width(wide)).toBeLessThanOrEqual(320);
  // A short row keeps its cells at their usual width and does not stretch.
  const short = mount({ rows: [['', row(1, 2, 3)]] });
  expect(new Set(cells(short).map(top)).size).toBe(1);
  expect(left(cells(short)[2]) + width(short)).toBeLessThan(160);
});

test('columns make a grid of that many cells to a line, shrunk to fit', () => {
  const el = mount({ rows: [['', Array.from({ length: 32 }, (_, i): Cell => [String(i)])]], columns: 16 });
  const tops = [...new Set(cells(el).map(top))];
  expect(tops).toHaveLength(2);
  expect(cells(el).filter((cell) => top(cell) === tops[0])).toHaveLength(16);
  expect(left(cells(el)[15]) + width(el)).toBeLessThanOrEqual(320);
  expect(left(cells(el)[16])).toBe(left(cells(el)[0]));
  // Lines of a grid share an edge.
  expect(tops[1] - tops[0]).toBe(Number(one(el, '.cells-grid').style.getPropertyValue('--ch')) - 1);
  expect(Number(one(el, '.cells-grid').style.getPropertyValue('--shrink'))).toBeLessThan(1);
  // One column is a stack.
  const stack = mount({ rows: [['', row('a', 'b', 'c')]], columns: 1 });
  expect(new Set(cells(stack).map(left)).size).toBe(1);
  expect(new Set(cells(stack).map(top)).size).toBe(3);
});

test('with a press every cell is a button, at least 24 wide, with one tab stop', () => {
  const press = vi.fn();
  const el = mount(board, { press });
  const buttons = cells(el) as HTMLButtonElement[];
  expect(buttons).toHaveLength(81);
  expect(buttons.every((button) => button.localName === 'button' && button.type === 'button' && !button.hasAttribute('role'))).toBe(true);
  expect(one(el, '.cells-row').getAttribute('role')).toBe('group');
  expect(one(el, '.cells-row').getAttribute('aria-label')).toBe('Board');
  expect(buttons[0].textContent).toBe('1cell 1 of 81: 1');
  expect(one(buttons[1], '.cell-said').textContent).toBe('cell 2 of 81: empty');
  expect(width(el)).toBeGreaterThanOrEqual(24);
  expect(Number(one(el, '.cells-grid').style.getPropertyValue('--ch'))).toBeGreaterThanOrEqual(24);
  expect(left(buttons[8]) + width(el)).toBeLessThanOrEqual(320);
  expect(buttons.map((button) => button.tabIndex).filter((stop) => stop === 0)).toHaveLength(1);
  expect(buttons[0].tabIndex).toBe(0);
  buttons[40].click();
  buttons[0].click();
  expect(press.mock.calls).toEqual([[40, 0], [0, 0]]);
  // In rows, a press says the place in the row and the row.
  const seats = mount({ rows: [['11', row('A', 'B')], ['12', row('A', 'B', 'C')]], press: true }, { press });
  cells(seats)[4].click();
  expect(press).toHaveBeenLastCalledWith(2, 1);
  // The tab stop is the marked cell where there is one.
  const marked = mount({ ...board, mark: [12] }, { press });
  expect(cells(marked).findIndex((cell) => cell.tabIndex === 0)).toBe(12);
});

test('cells are a list again when the frame has no press, or nobody listens', () => {
  const el = mount(board, { press: () => undefined });
  drawCells(el, { ...board, press: undefined });
  expect(cells(el).every((cell) => cell.localName === 'span' && cell.getAttribute('role') === 'listitem')).toBe(true);
  expect(one(el, '.cells-row').getAttribute('role')).toBe('list');
  drawCells(el, board);
  expect(cells(el).every((cell) => cell.localName === 'span')).toBe(true);
  drawCells(el, board, { press: () => undefined });
  expect(cells(el).every((cell) => cell.localName === 'button')).toBe(true);
  expect(cells(el)).toHaveLength(81);
});

test('arrow keys move through a grid, and Home and End to its ends', () => {
  const el = mount(board, { press: () => undefined });
  const buttons = cells(el);
  const at = () => buttons.indexOf(focused());
  buttons[0].focus();
  expect(key(focused(), 'ArrowRight')).toBe(true);
  expect(at()).toBe(1);
  expect(buttons.map((button) => button.tabIndex).filter((stop) => stop === 0)).toHaveLength(1);
  expect(buttons[1].tabIndex).toBe(0);
  key(focused(), 'ArrowDown');
  expect(at()).toBe(10);
  key(focused(), 'ArrowLeft');
  expect(at()).toBe(9);
  // Left and right follow the order of the cells, on to the line before and the line after.
  key(focused(), 'ArrowLeft');
  expect(at()).toBe(8);
  key(focused(), 'ArrowRight');
  expect(at()).toBe(9);
  key(focused(), 'ArrowUp');
  expect(at()).toBe(0);
  // An end is an end: nothing moves, and the page may scroll.
  expect(key(focused(), 'ArrowUp')).toBe(false);
  expect(key(focused(), 'ArrowLeft')).toBe(false);
  expect(at()).toBe(0);
  key(focused(), 'End');
  expect(at()).toBe(8);
  key(focused(), 'End', { ctrlKey: true });
  expect(at()).toBe(80);
  expect(key(focused(), 'ArrowDown')).toBe(false);
  expect(key(focused(), 'ArrowRight')).toBe(false);
  key(focused(), 'Home');
  expect(at()).toBe(72);
  key(focused(), 'Home', { ctrlKey: true });
  expect(at()).toBe(0);
  // Keys with a meaning of their own are left alone.
  expect(key(focused(), 'ArrowRight', { altKey: true })).toBe(false);
  expect(key(focused(), 'ArrowRight', { ctrlKey: true })).toBe(false);
  expect(key(focused(), 'a')).toBe(false);
  expect(at()).toBe(0);
});

test('arrow keys go from row to row, past an empty one, and stay in the column', () => {
  const el = mount({ rows: [['A', row(1, 2, 3)], ['B', []], ['C', row(4)], ['D', row(5, 6, 7)]], press: true }, { press: () => undefined });
  const buttons = cells(el);
  const at = () => buttons.indexOf(focused());
  buttons[2].focus();
  // The row below is shorter: its last cell.
  key(focused(), 'ArrowDown');
  expect(at()).toBe(3);
  key(focused(), 'ArrowDown');
  expect(at()).toBe(4);
  key(focused(), 'ArrowRight');
  key(focused(), 'ArrowUp');
  expect(at()).toBe(3);
  key(focused(), 'ArrowUp');
  expect(at()).toBe(0);
  key(focused(), 'End');
  expect(at()).toBe(2);
  key(focused(), 'End', { ctrlKey: true });
  expect(at()).toBe(6);
  // A row that wraps: down to the line below in the same row, and to its last cell where the line is short.
  const long = mount({ rows: [['', Array.from({ length: 30 }, (_, i): Cell => ['value ' + i])]], press: true }, { press: () => undefined });
  const wrapped = cells(long);
  const perLine = wrapped.filter((cell) => top(cell) === top(wrapped[0])).length;
  expect(perLine).toBeLessThan(30);
  wrapped[perLine - 1].focus();
  key(focused(), 'ArrowDown');
  expect(wrapped.indexOf(focused())).toBe(2 * perLine - 1);
  key(focused(), 'Home');
  expect(wrapped.indexOf(focused())).toBe(perLine);
  key(focused(), 'ArrowUp');
  expect(wrapped.indexOf(focused())).toBe(0);
});

test('a frame keeps every element it can, and the focus with it', () => {
  const el = mount(search);
  const before = { grid: one(el, '.cells-grid'), head: one(el, '.cells-head'), cells: cells(el), points: all(el, '.cells-pointer'), numbers: all(el, '.cells-nums .cells-num') };
  const where = before.points.map(left);
  drawCells(el, next);
  expect(one(el, '.cells-grid')).toBe(before.grid);
  expect(one(el, '.cells-head')).toBe(before.head);
  expect(cells(el)).toEqual(before.cells);
  expect(all(el, '.cells-nums .cells-num')).toEqual(before.numbers);
  // A pointer is the element it was, at a new place: that is what lets it glide.
  expect(all(el, '.cells-pointer')).toEqual(before.points);
  expect(left(before.points[0])).toBeGreaterThan(where[0]);
  expect(left(before.points[1])).toBeGreaterThan(where[1]);
  expect(left(before.points[2])).toBe(where[2]);
  expect(said(el)).toEqual([
    'index 0: 2, discarded, dimmed',
    'index 1: 5, discarded, dimmed',
    'index 2: 8, discarded, dimmed',
    'index 3: 12, discarded, dimmed',
    'index 4: 16, lo',
    'index 5: 23, mid, marked',
    'index 6: 38, hi',
  ]);
  expect(cells(el).map((cell) => cell.hasAttribute('data-mark'))).toEqual([false, false, false, false, false, true, false]);
  expect(all(el, '.cells-span')).toHaveLength(1);

  // Pointers keep their elements by name, in whatever order the frame has them.
  drawCells(el, { ...next, pointers: [[0, 6, 'hi'], [0, 1, 'new'], [0, 4, 'lo']] });
  const after = all(el, '.cells-pointer');
  expect(after).toHaveLength(3);
  expect(after.map((point) => one(point, 'b').textContent).sort()).toEqual(['hi', 'lo', 'new']);
  const named = (name: string) => after.find((point) => one(point, 'b').textContent === name);
  expect(named('hi')).toBe(before.points[2]);
  expect(named('lo')).toBe(before.points[0]);

  // A person in a cell stays there while values change around them.
  const live = mount(board, { press: () => undefined });
  const buttons = cells(live);
  buttons[30].focus();
  drawCells(live, { ...board, rows: [['', board.rows[0][1].map(([text], i): Cell => (i === 30 ? ['7'] : [text]))]], mark: [5] }, { press: () => undefined });
  expect(document.activeElement).toBe(buttons[30]);
  expect(one(buttons[30], '.cell-value').textContent).toBe('7');
  expect(cells(live).findIndex((cell) => cell.tabIndex === 0)).toBe(30);
  expect(cells(live)).toEqual(buttons);
});

test('a very different item draws over the last one without a trace of it', () => {
  const el = mount(next);
  const grid = one(el, '.cells-grid');
  const other: CellsItem = {
    rows: [
      ['Call stack', []],
      ['Microtask queue', [['then A', 'pending', 'warn'], ['then B']]],
    ],
    columns: 4,
    hatch: [1],
    press: true,
  };
  const press = vi.fn();
  drawCells(el, other, { press });
  expect(one(el, '.cells-grid')).toBe(grid);
  expect(one(el, '.cells-head').hidden).toBe(true);
  expect(one(el, '.cells-head').textContent).toBe('');
  expect(all(el, '.cells-row')).toHaveLength(2);
  expect(texts(el, '.cells-name')).toEqual(['Call stack', 'Microtask queue']);
  expect(all(el, '.cells-pointer, .cells-span, .cells-nums .cells-num')).toHaveLength(0);
  expect(cells(el).map((cell) => cell.localName)).toEqual(['button', 'button']);
  expect(said(el)).toEqual(['cell 1 of 2: then A, pending, warning', 'cell 2 of 2: then B, hatched']);
  expect(cells(el).some((cell) => cell.hasAttribute('data-dim') || cell.hasAttribute('data-mark') || cell.hasAttribute('data-wash'))).toBe(false);
  cells(el)[1].click();
  expect(press).toHaveBeenCalledWith(1, 1);
  expect(describeCells(other)).toBe('2 rows, 2 cells\nCall stack: empty\nMicrotask queue: 2 cells\ncell 1: then A, pending (warning)\ncell 2: then B (hatched)');
  // And back, with the handler of the frame that is drawn.
  drawCells(el, search);
  expect(said(el)).toEqual(said(mount(search)));
  // An item with nothing in it.
  const empty = mount(search);
  drawCells(empty, { rows: [['', []]] });
  expect(cells(empty)).toHaveLength(0);
  expect(one(empty, '.cells-none').hidden).toBe(false);
  expect(all(empty, '.cells-pointer, .cells-span, .cells-nums .cells-num')).toHaveLength(0);
  drawCells(empty, { rows: [['', row(42)]], pointers: [[0, 0, 'top']] });
  expect(said(empty)).toEqual(['cell 1 of 1: 42, top']);
  expect(one(empty, '.cells-none').hidden).toBe(true);
});

test('a block that is switched off shows its cells and sends nothing', () => {
  const press = vi.fn();
  const el = mount(board, { press }, { disabled: true });
  const buttons = cells(el) as HTMLButtonElement[];
  expect(buttons.every((button) => button.disabled)).toBe(true);
  buttons[3].click();
  expect(press).not.toHaveBeenCalled();
  drawCells(el, board, { press });
  expect(buttons.every((button) => !button.disabled)).toBe(true);
  // A cell in use stays where the person is, and does nothing.
  buttons[3].focus();
  drawCells(el, board, { press }, { disabled: true });
  expect(document.activeElement).toBe(buttons[3]);
  expect(buttons[3].disabled).toBe(false);
  expect(buttons[3].getAttribute('aria-disabled')).toBe('true');
  expect(buttons[4].disabled).toBe(true);
  buttons[3].click();
  expect(press).not.toHaveBeenCalled();
  drawCells(el, board, { press });
  expect(buttons[3].hasAttribute('aria-disabled')).toBe(false);
  buttons[3].click();
  expect(press).toHaveBeenCalledWith(3, 0);
});

test('text from the answer is text on the page, whatever it says', () => {
  const sharp = '<img src=x onerror=alert(1)>';
  const el = mount({
    label: sharp,
    rows: [[sharp, [['<b>x</b>', sharp]]]],
    index: [sharp.slice(0, 12)],
    pointers: [[0, 0, sharp]],
    spans: [[0, 0, 0, sharp]],
  });
  expect(el.querySelectorAll('img')).toHaveLength(0);
  expect(one(el, '.cells-head').textContent).toBe(sharp);
  expect(one(el, '.cells-rows .cell-value').textContent).toBe('<b>x</b>');
  expect(one(el, '.cells-pointer b').textContent).toBe(sharp);
  expect(one(el, '.cells-row').getAttribute('aria-label')).toBe(sharp);
});

test('the words say all that the cells show', () => {
  expect(describeCells(search)).toBe(
    ['Binary search for 23: 7 cells', 'index 0: 2 (lo)', 'index 1: 5', 'index 2: 8', 'index 3: 12 (mid, marked)', 'index 4: 16', 'index 5: 23', 'index 6: 38 (hi)'].join('\n')
  );
  expect(describeCells(next).split('\n').slice(-4)).toEqual(['index 4: 16 (lo)', 'index 5: 23 (mid, marked)', 'index 6: 38 (hi)', 'index 0 to 3: discarded 2, 5, 8, 12']);
  // A long run of single characters reads as the text it is, with its groups, and the spans say their fields.
  const float: CellsItem = {
    label: '0.1 as a 32-bit float',
    rows: [['', Array.from('00111101110011001100110011001101', (bit): Cell => [bit])]],
    index: 31,
    reverse: true,
    group: 8,
    spans: [
      [0, 0, 0, 'sign'],
      [0, 1, 8, 'exponent', 'info'],
      [0, 9, 31, 'fraction'],
    ],
    mark: [0],
  };
  expect(describeCells(float)).toBe(
    ['0.1 as a 32-bit float: 32 cells', '00111101 11001100 11001100 11001101', 'bit 31: 0 (marked)', 'bit 31: sign 0', 'bits 30 to 23: exponent 01111011', 'bits 22 to 0: fraction 10011001100110011001101'].join('\n')
  );
  // A grid reads line by line.
  expect(describeCells({ rows: [['', Array.from('53..7....6..195...', (c): Cell => [c === '.' ? '' : c])]], columns: 9, mark: [2] })).toBe('18 cells\n53__7____\n6__195___\ncell 3: empty (marked)');
  // Rows, captions, colors with a meaning, and pointers at the edges.
  expect(
    describeCells({
      label: 'Queues',
      rows: [
        ['Ready', [['v2', 'Ready', 'good'], ['v1', '', 'bad'], ['v0', '', 'info']]],
        ['', []],
      ],
      pointers: [
        [0, 3, 'tail'],
        [1, -1, ''],
      ],
    })
  ).toBe('Queues: 2 rows, 3 cells\nReady: 3 cells\ncell 1: v2, Ready (good)\ncell 2: v1 (problem)\ncell 3: v0\ntail past the last cell\nRow 2: empty\npointer at the empty row');
  // A ring, empty cells under a span, and names over the cells.
  expect(describeCells({ rows: [['', row('e', 'f', '', '', 'c', 'd')]], ring: true, index: 0, spans: [[0, 4, 1, 'queued']] }).split('\n').pop()).toBe('index 4 to index 1, around the end: queued c, d, e, f');
  expect(describeCells({ rows: [['', [[''], [''], ['']]]], index: 0, spans: [[0, 1, 2, 'padding'], [0, 0, 0, '']], hatch: [1, 2] })).toBe(
    '3 cells\nindex 0: empty\nindex 1: empty (padding, hatched)\nindex 2: empty (padding, hatched)\nindex 1 to 2: padding, 2 cells\nindex 0: 1 cell'
  );
  expect(describeCells({ rows: [['', row(1, 2, 3)]], index: ['Mon', 'Tue', 'Wed'], spans: [[0, 0, 1, 'early']] })).toBe('3 cells\nMon: 1 (early)\nTue: 2 (early)\nWed: 3\nMon to Tue: early 1, 2');
  expect(describeCells({ rows: [['', row(1, 2, 3)]], spans: [[0, 0, 1, '']] }).split('\n').pop()).toBe('cells 1 to 2: 1, 2');
  expect(describeCells({ rows: [['', []]] })).toBe('empty');
  expect(describeCells({ label: 'Stack', rows: [['', row(42)]] })).toBe('Stack: 1 cell\ncell 1: 42');
});

test('the style sheet is scoped to the cells, and covers every reader', () => {
  for (const rule of cellsStyles.split('}\n')) {
    const selector = rule.split('{')[0].trim();
    if (selector && !selector.startsWith('@') && !selector.startsWith('/*')) for (const each of selector.split(/,\s*(?![^(]*\))/)) expect(each.trim().startsWith('.tp-answer-ui-view .cells'), each).toBe(true);
  }
  // Only the theme's own tokens. Each semantic color still has a fallback.
  const tokens = new Set(cellsStyles.match(/--tp-answer-ui-[a-z-]+/g));
  expect([...tokens].sort()).toEqual(
    ['bad', 'good', 'info', 'ink', 'line', 'mark', 'mono', 'muted', 'paper', 'radius', 'tint', 'warn'].map(
      (name) => `--tp-answer-ui-${name}-used`
    )
  );
  expect(cellsStyles).toMatch(/\.cell\[data-paint\] \{[^}]*border-color:/);
  expect(cellsStyles.split('@media (forced-colors: active)')[1]).toMatch(/\.cell\[data-paint\] \{[^}]*border-style: dashed/);
  for (const name of ['good', 'warn', 'bad', 'info']) expect(cellsStyles).toMatch(new RegExp(`var\\(--tp-answer-ui-${name}-used, #[0-9a-f]{6}\\)`));
  expect(cellsStyles).toContain('@media (forced-colors: active)');
  expect(cellsStyles).toContain('@media (hover: hover)');
  // Nothing moves for someone who asked for that.
  const still = cellsStyles.split('@media (prefers-reduced-motion: no-preference)')[0];
  expect(still).not.toMatch(/transition|animation/);
  expect(cellsStyles).toContain('@media (prefers-reduced-motion: no-preference)');
  expect(cellsStyles).not.toMatch(/url\(|@import|expression\(/);
  // Every paint an item may name has its rule.
  for (const name of ['ink', 'muted', 'signal', 'tint', 'paper', 'good', 'warn', 'bad', 'info']) {
    expect(cellsStyles).toContain(`[data-paint='${name}']`);
    expect(cellsStyles).toContain(`[data-wash='${name}']`);
  }
});
