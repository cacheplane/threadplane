import type { GraphItem } from './graph.js';

// Where the nodes and the lines of a graph go. Only numbers: no page is
// needed, so the same picture comes out in every browser and in a test.

/** The size of the words on a node and on a line, in units of the picture. */
export const nodeText = 13;
export const edgeText = 12;
/** Words are never drawn below 11 px, so a picture shrinks this far and no further. */
export const least = 11 / edgeText;
const lineHeight = 16;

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
  /** What the line says, the middle of that and its width. */
  label?: { text: string; x: number; y: number; w: number };
}
export interface Picture {
  width: number;
  height: number;
  nodes: Placed[];
  wires: Wire[];
}
type Part = [string, ...number[]];
/** A line before the picture has its place: commands, where it ends and which way, and its words. */
interface Draft {
  parts: Part[];
  tip?: [Point, Point];
  label?: [at: Point, text: string, others?: Point[]];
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
/** What a line says, short enough to sit on it. */
const short = (text: string) => {
  const letters = Array.from(text);
  return letters.length > 24 ? letters.slice(0, 23).join('').trimEnd() + '…' : text;
};
const labelWidth = (text: string) => (text ? Math.ceil(wide(short(text), edgeText)) + 10 : 0);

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
    // The middle, or the nearest place along the line that is free.
    label: text ? [on((t0 + t1) / 2), text, [0.36, 0.64, 0.25, 0.75].map((t) => on(t0 + (t1 - t0) * t))] : undefined,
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
    label: text ? [at(0, ux ? 24 + labelWidth(text) / 2 : 30), text] : undefined,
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
function rising(values: number[]) {
  const runs: { sum: number; count: number }[] = [];
  for (const value of values) {
    let run = { sum: value, count: 1 };
    for (let last = runs[runs.length - 1]; last && last.sum / last.count > run.sum / run.count; last = runs[runs.length - 1]) {
      run = { sum: last.sum + run.sum, count: last.count + run.count };
      runs.pop();
    }
    runs.push(run);
  }
  return runs.flatMap(({ sum, count }) => Array.from({ length: count }, () => sum / count));
}

/**
 * A tidy tree: every node is centered over its children and no two subtrees
 * touch. `down` puts the root at the top, and otherwise at the left.
 */
function tree(
  p: GraphItem,
  boxes: Placed[],
  down: boolean,
  tight: boolean
): Draft[] {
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
  const across = (i: number) => (down ? boxes[i].w : boxes[i].h);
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
  const room: number[] = [];
  all.forEach((i) => (levels[depth[i]] = Math.max(levels[depth[i]] ?? 0, deep(i))));
  for (const [j, [parent]] of limbs) {
    const said = labelWidth(p.edges[j][2]);
    if (said) room[depth[parent]] = Math.max(room[depth[parent]] ?? 0, down ? 46 : said * 1.4 + 22);
  }
  const starts: number[] = [];
  levels.reduce((at, size, d) => {
    starts[d] = at;
    return at + size + Math.max(down ? (tight ? 24 : 30) : tight ? 22 : 34, room[d] ?? 0);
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
      label: text ? [between(start, end, 0.62), text] : undefined,
    };
  });
}

/**
 * Layers by the longest way from a source, each in the order that crosses
 * fewest lines. `down` stacks the layers, and otherwise they go left to right.
 */
function flow(
  p: GraphItem,
  boxes: Placed[],
  down: boolean,
  tight: boolean,
  most: number
): Draft[] {
  const n = boxes.length;
  const arrows = p.directed !== false;
  const outs: number[][] = boxes.map(() => []);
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
  const all = boxes.map((_, i) => i);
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
  let layers: number[][] = [];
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
      for (const [i, a] of lines.entries())
        for (const b of lines.slice(i + 1)) if ((a[0] - b[0]) * (a[1] - b[1]) < 0) count++;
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
  layers = best;
  const size = (v: number) => (v >= n ? 0 : down ? boxes[v].w : boxes[v].h);
  // Side by side in a flow that runs across, two nodes whose lines say
  // something leave those words a line of their own each.
  const wordy = new Set(p.edges.flatMap(([from, to, text]) => (text ? [from, to] : [])));
  const apart = (a: number, b: number) =>
    (size(a) + size(b)) / 2 +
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
  const pull = (layer: number[], ...sides: number[][][]) => {
    let at = 0;
    const offsets = layer.map((v, i) => (at += i ? apart(layer[i - 1], v) : 0));
    const wanted = layer.map((v, i) => {
      const joined = sides.flatMap((side) => side[v]);
      return (joined.length ? mean(joined.map((u) => along[u])) : along[v]) - offsets[i];
    });
    rising(wanted).forEach((place, i) => (along[layer[i]] = place + offsets[i]));
  };
  for (let turn = 0; turn < 6; turn++) {
    for (let l = 1; l < layers.length; l++) pull(layers[l], above);
    for (let l = layers.length - 2; l >= 0; l--) pull(layers[l], below);
  }
  for (const layer of layers) pull(layer, above, below);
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
    const said = labelWidth(p.edges[j][2]);
    if (!said || !chain.length) return;
    const gap = ranks[chain[middle(chain)]];
    room[gap] = Math.max(room[gap], down ? 46 : said * 1.4 + 22);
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
    const beside = side * (down ? labelWidth(text) / 2 + 6 : 13);
    const said = (at: number): Point => {
      const [x, y] = [on(0, c1x, c2x, at), on(1, c1y, c2y, at)];
      return down ? [x + beside, y] : [x, y + beside];
    };
    // Its place, or the nearest one along the line that is free.
    const others = [0.5, 0.34, 0.66, 0.22, 0.78].filter((at) => at !== t).map(said);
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
      label: text ? [said(side ? 0.5 : t), text, others] : undefined,
    };
  });
}

/** The nodes round an oval, as wide as the column and as tall as they need. */
function ring(p: GraphItem, boxes: Placed[], space: number): Draft[] {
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
  let ry = Math.max(44, (tallest + 20 + (said ? 40 : 0)) / (2 * half), (n === 2 ? rx : Math.min(round, rx * 1.5)) * (said ? 0.85 : 0.7));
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
    const said = Math.max(0, ...joins[i].map((j) => labelWidth(p.edges[j][2])));
    if (upright) return joins[i].length ? (said ? 42 : 26) : 4;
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

/** Every point a line passes, near enough. */
function* trace(parts: Part[]): Generator<Point> {
  let from: Point = [0, 0];
  for (const [c, ...values] of parts) {
    const points: Point[] = [from];
    for (let i = 0; i < values.length; i += 2) points.push([values[i], values[i + 1]]);
    for (let step = c === 'M' ? 8 : 1; step <= 8; step++) {
      // De Casteljau: a line, or a curve with one or two points that pull it.
      let level = points;
      while (level.length > 1) level = level.slice(1).map((point, i) => between(level[i], point, step / 8));
      yield level[0];
    }
    from = points[points.length - 1];
  }
}

/** Move all of it to the top left, and write the paths. */
function settle(nodes: Placed[], drafts: Draft[]): Picture {
  const xs: number[] = [];
  const ys: number[] = [];
  const cover = (x: number, y: number, w = 0, h = 0) => {
    xs.push(x - w / 2, x + w / 2);
    ys.push(y - h / 2, y + h / 2);
  };
  for (const { x, y, w, h } of nodes) cover(x, y, w + 3, h + 3);
  // What a line says moves along it, off the boxes and the words of other lines.
  const taken = nodes.map(({ x, y, w, h }) => [x, y, w + 6, h + 6]);
  for (const { label } of drafts) {
    if (!label) continue;
    const [w, h] = [labelWidth(label[1]), 18];
    const free = ([x, y]: Point) =>
      !taken.some(([ox, oy, ow, oh]) => Math.abs(x - ox) < (w + ow) / 2 && Math.abs(y - oy) < (h + oh) / 2);
    label[0] = [label[0], ...(label[2] ?? [])].find(free) ?? label[0];
    taken.push([...label[0], w + 2, h + 2]);
  }
  for (const { parts, tip, label } of drafts) {
    for (const [x, y] of trace(parts)) cover(x, y, 3, 3);
    if (tip) cover(...tip[0], 9, 9);
    if (label) cover(...label[0], labelWidth(label[1]), 18);
  }
  const dx = 2 - Math.min(...xs);
  const dy = 2 - Math.min(...ys);
  const n = (value: number) => String(Math.round(value * 10) / 10);
  const xy = ([x, y]: Point) => n(x + dx) + ' ' + n(y + dy);
  for (const node of nodes) {
    node.x = Math.round((node.x + dx) * 10) / 10;
    node.y = Math.round((node.y + dy) * 10) / 10;
  }
  return {
    width: Math.ceil(Math.max(...xs) + dx + 2),
    height: Math.ceil(Math.max(...ys) + dy + 2),
    nodes,
    wires: drafts.map(({ parts, tip, label }) => {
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
        label: label && {
          text: short(label[1]),
          x: Math.round((label[0][0] + dx) * 10) / 10,
          y: Math.round((label[0][1] + dy) * 10) / 10,
          w: labelWidth(label[1]),
        },
      };
    }),
  };
}

/** The picture of a graph for a column `space` px wide. */
export function layoutGraph(p: GraphItem, space: number): Picture {
  const draw = (lines: (boxes: Placed[]) => Draft[], tight = false) => {
    // The boxes of a stack have the width of the column, and room for more words.
    const nodes = p.nodes.map(([text]) => sized(text, tight, p.layout === 'stack' ? 30 : 16));
    return settle(nodes, lines(nodes));
  };
  if (p.layout === 'ring') return draw((nodes) => ring(p, nodes, space));
  if (p.layout === 'line' || p.layout === 'stack')
    return draw((nodes) => chain(p, nodes, space, p.layout === 'stack'));
  // A tree hangs down and a flow runs across. Where that is too wide for the
  // column it closes up first, and turns only when that is not enough.
  let best: Picture | undefined;
  for (const down of p.layout === 'tree' ? [true, false] : [false, true])
    for (const tight of [false, true]) {
      const picture = draw(
        (nodes) => (p.layout === 'tree' ? tree(p, nodes, down, tight) : flow(p, nodes, down, tight, space / least - 10)),
        tight
      );
      if (picture.width <= space / least) return picture;
      if (!best || picture.width < best.width) best = picture;
    }
  return best as Picture;
}
