// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import type { AnswerNode, Frame, ViewItem } from '../api';
import { viewChange, viewKey, viewPointer } from '../index';
import {
  createAnswerView,
  type RangeControl,
  type RangeMount,
} from './dom';
import { answerStyles, installAnswerStyles } from './styles';

function must<T>(value: T | null | undefined): T {
  if (value == null) throw Error('Missing value');
  return value;
}
const items: ViewItem[] = [
  { tag: 'stack', depth: 0 },
  {
    tag: 'input',
    depth: 1,
    type: 'range',
    label: 'Speed',
    min: 0,
    max: 10,
    step: 2,
    value: 4,
    change: true,
  },
  { tag: 'input', depth: 1, type: 'checkbox', label: 'Loop', checked: false },
  { tag: 'button', depth: 1, text: 'Reset', press: true },
  { tag: 'text', depth: 1, text: 'Four', tone: 'muted', size: 'small' },
  {
    tag: 'svg',
    depth: 1,
    width: 200,
    height: 100,
    label: 'Board',
    pointer: true,
  },
  {
    tag: 'circle',
    depth: 2,
    cx: 20,
    cy: 30,
    r: 8,
    fill: 'signal',
    label: 'Handle',
    pointer: true,
    keyboard: true,
  },
  { tag: 'rect', depth: 2, x: 1, y: 2, width: 3, height: 4, press: true },
];
const nodes: AnswerNode[] = [
  { type: 'view', items },
  { type: 'slider', label: 'Copies', value: 30, min: 1, max: 100 },
  { type: 'button', label: 'Add', disabled: false },
  { type: 'select', label: 'Paper', value: 1, options: ['Matte', 'Gloss'] },
  { type: 'toggle', label: 'Rush', value: 0 },
  { type: 'metric', label: 'Total', value: '$42' },
  {
    type: 'chart',
    kind: 'bar',
    title: 'Cost',
    unit: 'USD',
    points: [
      ['Print', 30],
      ['Ship', 12],
    ],
  },
  { type: 'table', rows: [['Paper', 'Gloss']] },
  { type: 'text', value: 'Ready in two days' },
  { type: 'timer', command: 'hold' },
];
const frame = (list = nodes, revision = 1): Frame => ({ revision, nodes: list });

function setup(options?: Parameters<typeof createAnswerView>[1]) {
  const host = document.createElement('div');
  document.body.append(host);
  const input = vi.fn();
  const view = createAnswerView(host, options);
  return { host, input, view };
}
function fire(el: Element, type: string, init: Record<string, unknown> = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, init);
  el.dispatchEvent(event);
  return event;
}
afterEach(() => document.body.replaceChildren());

test('renders every node type with host-owned markup and accessible names', () => {
  const { host, input, view } = setup();
  view.render(frame(), input);
  expect(host.classList.contains('tp-answer-view')).toBe(true);
  const q = <T extends Element>(selector: string) => {
    const el = host.querySelector<T>(selector);
    if (!el) throw Error('Missing ' + selector);
    return el;
  };
  // View primitives.
  expect(q('.primitive-view [data-primitive="stack"]')).toBeTruthy();
  expect(q('input[type=range][aria-label="Speed"]').getAttribute('step')).toBe(
    '2'
  );
  expect(q('input[type=checkbox][aria-label="Loop"]')).toBeTruthy();
  expect(q('.primitive-view button').textContent).toBe('Reset');
  expect(q('[data-primitive="text"]').getAttribute('data-tone')).toBe('muted');
  expect(q('svg').getAttribute('viewBox')).toBe('0 0 200 100');
  expect(q('svg').getAttribute('aria-label')).toBe('Board');
  expect(q('circle').getAttribute('data-fill')).toBe('signal');
  expect(q('circle').getAttribute('aria-label')).toBe('Handle');
  expect(q('rect').getAttribute('role')).toBe('button');
  // Frame-level controls.
  expect(
    q<HTMLInputElement>('input[type=range][aria-label="Copies"]').value
  ).toBe('30');
  expect([...host.querySelectorAll('button')].map((b) => b.textContent)).toEqual(
    ['Reset', 'Add']
  );
  expect(q<HTMLSelectElement>('select[aria-label="Paper"]').selectedIndex).toBe(
    1
  );
  expect(q('input[type=checkbox][aria-label="Rush"]')).toBeTruthy();
  expect(q('.metric[role=status]').textContent).toBe('Total$42');
  expect(q('figure figcaption').textContent).toBe('CostUSD');
  expect(q('table[aria-label] th').textContent).toBe('Paper');
  expect(q('strong').textContent).toBe('Ready in two days');
  // Nothing a model wrote becomes markup or style.
  expect(host.querySelector('script,style,[style*="url"]')).toBeNull();
  view.destroy();
  expect(host.childElementCount).toBe(0);
});

test('sends the encoded input for change, press, key and pointer', () => {
  const { host, input, view } = setup();
  view.render(frame(), input);
  const speed = must(host.querySelector<HTMLInputElement>('[aria-label="Speed"]'));
  speed.value = '6';
  fire(speed, 'input');
  expect(input).toHaveBeenLastCalledWith(0, viewChange(1, 6));
  const loop = must(host.querySelector<HTMLInputElement>('[aria-label="Loop"]'));
  loop.checked = true;
  fire(loop, 'change');
  expect(input).toHaveBeenLastCalledWith(0, viewChange(2, true));
  must(host.querySelector<HTMLButtonElement>('.primitive-view button')).click();
  expect(input).toHaveBeenLastCalledWith(0, 4);
  // A pressable shape answers click, Enter and Space.
  const rect = must(host.querySelector('rect'));
  fire(rect, 'click');
  expect(input).toHaveBeenLastCalledWith(0, 8);
  fire(rect, 'keydown', { key: 'Enter' });
  expect(input).toHaveBeenCalledTimes(5);
  // Keyboard on a focusable handle.
  const circle = must(host.querySelector('circle'));
  expect(circle.getAttribute('tabindex')).toBe('0');
  const key = fire(circle, 'keydown', { key: 'ArrowRight' });
  expect(key.defaultPrevented).toBe(true);
  expect(input).toHaveBeenLastCalledWith(0, viewKey(6, 'ArrowRight'));
  fire(circle, 'keydown', { key: 'a' });
  expect(input).toHaveBeenCalledTimes(6);
  // Pointer and drag, in the coordinates of the enclosing SVG.
  const surface = must(host.querySelector<HTMLElement>('.primitive-view'));
  const captured = new Set<number>();
  surface.setPointerCapture = (id) => void captured.add(id);
  surface.hasPointerCapture = (id) => captured.has(id);
  surface.releasePointerCapture = (id) => void captured.delete(id);
  const svg = must(host.querySelector('svg'));
  Object.assign(svg, {
    // Half scale and an offset, as a responsive layout would give.
    getScreenCTM: () => ({
      inverse: () => ({ scale: 2, dx: -10, dy: -20 }),
    }),
  });
  vi.stubGlobal(
    'DOMPoint',
    class {
      constructor(public x: number, public y: number) {}
      matrixTransform(m: { scale: number; dx: number; dy: number }) {
        return { x: (this.x + m.dx) * m.scale, y: (this.y + m.dy) * m.scale };
      }
    }
  );
  const pointer = { pointerId: 7, isPrimary: true, button: 0 };
  fire(circle, 'pointerdown', { ...pointer, clientX: 20, clientY: 35 });
  expect(input).toHaveBeenLastCalledWith(0, viewPointer(6, 'down', 20, 30));
  fire(surface, 'pointermove', { ...pointer, clientX: 60, clientY: 45 });
  expect(input).toHaveBeenLastCalledWith(0, viewPointer(6, 'move', 100, 50));
  // Samples are clamped to the view box.
  fire(surface, 'pointerup', { ...pointer, clientX: 999, clientY: 0 });
  expect(input).toHaveBeenLastCalledWith(0, viewPointer(6, 'up', 200, 0));
  expect(captured.size).toBe(0);
  fire(surface, 'pointermove', { ...pointer, clientX: 1, clientY: 1 });
  expect(input).toHaveBeenCalledTimes(9);
  vi.unstubAllGlobals();

  // Frame-level controls send plain values on their node index.
  const copies = must(host.querySelector<HTMLInputElement>('[aria-label="Copies"]'));
  copies.value = '31';
  fire(copies, 'input');
  expect(input).toHaveBeenLastCalledWith(1, 31);
  must([...host.querySelectorAll('button')].at(-1)).click();
  expect(input).toHaveBeenLastCalledWith(2, 1);
  const paper = must(host.querySelector<HTMLSelectElement>('select'));
  paper.selectedIndex = 0;
  fire(paper, 'change');
  expect(input).toHaveBeenLastCalledWith(3, 0);
  const rush = must(host.querySelector<HTMLInputElement>('[aria-label="Rush"]'));
  rush.checked = true;
  fire(rush, 'change');
  expect(input).toHaveBeenLastCalledWith(4, 1);
});

test('focus stays on the same control across revisions and selective updates', () => {
  const { host, input, view } = setup();
  view.render(frame(), input);
  const speed = must(host.querySelector<HTMLInputElement>('[aria-label="Speed"]'));
  speed.focus();
  expect(document.activeElement).toBe(speed);
  // A selective update: one item and one node changed, the rest keep identity.
  const metric = must(host.querySelector('.metric'));
  const edited = items.map((item, i) =>
    i === 1 ? { ...item, value: 6 } : item
  );
  view.render(
    frame(
      nodes.map((node, i) =>
        i === 0
          ? { type: 'view', items: edited }
          : i === 5
          ? { type: 'metric', label: 'Total', value: '$50' }
          : node
      ),
      1
    ),
    input
  );
  expect(document.activeElement).toBe(speed);
  expect(speed.value).toBe('6');
  expect(host.querySelector('.metric')).toBe(metric);
  expect(metric.textContent).toBe('Total$50');
  // A new revision appends items and nodes.
  view.render(
    frame(
      [
        {
          type: 'view',
          items: [...edited, { tag: 'text', depth: 1, text: 'More' }],
        },
        ...nodes.slice(1),
        { type: 'text', value: 'Appended' },
      ],
      2
    ),
    input
  );
  expect(document.activeElement).toBe(speed);
  expect(host.querySelectorAll('strong')).toHaveLength(2);
  // A revision that reshapes the view before the control keeps focus on the
  // control with the same name.
  view.render(
    frame(
      [
        {
          type: 'view',
          items: [
            { tag: 'stack', depth: 0 },
            { tag: 'text', depth: 1, text: 'Intro' },
            ...edited.slice(1),
          ],
        },
        ...nodes.slice(1),
      ],
      3
    ),
    input
  );
  const moved = must(host.querySelector<HTMLInputElement>('[aria-label="Speed"]'));
  expect(document.activeElement).toBe(moved);
  // A frame-level slider keeps its element, and a fresh node reference with
  // the same value resets a native draft the guest refused.
  const copies = must(host.querySelector<HTMLInputElement>('[aria-label="Copies"]'));
  copies.focus();
  copies.value = '99';
  view.render(
    frame(
      nodes.map((node, i) => (i === 1 ? { ...node } : node)),
      3
    ),
    input
  );
  expect(document.activeElement).toBe(copies);
  expect(copies.value).toBe('30');
});

test('a disabled view sends nothing and marks its controls', () => {
  const { host, input, view } = setup();
  view.render(frame(), input, { disabled: true });
  const copies = must(host.querySelector<HTMLInputElement>('[aria-label="Copies"]'));
  expect(copies.disabled).toBe(true);
  copies.value = '31';
  fire(copies, 'input');
  must(host.querySelector<HTMLButtonElement>('.primitive-view button')).click();
  fire(must(host.querySelector('rect')), 'click');
  expect(input).not.toHaveBeenCalled();
  view.render(frame(), input);
  expect(copies.disabled).toBe(false);
});

test('one mount hook per range item hands over a typed control whose stale change is inert', () => {
  const mounts: {
    slot: HTMLElement;
    control: RangeControl;
    updates: RangeControl[];
    destroyed: boolean;
  }[] = [];
  const { host, input, view } = setup({
    mountRange(slot, control): RangeMount {
      const record = { slot, control, updates: [control], destroyed: false };
      mounts.push(record);
      return {
        update: (next) => record.updates.push(next),
        destroy: () => (record.destroyed = true),
      };
    },
  });
  view.render(frame(), input);
  // The range inside the view and the frame-level slider, and nothing else.
  expect(mounts.map((m) => m.control.label)).toEqual(['Speed', 'Copies']);
  expect(host.querySelector('input[type=range]')).toBeNull();
  const [speed, copies] = mounts;
  expect(Object.keys(speed.control).sort()).toEqual(
    ['change', 'disabled', 'label', 'max', 'min', 'step', 'value'].sort()
  );
  expect(speed.control).toMatchObject({
    label: 'Speed',
    min: 0,
    max: 10,
    step: 2,
    value: 4,
    disabled: false,
  });
  expect(copies.control).toMatchObject({ min: 1, max: 100, step: 1, value: 30 });
  expect(host.contains(speed.slot) && host.contains(copies.slot)).toBe(true);
  speed.control.change(8);
  expect(input).toHaveBeenLastCalledWith(0, viewChange(1, 8));
  copies.control.change(31);
  expect(input).toHaveBeenLastCalledWith(1, 31);
  // Out-of-range and fractional values never reach the guest unbounded.
  copies.control.change(1e9);
  expect(input).toHaveBeenLastCalledWith(1, 100);
  speed.control.change(Number.NaN);
  expect(input).toHaveBeenCalledTimes(3);

  // The same control, a new value: one update, the same slot and callback.
  view.render(
    frame(
      nodes.map((node, i) =>
        i === 1 ? ({ ...node, value: 31 } as AnswerNode) : node
      ),
      1
    ),
    input
  );
  expect(mounts).toHaveLength(2);
  expect(copies.updates.at(-1)).toMatchObject({ value: 31 });
  expect(must(copies.updates.at(-1)).change).toBe(copies.control.change);

  // Replace both controls. The old callbacks go inert.
  input.mockClear();
  view.render(
    frame(
      [
        { type: 'view', items: [{ tag: 'text', depth: 0, text: 'Gone' }] },
        { type: 'text', value: 'No slider' },
      ],
      2
    ),
    input
  );
  expect(speed.destroyed && copies.destroyed).toBe(true);
  speed.control.change(2);
  copies.control.change(2);
  expect(input).not.toHaveBeenCalled();

  view.render(frame(), input);
  expect(mounts).toHaveLength(4);
  view.destroy();
  expect(mounts.every((m) => m.destroyed)).toBe(true);
  mounts[3].control.change(5);
  expect(input).not.toHaveBeenCalled();
});

test('theme tokens default to the chat theme and Threadplane colors', () => {
  for (const token of ['ink', 'paper', 'signal', 'muted', 'tint'])
    expect(answerStyles).toContain('--tp-answer-' + token);
  expect(answerStyles).toMatch(
    /var\(--tp-answer-ink,\s*var\(--tp-chat-text,\s*var\(--tplane-chat-text,\s*#15253e\)\)\)/
  );
  expect(answerStyles).toMatch(/--tp-chat-accent.*--tplane-chat-primary/s);
  installAnswerStyles(document);
  installAnswerStyles(document);
  expect(document.head.querySelectorAll('style[data-tp-answer]')).toHaveLength(
    1
  );
});

test('a strict style policy has two supported ways to get the style sheet', () => {
  const marked = () => [...document.head.querySelectorAll('[data-tp-answer]')];
  for (const node of marked()) node.remove();
  // A nonce the policy allows. The components then find the sheet in place.
  installAnswerStyles(document, { nonce: 'r4nd0m' });
  expect(marked()).toHaveLength(1);
  expect((marked()[0] as HTMLStyleElement).nonce).toBe('r4nd0m');
  expect(marked()[0].textContent).toBe(answerStyles);
  installAnswerStyles(document);
  expect(marked()).toHaveLength(1);

  // Or the application's own sheet, marked so no inline element is added.
  marked()[0].remove();
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/assets/answers.css';
  link.setAttribute('data-tp-answer', '');
  document.head.append(link);
  installAnswerStyles(document);
  expect(marked()).toEqual([link]);
  expect(document.head.querySelector('style[data-tp-answer]')).toBeNull();
  link.remove();

});

test('a button on the signal color takes the text color meant for it', () => {
  const rule = (selector: string) => {
    const at = answerStyles.indexOf(selector);
    expect(at).toBeGreaterThan(-1);
    return answerStyles.slice(at, answerStyles.indexOf('}', at));
  };
  expect(rule('.tp-answer-view button, .tp-answer__retry {')).toContain('color: var(--tp-answer-on-signal-used); background: var(--tp-answer-signal-used)');
  expect(rule("button[aria-pressed='false']")).toContain('color: var(--tp-answer-ink-used); background: var(--tp-answer-tint-used)');
});
