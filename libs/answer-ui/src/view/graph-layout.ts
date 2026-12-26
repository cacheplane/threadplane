import type { GraphItem } from './graph.js';

// Where the nodes and the lines of a graph go. Only numbers: no page is
// needed, so the same picture comes out in every browser and in a test.

/** The size of the words on a node and on a line, in units of the picture. */
export const nodeText = 13;
export const edgeText = 12;
/** Words are never drawn below 11 px, so a picture shrinks this far and no further. */
export const least = 11 / edgeText;
const lineHeight = 16;
export const edgeLine = 14;

type Point = readonly [number, number];
/** One node: its center, its size and its lines of words. */
export interface Placed {
  x: number;
  y: number;
  w: number;
  h: number;
  lines: string[];
  /** Not all of its words fit. */
  cut: boolean;
}
export interface Wire {
  /** The line, as a path the host wrote. */
  d: string;
  /** The corners of its arrowhead. */
  head?: string;
  /** What the line says, in the lines it is drawn in, the middle of that and its size. */
  label?: { text: string; lines: string[]; x: number; y: number; w: number; h: number };
}
export interface Picture {
  width: number;
  height: number;
  nodes: Placed[];
  wires: Wire[];
  /** 0 where the words of every line have a place of their own, and more the more they are cut or cover. */
  crowded: number;
}
type Part = [string, ...number[]];
/** A line before the picture has its place: commands, where it ends and which way, and its words. */
interface Draft {
  parts: Part[];
  tip?: [Point, Point];
  label?: [at: Point, text: string];
}

// No page measures the words. This is about what a letter of the system font takes.
const widths: [RegExp, number][] = [
  [/[il|.,:;'! ]/, 0.28],
  [/[jtfrI()[\]{}"*\-/\\]/, 0.37],
  [/[mwMW@%]/, 0.89],
  [/[A-Z0-9#&$?+=<>~^_]/, 0.67],
  [/[\u2e80-\uffff]/, 1],
];
export function wide(text: string, size: number) {
  let em = 0;
  for (const c of text) em += widths.find(([set]) => set.test(c))?.[1] ?? 0.57;
  return em * size;
}

/** Lines of about `most` letters, and no more than `rows` of them. */
export function wrap(text: string, most = 16, rows = 3) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    let rest = Array.from(word);
    // A long name breaks after a dot or a slash, where there is one. One that
    // is only a little too long stays whole, and its box is wider.
    while (rest.length > most + 6) {
      if (line) lines.push(line);
      const head = rest.slice(0, most).join('');
      const at = Math.max(...['/', '.', '_', '-', ':'].map((c) => head.lastIndexOf(c, most - 2)));
      const end = at >= 5 ? Array.from(head.slice(0, at + 1)).length : most;
      lines.push(rest.slice(0, end).join(''));
      rest = rest.slice(end);
      line = '';
    }
    const next = rest.join('');
    if (line && Array.from(line).length + 1 + rest.length > most) {
      lines.push(line);
      line = next;
    } else line = line ? line + ' ' + next : next;
  }
  if (line) lines.push(line);
  const cut = lines.length > rows;
  if (cut) {
    lines.length = rows;
    lines[rows - 1] = Array.from(lines[rows - 1]).slice(0, most - 1).join('').trimEnd() + '…';
  }
  return { lines, cut };
}
/** The words of a line in one shape: its lines, their size and what choosing it costs. */
interface Shape {
  lines: string[];
  w: number;
  h: number;
  cost: number;
}
const shape = (lines: string[], cost = 0): Shape => ({
  lines,
  w: Math.ceil(Math.max(...lines.map((line) => wide(line, edgeText)))) + 10,
  h: lines.length * edgeLine + 4,
  cost,
});
/**
 * What a line says in the shapes it can take, the best one first: on as few
 * lines as read well, then narrower on more lines, and cut only at the end.
 */
function shapes(text: string): readonly Shape[] {
  // The same words are asked for many times, in each picture that is tried.
  const before = shaped.get(text);
  if (before) return before;
  const longest = Math.max(0, ...text.split(/\s+/).map((word) => Array.from(word).length));
  // Lines of about the same length: for each number of lines, the narrowest that make no more.
  const found: string[][] = [];
  let fewest = 5;
  for (let most = Math.min(24, Math.max(8, longest)); most <= 24 && fewest > 1; most++) {
    const { lines } = wrap(text, most, Infinity);
    if (lines.length < fewest) found.unshift(lines);
    fewest = Math.min(fewest, lines.length);
  }
  if (!found.length) found.push(wrap(text, 24, 4).lines);
  const all = [
    ...found.map((lines, i) => shape(lines, i * 12)),
    ...(Array.from(text).length > 14 ? [shape(wrap(text, 14, 1).lines, 300)] : []),
  ];
  if (shaped.size >= 512) shaped.clear();
  shaped.set(text, all);
  return all;
}
const shaped = new Map<string, readonly Shape[]>();
const sizeOf = (text: string) => (text ? shapes(text)[0] : { w: 0, h: 0 });
const labelWidth = (text: string) => sizeOf(text).w;

function sized(text: string, tight = false, most = 16): Placed {
  // A node without words is a dot.
  if (!text) return { x: 0, y: 0, w: 18, h: 18, lines: [], cut: false };
  const { lines, cut } = wrap(text, most);
  const w = Math.max(...lines.map((line) => wide(line, nodeText)));
  return { x: 0, y: 0, w: Math.max(tight ? 30 : 36, Math.ceil(w) + (tight ? 14 : 22)), h: lines.length * lineHeight + 14, lines, cut };
}

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const unit = ([x, y]: Point): Point => {
  const length = Math.hypot(x, y) || 1;
  return [x / length, y / length];
};
const between = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** A line from one box to another, bowed to the left of its way by `bow`. */
function link(a: Placed, b: Placed, bow: number, text: string, arrow: boolean): Draft {
  const from: Point = [a.x, a.y];
  const to: Point = [b.x, b.y];
  const [dx, dy] = unit(sub(to, from));
  const bend: Point = [(a.x + b.x) / 2 + dy * bow, (a.y + b.y) / 2 - dx * bow];
  const on = (t: number): Point => [
    (1 - t) ** 2 * from[0] + 2 * t * (1 - t) * bend[0] + t * t * to[0],
    (1 - t) ** 2 * from[1] + 2 * t * (1 - t) * bend[1] + t * t * to[1],
  ];
  // Where it leaves one box and reaches the other.
  const edge = (box: Placed, inside: number, pad: number) => {
    let outside = 0.5;
    for (let i = 0; i < 14; i++) {
      const t = (inside + outside) / 2;
      const [x, y] = on(t);
      if (Math.abs(x - box.x) <= box.w / 2 + pad && Math.abs(y - box.y) <= box.h / 2 + pad) inside = t;
      else outside = t;
    }
    return outside;
  };
  const t0 = edge(a, 0, 0);
  const t1 = edge(b, 1, arrow ? 1.5 : 0);
  const start = on(t0);
  const end = on(t1);
  // The part of the curve between the two.
  const part = (k: 0 | 1) =>
    (1 - t0) * (1 - t1) * from[k] + ((1 - t0) * t1 + t0 * (1 - t1)) * bend[k] + t0 * t1 * to[k];
  const way = unit([
    (1 - t1) * (bend[0] - from[0]) + t1 * (to[0] - bend[0]),
    (1 - t1) * (bend[1] - from[1]) + t1 * (to[1] - bend[1]),
  ]);
  return {
    parts: [['M', ...start], bow ? ['Q', part(0), part(1), ...end] : ['L', ...end]],
    tip: arrow ? [end, way] : undefined,
    label: text ? [on((t0 + t1) / 2), text] : undefined,
  };
}

/** A line from a node back to itself, on the side that `[ux, uy]` points away from. */
function loop(box: Placed, [ux, uy]: Point, text: string, arrow: boolean): Draft {
  const at = (along: number, out: number): Point => [
    box.x + (ux * box.w) / 2 - uy * along + ux * out,
    box.y + (uy * box.h) / 2 + ux * along + uy * out,
  ];
  const end = at(7, arrow ? 1.5 : 0);
  return {
    parts: [['M', ...at(-7, 0)], ['C', ...at(-18, 24), ...at(18, 24), ...end]],
    tip: arrow ? [end, unit(sub(end, at(18, 24)))] : undefined,
    label: text ? [at(0, ux ? 24 + labelWidth(text) / 2 : 21 + sizeOf(text).h / 2), text] : undefined,
  };
}

/** Straight runs with round corners. */
function bent(points: Point[]): Part[] {
  const parts: Part[] = [['M', ...points[0]]];
  for (let i = 1; i < points.length - 1; i++) {
    const [before, corner, after] = [points[i - 1], points[i], points[i + 1]];
    const reach = (other: Point) =>
      between(corner, other, Math.min(0.5, 7 / (Math.hypot(...sub(other, corner)) || 1)));
    parts.push(['L', ...reach(before)], ['Q', ...corner, ...reach(after)]);
  }
  parts.push(['L', ...points[points.length - 1]]);
  return parts;
}

/** The closest numbers to these that never fall. */
function rising(values: readonly number[]) {
  // Runs of values that share one number: what each adds up to, and how many it is.
  const sums: number[] = [];
  const counts: number[] = [];
  for (const value of values) {
    let [sum, count] = [value, 1];
    for (let last = sums.length - 1; last >= 0 && sums[last] / counts[last] > sum / count; last--) {
      sum = sums[last] + sum;
      count += counts[last];
      sums.pop();
      counts.pop();
    }
    sums.push(sum);
    counts.push(count);
  }
  const places: number[] = [];
  sums.forEach((sum, run) => {
    for (let i = 0; i < counts[run]; i++) places.push(sum / counts[run]);
  });
  return places;
}

/** How a tree or a flow is drawn: which way it runs, and how much room it leaves. */
interface Room {
  /** From the top to the bottom, and otherwise from left to right. */
  down: boolean;
  tight: boolean;
  /** More between the levels, so that words side by side can stand at two heights. */
  deep?: boolean;
  /** Nodes as far apart as the words of their lines need: on one line, or in the next narrower shape. */
  spread?: 'whole' | 'folded';
}
/** What is between two levels of a picture that runs down, for words of this height. */
const under = (h: number, { deep }: Room) => h + 28 + (deep ? 2 * h + 12 : 0);

/** How wide the words of a line are in a picture that is spread out for them. */
function spreads(text: string, { spread }: Room) {
  if (!text) return 0;
  const [whole, folded] = shapes(text);
  // Lines come closer to each other on the way to their nodes, where the words are.
  return spread === 'folded' && folded && folded.cost < 100 ? folded.w * 1.4 : whole.w;
}

/** The side of its parent a child is on, where the line to it is named for that. */
const sideOf = (text: string) => (/^\s*(l|left)\s*$/i.test(text) ? -1 : /^\s*(r|right)\s*$/i.test(text) ? 1 : 0);
/** A tree with children that belong on one side of their parent, such as a binary tree. */
const sided = (p: GraphItem) => p.layout === 'tree' && p.edges.some(([from, to, text]) => from !== to && sideOf(text));

/**
 * A tidy tree: every node is centered over its children and no two subtrees
 * touch. `down` puts the root at the top, and otherwise at the left. A child
 * whose line is named left or right goes on that side of its parent, and a
 * sibling that is missing there keeps its place empty.
 */
function tree(p: GraphItem, boxes: Placed[], room: Room): Draft[] {
  const { down, tight, spread } = room;
  const n = boxes.length;
  const arrows = p.directed !== false;
  const outs: [to: number, edge: number][][] = boxes.map(() => []);
  p.edges.forEach(([from, to], j) => {
    if (from === to) return;
    outs[from].push([to, j]);
    if (!arrows) outs[to].push([from, j]);
  });
  // The roots are the nodes that nothing points at. Each node hangs under the
  // first one that reaches it, and the last place holds all the roots.
  const pointed = new Set(arrows ? p.edges.flatMap(([from, to]) => (from === to ? [] : [to])) : []);
  const kids: number[][] = Array.from({ length: n + 1 }, () => []);
  const depth: number[] = [];
  const limbs = new Map<number, [parent: number, child: number]>();
  const all = boxes.map((_, i) => i);
  for (const root of [...all.filter((i) => !pointed.has(i)), ...all]) {
    if (depth[root] !== undefined) continue;
    depth[root] = 0;
    kids[n].push(root);
    const queue = [root];
    for (const v of queue)
      for (const [to, j] of outs[v])
        if (depth[to] === undefined) {
          depth[to] = depth[v] + 1;
          kids[v].push(to);
          limbs.set(j, [v, to]);
          queue.push(to);
        }
  }
  // What a line to a child says. The name of a side is said by where the child is.
  const said = p.edges.map(([, , text], j) => (limbs.has(j) && sideOf(text) ? '' : text));
  const side: number[] = [];
  const wordy: number[] = [];
  for (const [j, [, child]] of limbs) {
    side[child] = sideOf(p.edges[j][2]);
    if (down && spread) wordy[child] = spreads(said[j], room);
  }
  // Empty places for children that are not there. Their numbers follow that of the roots' holder.
  const empty: number[] = [];
  for (const v of all) {
    const own = kids[v];
    if (!own.some((kid) => side[kid])) continue;
    own.sort((a, b) => side[a] - side[b]);
    if (side[own[0]] !== side[own[own.length - 1]]) continue;
    const gone = n + 1 + empty.push(Math.min(56, down ? boxes[own[0]].w : boxes[own[0]].h)) - 1;
    kids[gone] = [];
    if (side[own[0]] > 0) own.unshift(gone);
    else own.push(gone);
  }
  const across = (i: number) => (i > n ? empty[i - n - 1] : Math.max(wordy[i] ?? 0, down ? boxes[i].w : boxes[i].h));
  const deep = (i: number) => (down ? boxes[i].h : boxes[i].w);
  // How far each child is from the middle of its parent.
  const shift: number[] = [];
  const gap = (down ? 12 : 8) * (tight ? 0.5 : 1);
  const outline = (v: number): [left: number[], right: number[]] => {
    const left: number[] = [];
    const right: number[] = [];
    const offsets: number[] = [];
    for (const kid of kids[v]) {
      const [l, r] = outline(kid);
      const offset = offsets.length
        ? Math.max(...l.map((edge, d) => (d < right.length ? right[d] - edge + gap : -Infinity)))
        : 0;
      l.forEach((edge, d) => {
        left[d] = Math.min(left[d] ?? Infinity, edge + offset);
        right[d] = Math.max(right[d] ?? -Infinity, r[d] + offset);
      });
      offsets.push(offset);
    }
    const middle = offsets.length ? (offsets[0] + offsets[offsets.length - 1]) / 2 : 0;
    kids[v].forEach((kid, k) => (shift[kid] = offsets[k] - middle));
    const half = v === n ? 0 : across(v) / 2;
    return [
      [-half, ...left.map((edge) => edge - middle)],
      [half, ...right.map((edge) => edge - middle)],
    ];
  };
  outline(n);
  // Each level is as deep as its deepest node, and what its lines say fits below it.
  const levels: number[] = [];
  const gaps: number[] = [];
  all.forEach((i) => (levels[depth[i]] = Math.max(levels[depth[i]] ?? 0, deep(i))));
  for (const [j, [parent]] of limbs) {
    const { w, h } = sizeOf(said[j]);
    if (w) gaps[depth[parent]] = Math.max(gaps[depth[parent]] ?? 0, down ? under(h, room) : w * 1.4 + 22);
  }
  const starts: number[] = [];
  levels.reduce((at, size, d) => {
    starts[d] = at;
    return at + size + Math.max(down ? (tight ? 24 : 30) : tight ? 22 : 34, gaps[d] ?? 0);
  }, 0);
  const put = (v: number, at: number) => {
    if (v < n) {
      const level = starts[depth[v]] + levels[depth[v]] / 2;
      [boxes[v].x, boxes[v].y] = down ? [at, level] : [level, at];
    }
    for (const kid of kids[v]) put(kid, at + shift[kid]);
  };
  put(n, 0);
  return p.edges.map(([from, to, text], j) => {
    if (from === to) return loop(boxes[from], down ? [1, 0] : [0, -1], text, arrows);
    const limb = limbs.get(j);
    // A line that is no branch of the tree goes round.
    if (!limb) {
      const far = Math.hypot(boxes[from].x - boxes[to].x, boxes[from].y - boxes[to].y);
      return link(boxes[from], boxes[to], Math.min(30, far * 0.2), text, arrows);
    }
    const [a, b] = limb.map((i) => boxes[i]);
    const start: Point = down ? [a.x, a.y + a.h / 2] : [a.x + a.w / 2, a.y];
    const end: Point = down ? [b.x, b.y - b.h / 2] : [b.x - b.w / 2, b.y];
    return {
      parts: [['M', ...start], ['L', ...end]],
      tip: arrows ? [end, unit(sub(end, start))] : undefined,
      label: said[j] ? [between(start, end, 0.62), said[j]] : undefined,
    };
  });
}

/**
 * Layers by the longest way from a source, each in the order that crosses
 * fewest lines. It is the same however wide the column is and whichever way
 * the picture runs, so the pictures that are tried share it.
 */
function layered(p: GraphItem) {
  const arrows = p.directed !== false;
  const outs: number[][] = p.nodes.map(() => []);
  p.edges.forEach(([from, to], j) => {
    if (from === to) return;
    outs[from].push(j);
    if (!arrows) outs[to].push(j);
  });
  // A line that closes a circle is turned round, for its place only. Without
  // arrows the nearest nodes come first, and every line leads away from the start.
  const found: number[] = [];
  const open = new Set<number>();
  const turned = new Set<number>();
  let met = 0;
  const walk = (v: number) => {
    found[v] = met++;
    open.add(v);
    const next = arrows ? [] : [v];
    for (const u of arrows ? [v] : next)
      for (const j of outs[u]) {
        const to = p.edges[j][0] === u ? p.edges[j][1] : p.edges[j][0];
        if (found[to] !== undefined) {
          if (arrows && open.has(to)) turned.add(j);
        } else if (arrows) walk(to);
        else next.push((found[to] = met++, to));
      }
    open.delete(v);
  };
  const all = p.nodes.map((_, i) => i);
  const pointed = new Set(arrows ? p.edges.flatMap(([from, to]) => (from === to ? [] : [to])) : []);
  for (const v of [...all.filter((i) => !pointed.has(i)), ...all]) if (found[v] === undefined) walk(v);
  const ways = p.edges.map(([from, to], j): [number, number] =>
    (arrows ? turned.has(j) : found[from] > found[to]) ? [to, from] : [from, to]
  );
  const rank = all.map(() => 0);
  const waits = all.map(() => 0);
  for (const [from, to] of ways) if (from !== to) waits[to]++;
  const ready = all.filter((v) => !waits[v]);
  for (const v of ready)
    for (const [from, to] of ways)
      if (from === v && to !== v) {
        rank[to] = Math.max(rank[to], rank[v] + 1);
        if (!--waits[to]) ready.push(to);
      }
  // A line across several layers passes each one at a place of its own.
  const ranks = [...rank];
  const chains = ways.map(([from, to]) => {
    if (from === to) return [];
    const chain = [from];
    for (let r = rank[from] + 1; r < rank[to]; r++) chain.push(ranks.push(r) - 1);
    return [...chain, to];
  });
  const above: number[][] = ranks.map(() => []);
  const below: number[][] = ranks.map(() => []);
  for (const chain of chains)
    for (let i = 1; i < chain.length; i++) {
      below[chain[i - 1]].push(chain[i]);
      above[chain[i]].push(chain[i - 1]);
    }
  const layers: number[][] = [];
  const spot: number[] = [];
  const seat = (v: number) => {
    if (spot[v] !== undefined) return;
    spot[v] = (layers[ranks[v]] ??= []).push(v) - 1;
    below[v].forEach(seat);
  };
  [...all].sort((a, b) => found[a] - found[b]).forEach(seat);
  const crossings = () => {
    let count = 0;
    for (const layer of layers) {
      const lines = layer.flatMap((v) => above[v].map((u) => [spot[u], spot[v]]));
      for (let i = 0; i < lines.length; i++)
        for (let k = i + 1; k < lines.length; k++)
          if ((lines[i][0] - lines[k][0]) * (lines[i][1] - lines[k][1]) < 0) count++;
    }
    return count;
  };
  let best = layers.map((layer) => [...layer]);
  let fewest = crossings();
  for (let turn = 0; turn < 8 && fewest; turn++) {
    const near = turn % 2 ? below : above;
    for (let k = 1; k < layers.length; k++) {
      const layer = layers[turn % 2 ? layers.length - 1 - k : k];
      const weight = new Map(layer.map((v) => [v, near[v].length ? mean(near[v].map((u) => spot[u])) : spot[v]]));
      layer.sort((a, b) => (weight.get(a) ?? 0) - (weight.get(b) ?? 0) || spot[a] - spot[b]);
      layer.forEach((v, i) => (spot[v] = i));
    }
    const count = crossings();
    if (count < fewest) {
      fewest = count;
      best = layers.map((layer) => [...layer]);
    }
  }
  return { ways, rank, ranks, chains, above, below, layers: best };
}

/** Layers of nodes. `down` stacks them, and otherwise they go left to right. */
function flow(
  p: GraphItem,
  boxes: Placed[],
  roomy: Room,
  most: number,
  { ways, rank, ranks, chains, above, below, layers }: ReturnType<typeof layered>
): Draft[] {
  const { down, tight, spread } = roomy;
  const n = boxes.length;
  const arrows = p.directed !== false;
  const all = boxes.map((_, i) => i);
  const size = (v: number) => (v >= n ? 0 : down ? boxes[v].w : boxes[v].h);
  // The words of a line stand by the one of its ends that has fewer lines there.
  const needs: number[] = [];
  if (down && spread)
    for (const [j, [from, to]] of ways.entries()) {
      const by = ways.filter((way) => way[0] === from).length > 1 || ways.filter((way) => way[1] === to).length < 2 ? to : from;
      needs[by] = Math.max(needs[by] ?? 0, spreads(p.edges[j][2], roomy));
    }
  const extent = (v: number) => Math.max(size(v), needs[v] ?? 0);
  // Side by side in a flow that runs across, two nodes whose lines say
  // something leave those words a line of their own each.
  const wordy = new Set(p.edges.flatMap(([from, to, text]) => (text ? [from, to] : [])));
  const apart = (a: number, b: number) =>
    (extent(a) + extent(b)) / 2 +
    (a < n && b < n
      ? (down ? 14 : wordy.has(a) && wordy.has(b) ? 26 : 10) * (tight ? 0.6 : 1)
      : a < n || b < n
      ? 12
      : 9);
  const along: number[] = [];
  for (const layer of layers) {
    let at = 0;
    layer.forEach((v, i) => (along[v] = at += i ? apart(layer[i - 1], v) : 0));
    layer.forEach((v) => (along[v] -= at / 2));
  }
  const packed = [...along];
  // Each node goes toward the middle of what it is joined to, as far as its neighbours let it.
  const steps = layers.map((layer) => {
    let at = 0;
    return layer.map((v, i) => (at += i ? apart(layer[i - 1], v) : 0));
  });
  const pull = (l: number, ...sides: number[][][]) => {
    const [layer, offsets] = [layers[l], steps[l]];
    const wanted = layer.map((v, i) => {
      let [sum, count] = [0, 0];
      for (const side of sides)
        for (const u of side[v]) {
          sum += along[u];
          count++;
        }
      return (count ? sum / count : along[v]) - offsets[i];
    });
    rising(wanted).forEach((place, i) => (along[layer[i]] = place + offsets[i]));
  };
  for (let turn = 0; turn < 6; turn++) {
    for (let l = 1; l < layers.length; l++) pull(l, above);
    for (let l = layers.length - 2; l >= 0; l--) pull(l, below);
  }
  layers.forEach((_, l) => pull(l, above, below));
  // A picture that drifts wider than the column is drawn back toward the
  // middle, only as far as it takes to fit. Both ends keep every gap, so
  // anything between them does too.
  const span = (places: number[]) =>
    Math.max(...places.map((at, v) => at + size(v) / 2)) - Math.min(...places.map((at, v) => at - size(v) / 2));
  if (down && span(along) > most) {
    const mixed = (t: number) => along.map((place, v) => packed[v] + (place - packed[v]) * t);
    let [low, high] = [0, 1];
    for (let turn = 0; turn < 12; turn++) {
      const half = (low + high) / 2;
      if (span(mixed(half)) > most) high = half;
      else low = half;
    }
    mixed(low).forEach((place, v) => (along[v] = place));
  }
  const deep = (v: number) => (down ? boxes[v].h : boxes[v].w);
  const thick = layers.map((layer) => Math.max(...layer.filter((v) => v < n).map(deep)));
  // What a line says sits on the middle one of its parts.
  const middle = (chain: number[]) => Math.floor((chain.length - 2) / 2);
  const room: number[] = layers.map(() => (down ? (tight ? 24 : 30) : tight ? 22 : 34));
  chains.forEach((chain, j) => {
    const said = sizeOf(p.edges[j][2]);
    if (!said.w || !chain.length) return;
    const gap = ranks[chain[middle(chain)]];
    room[gap] = Math.max(room[gap], down ? under(said.h, roomy) : said.w * 1.4 + 22);
  });
  const starts: number[] = [];
  thick.reduce((at, size, l) => {
    starts[l] = at;
    return at + size + room[l];
  }, 0);
  const place = (side: number, level: number): Point => (down ? [side, level] : [level, side]);
  all.forEach((v) => ([boxes[v].x, boxes[v].y] = place(along[v], starts[rank[v]] + thick[rank[v]] / 2)));
  // The lines at one side of a node leave it side by side, in the order of where they lead.
  const aside = [0, 1].map((end) => {
    const offsets: number[] = [];
    const sides = new Map<number, [edge: number, toward: number][]>();
    chains.forEach((chain, j) => {
      if (!chain.length) return;
      const [v, other] = end ? [chain[chain.length - 1], chain[chain.length - 2]] : [chain[0], chain[1]];
      sides.set(v, [...(sides.get(v) ?? []), [j, along[other]]]);
    });
    for (const [v, lines] of sides) {
      lines.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
      // Arrowheads too close to tell apart meet in one point instead.
      const room = (size(v) - 20) / Math.max(1, lines.length - 1);
      const gap = room < 9 ? 0 : Math.min(11, room);
      lines.forEach(([j], k) => (offsets[j] = (k - (lines.length - 1) / 2) * gap));
    }
    return offsets;
  });
  return p.edges.map(([from, to, text], j) => {
    if (from === to) return loop(boxes[from], down ? [1, 0] : [0, -1], text, arrows);
    const chain = chains[j];
    // Where the line comes to each place and where it goes on from there.
    let stops = chain.map((v, i): [Point, Point] => {
      const level = starts[ranks[v]];
      if (v >= n) return [place(along[v], level), place(along[v], level + thick[ranks[v]])];
      const port = place(along[v] + aside[i ? 1 : 0][j], level + thick[ranks[v]] / 2 + (i ? -deep(v) : deep(v)) / 2);
      return [port, port];
    });
    const curve = (a: Point, b: Point): Part => {
      const half = between(a, b, 0.5);
      const [c1, c2] = down ? [[a[0], half[1]], [b[0], half[1]]] : [[half[0], a[1]], [half[0], b[1]]];
      return ['C', ...c1, ...c2, ...b];
    };
    const at = middle(chain);
    const fan = chains.filter((other) => other[0] === chain[0]).length;
    const meet = chains.filter((other) => other[other.length - 1] === chain[chain.length - 1]).length;
    // Lines that part at one node say their words nearer the other end.
    const t = chain.length > 2 || fan === meet || (fan > 1 && meet > 1) ? 0.5 : fan > meet ? 0.66 : 0.34;
    const [a, b] = [stops[at][1], stops[at + 1][0]];
    const [, c1x, c1y, c2x, c2y] = curve(a, b);
    const on = (k: 0 | 1, c1: number, c2: number, at: number) =>
      (1 - at) ** 3 * a[k] + 3 * at * (1 - at) ** 2 * c1 + 3 * at * at * (1 - at) * c2 + at ** 3 * b[k];
    // Two lines between the same two nodes, there and back, lie on each other:
    // each says its words on a side of its own, clear of the line.
    const twin = chain.length > 2 ? -1 : ways.findIndex(([u, v], k) => k !== j && chains[k].length === 2 && u === ways[j][0] && v === ways[j][1]);
    const side = twin < 0 || !text || !p.edges[twin][2] ? 0 : j < twin ? -1 : 1;
    const beside = side * (down ? labelWidth(text) / 2 + 6 : sizeOf(text).h / 2 + 4);
    const said = (at: number): Point => {
      const [x, y] = [on(0, c1x, c2x, at), on(1, c1y, c2y, at)];
      return down ? [x + beside, y] : [x, y + beside];
    };
    if (ways[j][0] !== from) stops = stops.reverse().map(([come, go]): [Point, Point] => [go, come]);
    const parts: Part[] = [['M', ...stops[0][1]]];
    stops.slice(1).forEach(([come, go], i) => {
      parts.push(curve(stops[i][1], come));
      if (come !== go) parts.push(['L', ...go]);
    });
    const end = stops[stops.length - 1][0];
    const before = stops[stops.length - 2][1];
    return {
      parts,
      tip: arrows ? [end, down ? [0, Math.sign(end[1] - before[1])] : [Math.sign(end[0] - before[0]), 0]] : undefined,
      label: text ? [said(side ? 0.5 : t), text] : undefined,
    };
  });
}

/** The nodes round an oval, as wide as the column and as tall as they need. */
function ring(p: GraphItem, boxes: Placed[], space: number, grow = 1): Draft[] {
  const n = boxes.length;
  const arrows = p.directed !== false;
  const said = Math.max(0, ...p.edges.map(([, , text]) => labelWidth(text)));
  const widest = Math.max(...boxes.map((box) => box.w));
  const tallest = Math.max(...boxes.map((box) => box.h));
  const half = n > 1 ? Math.sin(Math.PI / n) : 1;
  // Two nodes stand side by side. More start at the top and go round like a clock.
  const first = n === 2 ? Math.PI : -Math.PI / 2;
  const most = Math.max(40, (space - widest) / 2 - 8);
  // Round enough that the lines between neighbours have room for their words.
  const round = n === 2 ? (widest + 44 + said) / 2 : Math.max(60, (widest + 22 + (said && said + 18)) / (2 * half));
  let rx = Math.min(most, round);
  // What a narrow column takes from the width, the oval gets in height.
  let ry = grow * Math.max(44, (tallest + 20 + (said ? 40 : 0)) / (2 * half), (n === 2 ? rx : Math.min(round, rx * 1.5)) * (said ? 0.85 : 0.7));
  // The nodes are the same way apart along the oval, so a tall one does not
  // crowd them at its top and bottom.
  const put = () => {
    const fine = 360;
    const at = (k: number): Point => {
      const turn = first + (k / fine) * 2 * Math.PI;
      return [rx * Math.cos(turn), ry * Math.sin(turn)];
    };
    const far = [0];
    for (let k = 1; k <= fine; k++) {
      const [a, b] = [at(k - 1), at(k)];
      far[k] = far[k - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    let k = 0;
    boxes.forEach((box, i) => {
      while (k < fine && far[k] < (i / n) * far[fine]) k++;
      [box.x, box.y] = n > 1 ? at(k) : [0, 0];
    });
  };
  const touch = () =>
    boxes.some((a, i) =>
      boxes.some(
        (b, j) =>
          j > i && Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 12 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + (said ? 30 : 12)
      )
    );
  // A narrow column makes the oval taller, until no two nodes touch. One far
  // too tall grows wider as well, and the picture scrolls.
  for (put(); n > 2 && touch() && ry < 4000; put()) {
    ry += 6;
    if (ry > rx * 2.5) rx += 6;
  }
  return p.edges.map(([from, to, text], j) => {
    const [a, b] = [boxes[from], boxes[to]];
    if (from === to) {
      const out: Point =
        Math.abs(a.x) * ry > Math.abs(a.y) * rx ? [Math.sign(a.x), 0] : [0, Math.sign(a.y) || -1];
      return loop(a, out, text, arrows);
    }
    // Each line bows to the left of its way, so there and back are two lines.
    // One that skips a node bows toward the middle, away from that node.
    const apart = Math.min(Math.abs(from - to), n - Math.abs(from - to));
    const inward = (b.y - a.y) * -(a.x + b.x) - (b.x - a.x) * -(a.y + b.y) > 0;
    const back = p.edges.findIndex((other) => other[0] === to && other[1] === from);
    const side = apart < 2 || inward === (back < 0 || j < back) ? 1 : -1;
    return link(a, b, arrows ? side * Math.min(26, Math.hypot(a.x - b.x, a.y - b.y) * 0.16) : 0, text, arrows);
  });
}

/**
 * The nodes one after another: in a row that goes on below when the column
 * ends, or with `upright` in one column of boxes of one width.
 */
function chain(p: GraphItem, boxes: Placed[], space: number, upright: boolean): Draft[] {
  const arrows = p.directed !== false;
  const joins: number[][] = boxes.map(() => []);
  p.edges.forEach(([from, to], j) => {
    if (Math.abs(from - to) === 1) joins[Math.min(from, to)].push(j);
  });
  if (upright) {
    const w = Math.min(Math.max(150, ...boxes.map((box) => box.w)), Math.max(150, space));
    for (const box of boxes) box.w = w;
  }
  const long = (box: Placed) => (upright ? box.h : box.w);
  const thick = (box: Placed) => (upright ? box.w : box.h);
  const place = (along: number, side: number): Point => (upright ? [side, along] : [along, side]);
  const gap = (i: number) => {
    const said = Math.max(0, ...joins[i].map((j) => (upright ? sizeOf(p.edges[j][2]).h : labelWidth(p.edges[j][2]))));
    if (upright) return joins[i].length ? (said ? said + 24 : 26) : 4;
    return joins[i].length ? Math.max(30, said + 24) : 14;
  };
  // Which row each node is in, and how far along it.
  const rows: number[][] = [[]];
  const along: number[] = [];
  let at = 0;
  boxes.forEach((box, i) => {
    const row = rows[rows.length - 1];
    if (row.length) at += gap(i - 1);
    if (!upright && row.length && at + box.w > space - 16) {
      rows.push([]);
      at = 0;
    }
    rows[rows.length - 1].push(i);
    along[i] = at + long(box) / 2;
    at += long(box);
  });
  const rowOf = boxes.map((_, i) => rows.findIndex((row) => row.includes(i)));
  // A line that skips nodes goes round them: forward on one side, back on the other.
  const reach = (from: number, to: number) => Math.min(44, 14 + 7 * Math.abs(from - to));
  const sides = rows.map((): [number, number] => [0, 0]);
  for (const [from, to, text] of p.edges)
    if (Math.abs(from - to) > 1 && rowOf[from] === rowOf[to]) {
      const side = sides[rowOf[from]];
      const k = from < to ? 1 : 0;
      side[k] = Math.max(side[k], reach(from, to) + (text ? 10 : 0));
    }
  let side = 0;
  rows.forEach((row, r) => {
    const size = Math.max(...row.map((i) => thick(boxes[i])));
    side += sides[r][0];
    for (const i of row) [boxes[i].x, boxes[i].y] = place(along[i], side + size / 2);
    side += size + sides[r][1] + 32;
  });
  const near = (box: Placed, way: number) => (upright ? box.x : box.y) + (way * thick(box)) / 2;
  const end = (box: Placed, way: number) => (upright ? box.y : box.x) + (way * long(box)) / 2;
  return p.edges.map(([from, to, text], j) => {
    const [a, b] = [boxes[from], boxes[to]];
    if (from === to) return loop(a, upright ? [1, 0] : [0, -1], text, arrows);
    const forward = from < to;
    const tip = (points: Point[]): Draft['tip'] =>
      arrows ? [points[points.length - 1], unit(sub(points[points.length - 1], points[points.length - 2]))] : undefined;
    if (Math.abs(from - to) === 1 && rowOf[from] === rowOf[to]) {
      const twins = joins[Math.min(from, to)];
      const aside = (twins.indexOf(j) - (twins.length - 1) / 2) * 9;
      const level = (upright ? a.x : a.y) + aside;
      const points = [place(end(a, forward ? 1 : -1), level), place(end(b, forward ? -1 : 1), level)];
      return {
        parts: [['M', ...points[0]], ['L', ...points[1]]],
        tip: tip(points),
        label: text ? [between(points[0], points[1], 0.5), text] : undefined,
      };
    }
    if (Math.abs(from - to) === 1) {
      // From the end of one row down and back to the start of the next.
      const [last, next] = forward ? [a, b] : [b, a];
      const turn = (last.y + last.h / 2 + next.y - next.h / 2) / 2;
      const out = last.x + last.w / 2 + 12;
      const points: Point[] = [
        [last.x + last.w / 2, last.y],
        [out, last.y],
        [out, turn],
        [next.x, turn],
        [next.x, next.y - next.h / 2],
      ];
      if (!forward) points.reverse();
      return {
        parts: bent(points),
        tip: tip(points),
        label: text ? [[(out + next.x) / 2, turn], text] : undefined,
      };
    }
    if (rowOf[from] !== rowOf[to]) return link(a, b, 16, text, arrows);
    const way = forward ? 1 : -1;
    const inset = (box: Placed) => Math.min(10, long(box) / 4);
    const base = way * Math.max(way * near(a, way), way * near(b, way));
    const far = base + way * reach(from, to);
    const start = place((upright ? a.y : a.x) + way * inset(a), near(a, way));
    const stop = place((upright ? b.y : b.x) - way * inset(b), near(b, way));
    const pull = base + (way * reach(from, to) * 4) / 3;
    const [c1, c2] = [start, stop].map(([x, y]): Point => (upright ? [pull, y] : [x, pull]));
    return {
      parts: [['M', ...start], ['C', ...c1, ...c2, ...stop]],
      tip: arrows ? [stop, unit(sub(stop, c2))] : undefined,
      label: text ? [place(((upright ? a.y + b.y : a.x + b.x)) / 2, far), text] : undefined,
    };
  });
}

/** Points of the picture one after another: x, y, x, y, … */
type Track = number[];
/** The points a line passes, eight for each of its parts. */
function trace(parts: Part[]): Track {
  const track: Track = [];
  let [fromX, fromY] = [0, 0];
  const [xs, ys]: [number[], number[]] = [[], []];
  for (const part of parts) {
    const pulls = (part.length - 1) / 2;
    const at = (i: number) => part[i + 1] as number;
    for (let step = part[0] === 'M' ? 8 : 1; step <= 8; step++) {
      // De Casteljau: a line, or a curve with one or two points that pull it.
      [xs[0], ys[0]] = [fromX, fromY];
      for (let i = 0; i < pulls; i++) [xs[i + 1], ys[i + 1]] = [at(2 * i), at(2 * i + 1)];
      for (let left = pulls; left > 0; left--)
        for (let i = 0; i < left; i++) {
          xs[i] += (xs[i + 1] - xs[i]) * (step / 8);
          ys[i] += (ys[i + 1] - ys[i]) * (step / 8);
        }
      track.push(xs[0], ys[0]);
    }
    [fromX, fromY] = [at(2 * pulls - 2), at(2 * pulls - 1)];
  }
  return track;
}
/** The same line as points no more than five units apart. */
function finer(track: Track): Track {
  const fine: Track = [track[0], track[1]];
  for (let i = 2; i < track.length; i += 2) {
    const [x, y] = [fine[fine.length - 2], fine[fine.length - 1]];
    const [dx, dy] = [track[i] - x, track[i + 1] - y];
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 5));
    for (let k = 1; k <= steps; k++) fine.push(x + dx * (k / steps), y + dy * (k / steps));
  }
  return fine;
}

/** A place for what a line says, in one of the shapes of that. */
interface Word {
  form: Shape;
  x: number;
  y: number;
  cost: number;
  beside: boolean;
}
/** More lines with words than anyone reads one by one: a place is looked for only once. */
const crowd = 24;
/** A box or an arrowhead, how far words stay from it, and what covering it costs. */
interface Thing {
  x: number;
  y: number;
  w: number;
  h: number;
  gap: number;
  cost: number;
}

/**
 * How far a point is from a block: less than 0 inside of it, and 0 at its edge.
 */
const off = (px: number, py: number, x: number, y: number, w: number, h: number) =>
  Math.max(Math.abs(px - x) - w / 2, Math.abs(py - y) - h / 2);

/**
 * The points of all lines by the square of the picture they are in, so that a
 * look at one place reads only the points near it and not every line.
 */
function indexOf(tracks: Track[]) {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  let count = 0;
  for (const track of tracks) {
    count += track.length / 2;
    for (let i = 0; i < track.length; i += 2) {
      left = Math.min(left, track[i]);
      right = Math.max(right, track[i]);
      top = Math.min(top, track[i + 1]);
      bottom = Math.max(bottom, track[i + 1]);
    }
  }
  let size = 32;
  while (((right - left) / size + 1) * ((bottom - top) / size + 1) > 1 << 15) size *= 2;
  const columns = Math.floor((right - left) / size) + 1;
  const rows = Math.floor((bottom - top) / size) + 1;
  const square = (x: number, y: number) => Math.floor((y - top) / size) * columns + Math.floor((x - left) / size);
  // Where the points of each square start. They are counted first and then put there.
  const starts = new Uint32Array(columns * rows + 1);
  for (const track of tracks) for (let i = 0; i < track.length; i += 2) starts[square(track[i], track[i + 1]) + 1]++;
  for (let i = 1; i < starts.length; i++) starts[i] += starts[i - 1];
  const next = starts.slice();
  const [xs, ys, owners] = [new Float64Array(count), new Float64Array(count), new Uint8Array(count)];
  tracks.forEach((track, k) => {
    for (let i = 0; i < track.length; i += 2) {
      const at = next[square(track[i], track[i + 1])]++;
      [xs[at], ys[at], owners[at]] = [track[i], track[i + 1], k];
    }
  });
  /** How far each line is from a block, in `least`, for those that come as near as `reach`. */
  return (x: number, y: number, w: number, h: number, reach: number, least: Float64Array) => {
    least.fill(Infinity);
    // A little more, for what is lost in rounding.
    const [across, down] = [w / 2 + reach + 0.01, h / 2 + reach + 0.01];
    const [c0, c1] = [Math.max(0, Math.floor((x - across - left) / size)), Math.min(columns - 1, Math.floor((x + across - left) / size))];
    const [r0, r1] = [Math.max(0, Math.floor((y - down - top) / size)), Math.min(rows - 1, Math.floor((y + down - top) / size))];
    if (c1 < c0) return;
    for (let r = r0; r <= r1; r++)
      for (let i = starts[r * columns + c0]; i < starts[r * columns + c1 + 1]; i++) {
        const far = off(xs[i], ys[i], x, y, w, h);
        if (far < least[owners[i]]) least[owners[i]] = far;
      }
  };
}

/**
 * A place for what each line says: on its line where it was meant to be, or
 * elsewhere along the line, or beside it, or on more lines, whichever is off
 * the boxes, the words and the arrowheads of the picture and hides least of
 * its other lines. The words are cut only where there is no such place. A
 * picture that is sure to be as crowded as `hopeless` says gets no places.
 */
function settleWords(
  nodes: Placed[],
  drafts: Draft[],
  traces: Track[],
  hopeless: (crowded: number) => boolean
): { placed: (Word | undefined)[]; crowded: number } | undefined {
  const said = drafts.flatMap(({ label }, j) => (label ? [j] : []));
  if (!said.length) return { placed: [], crowded: 0 };
  // Words on the line of another would be read as what that one says. In a crowd of lines every place hides some.
  const busy = said.length > crowd;
  const tracks = traces.map((track, j) => (busy && !drafts[j].label ? [] : finer(track)));
  const near = busy ? undefined : indexOf(tracks);
  const distances = new Float64Array(drafts.length);
  const hard = 1000;
  // What no words may cover: the boxes, and the arrowheads as blocks. From the
  // top down, so that a look at one place starts and ends near it.
  const things: Thing[] = [
    ...nodes.map(({ x, y, w, h }): Thing => ({ x, y, w, h, gap: 2, cost: hard })),
    ...drafts.flatMap(({ tip }): Thing[] =>
      tip ? [{ x: tip[0][0] - tip[1][0] * 5, y: tip[0][1] - tip[1][1] * 5, w: 11, h: 11, gap: 0, cost: 100 }] : []
    ),
  ].sort((a, b) => a.y - b.y);
  const tallest = things.reduce((most, { h }) => Math.max(most, h), 0);
  const options = said.map((j) => {
    const [[meantX, meantY], text] = drafts[j].label as [Point, string];
    const track = tracks[j];
    const count = track.length / 2;
    // The place it was meant for comes first. Which way the line goes there is not known.
    const stops = [[meantX, meantY, meantX, meantY, 0]];
    for (let k = 1; k < 14; k++) {
      const i = Math.round((k / 14) * (count - 1));
      const [before, after] = [Math.max(0, i - 2), Math.min(count - 1, i + 2)];
      const [x, y] = [track[2 * i], track[2 * i + 1]];
      stops.push([
        x,
        y,
        track[2 * after] - track[2 * before],
        track[2 * after + 1] - track[2 * before + 1],
        2 + (10 * Math.hypot(x - meantX, y - meantY)) / (count * 5),
      ]);
    }
    const words: Word[] = [];
    for (const form of shapes(text))
      for (const [x, y, dx, dy, far] of stops) {
        const cost = form.cost + far;
        words.push({ form, x, y, cost, beside: false });
        if (!dx && !dy) continue;
        // Beside a line that goes up or down, or over and under one that goes across, clear of it.
        const upright = Math.abs(dy) >= Math.abs(dx) * 0.6;
        const aside = upright
          ? form.w / 2 + Math.min(form.h, (form.h / 2) * Math.abs(dx / dy)) + 4
          : form.h / 2 + Math.min(14, (form.w / 2) * Math.abs(dy / dx)) + 4;
        for (const way of [-1, 1])
          words.push({ form, x: upright ? x + way * aside : x, y: upright ? y : y + way * aside, cost: cost + 8, beside: true });
      }
    return words.sort((a, b) => a.cost - b.cost);
  });
  // What a place costs for the boxes, the arrowheads and the lines, which stay
  // where they are, is worked out once, and only as far as it may still be the best.
  const known: Float64Array[] = options.map((words) => Float64Array.from(words, ({ cost }) => cost));
  const done = options.map((words) => new Uint8Array(words.length));
  const covered = ({ form: { w, h }, x, y }: Word) => {
    // A little more than the farthest that one can be and still touch.
    const reach = (h + tallest) / 2 + 3;
    let [from, to] = [0, things.length];
    while (from < to) {
      const half = (from + to) >> 1;
      if (things[half].y < y - reach) from = half + 1;
      else to = half;
    }
    let cost = 0;
    for (let i = from; i < things.length && things[i].y <= y + reach; i++) {
      const thing = things[i];
      if (Math.abs(x - thing.x) < (w + thing.w) / 2 + thing.gap && Math.abs(y - thing.y) < (h + thing.h) / 2 + thing.gap)
        cost += thing.cost;
    }
    return cost;
  };
  const crossed = (j: number, { form: { w, h }, x, y, beside }: Word) => {
    let own = Infinity;
    if (beside) {
      const track = tracks[j];
      for (let i = 0; i < track.length; i += 2) own = Math.min(own, off(track[i], track[i + 1], x, y, w, h));
    }
    // Beside its line, and not over a bend of it.
    let cost = own < 0 ? 10 : 0;
    if (!near) return cost;
    // Beside its own line, no other may be nearer.
    const reach = beside ? Math.max(0, own) : 0;
    near(x, y, w, h, reach, distances);
    for (let k = 0; k < distances.length; k++) if (k !== j && distances[k] <= reach) cost += 100;
    return cost;
  };
  /** No picture is less crowded than one in which no words are in the way of others. */
  const fewest = () => {
    let sum = 0;
    for (const costs of known) {
      let least = Infinity;
      for (let o = 0; o < costs.length; o++) if (costs[o] < least) least = costs[o];
      sum += Math.floor(least / 100);
    }
    return sum;
  };
  // Each takes the best place that is left, and then again, now that all have one.
  const settled = (order: number[]) => {
    const words: (Word | undefined)[] = said.map(() => undefined);
    const costs: number[] = [];
    for (let turn = 0; turn < (busy ? 2 : 4); turn++) {
      let moved = false;
      for (const i of order) {
        const before = words[i];
        let best: Word | undefined;
        let least = Infinity;
        for (let o = 0; o < options[i].length; o++) {
          const word = options[i][o];
          // They are in order, so none after this one can be better.
          if (word.cost >= least) break;
          let cost = known[i][o];
          if (cost >= least) continue;
          if (!done[i][o]) {
            done[i][o] = 1;
            cost = known[i][o] += covered(word);
          }
          const { form, x, y } = word;
          for (let k = 0; k < words.length && cost < least; k++) {
            const other = words[k];
            if (k === i || !other) continue;
            const { w, h } = other.form;
            if (Math.abs(x - other.x) < (form.w + w) / 2 + 1 && Math.abs(y - other.y) < (form.h + h) / 2 + 1) cost += hard;
          }
          if (cost < least && done[i][o] < 2) {
            done[i][o] = 2;
            const more = crossed(said[i], word);
            known[i][o] += more;
            cost += more;
          }
          if (cost < least) [best, least] = [word, cost];
        }
        words[i] = best;
        costs[i] = least;
        moved ||= best !== before;
      }
      if (!moved || hopeless(fewest())) break;
    }
    return { words, costs, crowded: costs.reduce((sum, cost) => sum + Math.floor(cost / 100), 0) };
  };
  const order = said.map((_, i) => i);
  let last = settled(order);
  const least = fewest();
  if (hopeless(least)) return undefined;
  if (last.crowded > least && !busy) {
    // Those that found no room choose first.
    const again = settled([...order].sort((a, b) => last.costs[b] - last.costs[a]));
    if (again.crowded < last.crowded) last = again;
  }
  const placed: (Word | undefined)[] = [];
  said.forEach((j, i) => (placed[j] = last.words[i]));
  return { placed, crowded: last.crowded };
}

/** Whether a picture at least this wide and this crowded is no better than one that is there. */
type Hopeless = (width: number, crowded: number) => boolean;
/** Move all of it to the top left, and write the paths. */
function settle(nodes: Placed[], drafts: Draft[], hopeless: Hopeless): Picture | undefined {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  const cover = (x: number, y: number, w: number, h: number) => {
    left = Math.min(left, x - w / 2);
    right = Math.max(right, x + w / 2);
    top = Math.min(top, y - h / 2);
    bottom = Math.max(bottom, y + h / 2);
  };
  const width = () => Math.ceil(right + (2 - left) + 2);
  for (const { x, y, w, h } of nodes) cover(x, y, w + 3, h + 3);
  const traces = drafts.map(({ parts }) => trace(parts));
  drafts.forEach(({ tip }, j) => {
    for (let i = 0; i < traces[j].length; i += 2) cover(traces[j][i], traces[j][i + 1], 3, 3);
    if (tip) cover(...tip[0], 9, 9);
  });
  // Its words only make it wider.
  const bare = width();
  if (hopeless(bare, 0)) return undefined;
  const words = settleWords(nodes, drafts, traces, (crowded) => hopeless(bare, crowded));
  if (!words) return undefined;
  const { placed, crowded } = words;
  for (const word of placed) if (word) cover(word.x, word.y, word.form.w, word.form.h);
  const dx = 2 - left;
  const dy = 2 - top;
  const n = (value: number) => String(Math.round(value * 10) / 10);
  const xy = ([x, y]: Point) => n(x + dx) + ' ' + n(y + dy);
  for (const node of nodes) {
    node.x = Math.round((node.x + dx) * 10) / 10;
    node.y = Math.round((node.y + dy) * 10) / 10;
  }
  return {
    width: width(),
    height: Math.ceil(bottom + dy + 2),
    nodes,
    crowded,
    wires: drafts.map(({ parts, tip, label }, j) => {
      const word = placed[j];
      // The line stops inside its arrowhead, which ends in a point.
      const last = parts[parts.length - 1];
      if (tip)
        for (const k of [0, 1]) last[last.length - 2 + k] = Number(last[last.length - 2 + k]) - tip[1][k] * 4;
      const d = parts
        .map(([c, ...values]) => {
          const points: string[] = [];
          for (let i = 0; i < values.length; i += 2) points.push(xy([values[i], values[i + 1]]));
          return c + points.join(' ');
        })
        .join('');
      const head = tip && [
        tip[0],
        ...[1, -1].map((s): Point => [
          tip[0][0] - tip[1][0] * 9 - tip[1][1] * 4.5 * s,
          tip[0][1] - tip[1][1] * 9 + tip[1][0] * 4.5 * s,
        ]),
      ];
      return {
        d,
        head: head?.map(xy).join(' '),
        label: label && word && {
          text: label[1],
          lines: word.form.lines,
          x: Math.round((word.x + dx) * 10) / 10,
          y: Math.round((word.y + dy) * 10) / 10,
          w: word.form.w,
          h: word.form.h,
        },
      };
    }),
  };
}

/** The picture of a graph for a column `space` px wide. */
export function layoutGraph(item: GraphItem, space: number): Picture {
  // Words that are only spaces have no size and no place.
  const p = { ...item, edges: item.edges.map(([from, to, text]) => [from, to, text.trim() && text] as const) };
  const draw = (lines: (boxes: Placed[]) => Draft[], tight = false, hopeless: Hopeless = () => false) => {
    // The boxes of a stack have the width of the column, and room for more words.
    const nodes = p.nodes.map(([text]) => sized(text, tight, p.layout === 'stack' ? 30 : 16));
    return settle(nodes, lines(nodes), hopeless);
  };
  // The first picture whose words all have room, or else the one that is closest to that.
  const first = (pictures: ((hopeless: Hopeless) => Picture | undefined)[], most = Infinity) => {
    let best: Picture | undefined;
    let fewest = Infinity;
    const faults = (width: number, crowded: number) => Math.max(0, width - most) * 100 + crowded;
    for (const make of pictures) {
      const picture = make((width, crowded) => faults(width, crowded) >= fewest);
      const count = picture ? faults(picture.width, picture.crowded) : Infinity;
      if (picture && (!best || count < fewest)) [best, fewest] = [picture, count];
      if (!fewest) break;
    }
    return best as Picture;
  };
  if (p.layout === 'ring') return first([1, 1.25, 1.5].map((grow) => (hopeless) => draw((nodes) => ring(p, nodes, space, grow), false, hopeless)));
  if (p.layout === 'line' || p.layout === 'stack')
    return draw((nodes) => chain(p, nodes, space, p.layout === 'stack')) as Picture;
  // A tree hangs down and a flow runs across. Where that is too wide for the
  // column it closes up first, and turns only when that is not enough. A tree
  // whose children are on the left and on the right never turns.
  const count = p.edges.filter(([, , text]) => text).length;
  const words = count > 0 && count <= crowd;
  const rooms = (p.layout === 'tree' ? (sided(p) ? [true] : [true, false]) : [false, true]).flatMap((down): Room[] => {
    const wide: Room[] = [{ down, tight: false }, { down, tight: true }];
    if (!words || !down) return wide;
    const deep: Room = { down, tight: false, deep: true };
    return [
      wide[0],
      deep,
      { down, tight: false, spread: 'whole' },
      { ...deep, spread: 'whole' },
      { ...deep, spread: 'folded' },
      wide[1],
      { ...deep, tight: true },
      { ...deep, tight: true, spread: 'folded' },
    ];
  });
  const layers = p.layout === 'tree' ? undefined : layered(p);
  return first(
    rooms.map((room) => (hopeless) =>
      draw((nodes) => (layers ? flow(p, nodes, room, space / least - 10, layers) : tree(p, nodes, room)), room.tight, hopeless)
    ),
    space / least
  );
}
