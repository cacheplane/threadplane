// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { describeGraph, drawGraph, type GraphItem } from './graph.js';
import { layoutGraph } from './graph-layout.js';
import { graphStyles } from './graph-styles.js';
import { drawTogether } from './label-room.js';

vi.mock('./graph-layout.js', async (original) => {
  const real = await original<typeof import('./graph-layout.js')>();
  return { ...real, layoutGraph: vi.fn(real.layoutGraph) };
});

let el: HTMLElement;
beforeEach(() => {
  el = document.body.appendChild(document.createElement('div'));
});
afterEach(() => el.remove());

const tree: GraphItem = {
  label: 'Searching for 45',
  nodes: [['50', ''], ['30', ''], ['70', 'good'], ['20', ''], ['40', '#7a3fc4']],
  edges: [[0, 1, ''], [0, 2, 'larger'], [1, 3, ''], [1, 4, '']],
  layout: 'tree',
  marked: [0, 1, 4],
};
const nodes = () => Array.from(el.querySelectorAll<SVGGElement>('g.node'));
const edges = () => Array.from(el.querySelectorAll<SVGGElement>('g.edge'));
const saids = () => Array.from(el.querySelectorAll<SVGGElement>('g.said'));
const svg = () => el.querySelector('svg') as SVGSVGElement;
const press = (target: Element, key: string) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};

test('draws a named picture with a node for every text and a line for every edge', () => {
  drawGraph(el, tree);
  expect(el.classList.contains('graph')).toBe(true);
  expect(el.querySelector('.graph-name')?.textContent).toBe('Searching for 45');
  expect(svg().getAttribute('role')).toBe('img');
  expect(svg().getAttribute('aria-label')).toBe('Searching for 45');
  expect(svg().getAttribute('viewBox')).toMatch(/^0 0 \d+ \d+$/);
  expect(nodes().map((g) => g.querySelector('text')?.textContent)).toEqual(['50', '30', '70', '20', '40']);
  expect(edges()).toHaveLength(4);
  expect(edges().every((g) => g.querySelector('path')?.getAttribute('d')?.startsWith('M'))).toBe(true);
  // A directed graph has an arrowhead on every line.
  expect(edges().every((g) => g.querySelector('polygon'))).toBe(true);
  expect(saids().map((g) => (g.getAttribute('display') === 'none' ? null : g.querySelector('text')?.textContent))).toEqual([null, 'larger', null, null]);
});

test('a graph without a label is still named, and shows no empty heading', () => {
  drawGraph(el, { nodes: [['A', '']], edges: [], layout: 'flow' });
  expect(svg().getAttribute('aria-label')).toBe('Graph');
  expect((el.querySelector('.graph-name') as HTMLElement).hidden).toBe(true);
});

test('lines without direction have no arrowheads', () => {
  drawGraph(el, { ...tree, directed: false });
  expect(el.querySelector('polygon')).toBeNull();
  // The arrowheads come back in the same lines.
  const before = edges();
  drawGraph(el, tree);
  expect(edges()).toEqual(before);
  expect(edges().every((g) => g.querySelector('polygon'))).toBe(true);
});

test('words are text and never markup', () => {
  drawGraph(el, {
    label: '<img src=x onerror=alert(1)>',
    nodes: [['<b>bold</b>', ''], ['<script>x</script>', '']],
    edges: [[0, 1, '<i>to</i>']],
    layout: 'line',
  });
  expect(el.querySelector('b, i, img, script')).toBeNull();
  expect(nodes()[0].querySelector('text')?.textContent).toBe('<b>bold</b>');
  expect(saids()[0].querySelector('text')?.textContent).toBe('<i>to</i>');
  expect(el.querySelector('.graph-name')?.textContent).toBe('<img src=x onerror=alert(1)>');
});

test('long words wrap to three lines, and the node keeps all of them for a pointer', () => {
  const long = 'Load the configuration file from disk and check every field';
  drawGraph(el, { nodes: [[long, ''], ['Done', '']], edges: [[0, 1, '']], layout: 'flow' });
  const [first, second] = nodes();
  const lines = Array.from(first.querySelectorAll('tspan'));
  expect(lines).toHaveLength(3);
  expect(lines[2].textContent?.endsWith('…')).toBe(true);
  expect(first.querySelector('title')?.textContent).toBe(long);
  expect(second.querySelector('title')).toBeNull();
  // Shorter words next time: the note goes.
  drawGraph(el, { nodes: [['Load', ''], ['Done', '']], edges: [[0, 1, '']], layout: 'flow' });
  expect(nodes()[0]).toBe(first);
  expect(first.querySelector('title')).toBeNull();
  expect(first.querySelectorAll('tspan')).toHaveLength(1);
});

test('a node carries its color by name, and a color of its own as a property', () => {
  drawGraph(el, tree);
  const [plain, , good, , own] = nodes();
  expect(plain.hasAttribute('data-paint')).toBe(false);
  expect(good.getAttribute('data-paint')).toBe('good');
  expect(good.querySelector('rect')?.getAttribute('fill')).toBe('#15803d');
  // A marked node is drawn in the signal color, whatever its own is.
  expect(own.getAttribute('data-paint')).toBe('own');
  expect(own.style.getPropertyValue('--paint')).toBe('#7a3fc4');
  expect(own.querySelector('rect')?.getAttribute('fill')).toBe('#cb7800');
  drawGraph(el, { ...tree, marked: undefined });
  expect(own.querySelector('rect')?.getAttribute('fill')).toBe('#7a3fc4');
  drawGraph(el, { ...tree, nodes: tree.nodes.map(([text]) => [text, '']) });
  expect(own.hasAttribute('data-paint')).toBe(false);
  expect(own.style.getPropertyValue('--paint')).toBe('');
});

test('a color the page does not know never reaches the element', () => {
  const odd = { ...tree, nodes: [['A', 'red;background:url(x)'], ['B', '#12']] } as unknown as GraphItem;
  drawGraph(el, { ...odd, edges: [], marked: undefined });
  for (const g of nodes()) {
    expect(g.hasAttribute('data-paint')).toBe(false);
    expect(g.getAttribute('style') ?? '').toBe('');
  }
});

test('marks the nodes of a path and the lines between one and the next', () => {
  drawGraph(el, tree);
  expect(nodes().map((g) => g.hasAttribute('data-mark'))).toEqual([true, true, false, false, true]);
  expect(edges().map((g) => g.hasAttribute('data-mark'))).toEqual([true, false, false, true]);
  expect(saids().map((g) => g.hasAttribute('data-mark'))).toEqual([true, false, false, true]);
  // Marked nodes that no line joins are only nodes.
  drawGraph(el, { ...tree, marked: [3, 2] });
  expect(nodes().map((g) => g.hasAttribute('data-mark'))).toEqual([false, false, true, true, false]);
  expect(edges().some((g) => g.hasAttribute('data-mark'))).toBe(false);
});

test('a path against the arrows is marked where no line goes its way', () => {
  const p: GraphItem = { nodes: [['A', ''], ['B', '']], edges: [[0, 1, ''], [1, 0, '']], layout: 'flow', marked: [1, 0] };
  drawGraph(el, p);
  expect(edges().map((g) => g.hasAttribute('data-mark'))).toEqual([false, true]);
  drawGraph(el, { ...p, edges: [[0, 1, '']] });
  expect(edges().map((g) => g.hasAttribute('data-mark'))).toEqual([true]);
  drawGraph(el, { ...p, directed: false });
  expect(edges().map((g) => g.hasAttribute('data-mark'))).toEqual([true, true]);
});

test('with a press handler every node is a button with its words as the name', () => {
  const pressed = vi.fn();
  drawGraph(el, { ...tree, press: true }, { press: pressed });
  expect(svg().getAttribute('role')).toBe('group');
  for (const [i, g] of nodes().entries()) {
    expect(g.getAttribute('role')).toBe('button');
    expect(g.getAttribute('tabindex')).toBe('0');
    expect(g.getAttribute('aria-label')).toBe(tree.nodes[i][0]);
  }
  expect(nodes().map((g) => g.getAttribute('aria-current'))).toEqual(['true', 'true', null, null, 'true']);
  nodes()[3].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(pressed).toHaveBeenLastCalledWith(3);
  expect(press(nodes()[1], 'Enter').defaultPrevented).toBe(true);
  expect(pressed).toHaveBeenLastCalledWith(1);
  expect(press(nodes()[4], ' ').defaultPrevented).toBe(true);
  expect(pressed).toHaveBeenLastCalledWith(4);
  expect(pressed).toHaveBeenCalledTimes(3);
  // Another key is left to the page.
  expect(press(nodes()[4], 'a').defaultPrevented).toBe(false);
  expect(pressed).toHaveBeenCalledTimes(3);
});

test('arrow keys move the focus from node to node', () => {
  drawGraph(el, { ...tree, press: true }, { press: () => undefined });
  const all = nodes();
  all[0].focus();
  press(all[0], 'ArrowRight');
  expect(document.activeElement).toBe(all[1]);
  press(all[1], 'ArrowDown');
  expect(document.activeElement).toBe(all[2]);
  press(all[2], 'ArrowLeft');
  press(all[1], 'ArrowUp');
  expect(document.activeElement).toBe(all[0]);
  // The first one is the end.
  expect(press(all[0], 'ArrowLeft').defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(all[0]);
});

test('without a handler, or without press, nodes are not buttons', () => {
  drawGraph(el, { ...tree, press: true });
  expect(nodes().some((g) => g.hasAttribute('role') || g.hasAttribute('tabindex'))).toBe(false);
  const pressed = vi.fn();
  drawGraph(el, tree, { press: pressed });
  expect(nodes().some((g) => g.hasAttribute('role') || g.hasAttribute('tabindex'))).toBe(false);
  nodes()[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  press(nodes()[0], 'Enter');
  expect(pressed).not.toHaveBeenCalled();
  expect(svg().getAttribute('role')).toBe('img');
});

test('a disabled graph says so and does nothing', () => {
  const pressed = vi.fn();
  drawGraph(el, { ...tree, press: true }, { press: pressed }, { disabled: true });
  for (const g of nodes()) {
    expect(g.getAttribute('role')).toBe('button');
    expect(g.getAttribute('aria-disabled')).toBe('true');
    expect(g.hasAttribute('tabindex')).toBe(false);
    g.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    press(g, 'Enter');
  }
  expect(pressed).not.toHaveBeenCalled();
  drawGraph(el, { ...tree, press: true }, { press: pressed });
  expect(nodes().some((g) => g.hasAttribute('aria-disabled'))).toBe(false);
  nodes()[2].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(pressed).toHaveBeenCalledWith(2);
});

test('keeps its elements from frame to frame, and the focus with them', () => {
  const pressed = vi.fn();
  drawGraph(el, { ...tree, press: true, marked: [0] }, { press: pressed });
  const before = { svg: svg(), nodes: nodes(), edges: edges(), box: el.querySelector('.graph-box') };
  before.nodes[1].focus();
  drawGraph(el, { ...tree, press: true, marked: [0, 1] }, { press: pressed });
  expect(svg()).toBe(before.svg);
  expect(nodes()).toEqual(before.nodes);
  expect(edges()).toEqual(before.edges);
  expect(el.querySelector('.graph-box')).toBe(before.box);
  expect(document.activeElement).toBe(before.nodes[1]);
  expect(before.nodes[1].hasAttribute('data-mark')).toBe(true);
  // The newest handler is the one that is called.
  const next = vi.fn();
  drawGraph(el, { ...tree, press: true }, { press: next });
  before.nodes[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(pressed).not.toHaveBeenCalled();
  expect(next).toHaveBeenCalledWith(1);
});

test('more or fewer nodes and lines change the same picture in place', () => {
  drawGraph(el, tree);
  const [first, second] = nodes();
  const place = first.getAttribute('transform');
  drawGraph(el, {
    ...tree,
    nodes: [...tree.nodes, ['60', ''], ['80', '']],
    edges: [...tree.edges, [2, 5, ''], [2, 6, '']],
  });
  expect(nodes()).toHaveLength(7);
  expect(edges()).toHaveLength(6);
  expect(saids()).toHaveLength(6);
  expect(nodes()[0]).toBe(first);
  expect(first.getAttribute('transform')).not.toBe(place);
  drawGraph(el, { nodes: [['only', ''], ['two', '']], edges: [], layout: 'line' });
  expect(nodes()).toEqual([first, second]);
  expect(edges()).toHaveLength(0);
  expect(first.querySelector('text')?.textContent).toBe('only');
  expect(el.querySelectorAll('svg')).toHaveLength(1);
});

test('a layout change moves the nodes', () => {
  const p: GraphItem = { nodes: [['A', ''], ['B', ''], ['C', '']], edges: [[0, 1, ''], [1, 2, '']], layout: 'line' };
  drawGraph(el, p);
  const row = nodes().map((g) => g.getAttribute('transform'));
  drawGraph(el, { ...p, layout: 'stack' });
  const column = nodes().map((g) => g.getAttribute('transform'));
  expect(column).not.toEqual(row);
  const y = (transform: string | null) => Number(/ ([-\d.]+)\)/.exec(transform ?? '')?.[1]);
  expect(new Set(row.map(y)).size).toBe(1);
  expect(new Set(column.map(y)).size).toBe(3);
});

test('a node without words is a dot that goes by its number', () => {
  const p: GraphItem = { nodes: [['', 'info'], ['B', '']], edges: [[0, 1, '']], layout: 'line', press: true };
  drawGraph(el, p, { press: () => undefined });
  expect(nodes()[0].getAttribute('aria-label')).toBe('node 1');
  expect(nodes()[0].querySelectorAll('tspan')).toHaveLength(0);
  expect(describeGraph(p)).toBe('Nodes: node 1 (info), B\nnode 1 → B');
});

test('says in words what it shows: the nodes, every line and what is marked', () => {
  expect(describeGraph(tree)).toBe(
    ['Searching for 45', 'Nodes: 50, 30, 70 (good), 20, 40 (#7a3fc4)', '50 → 30', '50 → 70: larger', '30 → 20', '30 → 40', 'Marked: 50, 30, 40'].join('\n')
  );
  expect(describeGraph({ nodes: [['A', ''], ['B', '']], edges: [[0, 1, ''], [1, 1, 'again']], layout: 'ring', directed: false })).toBe(
    'Nodes: A, B\nA — B\nB — B: again'
  );
});

test('the same words are in the page for a reader who cannot see the picture', () => {
  drawGraph(el, tree);
  const words = () => Array.from(el.querySelectorAll('.graph-words li'), (li) => li.textContent);
  expect(el.querySelector('.graph-words')?.tagName).toBe('UL');
  expect([tree.label, ...words()].join('\n')).toBe(describeGraph(tree));
  const first = el.querySelector('.graph-words li');
  drawGraph(el, { ...tree, marked: [2] });
  expect(el.querySelector('.graph-words li')).toBe(first);
  expect(words().at(-1)).toBe('Marked: 70');
  drawGraph(el, { ...tree, marked: undefined });
  expect(words().some((line) => line?.startsWith('Marked'))).toBe(false);
});

test('a line to a node that is not there is left out and nothing breaks', () => {
  const broken = { ...tree, edges: [[0, 1, ''], [0, 9, ''], [-1, 2, '']], marked: [0, 7] } as GraphItem;
  expect(() => drawGraph(el, broken)).not.toThrow();
  expect(edges()).toHaveLength(1);
  expect(nodes().map((g) => g.hasAttribute('data-mark'))).toEqual([true, false, false, false, false]);
  expect(() => describeGraph(broken)).not.toThrow();
  expect(() => drawGraph(el, { nodes: [], edges: [], layout: 'flow' })).not.toThrow();
  expect(nodes()).toHaveLength(0);
});

test('forty nodes are all drawn', () => {
  const names = Array.from({ length: 40 }, (_, i) => 't' + (i + 1));
  for (const layout of ['tree', 'flow', 'ring', 'line', 'stack'] as const) {
    drawGraph(el, { nodes: names.map((name) => [name, '']), edges: names.slice(1).map((_, i) => [Math.floor(i / 2), i + 1, '']), layout });
    expect(nodes()).toHaveLength(40);
    expect(edges()).toHaveLength(39);
    expect(svg().outerHTML).not.toMatch(/NaN|undefined|Infinity/);
  }
});

test('only numbers the host worked out, and names it knows, are attributes', () => {
  drawGraph(el, { ...tree, press: true }, { press: () => undefined });
  const allowed = /^(class|viewBox|width|height|role|aria-label|aria-current|tabindex|transform|data-paint|data-mark|style|d|fill|stroke|points|x|y|rx|text-anchor|display)$/;
  for (const node of [svg(), ...Array.from(svg().querySelectorAll('*'))])
    for (const { name } of Array.from(node.attributes)) expect(name).toMatch(allowed);
  expect(svg().querySelector('a, image, use, foreignObject, script, style')).toBeNull();
});

test('the styles use theme colors, and answer forced colors and reduced motion', () => {
  expect(graphStyles).toContain('.tp-answer-ui-view .graph');
  for (const line of graphStyles.split('\n').filter((line) => /^[.#\w[]/.test(line)))
    expect(line.startsWith('.tp-answer-ui-view ')).toBe(true);
  expect(graphStyles).toContain('@media (forced-colors: active)');
  expect(graphStyles).toContain('@media (prefers-reduced-motion: no-preference)');
  for (const [, token] of graphStyles.matchAll(/--tp-answer-ui-([a-z-]+)-used/g))
    expect(['ink', 'paper', 'signal', 'muted', 'tint', 'line', 'good', 'warn', 'bad', 'info', 'mark', 'on-mark', 'sans']).toContain(token);
  // The four tones are not in every theme, so each use has a color to fall back on.
  expect(graphStyles).not.toMatch(/var\(--tp-answer-ui-(good|warn|bad|info)-used\)/);
});

test('is laid out again only for other words, other lines or another width', () => {
  let resized = () => undefined as void;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(told: () => void) {
        resized = told;
      }
      observe = vi.fn();
    }
  );
  let width = 400;
  const wide = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  const laid = vi.mocked(layoutGraph);
  laid.mockClear();
  drawGraph(el, tree);
  resized();
  expect(laid).toHaveBeenCalledTimes(1);
  // Another mark, another color and a handler move nothing.
  const same = structuredClone({ ...tree, marked: [2], press: true as const });
  drawGraph(el, { ...same, nodes: same.nodes.map(([text]) => [text, 'info'] as const) }, { press: vi.fn() });
  expect(laid).toHaveBeenCalledTimes(1);
  expect(nodes().map((g) => g.hasAttribute('data-mark'))).toEqual([false, false, true, false, false]);
  // Closed away and opened again, it is as wide as before.
  width = 0;
  resized();
  drawGraph(el, tree);
  width = 400;
  resized();
  expect(laid).toHaveBeenCalledTimes(1);
  width = 320;
  resized();
  expect(laid).toHaveBeenLastCalledWith(tree, 320);
  drawGraph(el, { ...tree, edges: tree.edges.slice(1) });
  drawGraph(el, { ...tree, directed: false });
  expect(laid).toHaveBeenCalledTimes(4);
  wide.mockRestore();
  vi.unstubAllGlobals();
});

test('its nodes can take the focus before it is laid out with the rest of the answer', () => {
  const press = vi.fn();
  drawTogether(document.body, () => {
    drawGraph(el, { ...tree, press: true as const }, { press });
    expect(nodes()).toHaveLength(tree.nodes.length);
    expect(nodes()[1].hasAttribute('transform')).toBe(false);
    (nodes()[1] as SVGGElement).focus();
  });
  expect(document.activeElement).toBe(nodes()[1]);
  expect(nodes()[1].getAttribute('transform')).toMatch(/^translate/);
  nodes()[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(press).toHaveBeenCalledWith(1);
});
