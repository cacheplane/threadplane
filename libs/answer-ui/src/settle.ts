import type { InputValue, ViewItem } from './api';
import { fitRange } from './primitives';
import {
  chartBound,
  fine,
  grain,
  readCode,
  viewChange,
  viewPointer,
  viewPosition,
} from './view/codes';
import { nameOf, placeOf } from './view/match';
import { drawingOf, keyPlaces, reach, travel } from './view/travel';
import type { Frame } from './protocol';

/** An item as the guest wrote it, before validation. */
export type RawItem = ViewItem & { lost?: boolean };
export type RawNode = { type?: string; items?: RawItem[] };
export interface RawUpdate {
  state: unknown;
  indices: number[];
  nodes: RawNode[];
}
/** What the controls held before the one in use began to push them. */
export interface SettleMemory {
  source?: string;
  readonly wanted: Map<string, { value: number; settled: number }>;
}

/** The next round number: 1, 2 or 5 times a power of ten. */
function above(n: number) {
  if (!(n > 0)) return 10;
  const power = 10 ** Math.floor(Math.log10(n) + 1e-9);
  const digit = [1, 2, 5].find((m) => m * power > n * (1 + 1e-9)) ?? 10;
  return Number((digit * power).toPrecision(1));
}
/**
 * Limits for a chart whose values a person can move, where the program names
 * none. The ones on screen stay, so that the scale does not shift under the
 * hand, until the program itself goes past them.
 */
function fitChart(p: RawItem, was?: ViewItem) {
  const own = p.series?.[0]?.[1];
  if (p.change && Array.isArray(own)) {
    const low = Math.min(...own);
    const high = Math.max(...own);
    const { min = Infinity, max = -Infinity } = was ?? {};
    p.min ??= min <= low ? min : low < 0 ? -above(-low) : 0;
    p.max ??= max >= high ? max : above(high);
    fitRange(p)?.fit();
    if (min === p.min && max === p.max) p.step ??= was?.step;
    // Whole numbers stay whole.
    p.step ??= Math.max(
      1 / grain,
      above((p.max - p.min) / 200),
      [...own, p.min, p.max].every(Number.isInteger) ? 1 : 0
    );
    if (Math.max(-p.min, p.max) <= chartBound) return;
  }
  delete p.change;
  delete p.total;
  delete p.min;
  delete p.max;
  delete p.step;
}

/**
 * Widen every range that does not contain its own value. `previous` holds the
 * same nodes as they were last shown.
 */
export function fitRanges(
  nodes: RawNode[],
  previous: readonly (Frame['nodes'][number] | undefined)[] = []
) {
  let changed = false;
  for (const [n, node] of nodes.entries()) {
    if (node.type !== 'view' || !Array.isArray(node.items)) continue;
    const before = previous[n];
    const old = before?.type === 'view' ? before.items : [];
    for (const [i, p] of node.items.entries()) {
      if (p.tag === 'chart') {
        fitChart(p, old[placeOf(node.items, i, old) ?? -1]);
        changed = true;
      }
      const range = fitRange(p);
      range?.fit();
      for (const way of [p.dragX, p.dragY])
        if (Array.isArray(way) && way.length === 2 && way[0] > way[1]) {
          way.reverse();
          changed = true;
        }
      // A note from the guest to this host. It is not part of the frame.
      const { lost } = p;
      delete p.lost;
      changed ||= !!range || lost !== undefined;
    }
  }
  return changed;
}

// Values travel in thousandths. Round toward the inside of the range, so that
// what is left over never turns negative.
function clamp(low: number, high: number, at: number) {
  if (at >= low && at <= high) return at;
  // Past what travels in thousandths a limit is whole, and travels as it is.
  const edge = at > high ? high : low;
  if (Math.abs(edge) > fine) return edge;
  const inner =
    at > high
      ? Math.floor(high * grain + 1e-6) / grain
      : Math.ceil(low * grain - 1e-6) / grain;
  return inner < low || inner > high ? edge : inner;
}

const shapePlace = (p: ViewItem) => [p.cx ?? p.x ?? 0, p.cy ?? p.y ?? 0];

/**
 * Hand the guest one edit. The host knows where a draggable shape is, so it
 * keeps every place inside the limits of the shape and turns a key into a
 * place. For a key it asks further and further out until the shape itself
 * goes that way. Each try starts from the same state and only the last one
 * stays, so whatever else the handler does happens once. `again` allows each
 * the work of a drag. The result is empty for a key with nowhere to go.
 */
export function applyEdit(
  graph: {
    edit(index: number, code: InputValue, tried?: Set<string>): string;
    keep(): void;
    undo(): void;
    restore(): void;
  },
  node: Frame['nodes'][number] | undefined,
  index: number,
  code: InputValue,
  again: () => void
): string {
  const items =
    node?.type === 'view' && typeof code === 'number' && code > 0
      ? node.items
      : [];
  const at = viewPosition(code);
  const item = items[at];
  const { key, point } = readCode(code);
  if (!item?.drag || (key && item.keyboard)) return graph.edit(index, code);
  const route = travel(item, drawingOf(items, at));
  const to = ([x, y]: readonly [number, number]) =>
    viewPointer(at, 'move', x, y);
  if (point) return graph.edit(index, to(reach(route, point)));
  const places = key && keyPlaces(route, key);
  if (!places) return '';
  const { way, lines } = places;
  const [x, y] = shapePlace(item);
  const tried = new Set(['']);
  graph.keep();
  for (let i = 0; lines.some((line) => i < line.length); i++)
    for (const line of lines) {
      if (!line[i]) continue;
      again();
      const json = graph.edit(index, to(line[i]), tried);
      if (!json) continue;
      const raw = JSON.parse(json) as RawUpdate;
      const now = raw.nodes[raw.indices.indexOf(index)]?.items;
      const shape = now ? now[placeOf(items, at, now) ?? at] : item;
      // Dropped somewhere it is no longer a shape to drag.
      if (!shape?.drag) return json;
      const [toX, toY] = shapePlace(shape);
      if ((toX - x) * way[0] + (toY - y) * way[1] > 1e-6) return json;
      graph.undo();
      // It went another way, and further out it would only go further.
      if (Math.hypot(toX - x, toY - y) > 1e-6) line.length = 0;
    }
  if (tried.size > 1) {
    again();
    graph.restore();
  }
  return '';
}

/**
 * One control can move the limits of another past its value, or take away the
 * option it had. Do what the person would have to do next: set it to the
 * nearest value it allows, through its own handler, so every formula follows.
 * While the person keeps using the same control, a value that was pushed comes
 * back as far as it can. Typing 600000 passes through 6, and a drag may go
 * down and up again.
 */
export function settle(
  raw: RawUpdate,
  previous: Frame,
  memory: SettleMemory,
  index: number,
  code: InputValue,
  edit: (index: number, code: number) => RawUpdate
) {
  const sourceNode = previous.nodes[index];
  const used =
    sourceNode?.type === 'view'
      ? sourceNode.items[viewPosition(code)]
      : undefined;
  const item =
    typeof code !== 'number' || code < 0 || used?.drag ? used : undefined;
  const source = item && index + nameOf(item);
  if (!source || memory.source !== source) memory.wanted.clear();
  memory.source = source;
  const offered = new Set<string>();
  function next():
    | [node: number, item: number, value: number, key: string]
    | undefined {
    for (const [n, node] of raw.nodes.entries()) {
      if (node.type !== 'view' || !Array.isArray(node.items)) continue;
      const at = raw.indices[n];
      for (const [i, p] of node.items.entries()) {
        const picks = p.tag === 'select' || p.tag === 'choice';
        if (p.disabled || (!picks && p.tag !== 'input')) continue;
        const key = at + nameOf(p);
        if (key === source || offered.has(key)) continue;
        if (picks) {
          // Only a choice the answer still holds but no longer offers. One it
          // cleared on purpose stays clear.
          const old = previous.nodes[at];
          const was =
            old?.type === 'view'
              ? old.items.find((q) => nameOf(q) === nameOf(p))
              : undefined;
          if (p.lost && (was?.value ?? -1) >= 0) return [at, i, 0, key];
          continue;
        }
        const { min, max, value } = p;
        if (min === undefined || max === undefined || value === undefined)
          continue;
        let wanted = memory.wanted.get(key);
        // The answer gave it a value of its own since.
        if (wanted && wanted.settled !== value) {
          memory.wanted.delete(key);
          wanted = undefined;
        }
        const goal = clamp(min, Math.max(min, max), wanted?.value ?? value);
        if (goal === value) continue;
        if (!wanted) memory.wanted.set(key, { value, settled: value });
        return [at, i, goal, key];
      }
    }
    return undefined;
  }
  let changed = false;
  // Each control is offered a value once, and a view cannot hold more state.
  for (let turn = 0; turn < 32; turn++) {
    const offer = next();
    if (!offer) break;
    const [at, i, goal, key] = offer;
    offered.add(key);
    const update = edit(at, viewChange(i, goal));
    const merged = new Map(raw.indices.map((n, k) => [n, raw.nodes[k]]));
    update.indices.forEach((n, k) => merged.set(n, update.nodes[k]));
    raw.state = update.state;
    raw.indices = [...merged.keys()].sort((a, b) => a - b);
    raw.nodes = raw.indices.map((n) => merged.get(n) as RawNode);
    const now = merged.get(at)?.items?.find((q) => at + nameOf(q) === key);
    const wanted = memory.wanted.get(key);
    if (wanted && now?.value !== undefined) wanted.settled = now.value;
    changed = true;
  }
  return changed;
}
