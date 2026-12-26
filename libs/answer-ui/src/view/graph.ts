import { edgeLine, layoutGraph, least, type Picture } from './graph-layout.js';
import { fitTogether, type Turns } from './label-room.js';

/** A color of the page's theme by name, or a color of its own as `#rrggbb`. */
export type GraphPaint =
  | 'ink'
  | 'muted'
  | 'signal'
  | 'tint'
  | 'paper'
  | 'good'
  | 'warn'
  | 'bad'
  | 'info'
  | `#${string}`;

/** Nodes and the lines between them. The host decides where each one goes. */
export interface GraphItem {
  readonly label?: string;
  /** What each node says, and its color or `''` for none. */
  readonly nodes: readonly (readonly [text: string, paint: GraphPaint | ''])[];
  /** The positions of the two nodes a line joins, and what it says or `''`. */
  readonly edges: readonly (readonly [from: number, to: number, text: string])[];
  readonly layout: 'tree' | 'flow' | 'ring' | 'line' | 'stack';
  /** Lines without arrowheads. */
  readonly directed?: false;
  /** The positions of the nodes to point out, in the order of a path. */
  readonly marked?: readonly number[];
  /** Every node is a button. */
  readonly press?: true;
}

const svgSpace = 'http://www.w3.org/2000/svg';
// Plain colors for a page without the style sheet, which repaints all of them.
const plain: Record<string, string> = {
  ink: '#15253e',
  muted: '#606e82',
  signal: '#d47f00',
  tint: '#e6ebf2',
  paper: '#fff',
  good: '#1a7f4b',
  warn: '#b26a00',
  bad: '#c9372c',
  info: '#2f6fdb',
};

function make<K extends keyof SVGElementTagNameMap>(tag: K, name = '') {
  const el = document.createElementNS(svgSpace, tag);
  if (name) el.setAttribute('class', name);
  return el;
}
function part<K extends keyof HTMLElementTagNameMap>(tag: K, name: string) {
  const el = document.createElement(tag);
  el.className = name;
  return el;
}
/** As many children as there are things to show: the first ones stay as they are. */
function fill<T extends Element>(parent: Element, count: number, create: () => T) {
  while (parent.children.length > count) parent.lastElementChild?.remove();
  while (parent.children.length < count) parent.append(create());
  return Array.from(parent.children) as T[];
}
const set = (el: Element, name: string, value?: string | number | false) =>
  value === undefined || value === false ? el.removeAttribute(name) : el.setAttribute(name, String(value));

/** There is more of the picture to the right of what its box shows. */
const hasMore = (box: HTMLElement) => box.scrollWidth - box.clientWidth - box.scrollLeft > 1;
const nameOf = (p: GraphItem, i: number) => p.nodes[i]?.[0] || 'node ' + (i + 1);
/** The lines between two marked nodes that follow each other in the list. */
function litEdges({ edges, marked = [], directed }: GraphItem) {
  const lit = new Set<number>();
  for (let k = 1; k < marked.length; k++) {
    const joins = (from: number, to: number) =>
      edges.flatMap((edge, j) => (edge[0] === from && edge[1] === to ? [j] : []));
    const forth = joins(marked[k - 1], marked[k]);
    const back = joins(marked[k], marked[k - 1]);
    // An arrow the other way counts only where none goes this way.
    for (const j of directed === false ? [...forth, ...back] : forth.length ? forth : back) lit.add(j);
  }
  return lit;
}

/** A graph in lines of plain words: its nodes, every line between them, and what is marked. */
function wordsOf(p: GraphItem) {
  const arrow = p.directed === false ? ' — ' : ' → ';
  return [
    'Nodes: ' + p.nodes.map(([, paint], i) => nameOf(p, i) + (paint ? ' (' + paint + ')' : '')).join(', '),
    ...p.edges.map(([from, to, text]) => nameOf(p, from) + arrow + nameOf(p, to) + (text ? ': ' + text : '')),
    ...(p.marked?.length ? ['Marked: ' + p.marked.map((i) => nameOf(p, i)).join(', ')] : []),
  ];
}
export const describeGraph = (p: GraphItem) => [...(p.label ? [p.label] : []), ...wordsOf(p)].join('\n');

interface Drawn {
  item: GraphItem;
  act?: GraphActions;
  off: boolean;
  /** The width of the column. While the graph is hidden, what it was before that. */
  space: number;
  /** The picture on the page, and what it was laid out from. */
  picture?: Picture;
  from?: string;
  name: HTMLElement;
  box: HTMLElement;
  svg: SVGSVGElement;
  lines: SVGGElement;
  saids: SVGGElement;
  nodes: SVGGElement;
  words: HTMLElement;
}
export interface GraphActions {
  /** The person pressed the node at this position. */
  press?(node: number): void;
}
const drawn = new WeakMap<HTMLElement, Drawn>();

function build(el: HTMLElement): Drawn {
  const name = part('div', 'graph-name');
  const box = part('div', 'graph-box');
  const svg = make('svg');
  const lines = make('g', 'edges');
  // What the lines say lies over all of them, and the nodes over that.
  const saids = make('g', 'saids');
  const nodes = make('g', 'nodes');
  // Arrows and boxes go from left to right on every page.
  box.dir = 'ltr';
  svg.append(lines, saids, nodes);
  box.append(svg);
  const words = part('ul', 'graph-words');
  el.classList.add('graph');
  el.replaceChildren(name, box, words);
  const state: Drawn = { item: { nodes: [], edges: [], layout: 'flow' }, off: false, space: 0, name, box, svg, lines, saids, nodes, words };
  box.onscroll = () => box.toggleAttribute('data-more', hasMore(box));
  return state;
}

/** Where everything goes. A color, a mark or a handler that changes moves nothing, so the picture stays the one it was. */
function pictureOf(state: Drawn) {
  const { item: p, space } = state;
  const from = JSON.stringify([space, p.layout, p.directed, p.nodes.map(([text]) => text), p.edges]);
  if (!state.picture || state.from !== from) {
    state.picture = layoutGraph(p, space || 360);
    state.from = from;
  }
  return state.picture;
}

/** The groups of the nodes, with all that does not depend on their places. They are there at once, so that one of them can take the focus. */
function useNodes({ item: p, act, off, nodes: parent }: Drawn) {
  const press = p.press && act?.press;
  const marks = new Set(p.marked);
  const nodes = fill(parent, p.nodes.length, () => {
    const g = make('g', 'node');
    g.append(make('rect'), make('text'));
    return g;
  });
  nodes.forEach((g, i) => {
    set(g, 'role', press && 'button');
    set(g, 'tabindex', press && !off && 0);
    set(g, 'aria-label', press && nameOf(p, i));
    set(g, 'aria-current', press && marks.has(i) && 'true');
    set(g, 'aria-disabled', press && off && 'true');
    g.onclick = press && !off ? () => press(i) : null;
    g.onkeydown =
      press && !off
        ? (e) => {
            const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
            if (step) nodes[i + step]?.focus();
            else if (e.key === 'Enter' || e.key === ' ') press(i);
            else return;
            e.preventDefault();
          }
        : null;
  });
}

/**
 * The picture for the width of the column: in another one a tree may turn, and
 * a row may break elsewhere. It takes turns with the others of its answer.
 */
function* paint(state: Drawn): Turns {
  const { item: p, act, box, svg } = state;
  yield;
  const now = box.clientWidth;
  yield;
  state.space = now || state.space;
  const picture = pictureOf(state);
  const { width, height } = picture;
  set(svg, 'viewBox', `0 0 ${width} ${height}`);
  set(svg, 'width', width);
  set(svg, 'height', height);
  // Too wide to shrink and stay readable: it scrolls in its own box.
  const wide = !!state.space && width > state.space / least;
  svg.toggleAttribute('data-wide', wide);
  set(box, 'tabindex', wide && 0);
  set(box, 'role', wide && 'group');
  set(box, 'aria-label', wide && (p.label ?? 'Graph'));
  const press = p.press && act?.press;
  set(svg, 'role', press ? 'group' : 'img');
  set(svg, 'aria-label', p.label ?? 'Graph');
  const lit = litEdges(p);
  fill(state.lines, p.edges.length, () => {
    const g = make('g', 'edge');
    g.append(make('path'));
    return g;
  }).forEach((g, j) => {
    const { d, head } = picture.wires[j];
    g.toggleAttribute('data-mark', lit.has(j));
    const [line] = Array.from(g.children);
    set(line, 'd', d);
    set(line, 'fill', 'none');
    set(line, 'stroke', plain.muted);
    let tip = g.querySelector('polygon');
    if (!head) tip?.remove();
    else {
      if (!tip) line.after((tip = make('polygon')));
      set(tip, 'points', head);
      set(tip, 'fill', plain.muted);
    }
  });
  fill(state.saids, p.edges.length, () => {
    const g = make('g', 'said');
    g.append(make('rect'), make('text'));
    return g;
  }).forEach((g, j) => {
    const { label } = picture.wires[j];
    g.toggleAttribute('data-mark', lit.has(j));
    set(g, 'display', !label && 'none');
    if (!label) return;
    const [back, text] = Array.from(g.children);
    for (const [key, value] of Object.entries({ x: label.x - label.w / 2, y: label.y - label.h / 2, width: label.w, height: label.h, rx: 5, fill: plain.paper }))
      set(back, key, value);
    set(text, 'text-anchor', 'middle');
    const { lines } = label;
    fill(text, lines.length, () => make('tspan')).forEach((line, k) => {
      set(line, 'x', label.x);
      set(line, 'y', label.y + 4 + (k - (lines.length - 1) / 2) * edgeLine);
      line.textContent = lines[k];
    });
  });
  const marks = new Set(p.marked);
  Array.from(state.nodes.children as HTMLCollectionOf<SVGGElement>).forEach((g, i) => {
    const [text, paint] = p.nodes[i];
    // Only a color the page knows, or a real one, goes on the element.
    const tone = paint in plain || /^#[0-9a-f]{6}$/i.test(paint) ? paint : '';
    const { x, y, w, h, lines, cut } = picture.nodes[i];
    const [box, words] = Array.from(g.children) as [SVGRectElement, SVGTextElement];
    set(g, 'transform', `translate(${x} ${y})`);
    for (const [key, value] of Object.entries({ x: -w / 2, y: -h / 2, width: w, height: h, rx: text ? 8 : 9 })) set(box, key, value);
    const own = tone.startsWith('#');
    set(g, 'data-paint', own ? 'own' : tone || undefined);
    if (own) g.style.setProperty('--paint', tone);
    else g.style.removeProperty('--paint');
    g.toggleAttribute('data-mark', marks.has(i));
    set(box, 'fill', marks.has(i) ? plain.signal : own ? tone : plain[tone || 'tint']);
    set(words, 'text-anchor', 'middle');
    set(words, 'fill', plain.ink);
    fill(words, lines.length, () => make('tspan')).forEach((line, k) => {
      set(line, 'x', 0);
      set(line, 'y', (k - (lines.length - 1) / 2) * 16 + 4.5);
      line.textContent = lines[k];
    });
    // All of its words, for a pointer that rests on it.
    let whole = g.querySelector<SVGTitleElement>('title');
    if (!cut) whole?.remove();
    else {
      // After the box and the words, which keep their places.
      if (!whole) g.append((whole = make('title')));
      whole.textContent = text;
    }
  });
  const said = wordsOf(p);
  fill(state.words, said.length, () => document.createElement('li')).forEach((li, k) => {
    if (li.textContent !== said[k]) li.textContent = said[k];
  });
  yield;
  const more = hasMore(box);
  yield;
  box.toggleAttribute('data-more', more);
}

/**
 * Draw a graph into `el`, which stays the same element from frame to frame:
 * its nodes and lines are kept and moved, so a node in use keeps the focus.
 */
export function drawGraph(
  el: HTMLElement,
  p: GraphItem,
  act?: GraphActions,
  options: { readonly disabled?: boolean } = {}
) {
  const state = drawn.get(el) ?? build(el);
  drawn.set(el, state);
  // A line to a node that is not there is not drawn. The validator refuses it before this.
  const here = (i: number) => Number.isInteger(i) && i >= 0 && i < p.nodes.length;
  state.item =
    p.edges.every(([from, to]) => here(from) && here(to)) && (p.marked ?? []).every(here)
      ? p
      : { ...p, edges: p.edges.filter(([from, to]) => here(from) && here(to)), marked: p.marked?.filter(here) };
  state.act = act;
  state.off = !!options.disabled;
  state.name.textContent = p.label ?? '';
  state.name.hidden = !p.label;
  useNodes(state);
  fitTogether(state.box, () => paint(state));
}
