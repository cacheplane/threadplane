import type { PointerPhase, ViewItem } from '../api.js';
import { viewKey, viewKeys, viewPointer } from './codes.js';

type Drag = {
  id: number;
  index: number;
  tag: string;
  label?: string;
  x: number;
  y: number;
};
const active = new WeakMap<HTMLElement, Drag>();

// The host survives redraws, including changes to the SVG child count.
// Only a focused handle gets keys. Browser events stay in this adapter.
export function bindDirectInput(
  host: HTMLElement,
  items: ViewItem[],
  elements: Element[],
  send: (code: number) => void
) {
  const matches = (drag: Drag) => {
    const item = items[drag.index];
    return item?.pointer && item.tag === drag.tag && item.label === drag.label;
  };
  const release = (drag: Drag) => {
    active.delete(host);
    if (host.hasPointerCapture(drag.id)) host.releasePointerCapture(drag.id);
  };
  const current = active.get(host);
  if (current && !matches(current)) release(current);
  function sample(event: PointerEvent, phase: PointerPhase) {
    const drag = active.get(host);
    if (!drag || drag.id !== event.pointerId) return;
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
    send(viewPointer(drag.index, phase, drag.x, drag.y));
  }
  host.onpointerdown = (e) => {
    if (
      !e.isPrimary ||
      e.button !== 0 ||
      active.has(host) ||
      !(e.target instanceof SVGElement)
    )
      return;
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
      tag: item.tag,
      label: item.label,
      x: 0,
      y: 0,
    });
    sample(e, 'down');
  };
  host.onpointermove = (e) => sample(e, 'move');
  host.onpointerup = (e) => sample(e, 'up');
  host.onpointercancel = (e) => sample(e, 'cancel');
  host.onlostpointercapture = (e) => {
    if (e.target === host) sample(e, 'cancel');
  };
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
    if (!items[index]?.keyboard || !viewKeys.some((key) => key === e.key))
      return;
    e.preventDefault();
    e.stopPropagation();
    send(viewKey(index, e.key));
  };
}
