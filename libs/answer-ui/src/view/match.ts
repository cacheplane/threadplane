import type { ViewItem } from '../api.js';

// One idea of identity for the renderer, the edit queue and the guest host:
// an item is known by what it is and what it is called, not by its place.
const interactive = (p: ViewItem) =>
  p.tag === 'input' ||
  p.tag === 'select' ||
  p.tag === 'choice' ||
  // Open or closed, as the reader left it.
  p.tag === 'details' ||
  !!p.pointer ||
  !!p.keyboard ||
  !!p.drag ||
  (p.tag === 'chart' && !!p.change) ||
  // A mark to move: on a chart, a row of a table to press, a part of a
  // string, a message, a step, or a place on a timeline or a plot.
  !!p.scrub ||
  // A list of steps to tick, a needle to turn and the steps of a player, and
  // a graph with nodes or cells to press.
  (['steps', 'compass', 'player'].includes(p.tag) && !!p.change) ||
  (['graph', 'cells'].includes(p.tag) && !!p.press);
const holder = (p: ViewItem) =>
  ['stack', 'row', 'box', 'grid', 'svg', 'details', 'g'].includes(p.tag);
/**
 * Work once for each object and remember it. Every control of a frame asks
 * about all the others, and a clock can send such frames without a pause.
 * An item never changes its name, and a list never changes its items.
 */
function once<K extends object, V>(work: (key: K) => V) {
  const known = new WeakMap<K, V>();
  return (key: K): V => {
    let value = known.get(key);
    if (value === undefined) known.set(key, (value = work(key)));
    return value;
  };
}
export const nameOf = once((p: ViewItem) =>
  JSON.stringify([
    p.tag,
    p.type ?? (p.tag === 'box' && p.press ? 'button' : ''),
    p.label ?? (p.tag === 'button' ? p.text : '') ?? '',
  ])
);

/** How much of two names is the same at either end, from 0 to 1. */
function likeness(p: ViewItem, q: ViewItem) {
  const [a, b] = [p, q].map((item) => item.label ?? item.text ?? '');
  const least = Math.min(a.length, b.length);
  let head = 0;
  while (head < least && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < least - head && a.at(-1 - tail) === b.at(-1 - tail)) tail++;
  return (head + tail) / Math.max(a.length, b.length, 1);
}

const wordsOf = once((p: ViewItem) => nameOf(p).replace(/[\d.,\s-]+/g, ' '));

/** The places in a list by what `of` says of the item there. */
const placesBy = (of: (p: ViewItem) => string) =>
  once((items: readonly ViewItem[]) => {
    const places = new Map<string, number[]>();
    items.forEach((p, i) => {
      const same = places.get(of(p));
      if (same) same.push(i);
      else places.set(of(p), [i]);
    });
    return places;
  });
const byName = placesBy(nameOf);
const byWords = placesBy(wordsOf);

/** The place of item `at` in another list, if its name is unique in both. */
export function placeOf(
  from: readonly ViewItem[],
  at: number,
  to: readonly ViewItem[]
): number | undefined {
  const item = from[at];
  if (!item) return undefined;
  const name = nameOf(item);
  const twins = (items: readonly ViewItem[]) => byName(items).get(name) ?? [];
  const there = twins(to);
  if (there.length === 1 && twins(from).length === 1) return there[0];
  // A label with the value or a count in it changes with every edit.
  if (!there.length && /\d/.test(item.label ?? '')) {
    const words = wordsOf(item);
    if (from.length === to.length && words === wordsOf(to[at])) return at;
    const alike = (items: readonly ViewItem[]) =>
      byWords(items).get(words) ?? [];
    const now = alike(to);
    if (now.length === 1 && alike(from).length === 1) return now[0];
  }
  // Several share the name. Only an unmoved list keeps them apart.
  return there.length === twins(from).length
    ? there[twins(from).indexOf(at)]
    : undefined;
}

function childrenOf(items: readonly ViewItem[]) {
  const lists = new Map<number, number[]>([[-1, []]]);
  const open: number[] = [];
  items.forEach((p, i) => {
    open.length = p.depth;
    lists.get(open[p.depth - 1] ?? -1)?.push(i);
    open.push(i);
    if (holder(p)) lists.set(i, []);
  });
  return lists;
}

/**
 * For each new item, the old item it continues, or -1. Pairs keep their
 * order and their parent, so an element never has to move in the page. That
 * matters: even a short absence ends a drag, closes a list and loses the
 * caret of a field.
 */
export function matchItems(
  before: readonly ViewItem[],
  after: readonly ViewItem[]
): number[] {
  if (
    before.length === after.length &&
    before.every(
      (p, i) => p.depth === after[i].depth && nameOf(p) === nameOf(after[i])
    )
  )
    return after.map((_, i) => i);
  const result = after.map(() => -1);
  const names = [before, after].map((items) => items.map(nameOf));
  const known = [before, after].map(
    (items, side) =>
      new Set(names[side].filter((_, i) => interactive(items[i])))
  );
  const trees = [childrenOf(before), childrenOf(after)];
  /** The controls anywhere inside a container. */
  const inside = [before, after].map((items, side) => {
    const sets: Set<string>[] = [];
    return (i: number) => {
      if (sets[i]) return sets[i];
      const found = (sets[i] = new Set<string>());
      for (
        let k = i + 1;
        k < items.length && items[k].depth > items[i].depth;
        k++
      )
        if (interactive(items[k]) || items[k].press) found.add(names[side][k]);
      return found;
    };
  });
  function weight(a: number, b: number) {
    const [p, q] = [before[a], after[b]];
    if (p.tag !== q.tag || p.type !== q.type) return 0;
    // A card that can be pressed is another element.
    if (p.tag === 'box' && p.press !== q.press) return 0;
    if (holder(p)) {
      const others = inside[1](b);
      let shared = 0;
      for (const name of inside[0](a)) if (others.has(name)) shared++;
      return 1 + 16 * shared + (interactive(p) && p.label === q.label ? 8 : 0);
    }
    if (names[0][a] === names[1][b])
      return interactive(p) ? 16 : p.text === q.text ? 3 : 2;
    // A control must not turn into another one of the same answer. One whose
    // label merely changed, such as a label with a number in it, is the same.
    if (interactive(p) || interactive(q))
      return known[1].has(names[0][a]) || known[0].has(names[1][b])
        ? 0
        : 1 + 3 * likeness(p, q);
    return 1;
  }
  function pair(oldParent: number, newParent: number) {
    const a = trees[0].get(oldParent) ?? [];
    const b = trees[1].get(newParent) ?? [];
    const w = a.map((i) => b.map((k) => weight(i, k)));
    const best = Array.from({ length: a.length + 1 }, () =>
      new Array<number>(b.length + 1).fill(0)
    );
    for (let i = a.length - 1; i >= 0; i--)
      for (let k = b.length - 1; k >= 0; k--)
        best[i][k] = Math.max(
          best[i + 1][k],
          best[i][k + 1],
          w[i][k] ? w[i][k] + best[i + 1][k + 1] : 0
        );
    for (let i = 0, k = 0; i < a.length && k < b.length; ) {
      if (w[i][k] && best[i][k] === w[i][k] + best[i + 1][k + 1]) {
        result[b[k]] = a[i];
        if (holder(before[a[i]])) pair(a[i], b[k]);
        i++;
        k++;
      } else if (best[i][k] === best[i + 1][k]) i++;
      else k++;
    }
  }
  pair(-1, -1);
  return result;
}

/**
 * Two names begin or end with the same word. Those of buttons begin with it:
 * "Next page" and "Previous page" are two buttons, not one.
 */
function akin(p: ViewItem, q: ViewItem) {
  const [a, b] = [p, q].map(
    (item) =>
      (item.label ?? item.text ?? '').match(
        item.press ? /\p{L}+/gu : /[\p{L}\p{N}]+/gu
      ) ?? []
  );
  return !!a.length && (a[0] === b[0] || (!p.press && a.at(-1) === b.at(-1)));
}

const kindOf = (p: ViewItem) => p.tag + ' ' + p.type;
/** By kind, the places of the items with a name the other list does not have. */
function renamed(items: readonly ViewItem[], others: readonly ViewItem[]) {
  const places = new Map<string, number[]>();
  items.forEach((p, i) => {
    if (byName(others).has(nameOf(p))) return;
    const kind = kindOf(p);
    places
      .set(kind, places.get(kind) ?? [])
      .get(kind)
      ?.push(i);
  });
  return places;
}

/** What became of one list in the next, asked for each of its controls. */
const compare = (from: readonly ViewItem[], to: readonly ViewItem[]) => ({
  to,
  pairs: matchItems(from, to),
  gone: renamed(from, to),
  come: renamed(to, from),
});
const compared = new WeakMap<readonly ViewItem[], ReturnType<typeof compare>>();
function changesOf(from: readonly ViewItem[], to: readonly ViewItem[]) {
  let entry = compared.get(from);
  if (entry?.to !== to) {
    entry = compare(from, to);
    compared.set(from, entry);
  }
  return entry;
}

/** What a control holds, but for the words of a text field. */
const held = ({ value, checked, series }: ViewItem) =>
  JSON.stringify([value, checked, series?.[0]?.[1]]);

/**
 * The place of the control at `at` in the next list, for an edit that is on
 * its way to it. The page keeps a control whose label merely changed, and the
 * edit follows it there when that is plainly what happened: `known` says so,
 * or its names share a word that no other control has as much of. An edit
 * never goes to one that was there before, nor to one that holds something
 * else although the person did not just use it. A press may do anything, so
 * it needs the only button that changed.
 */
export function keptPlace(
  from: readonly ViewItem[],
  at: number,
  to: readonly ViewItem[],
  /** Whether the frame answers an edit of this very control. */
  used = false,
  known?: (item: ViewItem) => boolean
): number | undefined {
  const place = placeOf(from, at, to);
  const item = from[at];
  if (place !== undefined || !item || !(interactive(item) || item.press))
    return place;
  const changes = changesOf(from, to);
  const gone = changes.gone.get(kindOf(item)) ?? [];
  const come = changes.come.get(kindOf(item)) ?? [];
  const next = changes.pairs.indexOf(at);
  if (!gone.includes(at) || !come.includes(next)) return undefined;
  if (known?.(to[next])) return next;
  if (!akin(item, to[next])) return undefined;
  if (item.press && gone.length + come.length > 2) return undefined;
  if (!used && held(item) !== held(to[next])) return undefined;
  const best = likeness(item, to[next]);
  return come.every((i) => i === next || likeness(item, to[i]) < best) &&
    gone.every((i) => i === at || likeness(from[i], to[next]) < best)
    ? next
    : undefined;
}
