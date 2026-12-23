import type { ViewItem } from '../api.js';
import { viewChange } from './codes.js';
import { bindDirectInput } from './direct-input.js';
import { createRangeSlot, type MountRange, type RangeSlot } from './range.js';

// Host-owned rendering. No generated HTML, attribute bags, style strings,
// script or URLs are installed. Keep element identity when geometry changes.
const svg = 'http://www.w3.org/2000/svg';
// Threadplane's colors, as plain attributes. The package style sheet
// repaints `data-fill`, `data-stroke` and `data-tone` from the theme tokens.
const palette = {
  ink: '#15253e',
  signal: '#ffaf00',
  muted: '#606e82',
  tint: '#e6ebf2',
  paper: '#fff',
};
const numbers = [
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'width',
  'height',
  'cx',
  'cy',
  'rx',
  'r',
  'strokeWidth',
] as const;

export interface ItemOptions {
  /** Fill each range input with a framework component. */
  readonly mountRange?: MountRange;
  /** Controls are shown with their last values and send nothing. */
  readonly disabled?: boolean;
}
interface Rendered {
  items: ViewItem[];
  elements: Element[];
  ranges: Map<number, RangeSlot>;
  mountRange?: MountRange;
  disabled: boolean;
}
const previous = new WeakMap<Element, Rendered>();
const same = (a: ViewItem, b: ViewItem) =>
  a.tag === b.tag && a.type === b.type && a.depth === b.depth;
const named = (a: ViewItem, b: ViewItem) =>
  a.tag === b.tag && a.type === b.type && a.label === b.label;
function focusable(el: Element): HTMLElement | SVGElement | null {
  if (el instanceof HTMLLabelElement) return el.querySelector('input');
  if (el instanceof HTMLButtonElement || el instanceof SVGElement)
    return el.hasAttribute('tabindex') || el instanceof HTMLButtonElement
      ? el
      : null;
  return null;
}

/** Remove what a host rendered and end its range overrides. */
export function clearItems(host: HTMLElement) {
  const last = previous.get(host);
  if (!last) return;
  for (const range of last.ranges.values()) range.destroy();
  previous.delete(host);
  host.replaceChildren();
}

/**
 * Render the bounded item list of one view node into a host the caller owns.
 * `press` receives a one-based position for a press and an encoded code for
 * a change, a key or a pointer sample.
 */
export function renderItems(
  host: HTMLElement,
  items: ViewItem[],
  press: (action: number) => void,
  options: ItemOptions = {}
) {
  const { mountRange } = options;
  const disabled = !!options.disabled;
  const last = previous.get(host);
  // Keep the longest unchanged prefix. A stream appends, so a control the
  // reader is using normally keeps its element.
  let keep = 0;
  if (last && last.mountRange === mountRange)
    while (
      keep < items.length &&
      keep < last.items.length &&
      same(items[keep], last.items[keep])
    )
      keep++;
  const ranges = last?.ranges ?? new Map<number, RangeSlot>();
  let refocus: ViewItem | undefined;
  let refocusAt = -1;
  if (last) {
    const active = host.ownerDocument.activeElement;
    for (let i = last.elements.length - 1; i >= keep; i--) {
      const el = last.elements[i];
      if (!refocus && active && el.contains(active) && focusable(el)) {
        refocus = last.items[i];
        refocusAt = i;
      }
      ranges.get(i)?.destroy();
      ranges.delete(i);
      el.remove();
    }
  } else host.replaceChildren();
  const elements: Element[] = last ? last.elements.slice(0, keep) : [];
  const parents: Element[] = [host];
  for (const [i, p] of items.entries()) {
    const parent = parents[p.depth];
    const drawing = parent.namespaceURI === svg || p.tag === 'svg';
    const custom = !!mountRange && p.tag === 'input' && p.type === 'range';
    let el = elements[i];
    if (!el) {
      el = drawing
        ? document.createElementNS(svg, p.tag)
        : document.createElement(
            p.tag === 'button'
              ? 'button'
              : p.tag === 'text'
              ? 'span'
              : p.tag === 'input' && !custom
              ? 'label'
              : 'div'
          );
      parent.append(el);
      elements.push(el);
    }
    parents[p.depth + 1] = el;
    if (
      i < keep &&
      last &&
      last.disabled === disabled &&
      p.tag !== 'input' &&
      JSON.stringify(last.items[i]) === JSON.stringify(p)
    )
      continue;
    const attr = (key: string, value?: string | number) =>
      value === undefined
        ? el.removeAttribute(key)
        : el.setAttribute(key, String(value));
    attr('data-primitive', p.tag);
    if (custom && mountRange) {
      let range = ranges.get(i);
      if (!range) {
        range = createRangeSlot(el as HTMLElement, mountRange);
        ranges.set(i, range);
      }
      range.update(
        {
          label: p.label ?? '',
          min: p.min ?? 0,
          max: p.max ?? 0,
          step: p.step ?? 1,
          value: p.value ?? 0,
          disabled: disabled || !!p.disabled,
        },
        (value) => {
          // A value the encoding cannot carry is dropped, not sent.
          try {
            press(viewChange(i, value));
          } catch {
            return;
          }
        }
      );
      continue;
    }
    if (el instanceof HTMLLabelElement) {
      let control = el.querySelector('input');
      if (!control) {
        control = document.createElement('input');
        control.type = p.type ?? 'range';
        el.append(document.createElement('span'), control);
        if (p.type === 'range')
          el.insertBefore(document.createElement('output'), control);
      }
      const input = control;
      const caption = el.querySelector('span');
      if (caption) caption.textContent = p.label ?? '';
      input.setAttribute('aria-label', p.label ?? '');
      input.disabled = disabled || !!p.disabled;
      if (p.type === 'range') {
        input.min = String(p.min);
        input.max = String(p.max);
        input.step = String(p.step ?? 1);
        input.value = String(p.value);
        const output = el.querySelector('output');
        if (output) output.value = input.value;
        input.oninput = () => press(viewChange(i, input.valueAsNumber));
      } else {
        el.className = 'choice';
        input.checked = !!p.checked;
        input.onchange = () => press(viewChange(i, input.checked));
      }
      continue;
    }
    if (p.tag === 'grid' && el instanceof HTMLElement)
      el.style.gridTemplateColumns = 'repeat(' + p.columns + ',minmax(0,1fr))';
    attr('aria-label', p.label);
    if (p.text !== undefined) el.textContent = p.text;
    if (el instanceof HTMLButtonElement) {
      el.type = 'button';
      el.disabled = disabled || !!p.disabled;
      attr(
        'aria-pressed',
        p.pressed === undefined ? undefined : String(p.pressed)
      );
      el.onclick = () => press(i + 1);
    }
    if (drawing) {
      attr('data-pointer', p.pointer ? 'true' : undefined);
      attr('tabindex', (p.press || p.keyboard) && !disabled ? 0 : undefined);
      attr(
        'role',
        p.press ? 'button' : p.tag === 'svg' || p.keyboard ? 'group' : undefined
      );
      attr('aria-disabled', p.press && disabled ? 'true' : undefined);
      if (p.tag === 'svg') {
        attr('viewBox', '0 0 ' + p.width + ' ' + p.height);
      } else {
        for (const name of numbers)
          attr(name === 'strokeWidth' ? 'stroke-width' : name, p[name]);
        if (p.points)
          attr('points', p.points.map((pair) => pair.join(',')).join(' '));
        const fill = p.tag === 'polyline' ? undefined : p.fill ?? p.tone ?? 'ink';
        const stroke = p.stroke ?? (p.tag === 'line' ? 'ink' : undefined);
        attr('fill', fill ? palette[fill] : 'none');
        attr('data-fill', fill);
        attr('stroke', stroke && palette[stroke]);
        attr('data-stroke', stroke);
        if (p.tag === 'text') attr('text-anchor', 'middle');
        const shape = el as SVGElement;
        shape.onclick = p.press ? () => press(i + 1) : null;
        shape.onkeydown = p.press
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                press(i + 1);
              }
            }
          : null;
      }
    } else {
      attr('data-size', p.size);
      if (p.tag === 'text') attr('data-tone', p.tone ?? 'ink');
    }
  }
  if (
    items.some((p) => p.pointer || p.keyboard) ||
    last?.items.some((p) => p.pointer || p.keyboard)
  )
    bindDirectInput(host, items, elements, press);
  previous.set(host, { items, elements, ranges, mountRange, disabled });
  if (refocus) {
    // The reader was on a control this revision rebuilt. Put focus back on
    // the control with the same name, and nowhere else.
    const wanted = refocus;
    const at =
      items[refocusAt] && named(items[refocusAt], wanted)
        ? refocusAt
        : items.findIndex((p) => named(p, wanted));
    const target = at < 0 ? null : focusable(elements[at]);
    target?.focus({ preventScroll: true });
  }
}
