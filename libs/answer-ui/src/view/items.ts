import type { AnswerUiSources, InputValue, ViewItem } from '../api.js';
import { badge } from './badge.js';
import { dropShape, pastShape } from './arrow.js';
import { drawChart } from './chart.js';
import { choice } from './choice.js';
import { viewChange, viewChart, viewMark } from './codes.js';
import { cardName, cssColor, paintCard, paintName, sampleTone } from './color.js';
import { details } from './details.js';
import { bindDirectInput, heldShape } from './direct-input.js';
import { facts } from './facts.js';
import { dashOf, layWords, shapeFill } from './ground.js';
import { tallness } from './group.js';
import { matchItems } from './match.js';
import { drawMetric } from './metric.js';
import { makeup, motionIn, placeShape, stopMotion } from './motion.js';
import { focusBlock } from './focus.js';
import { fitNames, markNames, sizeNames } from './names.js';
import { note } from './note.js';
import { disable, emptyBoxLabel, fillSelect, markOf, type Part } from './part.js';
import { tagParts } from './parts.js';
import { fillRange, showValue } from './range-fill.js';
import { createRangeSlot, type MountRange, type RangeSlot } from './range.js';
import { fillTable, makeTable } from './table.js';
import { drawTime } from './time-field.js';
import { drawNumber, resumeNumber } from './number-field.js';
import { drafts, drawText, resumeText, retireText } from './text-field.js';
import { drawingOf, placeText, portion, travel } from './travel.js';

// Host-owned rendering. No generated HTML, attribute bags, style strings,
// script or URLs are installed. Keep element identity when geometry changes.
const svg = 'http://www.w3.org/2000/svg';
const xml = 'http://www.w3.org/XML/1998/namespace';
// The tags with a file of their own. To add one, import it and name it here.
const parts: Partial<Record<ViewItem['tag'], Part>> = {
  note,
  badge,
  facts,
  details,
  choice,
  ...tagParts,
};
const partOf = (el: Element) =>
  parts[el.getAttribute('data-primitive') as ViewItem['tag']];

export interface ItemOptions {
  readonly sources?: AnswerUiSources;
  /** Fill each range input with a framework component. */
  readonly mountRange?: MountRange;
  /** Controls are shown with their last values and send nothing. */
  readonly disabled?: boolean;
  /** The frame the items are from. */
  readonly frame?: object;
}
interface Rendered {
  sources?: ItemOptions['sources'];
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
  // A table with rows to press: the row that is marked, or the first.
  if (el.getAttribute('data-primitive') === 'table')
    return (
      el.querySelector<HTMLElement>('tbody button[aria-pressed="true"]') ??
      el.querySelector<HTMLElement>('tbody button')
    );
  const part = partOf(el);
  if (part) return part.focus?.(el as HTMLElement) ?? null;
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

function leave(tag: ViewItem['tag'], el: Element) {
  if (tag === 'chart') stopMotion(el);
  parts[tag]?.leave?.(el as HTMLElement);
}

/** Remove what a host rendered and end its range overrides. */
export function clearItems(host: HTMLElement) {
  stopMotion(host);
  const last = previous.get(host);
  if (!last) return;
  for (const range of last.ranges.values()) range.destroy();
  for (const [i, el] of last.elements.entries())
    leave(last.items[i].tag, el);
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
      leave(last.items[i].tag, el);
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
    const part = parts[p.tag];
    const spot = ahead.has(parent) ? ahead.get(parent) : parent.firstChild;
    let el = last?.elements[kept[i]];
    if (el) {
      ahead.set(parent, pastShape(el));
      const range = last?.ranges.get(kept[i]);
      if (range) ranges.set(i, range);
    } else {
      el = part
        ? part.make()
        : drawing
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
      if (p.tag === 'table') el = makeTable();
      parent.insertBefore(el, spot ?? null);
      ahead.set(parent, spot ?? null);
    }
    elements.push(el);
    parents[p.depth + 1] = part?.inside?.(el as HTMLElement) ?? el;
    // A reused card may gain or lose children even when its own props stay the same.
    if (p.tag === 'box' && !p.press) {
      const label = emptyBoxLabel(items, i) ?? '';
      el.classList.toggle('box-label', !!label);
      if (!el.firstElementChild && el.textContent !== label) el.textContent = label;
    }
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
      last.sources === options.sources &&
      p.tag !== 'input' &&
      p.tag !== 'select' &&
      // Its sliders hold what the reader chose, also when the answer did not.
      !p.change &&
      !p.scrub &&
      // Its handle is where the reader left it, also when the answer did not move it.
      !(part && p.drag) &&
      // Its name has the words inside it.
      !(p.tag === 'box' && p.press) &&
      // Its color is its own only on a card of a color of its own.
      !(p.tag === 'text' && p.tone?.startsWith('#')) &&
      JSON.stringify(last.items[i]) === JSON.stringify(p)
    )
      continue;
    const attr = (key: string, value?: string | number) =>
      value === undefined
        ? el.removeAttribute(key)
        : el.setAttribute(key, String(value));
    attr('data-primitive', p.tag);
    if (part) {
      part.draw(el as HTMLElement, p, {
        i,
        press,
        disabled,
        sources: options.sources,
        was: last?.items[kept[i]],
      });
      continue;
    }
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
        if (output) {
          // Size from the bounds, never from a value changing under the thumb.
          output.toggleAttribute(
            'data-compact',
            p.display === undefined &&
              Math.max(Math.abs(Number(p.min)), Math.abs(Number(p.max))) < 1000
          );
          showValue(output, p.display ?? exact);
        }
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
      } else if (p.type === 'time') {
        el.className = 'choice';
        drawTime(input, p, i, press);
      } else {
        el.className = 'choice';
        input.checked = !!p.checked;
        input.onchange = () => press(viewChange(i, input.checked));
      }
      continue;
    }
    if (p.tag === 'metric') {
      drawMetric(el as HTMLElement, p);
      continue;
    }
    if (p.tag === 'chart') {
      drawChart(el as HTMLElement, {
        kind: p.kind === 'line' ? 'line' : 'bar',
        title: p.label ?? '',
        unit: p.unit ?? '',
        labels: p.labels ?? [],
        series: p.series ?? [],
        mark: markOf(p),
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
      fillTable(el, p, { i, press, disabled });
      continue;
    }
    if (p.tag === 'grid' && el instanceof HTMLElement) {
      el.style.gridTemplateColumns = 'repeat(' + p.columns + ',minmax(0,1fr))';
      el.classList.toggle('compact-grid', (p.columns ?? 1) > 5);
    }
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
        (el as SVGElement).style.setProperty('--tall', tallness(p).toFixed(4));
        fitNames(el as SVGSVGElement);
      } else if (p.tag === 'g') {
        placeShape(el, p, motion, glide);
        attr('opacity', p.opacity);
      } else {
        placeShape(el, p, motion, glide);
        attr('stroke-width', p.strokeWidth);
        const fill = shapeFill(p);
        const stroke =
          p.stroke ?? (p.tag === 'line' || p.tag === 'arc' ? 'ink' : undefined);
        attr('opacity', p.opacity);
        attr('stroke-dasharray', dashOf(p));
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
          attr('data-code', p.code && '');
          // The browser would draw several spaces as one.
          if (p.code) el.setAttributeNS(xml, 'xml:space', 'preserve');
          else el.removeAttributeNS(xml, 'space');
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
        attr('data-weight', p.weight);
        attr('data-code', p.code && '');
        (el as HTMLElement).style.color = sampleTone(items, i) ?? '';
      }
    }
  }
  markNames(items, elements);
  sizeNames(items, elements);
  layWords(items, elements);
  if (
    items.some(direct) ||
    last?.items.some(direct)
  )
    bindDirectInput(host, items, elements, press);
  previous.set(host, { items, elements, ranges, mountRange, disabled, sources: options.sources });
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
