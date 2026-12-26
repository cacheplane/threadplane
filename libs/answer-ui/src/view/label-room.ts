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
