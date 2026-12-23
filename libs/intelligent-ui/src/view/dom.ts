import type { AnswerNode, Frame } from '../api.js';
import { drawChart } from './chart.js';
import { clearItems, renderItems } from './items.js';
import {
  createRangeSlot,
  type MountRange,
  type RangeSlot,
} from './range.js';
export type { MountRange, RangeControl, RangeMount } from './range.js';

/** `answer.input`: a zero-based node index and an encoded value. */
export type AnswerInput = (index: number, value: number) => void;
export interface AnswerViewOptions {
  /**
   * Fill every range item with a framework component: a range input inside
   * a view and a frame-level slider. Called once per item.
   */
  readonly mountRange?: MountRange;
}
export interface AnswerViewState {
  /** Keep the last values on screen and send nothing. */
  readonly disabled?: boolean;
}
/** One node of a frame, rendered into a host the caller owns. */
export interface NodeView {
  render(
    node: AnswerNode,
    index: number,
    input: AnswerInput,
    state?: AnswerViewState
  ): void;
  destroy(): void;
}
/** A whole frame. Nodes keep their elements for the life of the view. */
export interface AnswerDomView {
  render(frame: Frame | null, input: AnswerInput, state?: AnswerViewState): void;
  destroy(): void;
}

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = ''
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  return el;
}

/**
 * Render one node with host-owned markup. Text is always set as text. The
 * element is kept while the node type lasts, so focus stays where it is, and
 * a node that arrives as the same object is not touched.
 */
export function createNodeView(
  host: Element,
  options: AnswerViewOptions = {}
): NodeView {
  let type: string | undefined;
  let custom = false;
  let root: HTMLElement | undefined;
  let range: RangeSlot | undefined;
  let applied: AnswerNode | undefined;
  let alive = true;
  const current = {
    index: 0,
    disabled: false,
    input: (() => undefined) as AnswerInput,
  };
  const send = (value: number) => {
    if (alive && !current.disabled) current.input(current.index, value);
  };
  function clear() {
    range?.destroy();
    range = undefined;
    if (root && type === 'view') clearItems(root);
    root?.remove();
    root = undefined;
    type = undefined;
    applied = undefined;
  }
  function build(node: AnswerNode): HTMLElement | undefined {
    switch (node.type) {
      case 'view':
        return make('div', 'primitive-view');
      case 'button': {
        const button = make('button');
        button.type = 'button';
        button.onclick = () => send(1);
        return button;
      }
      case 'slider': {
        if (custom && options.mountRange) {
          const slot = make('div');
          slot.setAttribute('data-range', '');
          range = createRangeSlot(slot, options.mountRange);
          return slot;
        }
        const label = make('label');
        const control = make('input');
        control.type = 'range';
        control.oninput = () => send(control.valueAsNumber);
        label.append(make('span'), make('output'), control);
        return label;
      }
      case 'select': {
        const label = make('label', 'choice');
        const control = make('select');
        control.onchange = () => send(control.selectedIndex);
        label.append(make('span'), control);
        return label;
      }
      case 'toggle': {
        const label = make('label', 'choice');
        const control = make('input');
        control.type = 'checkbox';
        control.onchange = () => send(control.checked ? 1 : 0);
        label.append(make('span'), control);
        return label;
      }
      case 'metric': {
        const metric = make('div', 'metric');
        metric.setAttribute('role', 'status');
        metric.append(make('span'), make('b'));
        return metric;
      }
      case 'chart':
        return make('figure');
      case 'table': {
        const table = make('table');
        table.setAttribute('aria-label', 'Calculated values');
        table.append(make('tbody'));
        return table;
      }
      case 'text':
        return make('strong');
      // Host workflow nodes. The application renders these, not the answer.
      case 'resource':
      case 'command':
      case 'timer':
        return undefined;
    }
  }
  function apply(node: AnswerNode, el: HTMLElement) {
    const { disabled } = current;
    const caption = (text: string) => {
      const span = el.querySelector('span');
      if (span) span.textContent = text;
    };
    switch (node.type) {
      case 'view':
        renderItems(el, node.items, send, {
          mountRange: options.mountRange,
          disabled,
        });
        break;
      case 'button':
        el.textContent = node.label;
        (el as HTMLButtonElement).disabled = disabled || node.disabled;
        break;
      case 'slider': {
        if (range) {
          range.update(
            {
              label: node.label,
              min: node.min,
              max: node.max,
              step: 1,
              value: node.value,
              disabled,
            },
            send
          );
          break;
        }
        const control = el.querySelector('input');
        const output = el.querySelector('output');
        if (!control || !output) break;
        caption(node.label);
        control.setAttribute('aria-label', node.label);
        control.min = String(node.min);
        control.max = String(node.max);
        // Also resets a native draft the guest refused.
        control.value = String(node.value);
        control.disabled = disabled;
        output.value = String(node.value);
        break;
      }
      case 'select': {
        const control = el.querySelector('select');
        if (!control) break;
        caption(node.label);
        control.setAttribute('aria-label', node.label);
        // Array.from, so a host without DOM iterables still compiles this.
        const shown = Array.from(control.options, (option) => option.text);
        if (
          shown.length !== node.options.length ||
          shown.some((text, i) => text !== node.options[i])
        )
          control.replaceChildren(
            ...node.options.map((text) => {
              const option = make('option');
              option.textContent = text;
              return option;
            })
          );
        control.selectedIndex = node.value;
        control.disabled = disabled;
        break;
      }
      case 'toggle': {
        const control = el.querySelector('input');
        if (!control) break;
        caption(node.label);
        control.setAttribute('aria-label', node.label);
        control.checked = node.value === 1;
        control.disabled = disabled;
        break;
      }
      case 'metric': {
        caption(node.label);
        const value = el.querySelector('b');
        if (value) value.textContent = node.value;
        break;
      }
      case 'chart':
        drawChart(el, node);
        break;
      case 'table': {
        const body = el.querySelector('tbody');
        body?.replaceChildren(
          ...node.rows.map(([name, value]) => {
            const row = make('tr');
            const heading = make('th');
            heading.scope = 'row';
            heading.textContent = name;
            const cell = make('td');
            cell.textContent = value;
            row.append(heading, cell);
            return row;
          })
        );
        break;
      }
      case 'text':
        el.textContent = node.value;
        break;
    }
  }
  return {
    render(node, index, input, state = {}) {
      if (!alive) return;
      const disabled = !!state.disabled;
      const wasDisabled = current.disabled;
      current.index = index;
      current.input = input;
      current.disabled = disabled;
      const wantsCustom = node.type === 'slider' && !!options.mountRange;
      if (node.type !== type || wantsCustom !== custom) {
        clear();
        type = node.type;
        custom = wantsCustom;
        root = build(node);
        if (root) host.append(root);
      } else if (node === applied && disabled === wasDisabled) return;
      applied = node;
      if (root) apply(node, root);
    },
    destroy() {
      if (!alive) return;
      alive = false;
      clear();
    },
  };
}

/**
 * The default renderer for frames. It adds the class `tp-answer-view` to the
 * host, keeps one wrapper per node index and removes everything on destroy.
 * Model output reaches it only as validated frame data.
 */
export function createAnswerView(
  host: HTMLElement,
  options: AnswerViewOptions = {}
): AnswerDomView {
  const nodes: { wrapper: HTMLElement; view: NodeView }[] = [];
  let alive = true;
  host.classList.add('tp-answer-view');
  function trim(length: number) {
    while (nodes.length > length) {
      const last = nodes.pop();
      last?.view.destroy();
      last?.wrapper.remove();
    }
  }
  return {
    render(frame, input, state) {
      if (!alive) return;
      const list = frame?.nodes ?? [];
      trim(list.length);
      for (const [i, node] of list.entries()) {
        let entry = nodes[i];
        if (!entry) {
          const wrapper = make('div');
          wrapper.setAttribute('data-node', '');
          // One box per control, whatever style sheet is present.
          wrapper.style.display = 'contents';
          host.append(wrapper);
          entry = { wrapper, view: createNodeView(wrapper, options) };
          nodes.push(entry);
        }
        entry.view.render(node, i, input, state);
      }
    },
    destroy() {
      if (!alive) return;
      alive = false;
      trim(0);
      host.classList.remove('tp-answer-view');
    },
  };
}
