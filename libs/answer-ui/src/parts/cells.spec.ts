import external from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { expect, test } from 'vitest';
import * as z from 'zod';
import type { CellsItem } from '../view/cells';
import { acceptsCellsPress, cellsAttributes, cellsFields, cellsGuest, cellsMost, cellsRows, checkCells } from './cells';
import { record } from './try-guest';

// The helpers the guest gives every shape. `color` is the real one.
const helpers = `const word=v=>{if(typeof v!=="string"&&typeof v!=="number"&&typeof v!=="boolean")throw Error("Expected text");return String(v)};
const list=(v,what)=>{if(!Array.isArray(v))throw Error("Expected a list of "+what);return v};
const read=v=>v;
const color=v=>{
  if(typeof v!=="string"||!/^#[0-9a-f]+$/i.test(read(v)))return v;
  const hex=v.toLowerCase();
  return hex.length===4||hex.length===5?"#"+hex[1]+hex[1]+hex[2]+hex[2]+hex[3]+hex[3]:hex.length===9?hex.slice(0,7):hex;
};`;
type Props = Record<string, unknown>;
const guest = new Function(helpers + 'return ' + cellsGuest)() as (rest: Props, children: unknown[], handlers: Props) => unknown;
/** What the props a model wrote become, and what the host is to call. */
function shaped(props: Props, handlers: Props = {}, children: unknown[] = []) {
  const rest = { ...props };
  const call = guest(rest, children, handlers) as ((place: unknown) => unknown) | undefined;
  // Words between the tags are cells or nothing, and never drawn as they are.
  expect(children).toEqual([]);
  return [rest, call] as const;
}
const made = (props: Props, handlers?: Props, children?: unknown[]) => shaped(props, handlers, children)[0];
const item = z.strictObject({ tag: z.literal('cells'), depth: z.int(), ...cellsFields });
/** What the frame validator and the check say about an item. */
function refused(fields: Props) {
  const parsed = item.safeParse({ tag: 'cells', depth: 0, ...fields });
  return parsed.success ? checkCells(parsed.data) : 'shape';
}
/** One row without a name, of cells with a value each. */
const one = (...values: unknown[]) => [['', values.map((value) => [String(value)])]];
const three = [1, 2, 3];
/** What the guest makes must be what the host lets through. */
function sound(props: Props, handlers?: Props) {
  const rest = made(props, handlers);
  expect(refused(rest)).toBeUndefined();
  return rest;
}

test('every prop the guest reads is one a model may write, and the other way around', () => {
  const read = [...cellsGuest.matchAll(/take\(([^)]*)\)/g)].flatMap(([, keys]) => keys.split(',').map((key) => key.replace(/"/g, '')));
  expect([...read, 'onPress', 'onMark', 'onChange'].sort()).toEqual([...cellsAttributes].sort());
  expect(new Set(cellsAttributes).size).toBe(cellsAttributes.length);
});

test('items are a list of values, under any of their names', () => {
  expect(sound({ items: [2, 5, 'x', 1.5, true] })).toEqual({ rows: one(2, 5, 'x', 1.5, true) });
  for (const key of ['values', 'data', 'array', 'cells', 'value', 'text', 'string', 'bits'])
    expect(made({ [key]: three })).toEqual({ rows: one(1, 2, 3) });
  // The first name wins, and no habit stays behind.
  expect(made({ items: three, values: [9] })).toEqual({ rows: one(1, 2, 3) });
  // Nothing and an empty text are an empty slot.
  expect(sound({ items: [null, '', undefined, 0] })).toEqual({ rows: one('', '', '', 0) });
  // No items at all is an empty list, which a queue may truly be.
  expect(sound({})).toEqual({ rows: [['', []]] });
  expect(sound({ items: [] })).toEqual({ rows: [['', []]] });
});

test('a text is split into its characters', () => {
  expect(sound({ items: 'abc' })).toEqual({ rows: one('a', 'b', 'c') });
  expect(made({ bits: 1011 })).toEqual({ rows: one(1, 0, 1, 1) });
  // A space would look like an empty cell, and a character of two halves is one cell.
  expect(made({ items: 'a b' })).toEqual({ rows: one('a', '\u2423', 'b') });
  expect(made({ items: 'a\u{1f6eb}' })).toEqual({ rows: one('a', '\u{1f6eb}') });
  // Words between the tags are the cells where no prop names them.
  expect(made({}, {}, ['abc'])).toEqual({ rows: one('a', 'b', 'c') });
  expect(made({}, {}, ['a', ['b', 3], null])).toEqual({ rows: one('a', 'b', 3) });
  expect(made({ items: [7] }, {}, ['abc'])).toEqual({ rows: one(7) });
});

test('a cell may carry a paint and a caption, in either order', () => {
  const cells = (items: unknown[]) => (made({ items }).rows as [string, unknown[]][])[0][1];
  expect(cells([[1, 'good'], [2, 'good', 'Ready'], [3, 'Ready', 'warn'], [4, null, 'note'], [5, null, 'good']])).toEqual([
    ['1', '', 'good'],
    ['2', 'Ready', 'good'],
    ['3', 'Ready', 'warn'],
    ['4', 'note'],
    ['5', 'good'],
  ]);
  // Other words for a color, and a color of its own.
  expect(cells([[1, 'Red'], [2, 'success'], [3, 'amber'], [4, 'blue'], [5, 'grey'], [6, 'accent'], [7, '#FA0'], [8, '#12345678']])).toEqual([
    ['1', '', 'bad'],
    ['2', '', 'good'],
    ['3', '', 'warn'],
    ['4', '', 'info'],
    ['5', '', 'muted'],
    ['6', '', 'signal'],
    ['7', '', '#ffaa00'],
    ['8', '', '#123456'],
  ]);
  // Words where the paint goes are a caption. Beside a caption they are dropped.
  expect(cells([[1, 'just words'], [2, 'nope', 'cap']])).toEqual([['1', 'just words'], ['2', 'cap']]);
  // A record says the same with names.
  expect(cells([record({ value: 1, color: 'green', note: 'n' }), record({ text: 'x' }), record({})])).toEqual([['1', 'n', 'good'], ['x'], ['']]);
  expect(sound({ items: [[1, 'good', 'Ready'], [2, '#fa0']] })).toBeDefined();
});

test('a word for a look where the paint goes marks, dims or hatches the cell', () => {
  expect(sound({ items: [[1, 'mark'], [2, 'dim', 'c'], [3, 'padding'], [4, 'current'], [5, 'visited'], 6] })).toEqual({
    rows: [['', [['1'], ['2', 'c'], ['3'], ['4'], ['5'], ['6']]]],
    mark: [0, 3],
    dim: [1, 4],
    hatch: [2],
  });
  expect(made({ items: [record({ value: 'x', state: 'active' })] })).toEqual({ rows: one('x'), mark: [0] });
  // They join what the props say, each cell once and in order.
  expect(made({ items: [[1, 'mark'], 2, [3, 'dim']], mark: [1, 0], dim: 2 })).toEqual({ rows: one(1, 2, 3), mark: [0, 1], dim: [2] });
});

test('long values are cut where the item ends, and stay one line', () => {
  const [[, cells]] = made({ items: ['x'.repeat(70), ['a', null, 'c'.repeat(50)], 'a\nb\u0007c', '\ud83d'] }).rows as [string, string[][]][];
  expect(cells[0][0]).toBe('x'.repeat(59) + '\u2026');
  expect(cells[1][1]).toBe('c'.repeat(39) + '\u2026');
  expect(cells[2]).toEqual(['a b c']);
  // Half of a character is no character.
  expect(cells[3]).toEqual(['']);
  // A cut does not leave half of one either.
  const cutAt = made({ items: ['x'.repeat(58) + '\u{1f6eb}\u{1f6eb}'] }).rows as [string, string[][]][];
  expect(cutAt[0][1][0][0]).toBe('x'.repeat(58) + '\u2026');
  expect(refused({ rows: cutAt })).toBeUndefined();
});

test('rows are [name, items], a record of them, or lists', () => {
  const rows = [
    ['A', [['1'], ['2']]],
    ['B', [['x'], ['y'], ['z']]],
  ];
  expect(sound({ rows: [['A', [1, 2]], ['B', 'xyz']] })).toEqual({ rows });
  for (const key of ['lanes', 'grid', 'board', 'matrix']) expect(made({ [key]: [['A', [1, 2]], ['B', 'xyz']] })).toEqual({ rows });
  expect(made({ rows: record({ A: [1, 2], B: 'xyz' }) })).toEqual({ rows });
  expect(made({ rows: [record({ name: 'A', items: [1, 2] }), record({ label: 'B', values: 'xyz' }), record({ title: 'C' })] })).toEqual({
    rows: [...rows, ['C', []]],
  });
  // A number may name a row.
  expect(made({ rows: [[0, ['cat']], [1, []]] })).toEqual({ rows: [['0', [['cat']]], ['1', []]] });
  // Lists without names are the lines of a board, and texts are too.
  expect(made({ board: [['x', 'o', ''], ['', 'x', 'o']] })).toEqual({ rows: [['', [['x'], ['o'], ['']]], ['', [[''], ['x'], ['o']]]] });
  expect(made({ grid: ['ab', 'cd'] })).toEqual({ rows: [['', [['a'], ['b']]], ['', [['c'], ['d']]]] });
  expect(made({ rows: [[1, 2], [3, 4]] })).toEqual({ rows: [['', [['1'], ['2']]], ['', [['3'], ['4']]]] });
  // A list of plain values is one row. Rows win over items.
  expect(made({ rows: three, items: [9] })).toEqual({ rows: one(1, 2, 3) });
  // Items that are lists of numbers are a grid. Lists of a value and a paint are cells.
  expect(made({ items: [[1, 2, 3], [4, 5, 6]] })).toEqual({ rows: [['', [['1'], ['2'], ['3']]], ['', [['4'], ['5'], ['6']]]] });
  expect(made({ items: [['a', 'b', 'c', 'd'], ['e', 'f', 'g', 'h']] }).rows).toHaveLength(2);
  expect(made({ items: [['a', 'good'], ['b', 'bad', 'x']] })).toEqual({ rows: [['', [['a', '', 'good'], ['b', 'x', 'bad']]]] });
  // A long name is cut.
  expect((made({ rows: [['n'.repeat(50), [1]]] }).rows as [string, unknown][])[0][0]).toBe('n'.repeat(39) + '\u2026');
});

test('a label under any of its names', () => {
  expect(made({ label: ' Stack ', items: three }).label).toBe('Stack');
  expect(made({ title: 'Stack', items: three }).label).toBe('Stack');
  expect(made({ caption: 'Stack', items: three }).label).toBe('Stack');
  expect(made({ label: '  ', items: three })).toEqual({ rows: one(1, 2, 3) });
  expect((made({ label: 'x'.repeat(200), items: three }).label as string).length).toBe(120);
});

test('index: from 0, from a number, by name, or counting down', () => {
  const index = (value: unknown, items: unknown = three) => {
    const rest = sound({ items, index: value });
    delete rest.rows;
    return rest;
  };
  expect(index(true)).toEqual({ index: 0 });
  expect(index(1)).toEqual({ index: 1 });
  expect(index('5')).toEqual({ index: 5 });
  expect(index(-3.2)).toEqual({ index: -3 });
  expect(index(1e9)).toEqual({ index: 1e6 });
  for (const off of [false, null, undefined, 'none', 'off', 'false', 'no', 'hidden', '']) expect(index(off)).toEqual({});
  // Any other word asks for numbers.
  expect(index('yes')).toEqual({ index: 0 });
  expect(index('1-based')).toEqual({ index: 1 });
  expect(index('one based')).toEqual({ index: 1 });
  for (const down of ['reverse', 'reversed', 'msb', 'MSB', 'desc', 'descending', 'down', 'right', 'bits']) expect(index(down, '1010')).toEqual({ index: 3, reverse: true });
  expect(index('msb', [])).toEqual({ index: 0, reverse: true });
  // Names, as many as the longest row has cells.
  expect(index(['a', 'b', 'c', 'd'])).toEqual({ index: ['a', 'b', 'c'] });
  expect(index(['abcdefghijklmnop', null, 7])).toEqual({ index: ['abcdefghijk\u2026', '', '7'] });
  expect(index([null, ''])).toEqual({});
  for (const key of ['indexes', 'indices', 'numbers', 'numbered', 'showIndex', 'header', 'headers']) expect(made({ items: three, [key]: true }).index).toBe(0);
  // Counting down starts at the end of the longest row.
  expect(made({ rows: [['A', three], ['B', [1]]], index: 'reverse' })).toMatchObject({ index: 2, reverse: true });
});

test('columns and group are counts, within their limits', () => {
  const rows = one(1, 2, 3);
  expect(sound({ items: three, columns: 2 })).toEqual({ rows, columns: 2 });
  expect(sound({ items: three, columns: 1 })).toEqual({ rows, columns: 1 });
  expect(sound({ items: three, columns: 16 })).toEqual({ rows, columns: 16 });
  for (const key of ['cols', 'perRow', 'perLine']) expect(made({ items: three, [key]: '3' })).toEqual({ rows, columns: 3 });
  for (const none of [0, -2, 'wide', null, false]) expect(made({ items: three, columns: none })).toEqual({ rows });
  // Names where the count goes name the columns.
  expect(sound({ items: three, columns: ['Mon', 'Tue'] })).toEqual({ rows, columns: 2, index: ['Mon', 'Tue'] });
  expect(made({ items: three, columns: ['Mon', 'Tue'], index: 1 })).toEqual({ rows, columns: 2, index: 1 });
  expect(sound({ items: three, group: 2 })).toEqual({ rows, group: 2 });
  expect(sound({ items: three, group: 64 })).toEqual({ rows, group: 64 });
  for (const key of ['groups', 'groupSize', 'groupBy', 'chunk']) expect(made({ items: three, [key]: 8 })).toEqual({ rows, group: 8 });
  for (const none of [0, 1, 65, 'x', null]) expect(made({ items: three, group: none })).toEqual({ rows });
});

test('an indexed row that grows past 16 columns wraps with every cell still in order', () => {
  const items = [...'ab→·····c→······Z'];
  expect(sound({ items, index: true, columns: items.length })).toEqual({ rows: one(...items), index: 0 });
  expect(refused({ rows: one(...items), columns: items.length })).toBe('shape');
  expect(() => made({ items, columns: 17.2 })).toThrow('columns is at most 16');
  expect(() => made({ items: [...items, 'x'], columns: items.length })).toThrow('columns is at most 16');
  expect(() => made({ rows: [['A', items], ['B', items]], columns: items.length })).toThrow('columns is at most 16');
});

test('pointers are [position, name, paint, row], with the habits of writing them', () => {
  const pointers = (value: unknown, more: Props = {}) => sound({ items: three, pointers: value, ...more }).pointers;
  expect(pointers([[0, 'lo'], [1, 'mid', 'signal'], [2, 'hi', 'Red']])).toEqual([[0, 0, 'lo'], [0, 1, 'mid', 'signal'], [0, 2, 'hi', 'bad']]);
  // The name first, a position as text, and one without a name.
  expect(pointers([['lo', 0], ['1', 'mid'], [2]])).toEqual([[0, 0, 'lo'], [0, 1, 'mid'], [0, 2, '']]);
  // One place before the row and one past it are drawn at its edges. Further out is nothing to point at.
  expect(pointers([[3, 'end'], [-1, 'before'], [4, 'far'], [-2, 'far'], ['x', 'y'], [null, 'unset']])).toEqual([[0, 3, 'end'], [0, -1, 'before']]);
  // One written without the list around it, a number, and a record of places by name.
  expect(pointers([1, 'mid'])).toEqual([[0, 1, 'mid']]);
  expect(pointers(2)).toEqual([[0, 2, '']]);
  expect(pointers([0, 2])).toEqual([[0, 0, ''], [0, 2, '']]);
  expect(pointers(record({ lo: 0, hi: 2 }))).toEqual([[0, 0, 'lo'], [0, 2, 'hi']]);
  expect(pointers(record({ lo: [0, 'good'] }))).toEqual([[0, 0, 'lo', 'good']]);
  expect(pointers([record({ at: 1, name: 'm', color: 'blue' }), record({ index: 2, label: 'h' })])).toEqual([[0, 1, 'm', 'info'], [0, 2, 'h']]);
  expect(pointers(record({ position: 1, name: 'm' }))).toEqual([[0, 1, 'm']]);
  for (const none of [null, false, []]) expect(pointers(none)).toBeUndefined();
  for (const key of ['pointer', 'arrows', 'cursors', 'markers']) expect(made({ items: three, [key]: [[0, 'p']] }).pointers).toEqual([[0, 0, 'p']]);
  expect((pointers([[0, 'n'.repeat(50)]]) as unknown[][])[0][2]).toBe('n'.repeat(39) + '\u2026');
});

test('a pointer or a span names its row last, by place or by name', () => {
  const rows = [['A', [1, 2]], ['B', [3]]];
  expect(sound({ rows, pointers: [[0, 'p', 'B'], [1, 'q', 'good', 'A'], [0, 'r', null, 1], [0, 's', 'nope'], [0, 't', null, 5], [1, 'u', 'b']] }).pointers).toEqual([
    [1, 0, 'p'],
    [0, 1, 'q', 'good'],
    [1, 0, 'r'],
    [0, 0, 's'],
    [1, 1, 'u'],
  ]);
  expect(sound({ rows, spans: [[0, 0, 'x', 'B'], [0, 1, 'y', 'good', 0], [0, 0, 'z', null, 'A'], [0, 0, 'gone', null, 7]] }).spans).toEqual([
    [1, 0, 0, 'x'],
    [0, 0, 1, 'y', 'good'],
    [0, 0, 0, 'z'],
  ]);
  expect(made({ rows, spans: [record({ from: 0, to: 1, name: 'w', row: 'A', tone: 'red' })] }).spans).toEqual([[0, 0, 1, 'w', 'bad']]);
});

test('spans are [from, to, name, paint, row], kept inside their row', () => {
  const five = [1, 2, 3, 4, 5];
  const spans = (value: unknown, more: Props = {}) => sound({ items: five, spans: value, ...more }).spans;
  expect(spans([[0, 1, 'a'], [2, 4, 'b', 'info']])).toEqual([[0, 0, 1, 'a'], [0, 2, 4, 'b', 'info']]);
  // The name first, one cell and its name, one without a name, and one cell alone.
  expect(spans([['b', 2, 3], [4, 'c'], [1, 2], [2]])).toEqual([[0, 2, 3, 'b'], [0, 4, 4, 'c'], [0, 1, 2, ''], [0, 2, 2, '']]);
  // Ends the wrong way around are swapped. What is outside the row is cut off, or left out.
  expect(spans([[3, 1, 'swap', 'good'], [2, 9, 'cut'], [-4, 1, 'cut'], [7, 9, 'gone'], ['x', 'y', 'z']])).toEqual([[0, 1, 3, 'swap', 'good'], [0, 2, 4, 'cut'], [0, 0, 1, 'cut']]);
  expect(spans([0, 1, 'w', 'signal'])).toEqual([[0, 0, 1, 'w', 'signal']]);
  expect(spans(record({ from: 0, to: 1, name: 'w' }))).toEqual([[0, 0, 1, 'w']]);
  expect(spans(record({ start: 1, end: 2, label: 'w' }))).toEqual([[0, 1, 2, 'w']]);
  expect(spans(record({ w: [0, 1], x: 2, y: [3, 4, 'good'] }))).toEqual([[0, 0, 1, 'w'], [0, 2, 2, 'x'], [0, 3, 4, 'y', 'good']]);
  for (const none of [null, false, []]) expect(spans(none)).toBeUndefined();
  for (const key of ['span', 'brackets', 'ranges', 'windows', 'window', 'fields', 'regions']) expect(made({ items: five, [key]: [[0, 1, 's']] }).spans).toEqual([[0, 0, 1, 's']]);
  // A row without cells has nothing to span.
  expect(made({ items: [], spans: [[0, 1, 'x']] })).toEqual({ rows: [['', []]] });
});

test('a ring lets a span run around the end', () => {
  const items = [1, 2, 3, 4];
  expect(sound({ items, ring: true, spans: [[3, 0, 'queued'], [1, 2, 'free']] })).toMatchObject({ ring: true, spans: [[0, 3, 0, 'queued'], [0, 1, 2, 'free']] });
  for (const key of ['circular', 'cyclic', 'wraps']) expect(made({ items, [key]: true }).ring).toBe(true);
  // Without one the ends were swapped. A word is not a yes.
  expect(made({ items, spans: [[3, 0, 'q']] })).toEqual({ rows: one(1, 2, 3, 4), spans: [[0, 0, 3, 'q']] });
  expect(made({ items, ring: 'yes', spans: [[3, 0, 'q']] })).toEqual({ rows: one(1, 2, 3, 4), spans: [[0, 0, 3, 'q']] });
  expect(made({ items, ring: false })).toEqual({ rows: one(1, 2, 3, 4) });
  // A start outside the ring is no way around it.
  expect(made({ items, ring: true, spans: [[5, 0, 'out']] }).spans).toEqual([[0, 0, 3, 'out']]);
});

test('mark, dim and hatch take a cell, cells, or [from, to] with a row', () => {
  const five = [1, 2, 3, 4, 5];
  expect(sound({ items: five, mark: 2, dim: [0, [3, 4]], hatch: [[4, 3], 9, '', 1.4, '0'] })).toEqual({
    rows: one(...five),
    mark: [2],
    dim: [0, 3, 4],
    hatch: [0, 1, 3, 4],
  });
  // Places count through all rows in the item.
  const rows = [['A', [1, 2]], ['B', [3, 4]]];
  expect(sound({ rows, mark: [[0, 1, 'B'], [1, 1, 0]], dim: [[0, 0, 1]] })).toMatchObject({ mark: [1, 2, 3], dim: [2] });
  // A count can run past the end, and what is not there yet is nowhere.
  for (const none of [null, false, [], 9, -1, '', [[7, 9]], [undefined], [NaN], [[0, 0, 4]], [[0, 0, -1]]]) expect(made({ items: five, mark: none })).toEqual({ rows: one(...five) });
  const names: Record<string, string[]> = {
    mark: ['marks', 'marked', 'highlight', 'highlights', 'active', 'current', 'selected'],
    dim: ['dimmed', 'faded', 'faint', 'visited', 'discarded'],
    hatch: ['hatched', 'padding', 'unused', 'striped'],
  };
  for (const [field, keys] of Object.entries(names)) for (const key of keys) expect(made({ items: five, [key]: [1, 1] })).toEqual({ rows: one(...five), [field]: [1] });
});

test('with rows, a place of mark, dim or hatch counts on through them, or names its row', () => {
  const rows = [['r1', 'abc'], ['r2', 'defg']];
  const at = (mark: unknown) => sound({ rows, mark }).mark;
  // The fourth is in the second row, and never dropped.
  expect(at([0, 4])).toEqual([0, 4]);
  expect(at(6)).toEqual([6]);
  expect(at([[2, 4]])).toEqual([2, 3, 4]);
  // With the row last, by its number or its name, places are those of the row.
  for (const second of [[[1, 1, 1]], [[1, 'r2']], [1, 'r2'], [1, 1, 'R2'], { $r2: 1 }, { $r2: [1] }, [record({ at: 1, row: 'r2' })], record({ from: 1, to: 1, row: 1 })]) expect(at(second), JSON.stringify(second)).toEqual([4]);
  expect(at([[2, 9, 0]])).toEqual([2]);
  expect(at(record({ r1: 0, r2: [0, [2, 3]] }))).toEqual([0, 3, 5, 6]);
  // The row comes first where people write it as in rows, and alone it is all of it.
  for (const second of [[['r2', 1]], ['r2', 1], [['R2', 1, 1]], [['r2', [1]]]]) expect(at(second), JSON.stringify(second)).toEqual([4]);
  expect(at([['r2', 1, 2]])).toEqual([4, 5]);
  expect(at([['r2', [0, [2, 3]]]])).toEqual([3, 5, 6]);
  for (const all of ['r2', ['r2'], [['r2']]]) expect(at(all)).toEqual([3, 4, 5, 6]);
  // A place that is not known yet is nowhere in its row.
  for (const none of [[['r2', null]], [[null, 'r2']], [[undefined, undefined, 1]]]) expect(at(none)).toBeUndefined();
  // The names of rows are often numbers, also past the last place of a row.
  const numbered = (mark: unknown, first = 7) => sound({ rows: [[String(first), 'abc'], [String(first + 1), 'defg']], mark }).mark;
  for (const second of [[[1, '8']], [['8', 1]], [[1, 1, '8']], [[1, 1, 8]], { $8: 1 }]) expect(numbered(second), JSON.stringify(second)).toEqual([4]);
  expect(numbered([[1, '1']], 0)).toEqual([4]);
  expect(numbered([[1, 1]], 0)).toEqual([1]);
  expect(numbered([['0', '1']], 0)).toEqual([0, 1]);
  // A word that is no place and no row says so.
  const broken = (props: Props) => {
    try {
      return String(shaped(props)[0]);
    } catch (error) {
      return (error as Error).message;
    }
  };
  expect(broken({ rows, dim: [[1, 'r3']] })).toBe('cells: dim has "r3" for a row, and there is none of that name. The rows are "r1", "r2"');
  expect(broken({ items: 'abc', mark: 'c' })).toBe('cells: mark takes places counted from 0, and "c" is not one. Write mark={[2]}, or mark={[[2, 2, 1]]} for a cell of the second row');
});

test('onPress makes buttons of the cells and gets the position, the row and the value', () => {
  const calls: unknown[][] = [];
  const onPress = (...args: unknown[]) => {
    calls.push(args);
    return 'pressed';
  };
  const [rest, call] = shaped({ rows: [['A', [1, 2]], ['B', ['x']]] }, { onPress });
  expect(rest.press).toBe(true);
  expect(refused(rest)).toBeUndefined();
  // The host says which cell, counted through all rows.
  expect(call?.(0)).toBe('pressed');
  expect(call?.(2)).toBe('pressed');
  expect(calls).toEqual([[0, 0, '1'], [0, 1, 'x']]);
  // A value that is cut where it is drawn is whole in the hands of the answer.
  const long = 'key-' + 'x'.repeat(100);
  expect(shaped({ items: [long] }, { onPress: (_: number, __: number, value: string) => value })[1]?.(0)).toBe(long);
  // What is no cell calls nothing.
  for (const none of [3, -1, 1.5, '1', undefined, null, NaN]) expect(call?.(none)).toBeUndefined();
  expect(calls).toHaveLength(2);
  for (const key of ['onMark', 'onChange']) expect(shaped({ items: three }, { [key]: onPress })[0].press).toBe(true);
  // Without a handler, or without a cell, there is nothing to press.
  expect(shaped({ items: three })).toEqual([{ rows: one(1, 2, 3) }, undefined]);
  expect(shaped({ items: [] }, { onPress })).toEqual([{ rows: [['', []]] }, undefined]);
});

test('what cannot be drawn truthfully is refused in words a model can act on', () => {
  const said = (props: Props, handlers?: Props) => {
    try {
      shaped(props, handlers);
    } catch (e) {
      return (e as Error).message;
    }
    return undefined;
  };
  const values = 'must be a list of values, or a text to split into characters';
  expect(said({ items: record({ a: 1 }) })).toBe(`cells: items ${values}`);
  expect(said({ items: true })).toBe(`cells: items ${values}`);
  expect(said({ rows: [['A', [1]], ['B', record({})]] })).toBe(`cells: the items of row 2 ${values}`);
  expect(said({ rows: 5 })).toBe('cells: rows must be a list of [name, items]');
  expect(said({ rows: Array.from({ length: cellsRows + 1 }, (_, i) => ['r' + i, [1]]) })).toBe('cells: holds up to 12 rows, and this has 13. Show fewer, or join some');
  expect(said({ rows: Array.from({ length: cellsRows }, (_, i) => ['r' + i, [1]]) })).toBeUndefined();
  expect(said({ items: Array(cellsMost + 1).fill(0) })).toBe('cells: holds up to 128 cells, and this has 129. Show a part of them');
  expect(said({ items: 'x'.repeat(cellsMost + 1) })).toBe('cells: holds up to 128 cells, and this has 129. Show a part of them');
  expect(said({ rows: [['A', Array(100).fill(0)], ['B', Array(29).fill(0)]] })).toBe('cells: holds up to 128 cells, and this has 129. Show a part of them');
  expect(said({ items: Array(cellsMost).fill(0) })).toBeUndefined();
  expect(said({ items: [[record({ a: 1 })]] })).toBe('cells: a cell is a text or a number, or [value, paint, caption], and not a list or a record');
  expect(said({ items: [1, [[2, 3], 'good']] })).toBe('cells: a cell is a text or a number, or [value, paint, caption], and not a list or a record');
  expect(said({ items: [1], pointers: Array.from({ length: 9 }, (_, i) => [0, 'p' + i]) })).toBe('cells: holds up to 8 pointers, and this has 9. Mark cells instead: mark={[2, 5]}');
  expect(said({ items: [1], pointers: Array.from({ length: 8 }, (_, i) => [0, 'p' + i]) })).toBeUndefined();
  expect(said({ items: [1], spans: Array.from({ length: 9 }, (_, i) => [0, 0, 's' + i]) })).toBe('cells: holds up to 8 spans, and this has 9. Paint the cells instead: [value, paint]');
  expect(said({ items: [1], spans: Array.from({ length: 8 }, (_, i) => [0, 0, 's' + i]) })).toBeUndefined();
  expect(said({ items: [1], columns: 17 })).toBe('cells: columns is at most 16, not 17. Leave it out, and the cells wrap where they must');
  expect(said({ items: [1] }, { onPress: 'go' })).toBe('cells: onPress must be a function');
  expect(said({ items: [1], pointers: 'lo' })).toBe('Expected a list of pointers');
  expect(said({ items: [1], spans: 'window' })).toBe('Expected a list of spans');
});

test('the most the guest may make passes the host', () => {
  const rest = sound({
    label: 'x'.repeat(300),
    rows: Array.from({ length: 12 }, (_, r) => ['row ' + r, Array.from({ length: r < 8 ? 11 : 10 }, () => ['v'.repeat(80), '#abc', 'c'.repeat(80)])]),
    index: Array.from({ length: 200 }, (_, i) => 'name ' + i),
    columns: 16,
    group: 64,
    ring: true,
    pointers: Array.from({ length: 8 }, (_, i) => [11, 'p'.repeat(80), 'info', i]),
    spans: Array.from({ length: 8 }, (_, i) => [9, 2, 's'.repeat(80), 'good', i]),
    mark: [[0, 200, 0], [0, 200, 11]],
    dim: Array.from({ length: 12 }, (_, r) => [0, 99, r]),
    hatch: 0,
  }, { onPress: () => undefined });
  expect((rest.rows as [string, unknown[]][]).reduce((sum, [, cells]) => sum + cells.length, 0)).toBe(128);
  expect(rest.dim).toHaveLength(128);
  expect(rest.pointers).toHaveLength(8);
  expect((rest.spans as unknown[][])[0]).toEqual([0, 9, 2, 's'.repeat(39) + '\u2026', 'good']);
});

test('the host accepts only what the page can draw', () => {
  const rows = [['', [['1'], ['2'], ['3']]]];
  expect(refused({ rows })).toBeUndefined();
  expect(refused({ rows: [['A', []]] })).toBeUndefined();
  expect(refused({})).toBe('shape');
  expect(refused({ rows: [] })).toBe('shape');
  expect(refused({ rows, more: 1 })).toBe('shape');
  expect(refused({ rows: [['', [['a\nb']]]] })).toBe('shape');
  expect(refused({ rows: [['', [['x'.repeat(61)]]]] })).toBe('shape');
  expect(refused({ rows: [['', [['x', 'c'.repeat(41)]]]] })).toBe('shape');
  expect(refused({ rows: [['', [['x', '', 'pink']]]] })).toBe('shape');
  expect(refused({ rows: [['', [['x', '', '#FFAA00']]]] })).toBe('shape');
  expect(refused({ rows: [['', [[]]]] })).toBe('shape');
  expect(refused({ rows: Array.from({ length: 13 }, () => ['', []]) })).toBe('shape');
  expect(refused({ rows: [['', Array(129).fill(['x'])]] })).toBe('shape');
  expect(refused({ rows: [['A', Array(100).fill(['x'])], ['B', Array(29).fill(['x'])]] })).toBe('cells: at most 128 cells in all rows');
  expect(refused({ rows, label: ' ' })).toBe('shape');
  expect(refused({ rows, index: 1.5 })).toBe('shape');
  expect(refused({ rows, index: [] })).toBe('shape');
  expect(refused({ rows, index: ['x'.repeat(13)] })).toBe('shape');
  expect(refused({ rows, index: ['a', 'b', 'c', 'd'] })).toBe('cells: index names more cells than a row has');
  expect(refused({ rows, index: ['a', 'b', 'c'] })).toBeUndefined();
  expect(refused({ rows, reverse: true })).toBe('cells: reverse needs the number of the first cell');
  expect(refused({ rows, reverse: true, index: ['a'] })).toBe('cells: reverse needs the number of the first cell');
  expect(refused({ rows, reverse: true, index: 2 })).toBeUndefined();
  expect(refused({ rows, reverse: false })).toBe('shape');
  expect(refused({ rows, columns: 0 })).toBe('shape');
  expect(refused({ rows, columns: 17 })).toBe('shape');
  expect(refused({ rows, group: 1 })).toBe('shape');
  expect(refused({ rows, group: 65 })).toBe('shape');
  expect(refused({ rows, pointers: [] })).toBe('shape');
  expect(refused({ rows, pointers: [[0, 0, 'p', 'pink']] })).toBe('shape');
  expect(refused({ rows, pointers: [[0, -2, 'p']] })).toBe('shape');
  expect(refused({ rows, pointers: Array(9).fill([0, 0, 'p']) })).toBe('shape');
  expect(refused({ rows, pointers: [[0, 3, 'p'], [0, -1, 'q']] })).toBeUndefined();
  expect(refused({ rows, pointers: [[0, 4, 'p']] })).toBe('cells: a pointer is in a row, at most one place past its end');
  expect(refused({ rows, pointers: [[1, 0, 'p']] })).toBe('cells: a pointer is in a row, at most one place past its end');
  expect(refused({ rows, spans: [[0, 0, 2, 's', 'good']] })).toBeUndefined();
  expect(refused({ rows, spans: [[0, 0, 3, 's']] })).toBe('cells: a span lies inside one row');
  expect(refused({ rows, spans: [[1, 0, 0, 's']] })).toBe('cells: a span lies inside one row');
  expect(refused({ rows, spans: [[0, 2, 0, 's']] })).toBe('cells: a span runs forward, unless the cells are a ring');
  expect(refused({ rows, ring: true, spans: [[0, 2, 0, 's']] })).toBeUndefined();
  expect(refused({ rows, spans: [[0, -1, 0, 's']] })).toBe('shape');
  for (const field of ['mark', 'dim', 'hatch']) {
    const places = 'cells: mark, dim and hatch are cells counted from 0, each once and in order';
    expect(refused({ rows, [field]: [0, 2] })).toBeUndefined();
    expect(refused({ rows, [field]: [3] })).toBe(places);
    expect(refused({ rows, [field]: [1, 1] })).toBe(places);
    expect(refused({ rows, [field]: [2, 0] })).toBe(places);
    expect(refused({ rows, [field]: [] })).toBe('shape');
    expect(refused({ rows, [field]: [0.5] })).toBe('shape');
  }
  expect(refused({ rows, press: true })).toBeUndefined();
  expect(refused({ rows, press: false })).toBe('shape');
  expect(refused({ rows: [['', []]], press: true })).toBe('cells: there is no cell to press');
  // The item the page draws is the item the validator lets through.
  const drawn: CellsItem = item.parse({ tag: 'cells', depth: 0, rows, index: 0, pointers: [[0, 1, 'mid', 'signal']], mark: [1] });
  expect(drawn.rows[0][1]).toHaveLength(3);
});

test('a press is one of the cells, and only where they are buttons', () => {
  const p: CellsItem = { rows: [['A', [['1'], ['2']]], ['B', [['3']]]], press: true };
  expect([0, 1, 2].map((place) => acceptsCellsPress(p, place))).toEqual([true, true, true]);
  for (const none of [3, -1, 0.5, NaN, Infinity]) expect(acceptsCellsPress(p, none)).toBe(false);
  expect(acceptsCellsPress({ rows: p.rows }, 0)).toBe(false);
});

test('runs in the engine of the guest as it does here', async () => {
  const engine = await newQuickJSWASMModuleFromVariant(external);
  const context = engine.newContext();
  const props = {
    title: ' 0.1 as a float ',
    rows: [['A', '0011 \u{1f6eb}'], { $name: 'B', $items: [[1, 'Red', 'cap\n\u0007'], { $value: 'x'.repeat(70), $state: 'active' }, null, true] }],
    index: 'msb',
    cols: '4',
    group: 4,
    circular: true,
    pointers: { $lo: 0, $hi: [5, 'good'] },
    spans: [[4, 1, 'around'], ['field', 0, 1, 'blue', 'B']],
    mark: [[0, 1, 'B']],
    dimmed: 2,
    padding: [[9, 4]],
  };
  const result = context.evalCode(
    `${helpers}const rest=${JSON.stringify(props)};const call=(${cellsGuest})(rest,["words"],{onPress:(i,r,v)=>[i,r,v]});JSON.stringify([rest,call(7),call(99)===undefined])`
  );
  const handle = context.unwrapResult(result);
  const [rest, call] = shaped(props, { onPress: (i: number, r: number, v: string) => [i, r, v] }, ['words']);
  expect(JSON.parse(context.dump(handle))).toEqual([rest, call?.(7), true]);
  expect(call?.(7)).toEqual([1, 1, 'x'.repeat(70)]);
  expect(refused(rest)).toBeUndefined();
  handle.dispose();
  const failed = context.evalCode(`(()=>{${helpers}return (${cellsGuest})({items:{}},[],{})})()`);
  expect(failed.error && context.dump(failed.error).message).toBe('cells: items must be a list of values, or a text to split into characters');
  failed.error?.dispose();
  context.dispose();
});
