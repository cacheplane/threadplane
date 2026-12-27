import { expect, test, vi } from 'vitest';
import * as z from 'zod';
import type { GraphItem } from '../view/graph.js';
import { checkGraph, graphAttributes, graphFields, graphGuest } from './graph.js';
import { guest, record } from './try-guest.js';

const shape = guest(graphGuest);
const item = (props: Record<string, unknown>) => shape(props).rest;
// The item as the host takes it: the fields of a graph and the ones every item has.
const whole = z.strictObject({ label: z.string().max(120).optional(), press: z.literal(true).optional(), ...graphFields });
const fields = Object.keys(whole.shape);

test('texts and lines by position become the fields of the item', () => {
  expect(item({ label: 'Calls', nodes: ['fib(3)', 'fib(2)', 'fib(1)'], edges: [[0, 1], [0, 2, 'then']] })).toEqual({
    label: 'Calls',
    nodes: [['fib(3)', ''], ['fib(2)', ''], ['fib(1)', '']],
    edges: [[0, 1, ''], [0, 2, 'then']],
    layout: 'flow',
  });
});

test('a node is a text, a number, a pair with a color, or a record', () => {
  expect(item({ nodes: ['A', 7, ['B', 'good'], record({ label: 'C', paint: 'warn' }), record({ id: 'd', text: 'D' }), record({ name: 'E', color: 'info' }), null] }).nodes).toEqual([
    ['A', ''],
    ['7', ''],
    ['B', 'good'],
    ['C', 'warn'],
    ['D', ''],
    ['E', 'info'],
    ['', ''],
  ]);
});

test('colors are the names of the theme, a real color, or none', () => {
  const paints = (...tones: unknown[]) => (item({ nodes: tones.map((tone, i) => ['n' + i, tone]) }).nodes as [string, string][]).map(([, tone]) => tone);
  expect(paints('ink', 'muted', 'signal', 'tint', 'paper', 'good', 'warn', 'bad', 'info')).toEqual(['ink', 'muted', 'signal', 'tint', 'paper', 'good', 'warn', 'bad', 'info']);
  expect(paints('#7A3FC4', '#abc', '#aabbccdd', ' Good ')).toEqual(['#7a3fc4', '#aabbcc', '#aabbcc', 'good']);
  // The words people use for colors.
  expect(paints('green', 'red', 'yellow', 'orange', 'blue', 'gray', 'grey', 'success', 'error', 'primary')).toEqual(['good', 'bad', 'warn', 'warn', 'info', 'muted', 'muted', 'good', 'bad', 'signal']);
  // Anything else is no color, and never an error.
  expect(paints('purple', 'url(x)', '#12', 3, null, undefined, {}, 'red;background:blue')).toEqual(['', '', '', '', '', '', '', '']);
});

test('a line names its ends by position, by text, or by a position written as text', () => {
  const nodes = ['Request', 'Send', 'Wait'];
  expect(item({ nodes, edges: [[0, 1], ['Send', 'Wait', 'then'], ['wait', ' REQUEST '], ['0', '2'], [1.2, 1.9]] }).edges).toEqual([
    [0, 1, ''],
    [1, 2, 'then'],
    [2, 0, ''],
    [0, 2, ''],
    [1, 2, ''],
  ]);
});

test('a mark that is the place of a press leaves the edges as they are, and marks that node', () => {
  const press = { onPress: () => undefined };
  const made = (props: Record<string, unknown>, handlers = {}) => shape(props, handlers).rest;
  // The edges name the numbers in the nodes. The mark is the place the reader pressed.
  const tree = { nodes: [50, 30, 70], edges: [[50, 30], [50, 70]] };
  for (const mark of [0, 1, 2]) expect(made({ ...tree, mark }, press)).toMatchObject({ edges: [[0, 1, ''], [0, 2, '']], marked: [mark] });
  expect(made({ ...tree, mark: 70 }, press)).toMatchObject({ marked: [2] });
  expect(made({ ...tree, mark: [50, 70] }, press)).toMatchObject({ marked: [0, 2] });
  const counted = { nodes: ['1', '2', '3'], edges: [[1, 2], [2, 3]] };
  expect(made({ ...counted, mark: 1 }, press)).toMatchObject({ edges: [[0, 1, ''], [1, 2, '']], marked: [1] });
  // Without a press they are what the edges have.
  expect(made({ ...counted, mark: 1 })).toMatchObject({ marked: [0] });
  // A node that says 70 is found also where the edges count places.
  expect(made({ nodes: [50, 30, 70], edges: [[0, 1], [0, 2]], mark: 70 })).toMatchObject({ edges: [[0, 1, ''], [0, 2, '']], marked: [2] });
});

test('numbers are the ids of the nodes only where every one of them is an id', () => {
  const nodes = ['A', 'B', 'C'].map((label, i) => record({ id: i + 1, label }));
  expect(item({ nodes, edges: [[1, 2], [2, 3]] }).edges).toEqual([[0, 1, ''], [1, 2, '']]);
  expect(item({ nodes, edges: [[0, 1], [1, 2]] }).edges).toEqual([[0, 1, ''], [1, 2, '']]);
  expect(shape({ nodes, edges: [[1, 2]], mark: 1 }, { onPress: () => undefined }).rest).toMatchObject({ edges: [[0, 1, '']], marked: [1] });
});

test('a line may be a record or an arrow in words', () => {
  const nodes = ['A', 'B', 'C'];
  expect(
    item({
      nodes,
      edges: [record({ from: 'A', to: 'B', label: 'go' }), record({ source: 1, target: 2, text: 'on' }), 'A -> C', 'C → A', 'B --> A', 'A — B'],
    }).edges
  ).toEqual([[0, 1, 'go'], [1, 2, 'on'], [0, 2, ''], [2, 0, ''], [1, 0, ''], [0, 1, '']]);
});

test('nodes with an id are named by it', () => {
  expect(
    item({
      nodes: [record({ id: 'c1', label: 'init' }), record({ id: 'c2', label: 'api' }), record({ id: 3, label: 'merge' })],
      edges: [['c1', 'c2'], ['c2', 3], ['init', 'merge']],
      mark: 'c2',
    })
  ).toMatchObject({ edges: [[0, 1, ''], [1, 2, ''], [0, 2, '']], marked: [1] });
});

test('in a tree of numbers the numbers are names', () => {
  const tree = item({ nodes: [50, 30, 70, 20, 40], edges: [[50, 30], [50, 70], [30, 20], [30, 40]], mark: [50, 30, 40], layout: 'tree' });
  expect(tree.edges).toEqual([[0, 1, ''], [0, 2, ''], [1, 3, ''], [1, 4, '']]);
  expect(tree.marked).toEqual([0, 1, 4]);
  // One number that is no node, and they are all positions.
  expect(item({ nodes: [50, 30, 70], edges: [[0, 1], [0, 2]], mark: 2 })).toMatchObject({ edges: [[0, 1, ''], [0, 2, '']], marked: [2] });
  // Names win where both readings work.
  expect(item({ nodes: ['1', '2', '3'], edges: [[1, 2], [2, 3]] }).edges).toEqual([[0, 1, ''], [1, 2, '']]);
  expect(item({ nodes: ['0', '1', '2'], edges: [[0, 1], [1, 2]] }).edges).toEqual([[0, 1, ''], [1, 2, '']]);
});

test('a line to a node that is not there is refused, and the message names the line', () => {
  const nodes = ['A', 'B', 'C'];
  expect(() => item({ nodes, edges: [[0, 1], [1, 3]] })).toThrow('graph edges[1]: 3 is not a node. Write [from, to] and name a node by its position, 0 to 2, or by its exact text');
  expect(() => item({ nodes, edges: [['A', 'D']] })).toThrow('graph edges[0]: "D" is not a node');
  expect(() => item({ nodes, edges: [[0, 1], [1, 2], [-1, 0]] })).toThrow('graph edges[2]: -1 is not a node');
  expect(() => item({ nodes, edges: [[0]] })).toThrow('graph edges[0]: an end is not a node');
  expect(() => item({ nodes, edges: ['A to B'] })).toThrow('graph edges[0]: "A to B" is not a node');
  expect(() => item({ nodes, edges: [7] })).toThrow('graph edges[0]:');
  expect(() => item({ nodes, edges: [[{}, 1]] })).toThrow('graph edges[0]: an end is not a node');
});

test('nodes are needed, and no more than forty of them and eighty lines', () => {
  expect(() => item({})).toThrow('graph nodes: expected a list of 1 to 40 texts, like nodes={["A","B"]}');
  expect(() => item({ nodes: [] })).toThrow('graph nodes:');
  expect(() => item({ nodes: 'A, B' })).toThrow('graph nodes:');
  const names = Array.from({ length: 41 }, (_, i) => 'n' + i);
  expect(() => item({ nodes: names })).toThrow('graph nodes: 41 nodes are too many to read. Draw 40 or fewer');
  expect(item({ nodes: names.slice(0, 40) }).nodes).toHaveLength(40);
  const lines = Array.from({ length: 81 }, (_, i) => [i % 40, (i + 1) % 40]);
  expect(() => item({ nodes: names.slice(0, 40), edges: lines })).toThrow('graph edges: 81 edges are too many to read. Draw 80 or fewer');
  expect(item({ nodes: names.slice(0, 40), edges: lines.slice(0, 80) }).edges).toHaveLength(80);
  expect(() => item({ nodes: ['A'], edges: 'A->A' })).toThrow('graph edges: expected a list of [from, to] or [from, to, text]');
  expect(() => item({ nodes: [{}] })).not.toThrow();
  expect(() => item({ nodes: [['A', 'good'], [[1], 'bad']] })).toThrow('graph nodes[1]: expected a text, or [text, paint]');
  expect(() => item({ nodes: ['A', true] })).toThrow('graph nodes[1]:');
});

test('a layout goes by its name or a word people use for it, and anything else is a flow', () => {
  const layout = (value: unknown, key = 'layout') => item({ nodes: ['A', 'B'], [key]: value }).layout;
  for (const name of ['tree', 'flow', 'ring', 'line', 'stack']) expect(layout(name)).toBe(name);
  expect(['hierarchy', 'top-down', 'TB', 'Tree'].map((word) => layout(word))).toEqual(['tree', 'tree', 'tree', 'tree']);
  expect(['circle', 'circular', 'cycle', 'radial'].map((word) => layout(word))).toEqual(['ring', 'ring', 'ring', 'ring']);
  expect(['list', 'linked-list', 'chain', 'row', 'horizontal'].map((word) => layout(word))).toEqual(['line', 'line', 'line', 'line', 'line']);
  expect(['column', 'vertical', 'call stack'].map((word) => layout(word))).toEqual(['stack', 'stack', 'stack']);
  expect(['dag', 'graph', 'LR', '', 3, null, undefined, {}, ['tree']].map((word) => layout(word))).toEqual(Array(9).fill('flow'));
  expect(layout('tree', 'kind')).toBe('tree');
  expect(layout('ring', 'type')).toBe('ring');
  // A direction is the host's to choose: it turns the picture to fit the column.
  expect(item({ nodes: ['A'], layout: 'tree', direction: 'LR' })).toEqual({ nodes: [['A', '']], edges: [], layout: 'tree' });
});

test('a line without edges is a chain, and a stack has none', () => {
  expect(item({ nodes: ['a', 'b', 'c'], layout: 'line' }).edges).toEqual([[0, 1, ''], [1, 2, '']]);
  expect(item({ nodes: ['a'], layout: 'line' }).edges).toEqual([]);
  expect(item({ nodes: ['a', 'b', 'c'], layout: 'line', edges: [] }).edges).toEqual([]);
  expect(item({ nodes: ['a', 'b', 'c'], layout: 'line', edges: [[2, 0]] }).edges).toEqual([[2, 0, '']]);
  expect(item({ nodes: ['main()', 'run()'], layout: 'stack' }).edges).toEqual([]);
  expect(item({ nodes: ['a', 'b'] }).edges).toEqual([]);
});

test('a mark is one node or a path of them, by position or text', () => {
  const nodes = ['A', 'B', 'C'];
  expect(item({ nodes, mark: 1 }).marked).toEqual([1]);
  expect(item({ nodes, mark: 'C' }).marked).toEqual([2]);
  expect(item({ nodes, mark: [0, 'B', 'c'] }).marked).toEqual([0, 1, 2]);
  expect(item({ nodes, mark: [0, 0, 1] }).marked).toEqual([0, 0, 1]);
  // What is not there is not marked, and nothing is refused.
  expect(item({ nodes, mark: [0, 9, 'Z', null, {}] }).marked).toEqual([0]);
  for (const none of [undefined, null, [], 9, 'Z', -1]) expect('marked' in item({ nodes, mark: none })).toBe(false);
  for (const key of ['marks', 'marked', 'highlight', 'path']) expect(item({ nodes, [key]: [2, 1] })).toEqual({ nodes: nodes.map((text) => [text, '']), edges: [], layout: 'flow', marked: [2, 1] });
  expect((item({ nodes, mark: Array(100).fill(0) }).marked as number[]).length).toBe(80);
});

test('lines have arrows unless the graph says it is not directed', () => {
  const nodes = ['A', 'B'];
  expect('directed' in item({ nodes })).toBe(false);
  expect('directed' in item({ nodes, directed: true })).toBe(false);
  expect('directed' in item({ nodes, directed: 'yes' })).toBe(false);
  expect('directed' in item({ nodes, undirected: false })).toBe(false);
  expect(item({ nodes, directed: false }).directed).toBe(false);
  expect(item({ nodes, directed: 'false' }).directed).toBe(false);
  expect(item({ nodes, undirected: true })).toEqual({ nodes: [['A', ''], ['B', '']], edges: [], layout: 'flow', directed: false });
});

test('a label goes by label, title or caption, and long words are cut', () => {
  expect(item({ nodes: ['A'], title: ' Build order ' }).label).toBe('Build order');
  expect(item({ nodes: ['A'], caption: 'Build order' })).toEqual({ label: 'Build order', nodes: [['A', '']], edges: [], layout: 'flow' });
  expect(item({ nodes: ['A'], label: 'One', title: 'Two' }).label).toBe('One');
  expect('label' in item({ nodes: ['A'], label: '  ' })).toBe(false);
  expect((item({ nodes: ['A'], label: 'x'.repeat(200) }).label as string).length).toBe(120);
  const long = item({ nodes: ['n'.repeat(300), 'B'], edges: [[0, 1, 'e'.repeat(300)]] }) as unknown as GraphItem;
  expect(long.nodes[0][0].length).toBe(120);
  expect(long.edges[0][2].length).toBe(60);
  expect([long.nodes[0][0], long.edges[0][2]].map((text) => text.at(-1))).toEqual(['\u2026', '\u2026']);
  // Two that differ only past the cut are two nodes, and look like two.
  const [a, b] = ['one', 'two'].map((end) => 'n'.repeat(130) + ' ' + end);
  const both = item({ nodes: [a, b], edges: [[b, a]], mark: b }) as unknown as GraphItem;
  expect(both).toMatchObject({ edges: [[1, 0, '']], marked: [1] });
  expect(both.nodes.map(([text]) => text.slice(-4))).toEqual([' one', ' two']);
  expect(item({ nodes: ['  A  ', 'B'], edges: [[0, 1, '  go  ']] })).toMatchObject({ nodes: [['A', ''], ['B', '']], edges: [[0, 1, 'go']] });
  // Words that are not text are left off, and the picture is still drawn.
  expect(item({ nodes: ['A', 'B'], edges: [[0, 1, {}], [1, 0, 5], [0, 0, null]], label: ['x'] })).toEqual({ nodes: [['A', ''], ['B', '']], edges: [[0, 1, ''], [1, 0, '5'], [0, 0, '']], layout: 'flow' });
});

test('onPress makes the nodes buttons and gets the position of the node', () => {
  const onPress = vi.fn();
  const { rest, handler } = shape({ nodes: ['A', 'B'] }, { onPress });
  expect(rest.press).toBe(true);
  handler?.(1);
  expect(onPress).toHaveBeenCalledWith(1);
  const plain = shape({ nodes: ['A', 'B'] });
  expect(plain.handler).toBeUndefined();
  expect('press' in plain.rest).toBe(false);
  expect(() => shape({ nodes: ['A'] }, { onPress: 'pick' })).toThrow('graph onPress: expected a function, like onPress={(i)=>setPicked(i)}');
  expect(() => shape({ nodes: ['A'] }, { onPress: null })).toThrow('graph onPress:');
});

test('every name a model may write is taken, and only fields of the item are left', () => {
  const values: Record<string, unknown> = {
    label: 'L', title: 'T', caption: 'C', nodes: ['A', 'B'], vertices: ['A', 'B'], edges: [[0, 1]], links: [[0, 1]],
    layout: 'tree', kind: 'tree', type: 'tree', direction: 'down', directed: false, undirected: true,
    mark: 0, marks: [0], marked: [1], highlight: [0], path: [0, 1],
  };
  expect(Object.keys(values).sort()).toEqual(graphAttributes.filter((name) => name !== 'onPress').sort());
  expect(new Set(graphAttributes).size).toBe(graphAttributes.length);
  for (const name of Object.keys(values)) {
    const { rest } = shape({ nodes: ['A', 'B'], [name]: values[name] }, { onPress: () => undefined });
    for (const key of Object.keys(rest)) expect(fields).toContain(key);
    expect(whole.safeParse(rest).success).toBe(true);
    expect(checkGraph(rest as Partial<GraphItem>)).toBeUndefined();
  }
  const all = shape(values, { onPress: () => undefined }).rest;
  expect(Object.keys(all).sort()).toEqual([...fields].sort());
  expect(item({ vertices: ['A', 'B'], links: [['A', 'B']] })).toEqual({ nodes: [['A', ''], ['B', '']], edges: [[0, 1, '']], layout: 'flow' });
});

test('what the guest makes is what the host takes', () => {
  const made = [
    item({ nodes: ['A'] }),
    item({ label: 'Tree', nodes: [50, 30, 70], edges: [[50, 30], [50, 70]], layout: 'tree', mark: [50, 70] }),
    item({ nodes: [['head', 'good'], '99', ['tail', '#C9372C']], layout: 'list' }),
    item({ nodes: ['A', 'B', 'C'], edges: [[0, 1, 'x'], [1, 2], [2, 0], [1, 1, 'again']], layout: 'ring', directed: false, mark: [0, 1] }),
    item({ nodes: Array.from({ length: 40 }, (_, i) => 't' + i), edges: Array.from({ length: 80 }, (_, i) => [i % 40, (i * 7 + 1) % 40, 'e' + i]) }),
  ];
  for (const rest of made) {
    expect(whole.safeParse(rest).success).toBe(true);
    expect(checkGraph(rest as Partial<GraphItem>)).toBeUndefined();
  }
});

test('the fields refuse what cannot be drawn', () => {
  const good = { nodes: [['A', '']], edges: [], layout: 'flow' };
  const bad: Record<string, unknown>[] = [
    { ...good, nodes: [] },
    { ...good, nodes: [['A']] },
    { ...good, nodes: [['A', 'purple']] },
    { ...good, nodes: [['A', '#ABCDEF']] },
    { ...good, nodes: [['A', '#abc']] },
    { ...good, nodes: [['x'.repeat(121), '']] },
    { ...good, nodes: Array(41).fill(['A', '']) },
    { ...good, edges: [[0, 0]] },
    { ...good, edges: [[0, 40, '']] },
    { ...good, edges: [[0.5, 0, '']] },
    { ...good, edges: [[0, 0, 'x'.repeat(61)]] },
    { ...good, edges: Array(81).fill([0, 0, '']) },
    { ...good, layout: 'grid' },
    { ...good, directed: true },
    { ...good, marked: [] },
    { ...good, marked: [-1] },
    { ...good, marked: ['A'] },
    { ...good, press: false },
    { ...good, extra: 1 },
  ];
  expect(whole.safeParse(good).success).toBe(true);
  for (const p of bad) expect(whole.safeParse(p).success, JSON.stringify(p).slice(0, 80)).toBe(false);
});

test('a graph whose parts do not fit together is refused in words', () => {
  const nodes: GraphItem['nodes'] = [['A', ''], ['B', '']];
  expect(checkGraph({ nodes, edges: [[0, 1, '']], layout: 'flow', marked: [1] })).toBeUndefined();
  expect(checkGraph({ edges: [], layout: 'flow' })).toBe('graph nodes: expected 1 to 40 nodes');
  expect(checkGraph({ nodes: [], edges: [], layout: 'flow' })).toBe('graph nodes: expected 1 to 40 nodes');
  expect(checkGraph({ nodes, layout: 'flow' })).toBe('graph edges: expected a list');
  expect(checkGraph({ nodes, edges: [] })).toBe('graph layout: expected tree, flow, ring, line or stack');
  expect(checkGraph({ nodes, edges: [[0, 1, ''], [1, 2, '']], layout: 'flow' })).toBe('graph edges[1]: there are 2 nodes, so the last position is 1');
  expect(checkGraph({ nodes, edges: [[2, 0, '']], layout: 'flow' })).toBe('graph edges[0]: there are 2 nodes, so the last position is 1');
  expect(checkGraph({ nodes, edges: [], layout: 'flow', marked: [0, 2] })).toBe('graph mark: there are 2 nodes, so the last position is 1');
});

test('the guest is one function expression that a 2020 engine reads', () => {
  expect(graphGuest.startsWith('(rest,children,handlers)=>{')).toBe(true);
  // Nothing newer than the engine: no ?. chains on calls it lacks, no class fields, no top-level await.
  expect(graphGuest).not.toMatch(/\?\?=|\|\|=|&&=|\.at\(|\.replaceAll\(|structuredClone|#\w+\s*[=(;]/);
  expect(graphGuest).not.toMatch(/\b(document|window|globalThis|eval|Function|import)\b/);
});
