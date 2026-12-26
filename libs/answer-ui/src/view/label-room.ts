// Names go where they have room: on a thing, beside it or on a line of their
// own. That depends on how wide the page draws them, which only the page knows.

/**
 * How wide the words of an element are drawn, in pixels. A page that lays
 * nothing out, such as one in a test or one not shown yet, gets about what
 * letters of that size take.
 */
export const widthOf = (el: HTMLElement, size = 13) =>
  el.offsetWidth || Math.ceil((el.textContent ?? '').length * size * 0.56);

interface Fitted {
  place: (width: number) => void;
  width: number;
}
const fitted = new WeakMap<HTMLElement, Fitted>();

/**
 * Lay names out for the width of `el`, now and whenever that changes. A later
 * call for the same element replaces what is laid out. The first time is on a
 * phone's width where the page has none yet.
 */
export function fitTo(el: HTMLElement, place: (width: number) => void) {
  const real = el.clientWidth;
  const width = real || 320;
  const known = fitted.get(el);
  if (known) {
    known.place = place;
    known.width = real;
    return place(width);
  }
  // One that has no width yet is laid out again as soon as it has, whatever that is.
  const state = { place, width: real };
  fitted.set(el, state);
  place(width);
  if (typeof ResizeObserver === 'undefined') return;
  const watch = new ResizeObserver(() => {
    // It has left the page.
    if (!el.isConnected) {
      fitted.delete(el);
      return watch.disconnect();
    }
    const now = el.clientWidth;
    if (!now || now === state.width) return;
    state.width = now;
    state.place(now);
  });
  watch.observe(el);
}

/**
 * How one of many is laid out. It writes, and yields before it reads what the
 * page made of that, and yields again before it writes. So the first turn
 * writes, the second one reads, the third one writes, and so on to the end.
 */
export type Turns = Generator<undefined, void, void>;
interface Shared {
  readonly el: HTMLElement;
  place: (width: number) => Turns;
  /** The width it is laid out for, or 0 where the page had none yet. */
  width: number;
  watched?: boolean;
}
/** What is known of each element. It goes when the element does. */
const shared = new WeakMap<HTMLElement, Shared>();
/** What is drawn now, and the elements of it that wait to be laid out. */
let drawing: { readonly block: Element; readonly waiting: Set<Shared> } | undefined;

/**
 * Every one takes its first turn, then every one its second. A page works out
 * its layout when it is read after a write, so one after another would cost a
 * layout each, and the longer the page is the longer each of them takes.
 */
function takeTurns(all: readonly Shared[]) {
  let going = all.map((one) => one.place(one.width || 320));
  while (going.length) going = going.filter((turns) => !turns.next().done);
}
/**
 * What to watch in each block, by one observer that tells about all of it at
 * once. It holds on to nothing: an element that left the page for good can go,
 * and one that comes back in another place is laid out for the room there.
 */
const watches = new WeakMap<Element, (one: Shared) => void>();
function watch() {
  const all = new Set<WeakRef<HTMLElement>>();
  const observer = new ResizeObserver(() => {
    const changed: Shared[] = [];
    for (const ref of all) {
      const el = ref.deref();
      const one = el && shared.get(el);
      if (!one) {
        all.delete(ref);
        continue;
      }
      const now = one.el.clientWidth;
      if (!now || now === one.width) continue;
      one.width = now;
      changed.push(one);
    }
    takeTurns(changed);
  });
  return (one: Shared) => {
    one.watched = true;
    all.add(new WeakRef(one.el));
    observer.observe(one.el);
  };
}
function layOut(block: Element, all: readonly Shared[]) {
  for (const one of all) one.width = one.el.clientWidth;
  takeTurns(all);
  if (typeof ResizeObserver === 'undefined' || typeof WeakRef === 'undefined') return;
  let add = watches.get(block);
  if (!add) watches.set(block, (add = watch()));
  for (const one of all) if (!one.watched) add(one);
}

/**
 * Draw a block. What is in it and waits for its layout gets that at the end,
 * all of it together, before the page is shown. A block inside of another one
 * is a part of that.
 */
export function drawTogether(block: Element, draw: () => void) {
  if (drawing) return draw();
  const { waiting } = (drawing = { block, waiting: new Set<Shared>() });
  try {
    draw();
  } finally {
    drawing = undefined;
    if (waiting.size) layOut(block, [...waiting]);
  }
}
/**
 * As `fitTo`, for an element that an answer may have hundreds of. It is laid
 * out in turns with the others of its block, at the end of `drawTogether`.
 */
export function fitTogether(el: HTMLElement, place: (width: number) => Turns) {
  let one = shared.get(el);
  if (one) one.place = place;
  else shared.set(el, (one = { el, place, width: 0 }));
  if (drawing) drawing.waiting.add(one);
  else layOut(el, [one]);
}

/**
 * Lanes for names under a scale, so that none covers another. Each name is
 * centered at `at` pixels of `room` and stops at the ends, so it never leaves
 * the scale. One that finds no lane gets -1.
 */
export function lanesFor(
  names: readonly { readonly at: number; readonly width: number }[],
  room: number,
  most = 4,
  gap = 6
) {
  const ends: number[] = [];
  const lanes = names.map(() => -1);
  const order = names.map((_, i) => i).sort((a, b) => names[a].at - names[b].at);
  for (const i of order) {
    const width = Math.min(room, names[i].width);
    const left = Math.max(0, Math.min(room - width, names[i].at - width / 2));
    for (let lane = 0; lane < most; lane++) {
      if (ends[lane] !== undefined && left < ends[lane] + gap) continue;
      ends[lane] = left + width;
      lanes[i] = lane;
      break;
    }
  }
  return lanes;
}

/**
 * Where names stand side by side on one line under a scale: each touches its
 * own place, `at` pixels of `room`, and is centered there where the others
 * let it. Without room for all of them there is no such line.
 */
export function inLine(names: readonly { readonly at: number; readonly width: number }[], room: number, gap = 8): number[] | undefined {
  const order = names.map((_, i) => i).sort((a, b) => names[a].at - names[b].at);
  const last = (i: number) => room - names[i].width;
  // As far to the right as each may go, from the last one back.
  const most: number[] = [];
  let edge = Infinity;
  for (const i of [...order].reverse()) {
    most[i] = Math.min(last(i), Math.max(0, names[i].at - 6), edge - names[i].width);
    edge = most[i] - gap;
  }
  const lefts: number[] = [];
  let taken = 0;
  for (const i of order) {
    const { at, width } = names[i];
    const least = Math.max(taken, Math.min(last(i), at + 6 - width));
    if (least > most[i] + 1e-6) return undefined;
    lefts[i] = Math.min(most[i], Math.max(least, at - width / 2));
    taken = lefts[i] + width + gap;
  }
  return lefts;
}

/** As many children as there are things to draw. Those that stay are the elements they were. */
export function several<E extends Element>(parent: Element, count: number, make: () => E) {
  while (parent.children.length > count) parent.lastElementChild?.remove();
  while (parent.children.length < count) parent.append(make());
  return Array.from(parent.children) as E[];
}
