import type {
  AnswerUiNode,
  AnswerUiSources,
  AnswerUiPart,
  AnswerUiSnapshot,
  Frame,
  InputRejection,
  InputValue,
} from '../api.js';
import { drawChart } from './chart.js';
import { viewPosition } from './codes.js';
import { besideItem, clearItems, renderItems } from './items.js';
import { fillRange, showValue } from './range-fill.js';
import { drawTogether } from './label-room.js';
import { mergeLabels, type AnswerUiLabels } from './labels.js';
import { answerHold, stopMotion } from './motion.js';
import { createNotice } from './notice.js';
import { fillSelect } from './part.js';
import { newResults } from './results.js';
import { fillSheet, sheet } from './sheet.js';
import { titleTables } from './table.js';
import {
  createRangeSlot,
  type MountRange,
  type RangeSlot,
} from './range.js';
export type { MountRange, RangeControl, RangeMount } from './range.js';

/**
 * `answer.input`: a zero-based node index and an encoded value or a text. The
 * bindings return the last frame the answer gave, which the page may not have
 * drawn yet. The view then knows that this one does not answer the input.
 */
export type AnswerUiInput = (index: number, value: InputValue) => void;
export interface AnswerUiViewOptions {
  /**
   * Fill every range item with a framework component: a range input inside
   * a view and a frame-level slider. Called once per item.
   */
  readonly mountRange?: MountRange;
}
export interface AnswerUiViewState {
  readonly sources?: AnswerUiSources;
  /** Keep the last values on screen and send nothing. */
  readonly disabled?: boolean;
  /**
   * What the answer last undid. The view says so beside the control, once for
   * each object it is given, and takes the text away after the next change
   * that goes through. Left out, it says nothing.
   */
  readonly rejection?: InputRejection | null;
  /** Replaces the English of that text. */
  readonly labels?: Partial<AnswerUiLabels>;
}
/** One node of a frame, rendered into a host the caller owns. */
export interface NodeView {
  render(
    node: AnswerUiNode,
    index: number,
    input: AnswerUiInput,
    state?: AnswerUiViewState,
    /** The one the node is from. */
    frame?: Frame
  ): void;
  /** A new frame is drawn, also when this node is as it was. */
  drawn(frame?: Frame): void;
  /** The element a text about this node, or one item of it, belongs beside. */
  beside(item?: number): Element | undefined;
  destroy(): void;
}
/** A whole frame. Nodes keep their elements for the life of the view. */
export interface AnswerUiDomView {
  render(frame: Frame | null, input: AnswerUiInput, state?: AnswerUiViewState): void;
  destroy(): void;
}

// A condition or a list with nothing to draw leaves only its stack.
const draws = (node: AnswerUiNode) =>
  node.type !== 'view' || node.items.some((item) => item.tag !== 'stack');

/** What a ready-made block shows for its answer, in any framework. */
export function blockState(
  {
    frame,
    status,
    error,
  }: Pick<AnswerUiSnapshot, 'frame' | 'status'> &
    Partial<Pick<AnswerUiSnapshot, 'error'>>,
  /** Of the message part, when the answer is one. */
  phase?: AnswerUiPart['phase'],
  failed = status === 'error'
) {
  const shows =
    phase === 'incomplete'
      ? 'incomplete'
      : status === 'error' && error?.code === 'runtime-unavailable'
      ? 'unloaded'
      : status === 'error' && error?.code === 'source-refused'
      ? 'refused'
      : failed
      ? 'failed'
      : frame?.nodes.length &&
        (frame.nodes.some(draws) ||
          (phase ? phase !== 'streaming' : status === 'ready'))
      ? 'usable'
      : 'pending';
  return {
    shows,
    status: shows === 'incomplete' ? shows : status,
    // Nothing to use yet, also in a finished message that was restored.
    // Streaming and closed blocks can still change or be withdrawn.
    busy:
      shows === 'pending' ||
      (shows === 'usable' &&
        (phase ? phase !== 'complete' : status !== 'ready')),
  } as const;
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
  options: AnswerUiViewOptions = {}
): NodeView {
  let type: string | undefined;
  let custom = false;
  let root: HTMLElement | undefined;
  let range: RangeSlot | undefined;
  let applied: AnswerUiNode | undefined;
  let alive = true;
  let sources: AnswerUiViewState['sources'];
  const current = {
    index: 0,
    disabled: false,
    input: (() => undefined) as AnswerUiInput,
  };
  const send = (value: InputValue) =>
    alive && !current.disabled
      ? current.input(current.index, value)
      : undefined;
  function clear() {
    range?.destroy();
    range = undefined;
    if (root && type === 'view') clearItems(root);
    if (root && type === 'chart') stopMotion(root);
    root?.remove();
    root = undefined;
    type = undefined;
    applied = undefined;
  }
  function build(node: AnswerUiNode): HTMLElement | undefined {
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
        const label = make('label', 'amount');
        const control = make('input');
        control.type = 'range';
        control.oninput = () => {
          fillRange(control);
          send(control.valueAsNumber);
        };
        const output = make('output');
        // The slider says its value itself.
        output.setAttribute('aria-live', 'off');
        label.append(make('span'), output, control);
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
        metric.append(make('span'), make('b'));
        return metric;
      }
      case 'chart':
        return make('figure');
      case 'table': {
        const table = make('table');
        table.setAttribute('aria-label', 'Calculated values');
        return sheet(table);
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
  function apply(node: AnswerUiNode, el: HTMLElement, frame?: Frame) {
    const { disabled } = current;
    const caption = (text: string) => {
      const span = el.querySelector('span');
      if (span) span.textContent = text;
    };
    switch (node.type) {
      case 'view':
        renderItems(el, node.items, send, {
          sources,
          mountRange: options.mountRange,
          disabled,
          frame,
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
        fillRange(control);
        control.disabled = disabled;
        showValue(output, String(node.value));
        break;
      }
      case 'select': {
        const control = el.querySelector('select');
        if (!control) break;
        caption(node.label);
        control.setAttribute('aria-label', node.label);
        fillSelect(control, node.options);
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
        drawChart(el, {
          kind: node.kind,
          title: node.title,
          unit: node.unit,
          labels: node.points.map(([label]) => label),
          series: [['', node.points.map(([, value]) => value)]],
        });
        break;
      case 'table': {
        const table = el.querySelector('table');
        if (table) fillSheet(table, undefined, node.rows);
        break;
      }
      case 'text':
        el.textContent = node.value;
        break;
    }
  }
  return {
    render(node, index, input, state = {}, frame) {
      if (!alive) return;
      const disabled = !!state.disabled;
      const sameSources = state.sources === sources;
      sources = state.sources;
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
      } else if (sameSources && node === applied && disabled === wasDisabled) return;
      applied = node;
      const el = root;
      if (el) drawTogether(host, () => apply(node, el, frame));
    },
    drawn(frame) {
      if (!root) return;
      answerHold(root, frame);
      // The words before a table may be another part's, which changed alone.
      titleTables(root);
    },
    beside: (item) =>
      root && type === 'view'
        ? item === undefined
          ? undefined
          : besideItem(root, item)
        : root,
    destroy() {
      if (!alive) return;
      alive = false;
      clear();
    },
  };
}

/** The words for a rejection, or none when there is nothing to tell. */
function describe(
  { nodes }: Frame,
  rejection: InputRejection,
  labels: AnswerUiLabels
) {
  if (rejection.code === 'clock-stopped') return labels.stopped;
  // The answer moved on and the control shows it. There is nothing to undo.
  if (rejection.code !== 'constraint') return '';
  const { index, item, conflictIndex = -1 } = rejection;
  const other = nodes[conflictIndex];
  const node = nodes[index];
  const p =
    node?.type === 'view'
      ? node.items[item ?? -1]
      : node?.type === 'slider'
      ? node
      : undefined;
  // Only a number, as the control itself shows it. A text the answer made for
  // the value is not ours to repeat, and it stands right there.
  const value =
    p?.value !== undefined &&
    !('options' in p && p.options) &&
    !('display' in p && p.display !== undefined)
      ? String(Number(p.value.toFixed(3)))
      : undefined;
  const words: Record<string, string | undefined> = {
    value,
    other: other && 'label' in other ? other.label : undefined,
  };
  const text = words['other']
    ? labels.conflict
    : value !== undefined
    ? labels.wentBack
    : labels.undone;
  return text.replace(/\{(value|other)\}/g, (_, key) => words[key] ?? '');
}

/**
 * The default renderer for frames. It adds the class `tp-answer-ui-view` to the
 * host, keeps one wrapper per node index and removes everything on destroy.
 * Model output reaches it only as validated frame data.
 */
export function createAnswerUiView(
  host: HTMLElement,
  options: AnswerUiViewOptions = {}
): AnswerUiDomView {
  const nodes: { wrapper: HTMLElement; view: NodeView }[] = [];
  let alive = true;
  let last: Frame | null = null;
  // Undefined until the first frame. What was undone before is no news.
  let told: InputRejection | null | undefined;
  const notice = createNotice(host);
  // The person changed something, and the next frame answers it.
  let used = false;
  // What the page showed before the changes that are still to be said.
  let before: Frame | null = null;
  let switched: Element | undefined;
  let receive: AnswerUiInput = () => undefined;
  const send: AnswerUiInput = (index, value) => {
    used = true;
    if (!notice.waiting) before = last;
    notice.begin();
    const el = nodes[index]?.view.beside(viewPosition(value));
    if (el?.matches('button') || el?.querySelector('input[type=checkbox]'))
      switched = el;
    return receive(index, value);
  };
  function tell(
    frame: Frame,
    rejection: InputRejection,
    labels?: Partial<AnswerUiLabels>
  ) {
    const text = describe(frame, rejection, mergeLabels(labels));
    // A clock has no control of its own. The button that started it is the
    // best guess, and else the end of the answer.
    const beside =
      rejection.code === 'clock-stopped'
        ? switched?.isConnected
          ? switched
          : host
        : nodes[rejection.index]?.view.beside(
            rejection.code === 'constraint' ? rejection.item : undefined
          );
    if (text && beside) notice.show(text, beside, rejection.code);
  }
  host.classList.add('tp-answer-ui-view');
  function trim(length: number) {
    while (nodes.length > length) {
      const last = nodes.pop();
      last?.view.destroy();
      last?.wrapper.remove();
    }
  }
  return {
    render(frame, input, state = {}) {
      if (!alive) return;
      receive = input;
      const list = frame?.nodes ?? [];
      trim(list.length);
      drawTogether(host, () => {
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
          entry.view.render(node, i, send, state, frame ?? undefined);
          if (frame && frame !== last) entry.view.drawn(frame);
        }
      });
      const { rejection = null } = state;
      if (told === undefined) told = rejection;
      if (used && frame !== last) {
        used = false;
        notice.accepted();
        // Only what the person did. A clock would never stop talking.
        notice.results(() => (before && last ? newResults(before, last) : ''));
      }
      last = frame;
      notice.follow();
      if (frame && rejection && rejection !== told) {
        told = rejection;
        tell(frame, rejection, state.labels);
      }
    },
    destroy() {
      if (!alive) return;
      alive = false;
      notice.destroy();
      trim(0);
      host.classList.remove('tp-answer-ui-view');
    },
  };
}
