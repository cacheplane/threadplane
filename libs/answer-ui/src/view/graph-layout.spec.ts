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

test('what a line says sits on it, on more lines where it is long, and is cut only at the end', () => {
  const { wires } = layoutGraph(graph(['A', 'B'], [[0, 1, 'a line of words on an edge that is too long for one row']]), 440);
  expect(wires[0].label?.lines.length).toBeGreaterThan(1);
  expect(wires[0].label?.lines.join(' ')).toBe('a line of words on an edge that is too long for one row');
  expect(wires[0].label?.lines.every((line) => Array.from(line).length <= 24)).toBe(true);
  // Lines of about one length: no single word is left over on the last.
  expect(layoutGraph(graph(['A', 'B'], [[0, 1, 'seven small words stand here in balance']], 'stack'), 440).wires[0].label?.lines).toEqual([
    'seven small words',
    'stand here in balance',
  ]);
  const cut = layoutGraph(graph(['A', 'B'], [[0, 1, 'many words '.repeat(20).trim()]]), 440).wires[0].label?.lines ?? [];
  expect(cut).toHaveLength(4);
  expect(cut[3].endsWith('…')).toBe(true);
  expect(layoutGraph(graph(['A', 'B'], [[0, 1]]), 440).wires[0].label).toBeUndefined();
});

/** What lines say that lies over a box or over what another line says. */
const covered = ({ nodes, wires }: Picture) => {
  const words = wires.flatMap(({ label }) => (label ? [label] : []));
  type Block = { x: number; y: number; w: number; h: number };
  const over = (a: Block, b: Block) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
  return words.flatMap((word, i) => [...nodes, ...words.slice(i + 1)].filter((other) => over(word, other)).map(() => word.text));
};

test('what the lines of one node say does not lie on each other, on a box or on another line', () => {
  const cases: GraphItem[] = [
    graph(['Till', 'Bag', 'Shelf'], [[0, 1, 'packs it with care'], [0, 2, 'puts it back in its place']]),
    graph(['Till', 'Bag', 'Shelf', 'Bin'], [[0, 1, 'packs it with care'], [0, 2, 'puts it back in place'], [0, 3, 'throws it away'], [1, 3, 'worn out']]),
    graph(['Till', 'Bag', 'Shelf', 'Bin'], [[0, 3, 'sends along'], [1, 3, 'sends along too'], [2, 3, 'also sends along']]),
    graph(['Till', 'Bag'], [[0, 1, 'hands it over'], [1, 0, 'hands it back again']]),
  ];
  for (const p of cases)
    for (const layout of ['flow', 'tree', 'ring'] as const)
      for (const space of [408, 320]) {
        const picture = layoutGraph({ ...p, layout }, space);
        const name = `${layout} ${space} ${JSON.stringify(p.edges)}`;
        expect(covered(picture), name).toEqual([]);
        expect(picture.width, name).toBeLessThanOrEqual(space / least);
        expect(picture.crowded, name).toBe(0);
        for (const { label } of picture.wires) expect(label?.lines.join(' '), name).toBe(label?.text);
        sound(picture);
      }
});

test('the words of a line are inside the picture, also beside it', () => {
  const picture = layoutGraph(graph(['A', 'B', 'C'], [[0, 1, 'a long way to the left'], [0, 2, 'a long way to the right']], 'tree'), 408);
  for (const { label } of picture.wires) {
    if (!label) throw Error('expected words');
    expect(label.x - label.w / 2).toBeGreaterThanOrEqual(0);
    expect(label.x + label.w / 2).toBeLessThanOrEqual(picture.width);
  }
});

const names = ({ wires }: Picture) => wires.map(({ label }) => label?.text);

test('a child whose line is named left or right goes on that side of its parent', () => {
  const lone = (side: string) => layoutGraph(graph(['12', '34'], [[0, 1, side]], 'tree'), 408);
  for (const side of ['L', 'l', 'left', 'LEFT', ' Left ']) {
    const { nodes } = lone(side);
    expect(nodes[1].x, side).toBeLessThan(nodes[0].x - 10);
    expect(nodes[1].y).toBeGreaterThan(nodes[0].y);
    // Where the child is says it, so the name is not drawn.
    expect(names(lone(side))).toEqual([undefined]);
  }
  for (const side of ['R', 'r', 'right', 'Right']) expect(lone(side).nodes[1].x, side).toBeGreaterThan(lone(side).nodes[0].x + 10);
  // Both, in whatever order they were written, with the parent over the middle.
  for (const [first, second] of [['L', 'R'], ['R', 'L']]) {
    const { nodes } = layoutGraph(graph(['5', '6', '7'], [[0, 1, first], [0, 2, second]], 'tree'), 408);
    expect(nodes[1].x < nodes[2].x).toBe(first === 'L');
    expect(nodes[0].x).toBeCloseTo((nodes[1].x + nodes[2].x) / 2, 0);
  }
  // One that is not named takes the side that is left.
  const mixed = layoutGraph(graph(['5', '6', '7'], [[0, 1], [0, 2, 'L']], 'tree'), 408).nodes;
  expect(mixed[2].x).toBeLessThan(mixed[1].x);
});

test('an unbalanced tree keeps the places of the children that are missing', () => {
  const sides = [[0, 1, 'L'], [0, 2, 'R'], [1, 3, 'R'], [3, 4, 'L'], [2, 5, 'R'], [5, 6, 'R'], [6, 7, 'L']] as const;
  for (const space of [408, 320])
    for (const directed of [undefined, false] as const) {
      const picture = layoutGraph(graph(['8', '4', '12', '6', '5', '14', '16', '15'], sides, 'tree', { directed }), space);
      const { nodes } = picture;
      for (const [parent, child, side] of sides) {
        expect(Math.sign(nodes[child].x - nodes[parent].x), `${parent} to ${child}`).toBe(side === 'L' ? -1 : 1);
        expect(nodes[child].y).toBeGreaterThan(nodes[parent].y);
      }
      expect(overlaps(picture)).toEqual([]);
      expect(names(picture).filter(Boolean)).toEqual([]);
      expect(picture.width).toBeLessThanOrEqual(space / least);
    }
  // It never turns on its side, where left and right would be up and down: too wide, it scrolls.
  const full = Array.from({ length: 31 }, (_, i) => 'node ' + i);
  const wide = layoutGraph(graph(full, full.slice(1).map((_, i) => [Math.floor(i / 2), i + 1, i % 2 ? 'right' : 'left'] as const), 'tree'), 320);
  expect(wide.nodes[1].y).toBeGreaterThan(wide.nodes[0].y);
  expect(wide.nodes[1].x).toBeLessThan(wide.nodes[2].x);
});

test('a full binary tree of fifteen fits a narrow column', () => {
  const full = Array.from({ length: 15 }, (_, i) => String(10 + i * 5));
  const picture = layoutGraph(graph(full, full.slice(1).map((_, i) => [Math.floor(i / 2), i + 1, i % 2 ? 'R' : 'L'] as const), 'tree'), 320);
  expect(picture.width).toBeLessThanOrEqual(320 / least);
  expect(new Set(picture.nodes.map(({ y }) => y)).size).toBe(4);
  expect(overlaps(picture)).toEqual([]);
});

test('other words on the lines of a tree are drawn, and a tree without sides is laid out as it was', () => {
  const some = layoutGraph(graph(['5', '6', '7'], [[0, 1, 'left over'], [0, 2, 'R']], 'tree'), 408);
  expect(names(some)).toEqual(['left over', undefined]);
  // A lone child of no side is straight below its parent.
  const chain = layoutGraph(graph(['5', '6', '7'], [[0, 1], [1, 2, 'next']], 'tree'), 408);
  expect(new Set(chain.nodes.map(({ x }) => x)).size).toBe(1);
  expect(names(chain)).toEqual([undefined, 'next']);
  // Elsewhere the letters are words like any other.
  for (const layout of ['flow', 'ring', 'line', 'stack'] as const)
    expect(names(layoutGraph(graph(['5', '6'], [[0, 1, 'L']], layout), 408)), layout).toEqual(['L']);
  // So they are on a line that is no branch of the tree.
  expect(names(layoutGraph(graph(['5', '6', '7'], [[0, 1, 'L'], [0, 2, 'R'], [1, 2, 'R']], 'tree'), 408))).toEqual([undefined, undefined, 'R']);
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

test('a line whose words are only spaces is a line without words', () => {
  for (const layout of layouts) {
    const lines = (text: string) => graph(['A', ' ', 'C'], [[0, 1, text], [1, 0, text], [1, 2, text], [2, 2, text], [0, 2, 'x']], layout);
    expect(layoutGraph(lines(' '), 320)).toEqual(layoutGraph(lines(''), 320));
    sound(layoutGraph(lines('\u00a0'), 320));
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

// Forty nodes, eighty lines, and as many of them with words as are looked after one by one.
const largest = (layout: Layout) =>
  graph(
    Array.from({ length: 40 }, (_, i) => 'n' + i),
    Array.from({ length: 80 }, (_, i) => [(i * 7) % 40, (i * 13 + 5) % 40, i < 24 ? 'some words that are long ' + i : ''] as const),
    layout
  );
test.each(['flow', 'tree', 'ring'] as const)('the largest graph takes a small share of a second to place: %s', (layout) => {
  // Not the time, which depends on what else the machine does, but how many
  // distances are looked at. Every line for every place was 200 million.
  const { abs } = Math;
  let looks = 0;
  // By hand: a spy would keep every call.
  Math.abs = (n) => {
    if (++looks > 1e7) throw new Error('This graph takes too long to place.');
    return abs(n);
  };
  try {
    layoutGraph(largest(layout), 408);
  } finally {
    Math.abs = abs;
  }
  expect(looks).toBeGreaterThan(1e4);
});
test('the words of a crowded graph go to the places that are best among all of them', () => {
  // What a look at every line, for every place and in every picture, finds.
  const [flow, tree, ring] = (['flow', 'tree', 'ring'] as const).map((layout) => {
    const { width, height, crowded, wires } = layoutGraph(largest(layout), 408);
    return [width, height, crowded, ...wires.slice(0, 3).map(({ label }) => [label?.x, label?.y, label?.lines.length])];
  });
  expect(flow).toEqual([679, 712, 22, [128.4, 18, 2], [147.9, 308.1, 2], [339.2, 574.2, 2]]);
  expect(tree).toEqual([660, 307, 254, [70.4, 63.5, 2], [307.9, 70.7, 1], [545.4, 153.5, 2]]);
  expect(ring).toEqual([764, 1436, 56, [642.3, 292.7, 2], [522.5, 1141.1, 4], [399.3, 858.9, 3]]);
});
