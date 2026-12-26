import type { InputValue, ViewItem } from '../api.js';
import { dropShape, pastShape } from './arrow.js';
import { drawChart } from './chart.js';
import { viewChange, viewChart, viewMark } from './codes.js';
import { cardName, cssColor, paintCard, paintName, wordsOn } from './color.js';
import { bindDirectInput, heldShape } from './direct-input.js';
import { matchItems } from './match.js';
import { makeup, motionIn, placeShape } from './motion.js';
import { focusBlock } from './focus.js';
import { fitNames, markNames, sizeNames } from './names.js';
import { fillRange, showValue } from './range-fill.js';
import { createRangeSlot, type MountRange, type RangeSlot } from './range.js';
import { cell, sheet } from './sheet.js';
import { drawNumber, resumeNumber } from './number-field.js';
import { drafts, drawText, resumeText, retireText } from './text-field.js';
import { drawingOf, placeText, portion, travel } from './travel.js';

// Host-owned rendering. No generated HTML, attribute bags, style strings,
// script or URLs are installed. Keep element identity when geometry changes.
const svg = 'http://www.w3.org/2000/svg';

export interface ItemOptions {
  /** Fill each range input with a framework component. */
  readonly mountRange?: MountRange;
  /** Controls are shown with their last values and send nothing. */
  readonly disabled?: boolean;
  /** The frame the items are from. */
  readonly frame?: object;
}
interface Rendered {
  items: ViewItem[];
  elements: Element[];
  ranges: Map<number, RangeSlot>;
  mountRange?: MountRange;
  disabled: boolean;
}
const previous = new WeakMap<Element, Rendered>();
const named = (a: ViewItem, b: ViewItem) =>
  a.tag === b.tag && a.type === b.type && a.label === b.label;
function focusable(el: Element): HTMLElement | SVGElement | null {
  if (el instanceof HTMLLabelElement) return el.querySelector('input,select');
  if (el instanceof HTMLButtonElement || el instanceof SVGElement)
    return el.hasAttribute('tabindex') || el instanceof HTMLButtonElement
      ? el
      : null;
  return null;
}

/** Items the pointer code serves, for the shape or for its keys. */
const direct = (p: ViewItem) =>
  p.pointer || p.keyboard || p.drag || (p.tag === 'chart' && p.change);
/** A draggable shape is a slider to assistive technology. */
function describeDrag(p: ViewItem, svg: ViewItem): Record<string, string> {
  const { x, y } = travel(p, svg);
  const single = x.free !== y.free;
  return {
    'data-drag': (x.free ? 'x' : '') + (y.free ? 'y' : ''),
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    'aria-valuenow': String(portion(x.free ? x : y, !x.free)),
    'aria-valuetext': placeText(p, svg),
    ...(single
      ? { 'aria-orientation': x.free ? 'horizontal' : 'vertical' }
      : { 'aria-roledescription': '2D slider' }),
  };
}
const dragNames = [
  'data-drag',
  'aria-valuemin',
  'aria-valuemax',
  'aria-valuenow',
  'aria-valuetext',
  'aria-orientation',
  'aria-roledescription',
];

/**
 * A button in use that is switched off stays where the person is, and does
 * nothing. A browser would send the focus back to the top of the page.
 */
function disable(button: HTMLButtonElement, off: boolean) {
  const used = off && button.ownerDocument.activeElement === button;
  button.disabled = off && !used;
  button.onblur = used ? () => disable(button, true) : null;
  if (used) button.setAttribute('aria-disabled', 'true');
  else button.removeAttribute('aria-disabled');
}

/** Some browsers send a last change when an edited field leaves the page. */
function silence(el: Element) {
  for (const control of [
    el,
    ...Array.from(el.querySelectorAll('input,select')),
  ] as HTMLInputElement[]) {
    control.oninput = control.onchange = control.onblur = control.onkeydown = null;
    retireText(control);
  }
}

function attributeOf(el: Element, key: string, value?: string) {
  if (value === undefined) el.removeAttribute(key);
  else el.setAttribute(key, value);
}
/** Replace a select's options only when they changed, so an open list stays open. */
export function fillSelect(
  select: HTMLSelectElement,
  names: readonly string[]
) {
  // Array.from, so a host without DOM iterables still compiles this.
  const shown = Array.from(select.options, (option) => option.text);
  if (
    shown.length === names.length &&
    shown.every((text, i) => text === names[i])
  )
    return;
  select.replaceChildren(
    ...names.map((text) => {
      const option = document.createElement('option');
      option.textContent = text;
      return option;
    })
  );
}
const numeric = /^[-+]?\D{0,3}\d[\d,.\s]*\D{0,3}$/;
function fillTable(table: HTMLTableElement, p: ViewItem) {
  const { head = [], rows = [] } = p;
  attributeOf(table, 'aria-label', p.label);
  // A column reads as numbers when every cell in it does.
  const right = head.map(
    (_, c) =>
      c > 0 && rows.length > 0 && rows.every((row) => numeric.test(row[c]))
  );
  const cells = (row: readonly string[], heading: boolean) => {
    const tr = document.createElement('tr');
    row.forEach((text, c) => {
      const el = cell(heading || c === 0 ? 'th' : 'td', text);
      if (el.tagName === 'TH')
        el.setAttribute('scope', heading ? 'col' : 'row');
      if (right[c]) el.setAttribute('data-number', '');
      tr.append(el);
    });
    return tr;
  };
  const top = document.createElement('thead');
  top.append(cells(head, true));
  const body = document.createElement('tbody');
  body.append(...rows.map((row) => cells(row, false)));
  table.replaceChildren(top, body);
}

/**
 * Where a text about item `i` belongs: beside its control or shape, or beside
 * the value of a chart in use. Nowhere while the reader is still typing in it.
 */
export function besideItem(host: HTMLElement, i: number): Element | undefined {
  const el = previous.get(host)?.elements[i];
  const field = el?.querySelector('input');
  if (field && drafts.has(field)) return undefined;
  return el?.querySelector(':is(.bar-row,.handle):focus-within') ?? el;
}

/** Remove what a host rendered and end its range overrides. */
export function clearItems(host: HTMLElement) {
  const last = previous.get(host);
  if (!last) return;
  for (const range of last.ranges.values()) range.destroy();
  silence(host);
  previous.delete(host);
  host.replaceChildren();
}

/**
 * Render the bounded item list of one view node into a host the caller owns.
 * `press` receives a one-based position for a press, an encoded code for a
 * change, a key or a pointer sample, and what was typed in a text field.
 */
export function renderItems(
  host: HTMLElement,
  items: ViewItem[],
  press: (action: InputValue) => unknown,
  options: ItemOptions = {}
) {
  const { mountRange } = options;
  const disabled = !!options.disabled;
  const last = previous.get(host);
  // Continue every element whose item is still there. Only what is new is
  // inserted and only what is gone is removed; nothing in use ever moves.
  const kept =
    last && last.mountRange === mountRange
      ? matchItems(last.items, items)
      : items.map(() => -1);
  const ranges = new Map<number, RangeSlot>();
  let refocus: ViewItem | undefined;
  let refocusAt = -1;
  let draft: HTMLInputElement | null = null;
  if (last) {
    const active = host.ownerDocument.activeElement;
    const staying = new Set(kept);
    for (let i = last.elements.length - 1; i >= 0; i--) {
      if (staying.has(i)) continue;
      const el = last.elements[i];
      if (!refocus && active && el.contains(active) && focusable(el)) {
        refocus = last.items[i];
        refocusAt = i;
        draft = el.querySelector('input');
      }
      silence(el);
      last.ranges.get(i)?.destroy();
      dropShape(el);
    }
  } else host.replaceChildren();
  const hand = heldShape(host);
  const from = hand && last ? last.elements.indexOf(hand) : -1;
  const held = from < 0 ? undefined : items[kept.indexOf(from)];
  const motion = motionIn(host, {
    frame: options.frame,
    hand: last && held && [last.items[from], held],
  });
  let glide = { jump: true, far: 0 };
  const elements: Element[] = [];
  const parents: Element[] = [host];
  // Where the next child of each parent belongs.
  const ahead = new Map<Element, ChildNode | null>();
  for (const [i, p] of items.entries()) {
    const parent = parents[p.depth];
    const drawing = parent.namespaceURI === svg || p.tag === 'svg';
    const custom = !!mountRange && p.tag === 'input' && p.type === 'range';
    const spot = ahead.has(parent) ? ahead.get(parent) : parent.firstChild;
    let el = last?.elements[kept[i]];
    if (el) {
      ahead.set(parent, pastShape(el));
      const range = last?.ranges.get(kept[i]);
      if (range) ranges.set(i, range);
    } else {
      el = drawing
        ? document.createElementNS(
            svg,
            p.tag === 'sector' || p.tag === 'arc' ? 'path' : p.tag
          )
        : document.createElement(
            p.tag === 'button' || (p.tag === 'box' && p.press)
              ? 'button'
              : p.tag === 'text'
              ? 'span'
              : (p.tag === 'input' && !custom) || p.tag === 'select'
              ? 'label'
              : p.tag === 'chart'
              ? 'figure'
              : 'div'
          );
      if (p.tag === 'table') el = sheet(document.createElement('table'));
      parent.insertBefore(el, spot ?? null);
      ahead.set(parent, spot ?? null);
    }
    elements.push(el);
    parents[p.depth + 1] = el;
    if (p.tag === 'svg')
      glide = {
        // With other parts, the same tag may be another thing.
        jump:
          !last || kept[i] < 0 || makeup(last.items, kept[i]) !== makeup(items, i),
        far: Math.max(p.width ?? 0, p.height ?? 0) / 4,
      };
    if (
      kept[i] === i &&
      last &&
      last.disabled === disabled &&
      p.tag !== 'input' &&
      p.tag !== 'select' &&
      // Its sliders hold what the reader chose, also when the answer did not.
      !p.change &&
      !p.scrub &&
      // Its name has the words inside it.
      !(p.tag === 'box' && p.press) &&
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
          ...(p.display === undefined ? {} : { display: p.display }),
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
    if (el instanceof HTMLLabelElement && p.tag === 'select') {
      let select = el.querySelector('select');
      if (!select) {
        select = document.createElement('select');
        el.className = 'choice';
        el.append(document.createElement('span'), select);
      }
      const list = select;
      const caption = el.querySelector('span');
      if (caption) caption.textContent = p.label ?? '';
      fillSelect(list, p.options ?? []);
      list.setAttribute('aria-label', p.label ?? '');
      list.selectedIndex = p.value ?? 0;
      list.disabled = disabled || !!p.disabled;
      list.onchange = () => press(viewChange(i, list.selectedIndex));
      continue;
    }
    if (el instanceof HTMLLabelElement) {
      let control = el.querySelector('input');
      if (!control) {
        control = document.createElement('input');
        control.type = p.type ?? 'range';
        el.append(document.createElement('span'), control);
        if (p.type === 'range')
          // The slider says its value itself.
          el.insertBefore(document.createElement('output'), control).setAttribute(
            'aria-live',
            'off'
          );
      }
      const input = control;
      const caption = el.querySelector('span');
      if (caption) caption.textContent = p.label ?? '';
      input.setAttribute('aria-label', p.label ?? '');
      input.disabled = disabled || !!p.disabled;
      attributeOf(input, 'enterkeyhint', p.enter && 'done');
      if (p.type === 'text') {
        el.className = 'choice words';
        drawText(input, p, (edit) => press({ item: i, label: p.label, ...edit }));
      } else if (p.type === 'range') {
        el.className = 'amount';
        input.min = String(p.min);
        input.max = String(p.max);
        input.step = String(p.step ?? 1);
        input.value = String(p.value);
        const output = el.querySelector('output');
        // The input shows the nearest step. The formulas use the value itself.
        const exact = String(Number((p.value ?? 0).toFixed(3)));
        if (output) showValue(output, p.display ?? exact);
        // Read out the same words the reader sees.
        attributeOf(
          input,
          'aria-valuetext',
          p.display ?? (exact === input.value ? undefined : exact)
        );
        fillRange(input);
        input.oninput = () => {
          fillRange(input);
          press(viewChange(i, input.valueAsNumber));
        };
      } else if (p.type === 'number') {
        el.className = 'choice';
        drawNumber(input, p, i, press);
      } else {
        el.className = 'choice';
        input.checked = !!p.checked;
        input.onchange = () => press(viewChange(i, input.checked));
      }
      continue;
    }
    if (p.tag === 'metric') {
      if (!el.firstChild) {
        el.className = 'metric';
        el.append(document.createElement('span'), document.createElement('b'));
      }
      const [caption, value] = Array.from(el.children);
      caption.textContent = p.label ?? '';
      value.textContent = p.text ?? '';
      continue;
    }
    if (p.tag === 'chart') {
      drawChart(el as HTMLElement, {
        kind: p.kind ?? 'bar',
        title: p.label ?? '',
        unit: p.unit ?? '',
        labels: p.labels ?? [],
        series: p.series ?? [],
        mark: p.mark,
        total: p.total,
        edit: p.change && {
          min: p.min ?? 0,
          max: p.max ?? 0,
          step: p.step ?? 1,
          disabled,
          change: (at, value) => press(viewChart(i, at, value)),
        },
        slide: p.scrub && {
          disabled,
          move: (mark) => press(viewMark(i, mark)),
        },
      });
      continue;
    }
    if (p.tag === 'table') {
      fillTable(el.firstChild as HTMLTableElement, p);
      continue;
    }
    if (p.tag === 'grid' && el instanceof HTMLElement)
      el.style.gridTemplateColumns = 'repeat(' + p.columns + ',minmax(0,1fr))';
    attr('aria-label', p.tag === 'box' && p.press ? cardName(items, i) : p.label);
    if (p.tag === 'box') paintCard(el as HTMLElement, p);
    if (p.text !== undefined) el.textContent = p.text;
    if (el instanceof HTMLButtonElement) {
      el.type = 'button';
      disable(el, disabled || !!p.disabled);
      attr(
        'aria-pressed',
        p.pressed === undefined ? undefined : String(p.pressed)
      );
      el.onclick = () => {
        if (!el.hasAttribute('aria-disabled')) press(i + 1);
      };
    }
    if (drawing) {
      attr('data-pointer', p.pointer ? 'true' : undefined);
      attr(
        'tabindex',
        (p.press || p.keyboard || p.drag) && !disabled ? 0 : undefined
      );
      attr(
        'role',
        p.press
          ? 'button'
          : p.drag
          ? 'slider'
          : p.tag === 'svg' || p.keyboard
          ? 'group'
          : undefined
      );
      const drag = p.drag ? describeDrag(p, drawingOf(items, i)) : {};
      for (const name of dragNames) attr(name, drag[name]);
      attr('aria-disabled', p.press && disabled ? 'true' : undefined);
      if (p.tag === 'svg') {
        attr('viewBox', '0 0 ' + p.width + ' ' + p.height);
        fitNames(el as SVGSVGElement);
      } else if (p.tag === 'g') {
        placeShape(el, p, motion, glide);
        attr('opacity', p.opacity);
      } else {
        placeShape(el, p, motion, glide);
        attr('stroke-width', p.strokeWidth);
        // A curve is a line. A path with a line around it is one too, unless it has a fill.
        const open =
          p.tag === 'polyline' || p.tag === 'arc' || (p.tag === 'path' && p.stroke);
        const fill = open ? p.fill : p.fill ?? p.tone ?? 'ink';
        const stroke =
          p.stroke ?? (p.tag === 'line' || p.tag === 'arc' ? 'ink' : undefined);
        attr('opacity', p.opacity);
        // A gap is shorter than its dash, so the line still reads as one.
        attr('stroke-dasharray', p.dash && p.dash + ' ' + p.dash * 0.75);
        attr('stroke-linecap', p.cap);
        attr('fill', fill ? cssColor(fill) : 'none');
        attr('data-fill', fill && paintName(fill));
        attr('stroke', stroke && cssColor(stroke));
        attr('data-stroke', stroke && paintName(stroke));
        const shape = el as SVGElement;
        if (p.tag === 'text') {
          attr('text-anchor', p.anchor ?? 'middle');
          attr('data-size', p.size);
          attr('data-weight', p.weight);
          // The page color would eat pale words on a dark shape.
          if (fill && paintName(fill) === 'own')
            shape.style.setProperty('--halo', wordsOn(cssColor(fill)));
          else shape.style.removeProperty('--halo');
        }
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
      // Words outside a drawing keep to colors that suit the page.
      if (p.tag === 'text') {
        const tone = paintName(p.tone ?? 'ink');
        attr('data-tone', tone === 'own' ? 'ink' : tone);
      }
    }
  }
  markNames(items, elements);
  sizeNames(items, elements);
  if (
    items.some(direct) ||
    last?.items.some(direct)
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
    if (target) target.focus({ preventScroll: true });
    // It is gone. Keep the person's place on the page, but use nothing for them.
    else focusBlock(host);
    if (draft && target instanceof HTMLInputElement) {
      if (target.type !== 'text') resumeNumber(target, draft);
      else resumeText(target, draft);
    }
  }
}
