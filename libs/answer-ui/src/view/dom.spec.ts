// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type {
  AnswerUiNode,
  Frame,
  InputRejection,
  InputValue,
  ViewItem,
} from '../api';
import { viewChange, viewChart, viewKey, viewPointer } from '../index';
import {
  blockState,
  createAnswerUiView,
  type RangeControl,
  type RangeMount,
} from './dom';
import { chartStyles } from './chart-styles';
import { cssColor } from './color';
import { answerUiStyles, installAnswerUiStyles } from './styles';
import { tokenStyles } from './token-styles';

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
const nodes: AnswerUiNode[] = [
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
const frame = (list = nodes, revision = 1): Frame => ({
  revision,
  nodes: list,
});

function setup(options?: Parameters<typeof createAnswerUiView>[1]) {
  const host = document.createElement('div');
  document.body.append(host);
  const input = vi.fn();
  const view = createAnswerUiView(host, options);
  return { host, input, view };
}
function fire(el: Element, type: string, init: Record<string, unknown> = {}) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, init);
  el.dispatchEvent(event);
  return event;
}
afterEach(() => document.body.replaceChildren());

test('the answer and nested stacks use one shrinkable column without extra figure dividers', () => {
  expect(answerUiStyles).toMatch(/\.tp-answer-ui-view \{[^}]*display: grid;[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  expect(answerUiStyles).toMatch(/\[data-primitive='stack'\][^{]*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  expect(answerUiStyles).not.toMatch(/\.tp-answer-ui-view figure \{[^}]*border-top/);
});

test('renders every node type with host-owned markup and accessible names', () => {
  const { host, input, view } = setup();
  view.render(frame(), input);
  expect(host.classList.contains('tp-answer-ui-view')).toBe(true);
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
  expect(
    [...host.querySelectorAll('button')].map((b) => b.textContent)
  ).toEqual(['Reset', 'Add']);
  expect(q<HTMLSelectElement>('select[aria-label="Paper"]').selectedIndex).toBe(
    1
  );
  expect(q('input[type=checkbox][aria-label="Rush"]')).toBeTruthy();
  expect(q('.metric').textContent).toBe('Total$42');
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
  const speed = must(
    host.querySelector<HTMLInputElement>('[aria-label="Speed"]')
  );
  speed.value = '6';
  fire(speed, 'input');
  expect(input).toHaveBeenLastCalledWith(0, viewChange(1, 6));
  const loop = must(
    host.querySelector<HTMLInputElement>('[aria-label="Loop"]')
  );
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
  const copies = must(
    host.querySelector<HTMLInputElement>('[aria-label="Copies"]')
  );
  copies.value = '31';
  fire(copies, 'input');
  expect(input).toHaveBeenLastCalledWith(1, 31);
  must([...host.querySelectorAll('button')].at(-1)).click();
  expect(input).toHaveBeenLastCalledWith(2, 1);
  const paper = must(host.querySelector<HTMLSelectElement>('select'));
  paper.selectedIndex = 0;
  fire(paper, 'change');
  expect(input).toHaveBeenLastCalledWith(3, 0);
  const rush = must(
    host.querySelector<HTMLInputElement>('[aria-label="Rush"]')
  );
  rush.checked = true;
  fire(rush, 'change');
  expect(input).toHaveBeenLastCalledWith(4, 1);
});

test('focus stays on the same control across revisions and selective updates', () => {
  const { host, input, view } = setup();
  view.render(frame(), input);
  const speed = must(
    host.querySelector<HTMLInputElement>('[aria-label="Speed"]')
  );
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
  const moved = must(
    host.querySelector<HTMLInputElement>('[aria-label="Speed"]')
  );
  expect(document.activeElement).toBe(moved);
  // A frame-level slider keeps its element, and a fresh node reference with
  // the same value resets a native draft the guest refused.
  const copies = must(
    host.querySelector<HTMLInputElement>('[aria-label="Copies"]')
  );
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
  const copies = must(
    host.querySelector<HTMLInputElement>('[aria-label="Copies"]')
  );
  expect(copies.disabled).toBe(true);
  copies.value = '31';
  fire(copies, 'input');
  must(host.querySelector<HTMLButtonElement>('.primitive-view button')).click();
  fire(must(host.querySelector('rect')), 'click');
  expect(input).not.toHaveBeenCalled();
  view.render(frame(), input);
  expect(copies.disabled).toBe(false);
});

test('a bare custom range gets room to drag past its ends without padding a host fieldset', () => {
  installAnswerUiStyles(document);
  const range = document.createElement('input');
  range.type = 'range';
  const { view, input } = setup({
    mountRange(slot) {
      slot.append(range);
      return { update: vi.fn(), destroy: () => range.remove() };
    },
  });
  view.render(frame([{ type: 'view', items }]), input);
  const slot = must(range.parentElement);
  expect(getComputedStyle(slot).paddingInline).toBe('16px');

  const fieldset = document.createElement('fieldset');
  slot.append(fieldset);
  fieldset.append(range);
  expect(getComputedStyle(slot).paddingInline).not.toBe('16px');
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
  expect(copies.control).toMatchObject({
    min: 1,
    max: 100,
    step: 1,
    value: 30,
  });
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
        i === 1 ? ({ ...node, value: 31 } as AnswerUiNode) : node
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
  expect(answerUiStyles).toContain('var(--tp-chat-font-family, var(--tplane-chat-font-family,');
  expect(answerUiStyles).toContain('var(--tp-chat-radius-card, var(--tplane-chat-radius-card, var(--ds-radius-lg, 12px)))');
  expect(answerUiStyles).toContain('var(--tp-chat-border, var(--tplane-chat-separator,');
  for (const token of ['ink', 'paper', 'signal', 'muted', 'tint'])
    expect(answerUiStyles).toContain('--tp-answer-ui-' + token);
  expect(answerUiStyles).toMatch(
    /var\(--tp-answer-ui-ink,\s*var\(--tp-chat-text,\s*var\(--tplane-chat-text,\s*var\(--ds-text-primary,\s*#0a0a0a\)\)\)\)/
  );
  expect(answerUiStyles).toMatch(/--tp-chat-accent.*--tplane-chat-primary/s);
  installAnswerUiStyles(document);
  installAnswerUiStyles(document);
  expect(document.head.querySelectorAll('style[data-tp-answer-ui]')).toHaveLength(
    1
  );
});

describe('without a chat theme', () => {
  // An old browser reads the first rule alone.
  const query = '@supports (color: light-dark(#000, #fff)) {';
  const [base, later] = answerUiStyles.split(query);
  const schemes = later.slice(0, later.indexOf('\n}\n'));
  // The last fallback of each token, as [light, dark].
  const colors = (name: string) => {
    const last = (rules: string) => {
      const at = rules.indexOf(`--tp-answer-ui-${name}-used:`);
      return at < 0 ? undefined : rules.slice(at, rules.indexOf(';', at));
    };
    const [, only] = must(must(last(base)).match(/, (#\w+)\)+$/));
    const both = last(schemes)?.match(/, light-dark\((#\w+), (#\w+)\)\)+$/);
    return both ? [both[1], both[2], only] : [only, only, only];
  };

  test('a browser without light-dark() keeps every color', () => {
    expect(answerUiStyles.split(query)).toHaveLength(2);
    expect(answerUiStyles.replace(query, '').replace(schemes, '')).not.toContain('light-dark(');
    for (const name of ['ink', 'paper', 'words', 'muted', 'tint'])
      expect(colors(name)[2]).toBe(colors(name)[0]);
  });

  test('a page with no color scheme gets the light colors', () => {
    // light-dark() takes its first half there.
    const names = ['ink', 'paper', 'signal', 'words', 'mark', 'on-mark', 'muted', 'tint'];
    expect(names.map((name) => colors(name)[0])).toEqual([
      '#0a0a0a', '#fff', '#15253e', '#fff', '#cb7800', '#0a0a0a', '#5b626d', '#f6f7f9',
    ]);
  });

  test('standalone actions follow the chat preset and marks retain contrast on white', () => {
    expect(colors('signal')).toEqual(['#15253e', '#ffaf00', '#15253e']);
    expect(colors('mark')[0]).toBe('#cb7800');
    expect(cssColor('signal')).toBe(colors('mark')[0]);
    // What a browser cannot read would leave it with no color at all. What the
    // others make of the accent of a chat is checked by e2e/accent.ts.
    for (const sheet of [tokenStyles, chartStyles])
      expect(sheet.split('@supports')[0]).not.toContain('(from ');
  });

  test('a dark page gets the colors of a dark chat', () => {
    const chat = readFileSync(
      resolve(import.meta.dirname, '../../../react/src/chat/styles.css'),
      'utf8'
    );
    for (const [name, theirs] of [
      ['ink', 'text'],
      ['paper', 'surface'],
      ['muted', 'muted'],
      ['tint', 'surface-alt'],
    ]) {
      // Chat names its default colors once, and its tokens fall back to them.
      const at = chat.indexOf(`--tp-chat-${theirs}: var(`);
      expect(chat.slice(at, chat.indexOf(';', at))).toContain(
        `var(--tp-auto-${theirs}, #`
      );
      expect(chat).toMatch(
        new RegExp(`--tp-auto-${theirs}: light-dark\\(#\\w+, ${colors(name)[1]}\\);`)
      );
    }
  });

  test('text and marks can be told from what is behind them, light and dark', () => {
    const light = (color: string) => {
      const hex = color.length === 4 ? color.replace(/\w/g, '$&$&') : color;
      const [r, g, b] = [1, 3, 5].map((at) => {
        const part = parseInt(hex.slice(at, at + 2), 16) / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => {
      const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
      return (high + 0.05) / (low + 0.05);
    };
    const series = [...answerUiStyles.matchAll(/--series: (#\w+)/g)].map(([, color]) => color);
    // Three of a chart, and two more that only a plot has.
    expect(series).toHaveLength(5);
    // The canvas of a page: white, or what Chromium and Safari make it in the dark.
    for (const [scheme, pages] of [['#ffffff'], ['#121212', '#1e1e1e']].entries()) {
      const color = (name: string) => colors(name)[scheme];
      for (const back of [...pages, color('paper'), color('tint')])
        expect(contrast(color('ink'), back)).toBeGreaterThan(4.5);
      for (const back of [...pages, color('paper')]) {
        // Small text, and the edges of fields.
        expect(contrast(color('muted'), back)).toBeGreaterThan(4.5);
        for (const mark of [color('mark'), ...series])
          expect(contrast(mark, back)).toBeGreaterThan(3);
      }
      expect(contrast(color('mark'), color('tint'))).toBeGreaterThan(3);
      expect(contrast(color('words'), color('signal'))).toBeGreaterThan(4.5);
      expect(contrast(color('on-mark'), color('mark'))).toBeGreaterThan(4.5);
    }
  });
});

test('a strict style policy has two supported ways to get the style sheet', () => {
  const marked = () => [...document.head.querySelectorAll('[data-tp-answer-ui]')];
  for (const node of marked()) node.remove();
  // A nonce the policy allows. The components then find the sheet in place.
  installAnswerUiStyles(document, { nonce: 'r4nd0m' });
  expect(marked()).toHaveLength(1);
  expect((marked()[0] as HTMLStyleElement).nonce).toBe('r4nd0m');
  expect(marked()[0].textContent).toBe(answerUiStyles);
  installAnswerUiStyles(document);
  expect(marked()).toHaveLength(1);

  // Or the application's own sheet, marked so no inline element is added.
  marked()[0].remove();
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/assets/answers.css';
  link.setAttribute('data-tp-answer-ui', '');
  document.head.append(link);
  installAnswerUiStyles(document);
  expect(marked()).toEqual([link]);
  expect(document.head.querySelector('style[data-tp-answer-ui]')).toBeNull();
  link.remove();
});

test('a button on the signal color takes the text color meant for it', () => {
  const rule = (selector: string) => {
    const at = answerUiStyles.indexOf(selector);
    expect(at).toBeGreaterThan(-1);
    return answerUiStyles.slice(at, answerUiStyles.indexOf('}', at));
  };
  expect(rule('.tp-answer-ui-view button, .tp-answer-ui__retry {')).toContain(
    'color: var(--tp-answer-ui-on-signal-used); background: var(--tp-answer-ui-signal-used)'
  );
  expect(rule("button[aria-pressed='false']")).toContain(
    'color: var(--tp-answer-ui-ink-used); background: var(--tp-answer-ui-tint-used)'
  );
});

const only = (item: object, more: object[] = []) =>
  ({
    revision: 1,
    nodes: [{ type: 'view', items: [{ depth: 0, ...item }, ...more] }],
  } as unknown as Frame);
function mounted(item: object, more: object[] = []) {
  const host = document.createElement('div');
  document.body.append(host);
  const view = createAnswerUiView(host);
  const sent: InputValue[] = [];
  const render = (next: object, rest: object[] = more) =>
    view.render(only(next, rest), (_, code) => sent.push(code));
  render(item);
  return { host, render, sent, view };
}
test('a number field sends allowed values only and never rewrites typing', () => {
  const p = {
    tag: 'input',
    type: 'number',
    label: 'Rate',
    min: 1,
    max: 20,
    step: 0.5,
    value: 6,
    change: true,
  };
  const { host, render, sent } = mounted(p);
  const input = host.querySelector('input') as HTMLInputElement;
  input.focus();
  for (const typed of ['0', '', '6.2', '12.5']) {
    input.value = typed;
    input.dispatchEvent(new Event('input'));
  }
  expect(sent).toEqual([viewChange(0, 12.5)]);
  input.value = '12.';
  render({ ...p, value: 12.5, label: 'New' });
  expect(host.querySelector('span')?.textContent).toBe('New');
  // Leaving the field settles on the nearest value it allows.
  input.value = '99';
  input.dispatchEvent(new Event('change'));
  expect(input.value).toBe('20');
  expect(sent.at(-1)).toBe(viewChange(0, 20));
});
test('a range shows and speaks its display text', () => {
  const p = {
    tag: 'input',
    type: 'range',
    label: 'Rate',
    min: 0,
    max: 9,
    step: 0.1,
    value: 6.4,
    display: '6.4%',
    change: true,
  };
  const { host, render } = mounted(p);
  const output = must(host.querySelector('output'));
  expect(output.value).toBe('6.4%');
  expect(host.querySelector('input')?.getAttribute('aria-valuetext')).toBe(
    '6.4%'
  );
  expect(output.hasAttribute('data-compact')).toBe(false);
  const plain = { ...p, display: undefined };
  for (const value of [0, 6.4, 9]) {
    render({ ...plain, value });
    expect(output.hasAttribute('data-compact')).toBe(true);
  }
  render({ ...plain, max: 10000 });
  expect(output.hasAttribute('data-compact')).toBe(false);
});
test('a select keeps its options and focus and sends a position', () => {
  const p = {
    tag: 'select',
    label: 'Clay',
    options: ['A', '<b>B</b>'],
    value: 0,
    change: true,
  };
  const { host, render, sent } = mounted(p);
  const select = host.querySelector('select') as HTMLSelectElement;
  const [first] = Array.from(select.options);
  expect(select.options[1].text).toBe('<b>B</b>');
  select.focus();
  select.selectedIndex = 1;
  select.dispatchEvent(new Event('change'));
  expect(sent).toEqual([viewChange(0, 1)]);
  render({ ...p, value: 1 });
  expect(select.options[0]).toBe(first);
  expect(document.activeElement).toBe(select);
  render(p, [{ depth: 0, tag: 'text', text: 'x' }]);
});
test('charts and tables in a view are labelled, keep their rows and stay text', () => {
  const bar = {
    tag: 'chart',
    kind: 'bar',
    label: 'Cost',
    unit: 'USD',
    labels: ['<i>a</i>', 'b'],
    series: [['', [1, -2]]],
    mark: 1,
  };
  const { host, render } = mounted(bar);
  const row = host.querySelector('.bar-row');
  expect(row?.firstChild?.textContent).toBe('<i>a</i>');
  render({ ...bar, series: [['', [2345.6, 1]]] });
  expect(host.querySelector('.bar-row')).toBe(row);
  expect(row?.querySelector('b')?.textContent).toBe('2,345.6');
  render({
    ...bar,
    series: [
      ['x', [1, 2]],
      ['y', [3, 4]],
    ],
  });
  expect(host.querySelectorAll('.legend span')).toHaveLength(2);
  render({
    ...bar,
    kind: 'line',
    series: [
      ['x', [1, 2]],
      ['y', [3, 4]],
    ],
  });
  expect(host.querySelectorAll('polyline')).toHaveLength(2);
  expect(host.querySelector('thead')?.textContent).toBe('xy');
  render({
    ...bar,
    kind: 'line',
    labels: ['only'],
    series: [['', [1]]],
    mark: 0,
  });
  expect(host.querySelectorAll('.dot')).toHaveLength(1);
  const table = mounted({
    tag: 'table',
    label: 'T',
    head: ['Item', 'Cost', 'Note'],
    rows: [
      ['Clay', '$1,200.50', 'dry'],
      ['Glaze', '-3%', '2 of 3 left'],
    ],
  });
  expect(table.host.querySelector('table')?.getAttribute('aria-label')).toBe(
    'T'
  );
  expect(
    [...table.host.querySelectorAll('tbody tr:first-child > *')].map((c) =>
      c.hasAttribute('data-number')
    )
  ).toEqual([false, true, false]);
});

test('only a cell with text that cannot break may be narrower than its words', () => {
  const long = 'k'.repeat(40);
  const { host } = mounted({
    tag: 'table',
    label: 'T',
    head: ['Key', 'Note'],
    rows: [[long, 'A long sentence of short words that has room'], ['a', 'at ' + long]],
  });
  expect(
    [...host.querySelectorAll('tbody > tr > *')].map((c) => c.hasAttribute('data-long'))
  ).toEqual([true, false, false, true]);
});

test('a table that is too wide for its box can be scrolled with keys, and only then', () => {
  const looks: (() => void)[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(look: () => void) {
        looks.push(look);
      }
      observe() {
        return undefined;
      }
    }
  );
  const { host } = mounted({ tag: 'table', label: 'Weeks', head: ['A', 'B'], rows: [['1', '2']] });
  vi.unstubAllGlobals();
  const box = must(host.querySelector<HTMLElement>('.sheet'));
  expect(box.querySelector('table')?.getAttribute('aria-label')).toBe('Weeks');
  const size = (scroll: number, client: number) => {
    Object.defineProperties(box, {
      scrollWidth: { value: scroll, configurable: true },
      clientWidth: { value: client, configurable: true },
    });
    looks.forEach((look) => look());
    return ['tabindex', 'role', 'aria-label', 'data-more'].map((name) => box.getAttribute(name));
  };
  const none = [null, null, null, null];
  expect(size(300, 300)).toEqual(none);
  expect(size(400, 300)).toEqual(['0', 'group', 'Weeks', '']);
  box.scrollLeft = 100;
  box.dispatchEvent(new Event('scroll'));
  expect(box.hasAttribute('data-more')).toBe(false);
  // The person is in it. It stays a stop until they leave.
  box.focus();
  expect(size(300, 300).slice(0, 2)).toEqual(['0', 'group']);
  box.blur();
  // No further resize is necessary to remove the redundant tab stop.
  expect(box.hasAttribute('tabindex')).toBe(false);
  expect(size(300, 300)).toEqual(none);
});

test('the name of the marked place is above the lines when there are several', () => {
  const chart = (series: unknown[], mark = 1) => ({
    tag: 'chart',
    kind: 'line',
    label: 'Chance',
    unit: '%',
    labels: ['one', 'two', 'three'],
    series,
    mark,
    scrub: true,
  });
  const [low, high] = [['Low', [1, 2, 3]], ['High', [4, 5, 6]]];
  const { host, render } = mounted(chart([low]));
  const tips = () =>
    ['.knob', '.handles'].map((name) => host.querySelector(name)?.getAttribute('data-tip'));
  expect(tips()).toEqual(['two · 2 %', null]);
  render(chart([low, high]));
  expect(tips()).toEqual([null, 'two']);
  render(chart([low, high], 2));
  expect(tips()).toEqual([null, 'three']);
  expect(must(host.querySelector<HTMLElement>('.handles')).style.getPropertyValue('--across')).toBe('100');
  render(chart([low]));
  expect(tips()).toEqual(['two · 2 %', null]);
});

test('the values of a chart stay in one table, where the reader scrolled it to', () => {
  const chart = (label: string, values: number[]) => ({
    tag: 'chart',
    kind: 'line',
    label,
    labels: ['one', 'two'],
    series: [['', values]],
  });
  const { host, render } = mounted(chart('Cost', [1, 2]));
  const table = host.querySelector('.sheet > table');
  render(chart('Price', [3, 4]));
  expect(host.querySelector('.sheet > table')).toBe(table);
  expect(table?.getAttribute('aria-label')).toBe('Price');
  expect(table?.textContent).toBe('one3two4');
});

const field = (label: string, value = 0) => ({
  tag: 'input',
  depth: 1,
  type: 'number',
  label,
  min: -1e9,
  max: 1e9,
  value,
  change: true,
});
const stack = { tag: 'stack' };
test.each([
  ['a control of the same kind', field('Extra')],
  ['a note', { tag: 'text', depth: 1, text: 'Too low' }],
])('%s that appears before the field in use leaves it alone', (_, extra) => {
  const { host, render, sent } = mounted(stack, [field('Loan', 1)]);
  const input = host.querySelector('input') as HTMLInputElement;
  input.focus();
  input.value = '25';
  input.dispatchEvent(new Event('input'));
  render(stack, [extra, field('Loan', 2)]);
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe('25');
  expect(input.getAttribute('aria-label')).toBe('Loan');
  expect(host.querySelector('[data-primitive=stack]')?.lastChild).toBe(
    input.parentElement
  );
  input.value = '250';
  input.dispatchEvent(new Event('input'));
  expect(sent).toEqual([viewChange(1, 25), viewChange(2, 250)]);
  // Leaving shows what the answer settled on.
  input.dispatchEvent(new Event('blur'));
  expect(input.value).toBe('2');
  render(stack, [field('Loan', 3)]);
  expect(document.activeElement).toBe(input);
  expect(input.value).toBe('3');
});
test('a field is as wide as its number, and shows a number as it travels', () => {
  const { host, render, sent } = mounted(stack, [{ ...field('Size', 2 ** 40), min: -3e13, max: 3e13, step: 0.25 }]);
  const input = host.querySelector('input') as HTMLInputElement;
  const long = () => input.style.getPropertyValue('--long');
  expect([input.value, long()]).toEqual(['1099511627776', '13']);
  // The limits of every number are no limits to show.
  expect([input.hasAttribute('min'), input.hasAttribute('max')]).toEqual([false, false]);
  input.value = '2000000000.25';
  input.dispatchEvent(new Event('change'));
  // Past a billion it is whole, in the field as in the answer.
  expect([input.value, long()]).toEqual(['2000000000', '10']);
  expect(sent).toEqual([viewChange(1, 2e9)]);
  render(stack, [field('Size', 7)]);
  expect([input.value, long()]).toEqual(['7', '1']);
});
test('a removed field sends nothing more', () => {
  const { host, render, sent } = mounted(stack, [field('Loan', 1)]);
  const input = host.querySelector('input') as HTMLInputElement;
  render(stack, [{ tag: 'text', depth: 1, text: 'Done' }]);
  input.value = '7';
  input.dispatchEvent(new Event('change'));
  expect(sent).toEqual([]);
});
test('a slider whose label carries its value keeps its element', () => {
  const p = {
    tag: 'input',
    depth: 1,
    type: 'range',
    label: 'Rate 6',
    min: 0,
    max: 100,
    step: 5,
    value: 6.4,
    change: true,
  };
  const { host, render } = mounted(stack, [p]);
  const input = host.querySelector('input');
  expect(host.querySelector('output')?.value).toBe('6.4');
  render(stack, [{ ...p, label: 'Rate 7', value: 7 }]);
  expect(host.querySelector('input')).toBe(input);
});
test('grouped bars keep their color and say their series', () => {
  const { host } = mounted({
    tag: 'chart',
    kind: 'bar',
    label: 'P',
    labels: ['Q1'],
    series: [
      ['Plan', [-3]],
      ['Actual', [2]],
    ],
  });
  expect(host.querySelector('.negative')).toBeNull();
  expect(
    Array.from(host.querySelectorAll('.bar-row b'), (b) => b.textContent)
  ).toEqual(['Plan -3', 'Actual 2']);
});

test('a field deep inside a moved container keeps its element and its draft', () => {
  const { host, render } = mounted(stack, [
    { tag: 'grid', depth: 1, columns: 2 },
    { ...field('Loan', 1), depth: 2 },
  ]);
  const input = host.querySelector('input') as HTMLInputElement;
  input.focus();
  render(stack, [
    { tag: 'text', depth: 1, text: 'Thanks' },
    { tag: 'grid', depth: 1, columns: 2 },
    { ...field('Loan', 2), depth: 2 },
  ]);
  expect(host.querySelector('input')).toBe(input);
  expect(document.activeElement).toBe(input);
  expect(
    host.querySelector('[data-primitive=stack]')?.firstChild?.textContent
  ).toBe('Thanks');
});
test('a disabled field shows the value of the answer, not a draft', () => {
  const p = { ...field('Loan', 15), step: 15 };
  const { host, render, sent } = mounted(stack, [p]);
  const input = host.querySelector('input') as HTMLInputElement;
  input.focus();
  input.value = '47';
  input.dispatchEvent(new Event('input'));
  render(stack, [{ ...p, disabled: true }]);
  input.dispatchEvent(new Event('change'));
  input.dispatchEvent(new Event('blur'));
  expect(input.value).toBe('15');
  expect(sent).toEqual([]);
});

describe('a change that was undone', () => {
  const card = (value = 40, extra: Partial<ViewItem> = {}): Frame =>
    frame([
      {
        type: 'view',
        items: [
          { tag: 'stack', depth: 0 },
          {
            tag: 'input',
            depth: 1,
            type: 'range',
            label: 'Speed',
            min: 0,
            max: 100,
            value,
            change: true,
            ...extra,
          },
          { tag: 'button', depth: 1, text: 'Start', press: true },
          {
            tag: 'select',
            depth: 1,
            label: 'Mode',
            options: ['Slow', 'Fast'],
            value: 0,
            change: true,
          },
        ],
      },
    ]);
  const undone = (item = 1): InputRejection => ({
    code: 'constraint',
    index: 0,
    item,
    revision: 1,
  });
  const shown = (host: Element) =>
    host.querySelector('.tp-answer-ui__notice[data-shown]')?.textContent ?? null;
  const spoken = (host: Element) =>
    host.querySelector('.tp-answer-ui__said[role=status]')?.textContent ?? null;
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  test('is told in plain words, then goes away by itself', () => {
    const { host, input, view } = setup();
    view.render(card(), input);
    expect(host.querySelector('.tp-answer-ui__said')).toBeNull();
    view.render(card(), input, { rejection: undone() });
    expect(shown(host)).toBe("That doesn't work here, so it went back to 40.");
    // The visible text is not read twice, and takes no clicks or space.
    expect(
      must(host.querySelector('.tp-answer-ui__notice')).getAttribute('aria-hidden')
    ).toBe('true');
    // The region is there before its text is.
    expect(spoken(host)).toBe('');
    vi.advanceTimersByTime(700);
    expect(spoken(host)).toBe("That doesn't work here, so it went back to 40.");
    vi.advanceTimersByTime(4500);
    expect(shown(host)).not.toBeNull();
    vi.advanceTimersByTime(1000);
    expect(shown(host)).toBeNull();
    vi.advanceTimersByTime(10000);
    expect(
      host.querySelector('.tp-answer-ui__notice, .tp-answer-ui__said')
    ).toBeNull();
    view.destroy();
  });

  test('is announced once for a whole drag, and stays silent on the good steps between', () => {
    const { host, input, view } = setup();
    view.render(card(), input);
    const slider = must(host.querySelector<HTMLInputElement>('input'));
    const texts: (string | null)[] = [];
    const seen = new MutationObserver(() => undefined);
    seen.observe(host, { childList: true, subtree: true });
    let spokenTimes = 0;
    let at = 40;
    for (let step = 0; step < 30; step++) {
      fire(slider, 'input');
      if (step % 3 === 2) view.render(card(++at), input);
      else {
        // As a store without batching does it: the frame, then the reason.
        view.render(card(at), input);
        view.render(card(at), input, { rejection: undone() });
      }
      texts.push(shown(host));
      vi.advanceTimersByTime(100);
      const said = seen
        .takeRecords()
        .filter((r) => (r.target as Element).className === 'tp-answer-ui__said');
      spokenTimes += said.length;
    }
    // One steady text that follows the value. It never blinks.
    expect(texts).not.toContain(null);
    expect(texts.at(-2)).toContain('went back to 49.');
    expect(spokenTimes).toBe(0);
    view.render(card(at), input, { rejection: undone() });
    vi.advanceTimersByTime(700);
    expect(spoken(host)).toContain('went back to 50.');
    // More of the same drag is not another announcement.
    view.render(card(60), input, { rejection: undone() });
    vi.advanceTimersByTime(700);
    expect(shown(host)).toContain('60');
    expect(spoken(host)).toContain('50');
    seen.disconnect();
    view.destroy();
  });

  test('is gone after the next change that goes through, without cutting off speech', () => {
    const { host, input, view } = setup();
    view.render(card(), input);
    view.render(card(), input, { rejection: undone() });
    vi.advanceTimersByTime(700);
    // The answer goes on by itself. That is not a change by the person.
    view.render(card(), input);
    vi.advanceTimersByTime(300);
    expect(shown(host)).not.toBeNull();
    fire(must(host.querySelector('button')), 'click');
    view.render(card(), input);
    vi.advanceTimersByTime(300);
    expect(shown(host)).toBeNull();
    expect(spoken(host)).toContain('40');
    view.destroy();
  });

  /** Everything the status region says, in order. */
  function listen(host: Element) {
    const heard: string[] = [];
    const watch = new MutationObserver(() => undefined);
    watch.observe(host, { childList: true, subtree: true });
    return (ms: number) => {
      for (let t = 0; t < ms; t += 10) {
        vi.advanceTimersByTime(10);
        const said = watch
          .takeRecords()
          .some((r) => (r.target as Element).matches('.tp-answer-ui__said'));
        if (said) heard.push(must(spoken(host)).trim());
      }
      return heard;
    };
  }
  const back = (value: number) =>
    `That doesn't work here, so it went back to ${value}.`;
  const general = "That doesn't work here, so it was undone.";

  test('is announced every time it is shown again, whatever is still being said', () => {
    const { host, input, view } = setup();
    view.render(card(20), input);
    const pass = listen(host);
    const slider = must(host.querySelector<HTMLInputElement>('input'));
    let at = 20;
    for (const next of [30, 25, 35, 28, 28]) {
      fire(slider, 'input');
      view.render(card(at), input, { rejection: undone() });
      pass(700);
      fire(slider, 'input');
      view.render(card((at = next)), input);
      pass(300);
      expect(shown(host)).toBeNull();
    }
    // Gone sooner than it is usually said, but it was there to see.
    fire(slider, 'input');
    view.render(card(at), input, { rejection: undone() });
    fire(slider, 'input');
    view.render(card(40), input);
    pass(300);
    expect(shown(host)).toBeNull();
    expect(pass(1000)).toEqual([20, 30, 25, 35, 28, 28].map(back));
    view.destroy();
  });

  test('is announced for every press, and for every control that shows one', () => {
    const { host, input, view } = setup();
    view.render(card(), input);
    const pass = listen(host);
    const button = must(host.querySelector('button'));
    const press = (rejection?: InputRejection) => {
      fire(button, 'pointerdown');
      fire(button, 'pointerup');
      fire(button, 'click');
      view.render(card(), input);
      if (rejection) view.render(card(), input, { rejection });
    };
    const stop: InputRejection = { code: 'clock-stopped', revision: 1 };
    const stopped = "This stopped. Its next step can't be shown.";
    press(undone(2));
    pass(1500);
    // The text is still there. This is another press all the same.
    press(undone(2));
    pass(1500);
    press();
    view.render(card(), input, { rejection: { ...stop } });
    expect(pass(1500)).toEqual([general, general, stopped]);
    press();
    view.render(card(), input, { rejection: { ...stop } });
    pass(100);
    view.render(card(), input, { rejection: undone() });
    expect(pass(1500).slice(3)).toEqual([stopped + ' ' + back(40)]);
    view.destroy();
  });

  test('is announced once for one hold of the pointer, however it pauses', () => {
    const { host, input, view } = setup();
    view.render(card(), input);
    const pass = listen(host);
    const slider = must(host.querySelector<HTMLInputElement>('input'));
    const refuse = (value: number) => {
      fire(slider, 'input');
      view.render(card(value), input, { rejection: undone() });
    };
    for (const held of [1, 2]) {
      fire(slider, 'pointerdown');
      refuse(40);
      pass(700);
      refuse(40);
      pass(700);
      fire(slider, 'input');
      view.render(card(50), input);
      pass(400);
      expect(shown(host)).toBeNull();
      refuse(50);
      expect(shown(host)).toBe(back(50));
      // Let go outside the answer. The last reply is still on its way.
      fire(document.body, 'pointerup');
      view.render(card(50), input, { rejection: undone() });
      expect(pass(1000)).toHaveLength(held);
    }
    // With the keyboard each step is one of its own.
    refuse(50);
    expect(pass(1000)).toHaveLength(3);
    view.destroy();
  });

  test('says nothing of an edit that no longer applied, an old one, or with an empty text', () => {
    const { host, input, view } = setup();
    const old = undone();
    view.render(card(), input, { rejection: old });
    view.render(card(), input, { rejection: old });
    view.render(card(), input, {
      rejection: { code: 'stale-input', index: 0, revision: 1 },
    });
    // Its control is gone.
    view.render(card(), input, {
      rejection: { code: 'constraint', index: 0, revision: 1 },
    });
    view.render(card(), input, {
      rejection: undone(),
      labels: { wentBack: '' },
    });
    expect(host.querySelector('.tp-answer-ui__notice')).toBeNull();
    view.destroy();
  });

  test('repeats no text of the answer except the label of a control', () => {
    const { host, input, view } = setup();
    view.render(card(), input);
    view.render(card(40, { display: 'Call 555' }), input, {
      rejection: undone(),
    });
    expect(shown(host)).toBe("That doesn't work here, so it was undone.");
    view.render(card(), input, { rejection: undone(3) });
    expect(shown(host)).toBe("That doesn't work here, so it was undone.");
    const pair = frame([
      { type: 'slider', label: '<b>{value}</b> $&', value: 3, min: 1, max: 9 },
      { type: 'slider', label: 'Tables', value: 2, min: 1, max: 6 },
    ]);
    const labels = {
      conflict: 'Erst {other}, {value}.',
      wentBack: '→ {value}',
    };
    view.render(pair, input, {
      labels,
      rejection: {
        code: 'constraint',
        index: 1,
        conflictIndex: 0,
        revision: 1,
      },
    });
    expect(shown(host)).toBe('Erst <b>{value}</b> $&, 2.');
    expect(host.querySelector('b')).toBeNull();
    view.render(pair, input, {
      labels,
      rejection: { code: 'constraint', index: 1, revision: 1 },
    });
    expect(shown(host)).toBe('→ 2');
    view.destroy();
    expect(host.childElementCount).toBe(0);
  });

  test('waits until a number field is left', () => {
    const { host, input, view } = setup();
    const number = card(24, { type: 'number' });
    view.render(number, input);
    const field = must(host.querySelector<HTMLInputElement>('input'));
    field.focus();
    field.value = '3';
    fire(field, 'input');
    const again = structuredClone(number);
    view.render(again, input, { rejection: undone() });
    // "3" may be the start of 36, and the field still shows it.
    expect(shown(host)).toBeNull();
    expect(field.value).toBe('3');
    fire(field, 'change');
    view.render(structuredClone(number), input, { rejection: undone() });
    expect(field.value).toBe('24');
    expect(shown(host)).toContain('went back to 24.');
    view.destroy();
  });

  test('a clock that stopped is told by the button that was pressed, or below the answer', () => {
    const box = (el: Element, top: number, bottom: number) =>
      vi
        .spyOn(el, 'getBoundingClientRect')
        .mockReturnValue(new DOMRect(0, top, 300, bottom - top));
    const stopped = (): InputRejection => ({
      code: 'clock-stopped',
      revision: 1,
    });
    for (const press of [false, true]) {
      const { host, input, view } = setup();
      view.render(card(), input);
      const button = must(host.querySelector('button'));
      box(host, 0, 200);
      box(button, 60, 100);
      if (press) fire(button, 'click');
      view.render(card(), input, { rejection: stopped() });
      expect(shown(host)).toBe("This stopped. Its next step can't be shown.");
      expect(
        must(host.querySelector<HTMLElement>('.tp-answer-ui__notice')).style.top
      ).toBe(press ? '92px' : '192px');
      view.destroy();
    }
  });

  test('stays in sight when its control has been scrolled away', () => {
    const { host, input, view } = setup();
    view.render(card(), input);
    const button = must(host.querySelector('button'));
    const place = (el: Element, y: number, height: number) =>
      vi
        .spyOn(el, 'getBoundingClientRect')
        .mockReturnValue(new DOMRect(0, y, 300, height));
    // The window is 768 high.
    const at = (top: number, buttonTop: number, height = 2000) => {
      place(host, top, height);
      place(button, top + buttonTop, 40);
      fire(button, 'click');
      view.render(card(), input, {
        rejection: { code: 'clock-stopped', revision: 1 },
      });
      const notice = must(
        host.querySelector<HTMLElement>('.tp-answer-ui__notice')
      );
      place(notice, 0, 30);
      view.render(card(), input);
      return top + parseFloat(notice.style.top);
    };
    at(0, 0);
    expect(at(0, 100)).toBe(132);
    expect(at(-400, 100)).toBe(0);
    expect(at(-400, 1300)).toBe(738);
    expect(at(-400, 1130)).toBe(708);
    // None of the answer is in sight, so nothing else is covered.
    expect(at(-400, 100, 300)).toBe(-268);
    view.destroy();
  });

  describe('leaves what the person holds in sight', () => {
    const place = (el: Element, y: number, height: number) =>
      vi
        .spyOn(el, 'getBoundingClientRect')
        .mockReturnValue(new DOMRect(0, y, 300, height));
    /** Undoes a change of the last item. The window is 768 high. */
    const answer = (from: number, ...list: object[]) => {
      const { host, input, view } = setup();
      const draw = (rejection?: InputRejection) => {
        const items = list.map((p) => ({ depth: 0, ...p })) as ViewItem[];
        view.render(frame([{ type: 'view', items }]), input, { rejection });
      };
      draw();
      place(host, from, 2000);
      return {
        host,
        undo() {
          draw(undone(list.length - 1));
          const notice = must(
            host.querySelector<HTMLElement>('.tp-answer-ui__notice')
          );
          place(notice, 0, 30);
          draw();
          return from + parseFloat(notice.style.top);
        },
      };
    };
    const clear = (top: number, y: number, height: number) =>
      top >= 0 && top + 30 <= 768 && (top >= y + height || top + 30 <= y);

    test.each([
      ['bar', '.bar-row'],
      ['line', '.handle'],
    ])('a value of a %s chart', (kind, row) => {
      for (const y of [0, 300, 700, 740]) {
        const { host, undo } = answer(-400, { ...hours, kind });
        place(must(host.querySelector('figure')), -100, 1000);
        place(host.querySelectorAll(row)[1], y, 28);
        const [other, slider] = host.querySelectorAll('input');
        slider.focus();
        const top = undo();
        expect([y, clear(top, y, 28)]).toEqual([y, true]);
        // Beside this one, not beside the chart.
        expect(Math.abs(top - y)).toBeLessThan(60);
        expect(shown(host)).not.toBeNull();
        // The next one may be under it.
        other.focus();
        expect(shown(host)).toBeNull();
      }
    });

    test('a shape in the first drawing', () => {
      for (const from of [0, 600]) {
        const { host, undo } = answer(from, board, ball);
        const svg = must(host.querySelector('svg'));
        place(svg, from, 400);
        place(must(host.querySelector('circle')), from + 100, 60);
        expect([from, clear(undo(), from + 100, 60)]).toEqual([from, true]);
        expect(shown(host)).not.toBeNull();
        fire(svg, 'pointerdown');
        expect(shown(host)).toBeNull();
      }
    });

    test('the pointer on a drawing as high as the window', () => {
      for (const clientY of [20, 750]) {
        const { host, undo } = answer(0, { ...board, pointer: true });
        const svg = must(host.querySelector('svg'));
        place(svg, 0, 768);
        fire(svg, 'pointerdown', { clientY: 400 });
        fire(svg, 'pointermove', { clientY });
        expect([clientY, clear(undo(), clientY, 1)]).toEqual([clientY, true]);
      }
    });

    test('also when there is no room beside it', () => {
      const { host, undo } = answer(740, hours);
      const clip = document.body.appendChild(document.createElement('main'));
      clip.style.overflowY = 'hidden';
      clip.append(host);
      place(clip, 740, 900);
      place(must(host.querySelector('.bar-row')), 742, 26);
      must(host.querySelector('input')).focus();
      expect(undo()).toBeGreaterThanOrEqual(768);
    });
  });

  test('works beside a custom range', () => {
    const update = vi.fn();
    const { host, input, view } = setup({
      mountRange: () => ({ update, destroy: vi.fn() }),
    });
    view.render(card(), input);
    view.render(card(), input, { rejection: undone() });
    expect(shown(host)).toContain('went back to 40.');
    expect(must(update.mock.calls.at(-1))[0].value).toBe(40);
    view.destroy();
  });
});

const pointer = {
  pointerId: 7,
  isPrimary: true,
  button: 0,
  pointerType: 'mouse',
};
const surfaceOf = (host: Element) => {
  const surface = must(host.querySelector<HTMLElement>('.primitive-view'));
  const captured = new Set<number>();
  surface.setPointerCapture = (id) => void captured.add(id);
  surface.hasPointerCapture = (id) => captured.has(id);
  surface.releasePointerCapture = (id) => void captured.delete(id);
  return surface;
};
const box = (
  el: Element,
  x: number,
  y: number,
  width: number,
  height: number
) =>
  Object.assign(el, {
    getBoundingClientRect: () => ({
      x,
      y,
      width,
      height,
      left: x,
      top: y,
      right: x + width,
      bottom: y + height,
    }),
  });
const board = { tag: 'svg', width: 200, height: 100, label: 'Board' };
const ball = {
  tag: 'circle',
  depth: 1,
  cx: 50,
  cy: 30,
  r: 10,
  label: 'Ball',
  fill: 'signal',
  drag: true,
};
const drawn = (shape: object = ball) => {
  const view = mounted(board, [shape]);
  const surface = surfaceOf(view.host);
  // Half a unit per pixel.
  Object.assign(must(view.host.querySelector('svg')), {
    getScreenCTM: () => ({ inverse: () => ({ a: 0.5, d: 0.5 }) }),
  });
  return {
    ...view,
    surface,
    shape: must(view.host.querySelector('[data-drag]')),
  };
};
test('a draggable shape is a slider with a name, a place and keys', () => {
  const { shape, sent, render } = drawn({ ...ball, dragX: [0, 200] });
  const read = (...names: string[]) =>
    names.map((name) => shape.getAttribute(name));
  expect(
    read(
      'role',
      'aria-label',
      'tabindex',
      'data-drag',
      'aria-orientation',
      'aria-valuenow',
      'aria-valuetext'
    )
  ).toEqual(['slider', 'Ball', '0', 'x', 'horizontal', '25', '25%']);
  for (const key of ['ArrowLeft', 'PageUp', 'Home']) {
    expect(fire(shape, 'keydown', { key }).defaultPrevented).toBe(true);
    expect(sent.pop()).toBe(viewKey(1, key));
  }
  expect(fire(shape, 'keydown', { key: 'Enter' }).defaultPrevented).toBe(false);
  render(board, [{ ...ball, dragY: [10, 90], display: '3 m' }]);
  expect(
    read('data-drag', 'aria-orientation', 'aria-valuenow', 'aria-valuetext')
  ).toEqual(['y', 'vertical', '75', '3 m']);
  render(board, [ball]);
  expect(
    read(
      'data-drag',
      'aria-orientation',
      'aria-roledescription',
      'aria-valuetext'
    )
  ).toEqual(['xy', null, '2D slider', '25% across, 70% up']);
  expect(sent).toEqual([]);
});
test('Page keys still scroll for a shape that reads its own keys', () => {
  const { host, sent } = mounted(board, [
    { ...ball, drag: undefined, keyboard: true },
  ]);
  expect(
    fire(must(host.querySelector('circle')), 'keydown', { key: 'PageDown' })
      .defaultPrevented
  ).toBe(false);
  expect(sent).toEqual([]);
});
test('a shape keeps its distance from the pointer, even when the page moves under it', () => {
  const { shape, surface, sent, render } = drawn();
  fire(shape, 'pointerdown', { ...pointer, clientX: 108, clientY: 55 });
  expect([document.activeElement, sent]).toEqual([shape, []]);
  // A tremble is not a drag.
  fire(surface, 'pointermove', { ...pointer, clientX: 109, clientY: 56 });
  expect(sent).toEqual([]);
  fire(surface, 'pointermove', { ...pointer, clientX: 128, clientY: 75 });
  expect(sent.splice(0)).toEqual([viewPointer(1, 'move', 60, 40)]);
  render(board, [
    { tag: 'line', depth: 1, x1: 0, x2: 1, y1: 0, y2: 1, stroke: 'ink' },
    { ...ball, cx: 60, cy: 40, label: 'Ball 60' },
  ]);
  fire(surface, 'pointermove', { ...pointer, clientX: 128, clientY: 75 });
  fire(surface, 'pointerup', { ...pointer, clientX: 900, clientY: 900 });
  expect(sent.splice(0)).toEqual([
    viewPointer(2, 'move', 60, 40),
    viewPointer(2, 'move', 200, 100),
  ]);
  fire(surface, 'pointermove', { ...pointer, clientX: 128, clientY: 75 });
  // Let go outside the window, where the page never hears of it.
  fire(shape, 'pointerdown', { ...pointer, clientX: 108, clientY: 55 });
  fire(surface, 'pointermove', {
    ...pointer,
    clientX: 0,
    clientY: 0,
    buttons: 0,
  });
  fire(surface, 'pointermove', {
    ...pointer,
    clientX: 90,
    clientY: 90,
    buttons: 1,
  });
  expect(sent).toEqual([]);
});
test('a shape to press beside one to drag keeps its presses', () => {
  const { host, sent } = mounted(board, [
    ball,
    {
      tag: 'circle',
      depth: 1,
      cx: 65,
      cy: 30,
      r: 4,
      label: 'Lamp',
      press: true,
    },
  ]);
  const surface = surfaceOf(host);
  Object.assign(must(host.querySelector('svg')), {
    getScreenCTM: () => ({ inverse: () => ({ a: 1, d: 1 }) }),
  });
  box(must(host.querySelector('[data-drag]')), 40, 20, 20, 20);
  const lamp = must(host.querySelector('[role=button]'));
  const at = { clientX: 65, clientY: 30 };
  // Within reach of a finger that is after the ball.
  expect(fire(lamp, 'touchstart', { touches: [at] }).defaultPrevented).toBe(
    false
  );
  for (const pointerType of ['mouse', 'touch']) {
    expect(
      fire(lamp, 'pointerdown', { ...pointer, pointerType, ...at })
        .defaultPrevented
    ).toBe(false);
    expect(surface.hasPointerCapture(7)).toBe(false);
    fire(lamp, 'pointerup', { ...pointer, pointerType, ...at });
    fire(lamp, 'click');
    expect(sent.splice(0)).toEqual([3]);
  }
  fire(lamp, 'keydown', { key: 'Enter' });
  expect(sent.splice(0)).toEqual([3]);
});
test('what is drawn over a shape does not keep a press from it', () => {
  const { host, sent } = mounted(board, [
    ball,
    { tag: 'text', depth: 1, x: 50, y: 30, text: 'Ball' },
  ]);
  const view = surfaceOf(host);
  Object.assign(must(host.querySelector('svg')), {
    getScreenCTM: () => ({ inverse: () => ({ a: 1, d: 1 }) }),
  });
  box(must(host.querySelector('circle')), 40, 20, 20, 20);
  const name = must(host.querySelector('text'));
  fire(name, 'pointerdown', { ...pointer, clientX: 70, clientY: 30 });
  fire(view, 'pointermove', { ...pointer, clientX: 90, clientY: 30 });
  expect(sent).toEqual([]);
  fire(name, 'pointerdown', { ...pointer, clientX: 50, clientY: 30 });
  fire(view, 'pointermove', { ...pointer, clientX: 70, clientY: 30 });
  expect(sent).toEqual([viewPointer(1, 'move', 70, 30)]);
});
test('a finger beside a small shape takes it, and does not scroll the page', () => {
  const { host, shape, surface, sent } = drawn();
  const svg = must(host.querySelector('svg'));
  box(shape, 90, 50, 20, 20);
  const touch = (clientX: number) => ({ touches: [{ clientX, clientY: 60 }] });
  expect(fire(svg, 'touchstart', touch(125)).defaultPrevented).toBe(true);
  expect(fire(svg, 'touchstart', touch(160)).defaultPrevented).toBe(false);
  const finger = { ...pointer, pointerType: 'touch', clientY: 60 };
  fire(svg, 'pointerdown', { ...finger, clientX: 160 });
  fire(surface, 'pointermove', { ...finger, clientX: 200 });
  expect(sent).toEqual([]);
  fire(svg, 'pointerdown', { ...finger, clientX: 125 });
  fire(surface, 'pointermove', { ...finger, clientX: 145 });
  expect(sent).toEqual([viewPointer(1, 'move', 60, 30)]);
});

const hours = {
  tag: 'chart',
  kind: 'bar',
  label: 'Hours',
  unit: 'h',
  labels: ['Mon', 'Tue'],
  series: [['', [2, 6]]],
  change: true,
  min: 0,
  max: 10,
  step: 1,
};
test('charts go from left to right on every page, and each name in its own direction', () => {
  for (const kind of ['bar', 'line']) {
    const { host } = mounted({ ...hours, kind });
    const plot = host.querySelector(kind === 'bar' ? '.bars' : '.plot');
    // The range inputs are inside, so their arrow keys follow it.
    expect(plot?.getAttribute('dir')).toBe('ltr');
    expect(plot?.querySelectorAll('input[type=range]')).toHaveLength(2);
    const names = host.querySelectorAll(kind === 'bar' ? '.bar-row > span' : '.axis span');
    expect(Array.from(names, (el) => [el.textContent, el.getAttribute('dir')])).toEqual([
      ['Mon', 'auto'],
      ['Tue', 'auto'],
    ]);
  }
  // The only point is in the middle, and so is its name.
  const one = { ...hours, kind: 'line', labels: ['Mon'], series: [['', [3]]] };
  const { host } = mounted(one);
  expect(host.querySelector<HTMLElement>('.handle')?.style.left).toBe('50%');
  expect(host.querySelector<HTMLElement>('.axis')?.style.justifyContent).toBe('center');
});
test('a line chart names places between its ends, as many as fit a phone', () => {
  const axis = (labels: string[]) => {
    const { host } = mounted({ ...hours, kind: 'line', labels, series: [['', labels.map((_, i) => i % 10)]] });
    return Array.from(host.querySelectorAll<HTMLElement>('.axis .between'), (el) => [el.textContent, el.style.left]);
  };
  const count = (n: number, step = 1) => Array.from({ length: n }, (_, i) => String(i * step));
  expect(axis(count(5))).toEqual([['1', '25%'], ['2', '50%'], ['3', '75%']]);
  // Every second one, and none so near the end that the two would touch.
  expect(axis(count(9, 10))).toEqual([['20', '25%'], ['40', '50%'], ['60', '75%']]);
  expect(axis(count(10)).map(([name]) => name)).toEqual(['2', '4', '6']);
  expect(axis(count(121)).map(([name]) => name)).toEqual(['20', '40', '60', '80', '100']);
  // Long names keep to the ends, as before.
  expect(axis(['January 2024', 'February 2024', 'March 2024', 'April 2024'])).toEqual([]);
  expect(axis(['Mon', 'Tue'])).toEqual([]);
});
test.each([1e-323, 5e-324, 1e15])('a chart of values as far from others as %d is drawn', (far) => {
  const plain = { change: undefined, min: undefined, max: undefined, step: undefined };
  for (const kind of ['bar', 'line'])
    for (const more of [plain, { min: -far, max: far }, { ...plain, scrub: true, mark: 0 }])
      for (const values of [[-far, far], [0, far], [-far, 0]]) {
        const { host } = mounted({ ...hours, ...more, kind, series: [['', values]] });
        expect(host.querySelector(kind === 'bar' ? '.bars' : '.plot')).not.toBeNull();
        expect(host.innerHTML).not.toMatch(/NaN|Infinity/);
      }
});
test('a chart with a handler has a slider for each value', () => {
  for (const kind of ['bar', 'line']) {
    const { host, sent, render } = mounted({ ...hours, kind });
    const sliders = [
      ...host.querySelectorAll<HTMLInputElement>('input[type=range]'),
    ];
    expect(
      sliders.map((el) => [
        el.getAttribute('aria-label'),
        el.value,
        el.max,
        el.getAttribute('aria-valuetext'),
      ])
    ).toEqual([
      ['Mon, Hours', '2', '10', '2 h'],
      ['Tue, Hours', '6', '10', '6 h'],
    ]);
    sliders[1].focus();
    sliders[1].value = '7';
    fire(sliders[1], 'input');
    expect(sent).toEqual([viewChart(0, 1, 7)]);
    render({ ...hours, kind, series: [['', [2, 7]]] });
    expect(document.activeElement).toBe(sliders[1]);
    expect(sliders[1].isConnected).toBe(true);
    expect(sliders[1].getAttribute('aria-valuetext')).toBe('7 h');
    // Limits that stand still, so the marks do not shift under the hand.
    if (kind === 'bar')
      expect(host.querySelector<HTMLElement>('.track span')?.style.width).toBe(
        '20%'
      );
    else
      expect(host.querySelector('.ticks')?.textContent).toBe(
        '10.07.55.02.50'.replace(/\.0/g, '')
      );
  }
});
test('a chart with a total says what stays while the others move', () => {
  const split = { ...hours, series: [['', [2, 6]]], total: 8, max: 8 };
  for (const kind of ['bar', 'line']) {
    const { host, render } = mounted({ ...split, kind });
    const caption = () => host.querySelector('figcaption')?.textContent;
    expect(caption()).toBe('HoursTotal 8 h');
    for (const slider of host.querySelectorAll('input'))
      expect(slider.getAttribute('aria-description')).toBe('Total 8 h');
    // What the program gave does not add up to it.
    render({ ...split, kind, series: [['', [2, 5.5]]] });
    expect(caption()).toBe('Hours7.5 / 8 h');
    // What is lost in rounding cannot be seen, so nothing is missing.
    render({ ...split, kind, series: [['', [2.667, 5.333]]], total: 7.9996 });
    expect(caption()).toBe('HoursTotal 8 h');
    render({ ...hours, kind });
    expect(caption()).toBe('Hoursh');
    expect(host.querySelector('[aria-description]')).toBeNull();
  }
});
test('a sector is a piece of a disc, a ring or all of it, and can be pressed', () => {
  const { host, input, view } = setup();
  const pieces = [
    { from: 0, to: 90 },
    { from: 270, to: 450, inner: 20 },
    { from: 0, to: 360 },
    { from: 0, to: 360, inner: 20, label: 'Ring', press: true },
    // All of it from elsewhere, and a hole no larger than the disc.
    { from: 10.1, to: 10.1 + 359.9999999 },
    { from: 0, to: 180, inner: 60 },
  ];
  view.render(
    frame([
      {
        type: 'view',
        items: [
          { tag: 'svg', depth: 0, width: 100, height: 100, label: 'Disc' },
          ...pieces.map((p) => ({ tag: 'sector', depth: 1, cx: 50, cy: 50, r: 40, fill: 'tint', ...p })),
        ] as ViewItem[],
      },
    ]),
    input
  );
  const paths = [...host.querySelectorAll('svg > path')];
  expect(paths.map((el) => el.getAttribute('d'))).toEqual([
    'M50 10A40 40 0 0 1 78.284 21.716A40 40 0 0 1 90 50L50 50Z',
    'M10 50A40 40 0 0 1 50 10A40 40 0 0 1 90 50L70 50A20 20 0 0 0 50 30A20 20 0 0 0 30 50Z',
    'M50 10A40 40 0 0 1 50 90A40 40 0 0 1 50 10Z',
    'M50 10A40 40 0 0 1 50 90A40 40 0 0 1 50 10ZM50 30A20 20 0 0 0 50 70A20 20 0 0 0 50 30Z',
    'M57.015 10.62A40 40 0 0 1 42.985 89.38A40 40 0 0 1 57.015 10.62Z',
    'M50 10A40 40 0 0 1 90 50A40 40 0 0 1 50 90L50 90A40 40 0 0 0 90 50A40 40 0 0 0 50 10Z',
  ]);
  expect(paths[0].getAttribute('data-fill')).toBe('tint');
  expect(paths[0].hasAttribute('tabindex')).toBe(false);
  expect(paths[3].getAttribute('role')).toBe('button');
  expect(paths[3].getAttribute('aria-label')).toBe('Ring');
  fire(paths[3], 'keydown', { key: 'Enter' });
  expect(input).toHaveBeenCalledWith(0, 5);
});
test('a value the answer did not take leaves the slider of a chart where it was', () => {
  for (const kind of ['bar', 'line']) {
    const { host, render } = mounted({ ...hours, kind });
    const slider = must(host.querySelector('input'));
    slider.focus();
    slider.value = '10';
    fire(slider, 'input');
    render({ ...hours, kind });
    expect(slider.value).toBe('2');
    expect(document.activeElement).toBe(slider);
  }
});
test('a chart without one, or one that is switched off, takes nothing', () => {
  const still = mounted({
    ...hours,
    change: undefined,
    min: undefined,
    max: undefined,
    step: undefined,
  });
  expect(still.host.querySelector('input,[data-at]')).toBeNull();
  const { host, input, view } = setup();
  view.render(
    frame([{ type: 'view', items: [{ depth: 0, ...hours }] as ViewItem[] }]),
    input,
    { disabled: true }
  );
  expect(host.querySelector('input')?.disabled).toBe(true);
  const track = must(host.querySelector('[data-at]'));
  fire(track, 'pointerdown', { ...pointer, clientX: 10, clientY: 0 });
  fire(track, 'pointermove', { ...pointer, clientX: 90, clientY: 0 });
  expect(input).not.toHaveBeenCalled();
});
test('a bar follows the pointer by steps, and a tap sets it', () => {
  const { host, sent } = mounted(hours);
  const surface = surfaceOf(host);
  const track = box(
    must(host.querySelectorAll('[data-at]')[1]),
    100,
    0,
    200,
    12
  );
  // Six is at 220. Taken a little to the left of its end, it does not jump.
  fire(track, 'pointerdown', { ...pointer, clientX: 210, clientY: 5 });
  fire(surface, 'pointermove', { ...pointer, clientX: 211, clientY: 5 });
  expect(sent).toEqual([]);
  fire(surface, 'pointermove', { ...pointer, clientX: 232, clientY: 5 });
  expect(sent.splice(0)).toEqual([viewChart(0, 1, 7)]);
  fire(surface, 'pointerup', { ...pointer, clientX: 999, clientY: 5 });
  expect(sent.splice(0)).toEqual([viewChart(0, 1, 10)]);
  fire(track, 'pointerdown', { ...pointer, clientX: 142, clientY: 5 });
  expect(sent).toEqual([]);
  fire(surface, 'pointerup', { ...pointer, clientX: 142, clientY: 5 });
  expect(sent.splice(0)).toEqual([viewChart(0, 1, 2)]);
  // The page took the finger to scroll.
  fire(track, 'pointerdown', { ...pointer, clientX: 142, clientY: 5 });
  fire(surface, 'pointercancel', { ...pointer, clientX: 142, clientY: 40 });
  expect(sent).toEqual([]);
});
test('a finger on a bar goes sideways, or it scrolls the page', () => {
  const { host, sent } = mounted(hours);
  const surface = surfaceOf(host);
  const track = box(
    must(host.querySelectorAll('[data-at]')[1]),
    100,
    0,
    200,
    12
  );
  const finger = { ...pointer, pointerType: 'touch' };
  const swipe = (...moves: [number, number][]) => {
    fire(track, 'pointerdown', { ...finger, clientX: 142, clientY: 5 });
    return moves.map(([x, y]) => {
      const at = { clientX: 142 + x, clientY: 5 + y };
      fire(surface, 'pointermove', { ...finger, ...at });
      return fire(surface, 'touchmove', { touches: [at] }).defaultPrevented;
    });
  };
  expect(swipe([0, -4], [4, -9], [6, -40])).toEqual([false, false, false]);
  fire(surface, 'pointercancel', { ...finger, clientX: 148, clientY: -35 });
  // A page that is at its end stands still under the same swipe.
  swipe([0, -4], [0, -60]);
  fire(surface, 'pointerup', { ...finger, clientX: 142, clientY: -55 });
  expect(sent).toEqual([]);
  // Once the bar follows, the page must not go as well.
  expect(swipe([4, -1], [20, -30])).toEqual([true, true]);
  fire(surface, 'pointerup', { ...finger, clientX: 162, clientY: -25 });
  expect(sent.splice(0)).toEqual([viewChart(0, 1, 2), viewChart(0, 1, 3)]);
  swipe([1, 2]);
  fire(surface, 'pointerup', { ...finger, clientX: 143, clientY: 7 });
  expect(sent).toEqual([viewChart(0, 1, 2)]);
});
test('a point of a line follows the pointer up and down', () => {
  const { host, sent } = mounted({ ...hours, kind: 'line', step: 0.5 });
  const surface = surfaceOf(host);
  box(must(host.querySelector('.field')), 0, 0, 300, 100);
  const point = must(host.querySelectorAll('[data-at]')[0]);
  fire(point, 'pointerdown', { ...pointer, clientX: 3, clientY: 82 });
  fire(surface, 'pointermove', { ...pointer, clientX: 90, clientY: 62 });
  fire(surface, 'pointerup', { ...pointer, clientX: 90, clientY: 57 });
  expect(sent).toEqual([viewChart(0, 0, 4), viewChart(0, 0, 4.5)]);
});

test('a part that draws nothing yet does not end the wait for the first control', () => {
  const nothing: AnswerUiNode = {
    type: 'view',
    items: [{ tag: 'stack', depth: 0 }],
  };
  const text: AnswerUiNode = { type: 'text', value: 'Hi' };
  const shows = (
    nodes: AnswerUiNode[],
    phase?: Parameters<typeof blockState>[1],
    status: 'streaming' | 'ready' = 'streaming'
  ) => blockState({ status, frame: frame(nodes) }, phase).shows;
  expect(shows([nothing], 'streaming')).toBe('pending');
  expect(shows([nothing, text], 'streaming')).toBe('usable');
  expect(shows([nothing])).toBe('pending');
  // Nothing more is on its way, so there is nothing to wait for.
  expect(shows([nothing], 'closed')).toBe('usable');
  expect(shows([nothing], 'complete', 'ready')).toBe('usable');
  expect(shows([nothing], undefined, 'ready')).toBe('usable');
});

test('a block with nothing to use yet is busy, also in a finished message', () => {
  const none = { status: 'loading', frame: null } as const;
  const drawn: Frame = { revision: 1, nodes: [{ type: 'text', value: 'Hi' }] };
  for (const phase of [undefined, 'streaming', 'closed', 'complete'] as const)
    expect(blockState(none, phase)).toMatchObject({ shows: 'pending', busy: true });
  expect(blockState({ status: 'ready', frame: drawn }, 'closed').busy).toBe(true);
  expect(blockState({ status: 'ready', frame: drawn }, 'complete').busy).toBe(false);
  expect(blockState(none, 'incomplete').busy).toBe(false);
  expect(blockState({ status: 'error', frame: null }, 'complete').busy).toBe(false);
});
