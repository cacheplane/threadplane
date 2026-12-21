import type { A2uiNode } from './contracts.js';

interface Click {
  readonly isTrusted: boolean;
  readonly eventPhase: number;
}
// Native catalog callbacks take no event. Capture the click before those
// callbacks and let only this node consume it during the same dispatch.
const clicks = new WeakMap<A2uiNode, Click>();
export function consumeGesture(node: A2uiNode): boolean {
  const event = clicks.get(node);
  clicks.delete(node);
  return !!event?.isTrusted && event.eventPhase !== 0;
}

interface ElementTarget {
  addEventListener(
    type: 'click',
    handler: (event: Click) => void,
    capture: boolean
  ): void;
  removeEventListener(
    type: 'click',
    handler: (event: Click) => void,
    capture: boolean
  ): void;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  querySelector(selector: string): ElementTarget | null;
}
const selectors: Record<string, string> = {
  Button: 'button',
  TextField: 'input,textarea',
  CheckBox: 'input',
  Slider: 'input',
  DateTimeInput: 'input',
  ChoicePicker: '[role="group"],[role="radiogroup"]',
  Image: 'img',
  Video: 'video',
  AudioPlayer: 'audio',
};
/** Decorate the actual control inside the existing native catalog view.
 * Restore prior attributes on rebind, including fallback accessible names. */
export function bindA2uiAttributes(
  host: ElementTarget,
  node: A2uiNode
): () => void {
  const selector = selectors[node.type];
  const target = (selector && host.querySelector(selector)) || host;
  const reset: Array<() => void> = [];
  if (node.type === 'Button') {
    const capture = (event: Click) => {
      if (event.isTrusted) clicks.set(node, event);
      else clicks.delete(node);
    };
    target.addEventListener('click', capture, true);
    reset.push(() => {
      target.removeEventListener('click', capture, true);
      clicks.delete(node);
    });
  }
  function bind(el: ElementTarget, key: string, value: unknown) {
    if (value == null) return;
    const previous = el.getAttribute(key);
    // Leave attributes already managed by the native view to that view.
    if (previous === String(value)) return;
    el.setAttribute(key, String(value));
    reset.push(() => {
      if (el.getAttribute(key) !== String(value)) return;
      if (previous === null) el.removeAttribute(key);
      else el.setAttribute(key, previous);
    });
  }
  bind(host, 'data-a2ui-id', node.id);
  const { label, description, live, hidden } = node.accessibility;
  if (target === host && (label || description)) bind(host, 'role', 'group');
  bind(target, 'aria-label', label);
  const hints = node.props['hints'];
  bind(
    target,
    'aria-description',
    Array.isArray(hints) && hints.length
      ? [description, ...hints].filter(Boolean).join(' ')
      : description
  );
  bind(host, 'aria-live', live);
  if (hidden) {
    bind(host, 'aria-hidden', true);
    bind(host, 'inert', '');
  }
  if (node.errors.length) bind(target, 'aria-invalid', true);
  if (
    !node.editable &&
    ['TextField', 'CheckBox', 'Slider', 'DateTimeInput'].includes(node.type)
  )
    bind(target, 'disabled', '');
  if (node.type === 'Slider') {
    const { min = 0, max = 100, steps } = node.props;
    bind(
      target,
      'step',
      typeof steps === 'number' && steps > 0
        ? (Number(max) - Number(min)) / steps
        : 'any'
    );
  }
  const poster = node.props['posterUrl'];
  if (
    node.type === 'Video' &&
    typeof poster === 'string' &&
    /^(https?:\/\/|\/(?!\/))[^\s]+$/i.test(poster)
  )
    bind(target, 'poster', poster);
  return () => reset.forEach((restore) => restore());
}
