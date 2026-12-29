import { expect, test } from 'vitest';
import { createMarkdownTable } from './tables.js';
import { createGridRows } from './view/grid-rows.js';

test('a Pretable transaction keeps untouched records and snapshots stable', () => {
  const grid = createGridRows<string>((word) => word);
  const first = grid.update(['A', 'B'], 1, ['first', 'second']);
  const next = grid.update(['A', 'B2', 'C'], 1, ['first', 'second', 'third']);
  expect(next[0]).toBe(first[0]);
  expect(next[1]).not.toBe(first[1]);
  expect(first.map(({ value }) => value)).toEqual(['A', 'B']);
  expect(next.map(({ value }) => value)).toEqual(['A', 'B2', 'C']);
  const trimmed = grid.update(['B2', 'D'], 1, ['second', 'fourth']);
  expect(trimmed[0]).toBe(next[1]);
  expect(trimmed.map(({ value }) => value)).toEqual(['B2', 'D']);
  grid.dispose();
});

test('the table model reads the latest snapshot after loading and preserves rich cells', async () => {
  const row = (id: number, value: string, isHeader = false) => ({
    id,
    isHeader,
    children: [{ children: [{ type: 'strong', children: [{ text: value }] }] }],
  });
  const head = row(1, 'Name', true);
  const one = row(2, 'One');
  const two = row(3, 'Two');
  const table = createMarkdownTable<ReturnType<typeof row>>();
  const pending = table.connect();
  const early = table.rows([head, one]);
  expect(early.head).toEqual([head]);
  expect(early.body).toEqual([one]);
  table.rows([head, one, two]);
  expect(await pending).toBe(true);
  const changed = row(3, 'Three');
  const next = table.rows([head, one, changed]);
  expect(next.body[0]).toBe(one);
  expect(next.body[1]).toBe(changed);
  expect(next.body[1].children[0].children[0].children[0].text).toBe('Three');
  expect(early.body).toEqual([one]);
  expect(table.rows([head, changed, one]).body).toEqual([changed, one]);
  table.dispose();
});

test('a Markdown table can reconnect after a Strict Mode cleanup during loading', async () => {
  const table = createMarkdownTable();
  const pending = table.connect();
  table.dispose();
  const next = table.connect();
  expect(await Promise.all([pending, next])).toEqual([false, true]);
  const rows = [{ id: 1, isHeader: false, children: [] }];
  expect(table.rows(rows).body).toEqual(rows);
  table.dispose();
});
