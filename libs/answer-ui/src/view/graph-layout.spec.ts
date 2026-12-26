import { expect, test } from 'vitest';
import type { GraphItem } from './graph.js';
import { edgeText, layoutGraph, least, nodeText, wrap, type Picture } from './graph-layout.js';

type Layout = GraphItem['layout'];
const layouts: Layout[] = ['tree', 'flow', 'ring', 'line', 'stack'];
const graph = (
  nodes: readonly string[],
  edges: readonly (readonly [number, number, string?])[] = [],
  layout: Layout = 'flow',
  more: Partial<GraphItem> = {}
): GraphItem => ({
  nodes: nodes.map((text) => [text, '']),
  edges: edges.map(([from, to, text = '']) => [from, to, text]),
  layout,
  ...more,
});
/** Boxes that touch or lie over each other. */
const overlaps = ({ nodes }: Picture) =>
  nodes.flatMap((a, i) =>
    nodes.flatMap((b, j) =>
      j > i && Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 ? [[i, j]] : []
    )
  );
/** Every number in the picture is a real one, and every box is inside it. */
function sound(picture: Picture) {
  expect(Number.isFinite(picture.width) && Number.isFinite(picture.height)).toBe(true);
  for (const { x, y, w, h } of picture.nodes) {
    expect([x, y, w, h].every(Number.isFinite)).toBe(true);
    expect(x - w / 2).toBeGreaterThanOrEqual(0);
    expect(y - h / 2).toBeGreaterThanOrEqual(0);
    expect(x + w / 2).toBeLessThanOrEqual(picture.width);
    expect(y + h / 2).toBeLessThanOrEqual(picture.height);
  }
  for (const { d, head, label } of picture.wires) {
    expect(d).toMatch(/^M[-\d. ]+[LCQ]/);
    expect(d).not.toMatch(/NaN|Infinity|undefined/);
    if (head) expect(head).toMatch(/^[-\d. ]+$/);
    if (label) expect([label.x, label.y, label.w].every(Number.isFinite)).toBe(true);
  }
}
// The same numbers on every run.
function dice(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}

const fib = graph(
  ['fib(5)', 'fib(4)', 'fib(3)', 'fib(3)', 'fib(2)', 'fib(2)', 'fib(1)', 'fib(2)', 'fib(1)', 'fib(1)', 'fib(0)', 'fib(1)', 'fib(0)', 'fib(1)', 'fib(0)'],
  [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6], [3, 7], [3, 8], [4, 9], [4, 10], [5, 11], [5, 12], [7, 13], [7, 14]],
  'tree'
);
const packages = graph(
  ['app', 'cli', 'ui', 'router', 'state', 'http', 'auth', 'cache', 'logger', 'config', 'utils', 'types'],
  [[0, 2], [0, 3], [0, 4], [1, 5], [1, 9], [2, 4], [2, 10], [3, 4], [4, 5], [4, 7], [5, 6], [5, 8], [6, 10], [7, 10], [8, 9], [9, 11], [10, 11]]
);

test('wraps the words of a node to three short lines', () => {
  expect(wrap('fib(5)')).toEqual({ lines: ['fib(5)'], cut: false });
  expect(wrap('Load the configuration file')).toEqual({ lines: ['Load the', 'configuration', 'file'], cut: false });
  const long = wrap('Load the configuration file from disk and check every field');
  expect(long.cut).toBe(true);
  expect(long.lines).toHaveLength(3);
  expect(long.lines[2].endsWith('…')).toBe(true);
  expect(long.lines.every((line) => Array.from(line).length <= 16)).toBe(true);
  expect(wrap('   ')).toEqual({ lines: [], cut: false });
});

test('breaks a long name after a slash or a dot, and keeps a shorter one whole', () => {
  expect(wrap('parseConfig(path)').lines).toEqual(['parseConfig(path)']);
  const { lines } = wrap('libs/answer-ui/src/view/graph.ts');
  expect(lines.length).toBeGreaterThan(1);
  expect(lines[0]).toMatch(/[/.\-_:]$/);
  expect(lines.join('')).toBe('libs/answer-ui/src/view/graph.ts');
  // Letters outside the first plane are one letter each.
  expect(wrap('𝒳'.repeat(30)).lines.every((line) => Array.from(line).length <= 16)).toBe(true);
});

test('never draws text smaller than 11 px', () => {
  expect(Math.min(nodeText, edgeText) * least).toBeGreaterThanOrEqual(11 - 1e-9);
});

test.each(layouts)('places every node and line of a %s without a box on another', (layout) => {
  for (const p of [fib, packages])
    for (const space of [440, 320]) {
      const picture = layoutGraph({ ...p, layout }, space);
      expect(picture.nodes).toHaveLength(p.nodes.length);
      expect(picture.wires).toHaveLength(p.edges.length);
      expect(overlaps(picture)).toEqual([]);
      sound(picture);
    }
});

test('a tree hangs down, with children below their parent and in order', () => {
  const { nodes } = layoutGraph(graph(['50', '30', '70', '20', '40'], [[0, 1], [0, 2], [1, 3], [1, 4]], 'tree'), 440);
  expect(nodes[1].y).toBeGreaterThan(nodes[0].y);
  expect(nodes[1].y).toBe(nodes[2].y);
  expect(nodes[3].y).toBeGreaterThan(nodes[1].y);
  expect(nodes[1].x).toBeLessThan(nodes[2].x);
  expect(nodes[3].x).toBeLessThan(nodes[4].x);
  // A parent stands over the middle of its children.
  expect(nodes[1].x).toBeCloseTo((nodes[3].x + nodes[4].x) / 2, 5);
});

test('a tree too wide for the column turns on its side', () => {
  const wide = layoutGraph(fib, 440);
  expect(wide.nodes[1].y).toBeGreaterThan(wide.nodes[0].y);
  expect(wide.width).toBeLessThanOrEqual(440 / least);
  const narrow = layoutGraph(fib, 320);
  expect(narrow.nodes[1].x).toBeGreaterThan(narrow.nodes[0].x);
  expect(narrow.width).toBeLessThanOrEqual(320 / least);
});

test('a flow runs across in layers and goes down where the column is narrow', () => {
  const chain = graph(['Request', 'Send', 'Wait'], [[0, 1], [1, 2]]);
  const across = layoutGraph(chain, 440);
  expect(across.nodes[0].x).toBeLessThan(across.nodes[1].x);
  expect(across.nodes[1].x).toBeLessThan(across.nodes[2].x);
  expect(new Set(across.nodes.map((node) => node.y)).size).toBe(1);
  const wide = layoutGraph(packages, 440);
  const narrow = layoutGraph(packages, 320);
  expect(wide.width).toBeLessThanOrEqual(440 / least);
  expect(narrow.width).toBeLessThanOrEqual(320 / least);
  // Down the page: what depends on nothing is at the bottom.
  expect(narrow.nodes[11].y).toBe(Math.max(...narrow.nodes.map((node) => node.y)));
  expect(narrow.nodes[0].y).toBe(Math.min(...narrow.nodes.map((node) => node.y)));
});

test('a flow puts each node after everything that leads to it', () => {
  const { nodes } = layoutGraph(packages, 320);
  for (const [from, to] of packages.edges) expect(nodes[to].y).toBeGreaterThan(nodes[from].y);
});

test('a cycle is drawn, with one line going back', () => {
  const loop = graph(['Request', 'Send', 'Wait', 'Timed out?'], [[0, 1], [1, 2], [2, 3], [3, 1, 'retry']]);
  const picture = layoutGraph(loop, 320);
  sound(picture);
  expect(overlaps(picture)).toEqual([]);
  const { nodes, wires } = picture;
  expect(nodes[3].y).toBeGreaterThan(nodes[2].y);
  expect(nodes[2].y).toBeGreaterThan(nodes[1].y);
  expect(wires[3].label?.text).toBe('retry');
  expect(wires.every((wire) => wire.head)).toBe(true);
});

test('lines have arrowheads unless the graph is not directed', () => {
  const directed = layoutGraph(graph(['A', 'B', 'C'], [[0, 1], [1, 2]]), 440);
  expect(directed.wires.every((wire) => wire.head)).toBe(true);
  for (const layout of layouts) {
    const plain = layoutGraph(graph(['A', 'B', 'C'], [[0, 1], [1, 2], [2, 2]], layout, { directed: false }), 440);
    expect(plain.wires.some((wire) => wire.head)).toBe(false);
  }
});

test('a line ends at the border of a box and not inside it', () => {
  const { nodes, wires } = layoutGraph(graph(['A', 'B'], [[0, 1]], 'line'), 440);
  const [, x1, y1] = /^M([-\d.]+) ([-\d.]+)/.exec(wires[0].d) ?? [];
  expect(Number(x1)).toBeGreaterThanOrEqual(nodes[0].x + nodes[0].w / 2 - 0.5);
  expect(Number(y1)).toBeCloseTo(nodes[0].y, 0);
  const tip = (wires[0].head ?? '').split(' ').map(Number);
  expect(tip[0]).toBeLessThanOrEqual(nodes[1].x - nodes[1].w / 2 + 0.5);
});

test('what a line says sits on it, and long words are cut', () => {
  const { wires } = layoutGraph(graph(['A', 'B'], [[0, 1, 'a very long line of words on an edge that is cut']]), 440);
  expect(wires[0].label?.text.endsWith('…')).toBe(true);
  expect(Array.from(wires[0].label?.text ?? '').length).toBeLessThanOrEqual(24);
  expect(layoutGraph(graph(['A', 'B'], [[0, 1]]), 440).wires[0].label).toBeUndefined();
});

test('a line wraps into rows that fit the column, and a stack is one column', () => {
  const list = graph(['head · 12', '99', '37', '5', 'tail · 18', '64', '8'], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]], 'line');
  const one = layoutGraph(list, 800);
  expect(new Set(one.nodes.map((node) => node.y)).size).toBe(1);
  const wrapped = layoutGraph(list, 320);
  expect(new Set(wrapped.nodes.map((node) => node.y)).size).toBeGreaterThan(1);
  expect(wrapped.width).toBeLessThanOrEqual(320);
  const stack = layoutGraph({ ...list, layout: 'stack' }, 320);
  expect(new Set(stack.nodes.map((node) => node.x)).size).toBe(1);
  expect(new Set(stack.nodes.map((node) => node.w)).size).toBe(1);
  stack.nodes.reduce((above, node) => {
    expect(node.y).toBeGreaterThan(above.y);
    return node;
  });
});

test('a ring puts the first node at the top and goes round like a clock', () => {
  const states = graph(['CLOSED', 'LISTEN', 'SYN_SENT', 'SYN_RCVD', 'ESTABLISHED', 'FIN_WAIT'], [[0, 1, 'listen'], [1, 3, 'SYN'], [4, 4, 'data']], 'ring');
  for (const space of [440, 320]) {
    const picture = layoutGraph(states, space);
    const { nodes } = picture;
    expect(nodes[0].y).toBe(Math.min(...nodes.map((node) => node.y)));
    expect(nodes[1].x).toBeGreaterThan(nodes[0].x);
    expect(nodes[5].x).toBeLessThan(nodes[0].x);
    expect(picture.width).toBeLessThanOrEqual(space / least);
    expect(overlaps(picture)).toEqual([]);
    sound(picture);
  }
});

test('forty nodes and eighty lines are placed in every layout', () => {
  const names = Array.from({ length: 40 }, (_, i) => 't' + (i + 1));
  const heap = graph(names, names.slice(1).map((_, i) => [Math.floor(i / 2), i + 1] as const), 'tree');
  const roll = dice(7);
  const busy = graph(names, Array.from({ length: 80 }, () => [Math.floor(roll() * 40), Math.floor(roll() * 40)] as const));
  for (const layout of layouts)
    for (const p of [heap, busy])
      for (const space of [440, 320]) {
        const picture = layoutGraph({ ...p, layout }, space);
        expect(picture.nodes).toHaveLength(40);
        expect(picture.wires).toHaveLength(p.edges.length);
        expect(overlaps(picture)).toEqual([]);
        sound(picture);
      }
  // A heap fits the narrow column in one of its two directions.
  expect(layoutGraph(heap, 320).width).toBeLessThanOrEqual(320 / least);
});

test('odd graphs are drawn too: one node, no lines, loops, twins, islands, empty words', () => {
  const odd: GraphItem[] = [
    graph(['A']),
    graph(['A'], [[0, 0, 'again']]),
    graph(['A', 'B'], [[0, 1], [0, 1], [1, 0, 'back']]),
    graph(['A', 'B', 'C', 'D']),
    graph(['A', 'B', 'C', 'D'], [[0, 1], [2, 3]]),
    graph(['', '', ''], [[0, 1], [1, 2], [2, 0]]),
    graph(['Load the configuration file from disk and check every field', 'x'], [[0, 1], [1, 1], [0, 0]]),
    graph(['A', 'B', 'C'], [[0, 1], [1, 2], [2, 0], [0, 2]], 'tree'),
  ];
  for (const p of odd)
    for (const layout of layouts)
      for (const space of [440, 320, 120, 0]) {
        const picture = layoutGraph({ ...p, layout }, space);
        expect(picture.nodes).toHaveLength(p.nodes.length);
        expect(picture.wires).toHaveLength(p.edges.length);
        expect(overlaps(picture)).toEqual([]);
        sound(picture);
      }
});

test('any graph a model can write is placed, without a box on another', () => {
  const roll = dice(42);
  const words = ['A', 'node', 'parseConfig(path)', 'Timed out?', '', 'a much longer name for one node', '12', 'ESTABLISHED'];
  for (let turn = 0; turn < 150; turn++) {
    const count = 1 + Math.floor(roll() * 14);
    const nodes = Array.from({ length: count }, () => words[Math.floor(roll() * words.length)]);
    const edges = Array.from({ length: Math.floor(roll() * count * 2) }, () =>
      [Math.floor(roll() * count), Math.floor(roll() * count), roll() < 0.3 ? 'label' : ''] as const
    );
    const p = graph(nodes, edges, layouts[turn % layouts.length], roll() < 0.3 ? { directed: false } : {});
    const picture = layoutGraph(p, roll() < 0.5 ? 320 : 440);
    expect(picture.nodes).toHaveLength(count);
    expect(picture.wires).toHaveLength(edges.length);
    expect(overlaps(picture), JSON.stringify(p)).toEqual([]);
    sound(picture);
  }
});

test('the same graph is placed the same way every time', () => {
  expect(layoutGraph(packages, 320)).toEqual(layoutGraph(packages, 320));
  expect(layoutGraph(fib, 440)).toEqual(layoutGraph(fib, 440));
});
