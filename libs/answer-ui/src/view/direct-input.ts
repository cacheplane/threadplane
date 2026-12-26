import type { PointerPhase, ViewItem } from '../api.js';
import { chartHandles } from './chart.js';
import {
  isPageKey,
  stepBase,
  viewChart,
  viewKey,
  viewKeys,
  viewPointer,
} from './codes.js';
import { drawnItem, endHold, holdShape, tellHold } from './motion.js';
import { drawingOf, keyPlaces, reach, travel } from './travel.js';

type Drag = {
  id: number;
  index: number;
  el: Element;
  tag: string;
  label?: string;
  x: number;
  y: number;
  grab?: Grab;
};
/** An item of the frame on the page now, which is not the one of the press. */
type Place = readonly [items: readonly ViewItem[], index: number];
/** What a held shape or chart value sends for the distance the pointer went. */
type Grab = {
  code(place: Place, dx: number, dy: number): number | undefined;
  /** A press alone changes nothing until it moves or is let go. */
  started: boolean;
  /** The page may scroll up and down under a finger here. */
  readonly scrolls?: boolean;
  /** What the pointer would have to send for the place the answer has. */
  now?(place: Place): number;
  last?: number;
};
const active = new WeakMap<HTMLElement, Drag>();
/** What the person holds here. It follows the pointer and nothing else. */
export const heldShape = (host: HTMLElement) => active.get(host)?.el;
/** Less than this is an unsteady hand, in pixels. */
const TREMBLE = 3;
/** A finger that went further than this did not tap. */
const TAP = 10;
/** Half of a comfortable target for a finger. */
const FINGER = 22;

/**
 * The shape to pick up at a point, also when something is drawn over it, or
 * for a finger the nearest beside it.
 */
function shapeAt(
  target: Element,
  x: number,
  y: number,
  finger: boolean
): Element | null {
  const own = target.closest('[data-drag]');
  if (own || target.closest('[role=button],[data-pointer]')) return own;
  let best: Element | null = null;
  let least = finger ? FINGER : 0;
  target
    .closest('svg')
    ?.querySelectorAll('[data-drag]')
    .forEach((el) => {
      const box = el.getBoundingClientRect();
      const distance = Math.hypot(
        Math.max(box.left - x, 0, x - box.right),
        Math.max(box.top - y, 0, y - box.bottom)
      );
      if (distance > least) return;
      best = el;
      least = distance;
    });
  return best;
}

/** Beside a shape no style can stop the page from scrolling under a finger. */
function holdPage(e: TouchEvent) {
  const [touch] = Array.from(e.touches);
  if (
    e.touches.length === 1 &&
    e.target instanceof SVGElement &&
    shapeAt(e.target, touch.clientX, touch.clientY, true)
  )
    e.preventDefault();
}

/** Once a bar follows a finger, the page must not scroll as well. */
function keepPage(this: HTMLElement, e: TouchEvent) {
  if (e.cancelable && active.get(this)?.grab?.started) e.preventDefault();
}

// The host survives redraws, including changes to the SVG child count.
// Only a focused handle gets keys. Browser events stay in this adapter.
export function bindDirectInput(
  host: HTMLElement,
  items: ViewItem[],
  elements: Element[],
  send: (code: number) => unknown
) {
  const matches = (drag: Drag) => {
    const item = items[drag.index];
    if (item?.tag !== drag.tag) return false;
    if (drag.grab)
      return item.drag ? drag.el.hasAttribute('tabindex') : !!item.change;
    return item.pointer && item.label === drag.label;
  };
  const release = (drag: Drag) => {
    active.delete(host);
    if (host.hasPointerCapture(drag.id)) host.releasePointerCapture(drag.id);
  };
  const current = active.get(host);
  if (current) {
    // The handle may have a new place in the list.
    current.index = elements.indexOf(current.el);
    if (!matches(current)) {
      release(current);
      endHold(host);
    }
  }
  function tell(code: number) {
    tellHold(host, () => send(code));
  }
  // Follow the distance from where the pointer went down, not its place. The
  // answer may add a line above what is held, and the value must not change
  // with it: one that shows the line only above a limit would go to and fro.
  function follow(drag: Drag, grab: Grab, event: PointerEvent, end: boolean) {
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    const far = Math.hypot(dx, dy);
    grab.started ||=
      far >= TREMBLE && !(grab.scrolls && Math.abs(dx) <= Math.abs(dy));
    if (end) release(drag);
    if (!grab.started && !(end && far < TAP)) return;
    const place = [items, drag.index] as const;
    const code = grab.code(place, dx, dy);
    if (code === undefined || code === (grab.last ?? grab.now?.(place))) return;
    grab.last = code;
    tell(code);
  }
  function sample(event: PointerEvent, phase: PointerPhase) {
    const drag = active.get(host);
    if (!drag || drag.id !== event.pointerId) return;
    if (drag.grab) {
      // A move without a button is a release that never arrived.
      const lost = phase === 'move' && event.buttons === 0;
      if (phase === 'cancel' || lost) release(drag);
      else follow(drag, drag.grab, event, phase === 'up');
      if (!active.has(host)) endHold(host);
      return;
    }
    const svg = elements[drag.index]?.closest('svg');
    const transform = svg?.getScreenCTM();
    // The view box is the size the guest declared for this drawing.
    const box = svg ? items[elements.indexOf(svg)] : undefined;
    if (phase !== 'cancel' && box && transform) {
      // Invert the actual SVG matrix including scaling and letterboxing.
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(
        transform.inverse()
      );
      if (Number.isFinite(point.x) && Number.isFinite(point.y)) {
        drag.x = Math.min(
          Math.floor(box.width ?? 0),
          Math.max(0, Math.round(point.x))
        );
        drag.y = Math.min(
          Math.floor(box.height ?? 0),
          Math.max(0, Math.round(point.y))
        );
      } else phase = 'cancel';
    } else phase = 'cancel';
    if (phase === 'up' || phase === 'cancel') release(drag);
    tell(viewPointer(drag.index, phase, drag.x, drag.y));
    if (!active.has(host)) endHold(host);
  }
  function grabShape(el: Element, index: number) {
    const item = items[index];
    const inverse = el.closest('svg')?.getScreenCTM()?.inverse();
    // One of an answer that takes nothing now stays where it is.
    if (!item?.drag || !inverse || !el.hasAttribute('tabindex'))
      return undefined;
    const { a, d } = inverse;
    // A shape keeps its distance from the pointer, from where the page has it.
    const seen = drawnItem(el, item);
    const { x, y } = travel(seen, drawingOf(items, index));
    const near = (own = 0, at: number) => (Math.abs(own - at) < 1 ? own : at);
    const start = [near(seen.cx ?? seen.x, x.at), near(seen.cy ?? seen.y, y.at)];
    const grab: Grab = {
      started: false,
      code([items, at], dx, dy) {
        const route = travel(items[at], drawingOf(items, at));
        return viewPointer(at, 'move', ...reach(route, [start[0] + a * dx, start[1] + d * dy]));
      },
      now([items, at]) {
        const { x, y } = travel(items[at], drawingOf(items, at));
        return viewPointer(at, 'move', x.at, y.at);
      },
    };
    return grab;
  }
  function grabValue(e: PointerEvent, el: Element) {
    const handle = chartHandles.get(el);
    if (!handle || handle.edit.disabled) return undefined;
    const { perPixel, end } = handle.measure();
    const way = handle.upright ? -1 : 1;
    const off = (handle.upright ? e.clientY : e.clientX) - end;
    // Near its end a bar keeps its distance. Elsewhere it goes to the pointer.
    const start =
      handle.value + (Math.abs(off) > FINGER ? way * off * perPixel : 0);
    const { at } = handle;
    const grab: Grab = {
      started: false,
      scrolls: !handle.upright && e.pointerType === 'touch',
      code([, index], dx, dy) {
        const { edit } = chartHandles.get(el) ?? handle;
        const base = stepBase(edit.min);
        const wanted = start + (handle.upright ? -dy : dx) * perPixel;
        const value = Math.min(
          edit.max,
          base + Math.max(0, Math.round((wanted - base) / edit.step)) * edit.step
        );
        return viewChart(index, at, value);
      },
    };
    if (start === handle.value)
      grab.last = viewChart(elements.indexOf(el.closest('figure') as Element), at, start);
    return grab;
  }
  function pickUp(e: PointerEvent, target: Element) {
    const point = target.closest('[data-at]');
    const el =
      point?.closest('figure') ??
      shapeAt(target, e.clientX, e.clientY, e.pointerType === 'touch');
    const index = el ? elements.indexOf(el) : -1;
    if (!el || index < 0) return undefined;
    const grab = point ? grabValue(e, point) : grabShape(el, index);
    if (!grab) return undefined;
    const focus = point?.querySelector('input') ?? (el as SVGElement);
    return { el, index, grab, focus };
  }
  host.onpointerdown = (e) => {
    if (
      !e.isPrimary ||
      e.button !== 0 ||
      active.has(host) ||
      !(e.target instanceof Element)
    )
      return;
    const held = pickUp(e, e.target);
    if (held) {
      const { el, index, grab, focus } = held;
      host.setPointerCapture(e.pointerId);
      e.preventDefault();
      focus.focus({ preventScroll: true });
      active.set(host, {
        id: e.pointerId,
        index,
        el,
        tag: items[index].tag,
        x: e.clientX,
        y: e.clientY,
        grab,
      });
      holdShape(host, el);
      return;
    }
    if (!(e.target instanceof SVGElement)) return;
    const target = e.target.closest<SVGElement>('[data-pointer],[role=button]');
    if (!target || !host.contains(target)) return;
    const index = elements.indexOf(target);
    const item = items[index];
    if (!item?.pointer) return;
    host.setPointerCapture(e.pointerId);
    e.preventDefault();
    if (item.keyboard) target.focus({ preventScroll: true });
    active.set(host, {
      id: e.pointerId,
      index,
      el: target,
      tag: item.tag,
      label: item.label,
      x: 0,
      y: 0,
    });
    holdShape(host, target);
    sample(e, 'down');
  };
  host.onpointermove = (e) => sample(e, 'move');
  host.onpointerup = (e) => sample(e, 'up');
  host.onpointercancel = (e) => sample(e, 'cancel');
  host.onlostpointercapture = (e) => {
    if (e.target === host) sample(e, 'cancel');
  };
  // The property for it is missing where the browser saw no touch screen.
  host.addEventListener('touchstart', holdPage, { passive: false });
  host.addEventListener('touchmove', keepPage, { passive: false });
  host.onkeydown = (e) => {
    if (
      e.defaultPrevented ||
      e.isComposing ||
      e.metaKey ||
      e.altKey ||
      e.ctrlKey ||
      e.shiftKey ||
      !(e.target instanceof SVGElement)
    )
      return;
    const index = elements.indexOf(e.target);
    const item = items[index];
    const known = item?.keyboard
      ? viewKeys.some((key) => key === e.key) && !isPageKey(e.key)
      : !!item?.drag &&
        !!keyPlaces(travel(item, drawingOf(items, index)), e.key);
    if (!known) return;
    e.preventDefault();
    e.stopPropagation();
    send(viewKey(index, e.key));
  };
}
