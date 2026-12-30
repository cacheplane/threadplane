import { expect, test, vi } from 'vitest';
import type { AnswerUiNode, Frame } from './api.js';
import {
  chatSettings,
  createAnswerUiSettings,
  type ControlSource,
  type ControlTurn,
  type SyncControls,
} from './settings';
import { authoredControls } from './page-compiler';
import { renderedControls } from './rendered-controls';
import { createSettingsReporter, describeFrame } from './view/settings-report';

const frame = (...nodes: AnswerUiNode[]): Frame => ({ revision: 1, nodes });
const slider = (value: number) =>
  frame({ type: 'slider', label: 'Copies', value, min: 1, max: 100 });

const first = {
  messages: [{ id: 'u1', role: 'user' }, { id: 'a1', role: 'assistant' }],
};

function mounted() {
  const registered = new Set<ControlSource>();
  const hook = {
    version: 1,
    register: vi.fn((source: ControlSource) => {
      registered.add(source);
      return () => registered.delete(source);
    }),
  };
  const body = 'function Answer() { return <input type="range" label="Copies" /> }';
  const message = {
    ...first.messages[1],
    delivery: { phase: 'complete', outcome: 'success', generation: 'g' },
    content: '```answer-ui-v1\n' + body + '\n```',
  };
  const part = {
    type: 'answer-ui' as const, key: '0:0', index: 0, epoch: 0,
    position: 0, phase: 'complete' as const, source: body,
  };
  const turn: ControlTurn = {
    messages: [first.messages[0], message], mode: 'answer-ui', turnId: 'u2',
  };
  const mount = (syncControls?: SyncControls, reply = message) => {
    const { controlBinding } = chatSettings({ syncControls }, hook, reply, part);
    const reporter = createSettingsReporter(
      () => undefined,
      () => ({ message: reply.id, block: part.index }),
      authoredControls
    );
    const show = (next: Frame | null, complete = true) =>
      reporter.frame(next, complete, null, controlBinding);
    show(slider(3));
    return { ...reporter, show };
  };
  return {
    hook, turn, part, mount, message, registered,
    source: () => [...registered][0],
  };
}

test('automatic settings are session-owned, reference-counted and exact-source bound', () => {
  const { mount, source, registered, turn, hook, message } = mounted();
  const a = mount();
  const b = mount();
  expect(hook.register).toHaveBeenCalledTimes(1);
  const controls = source();
  expect(controls.capture(turn)).toEqual({
    rendered: { message: 'a1', controls: ['number'], changed: false }, settings: [],
  });
  a.used();
  a.show(slider(11));
  expect(controls.capture(turn)?.settings).toEqual([{
    message: 'a1', block: 0, controls: [{ label: 'Copies', value: 11, saidSince: 0 }],
  }]);
  expect(controls.capture({ ...turn, messages: [] })).toBeUndefined();
  for (const replacement of [
    { ...message, content: message.content + ' ' },
    { ...message, delivery: { ...message.delivery, generation: 'other' } },
    { ...message, delivery: { ...message.delivery, outcome: 'aborted' } },
    { ...message, delivery: { ...message.delivery, phase: 'streaming' } },
  ]) expect(controls.capture({ ...turn, messages: [replacement] })).toBeUndefined();
  b.release();
  expect(registered.size).toBe(1);
  a.release();
  a.release();
  expect(registered.size).toBe(0);
  expect(controls.capture(turn)).toBeUndefined();
});

test('disabled or conflicting policies veto the shared session, and skipped turns count on their own branch', () => {
  const { mount, source, turn } = mounted();
  const a = mount();
  a.used();
  a.show(slider(23));
  const controls = source();
  const deny = mount(false);
  expect(controls.enabled(turn)).toBe(false);
  controls.advance(turn);
  deny.release();
  expect(controls.enabled(turn)).toBe(true);
  const age = (id: string) => controls.capture({
    ...turn, messages: [...turn.messages, { id, role: 'user' }],
  })?.settings[0].controls[0].saidSince;
  expect(age('u2')).toBe(1);
  expect(age('sibling')).toBe(0);
  a.release();
});

test('no compatible receiver or implicit manual ownership gives no automatic binding', () => {
  const { hook, message, part } = mounted();
  const settings = createAnswerUiSettings();
  for (const receiver of [undefined, {}, { ...hook, version: 2 }])
    expect(chatSettings({}, receiver, message, part).controlBinding).toBeUndefined();
  expect(chatSettings({ settings }, hook, message, part)).toEqual({ settings });
  const explicit = chatSettings({ settings, syncControls: true }, hook, message, part);
  expect(explicit.settings).toBeUndefined();
  expect(explicit.controlBinding).toBeDefined();
  expect(chatSettings({ settings, syncControls: true }, undefined, message, part).settings).toBeUndefined();
  expect(hook.register).not.toHaveBeenCalled();
});

test('a substituted part, ambiguous raw text or refused edit stays out of the snapshot', () => {
  const { mount, hook, message, part, source, turn } = mounted();
  const { controlBinding } = chatSettings({}, hook, message, part);
  expect(authoredControls(part.source + ' ', controlBinding)).toBeUndefined();
  expect(chatSettings({}, hook, { ...message, blocks: [
    { type: 'text', text: 'A' }, { type: 'text', text: 'B' },
  ] }, part).controlBinding).toBeUndefined();
  for (const phase of ['streaming', 'closed', 'incomplete'] as const) {
    expect(chatSettings({}, hook, message, { ...part, phase }).controlBinding).toBeUndefined();
  }
  const block = mount();
  block.used();
  block.frame(slider(6), true, { code: 'constraint', index: 0, revision: 1 }, controlBinding);
  expect(source().capture(turn)).toBeUndefined();
  block.release();
});

test('the captured mode reaches one predicate, even on repeated admission checks', () => {
  const { mount, source, turn } = mounted();
  const allow = vi.fn(({ mode }: { mode: string }) => mode === 'answer-ui');
  const a = mount(allow);
  const b = mount(allow);
  expect(source().enabled(turn)).toBe(true);
  expect(source().enabled(turn)).toBe(true);
  expect(allow).toHaveBeenCalledExactlyOnceWith({ mode: 'answer-ui' });
  expect(source().enabled({ ...turn, mode: 'markdown' })).toBe(false);
  const conflict = mount(() => true);
  expect(source().enabled(turn)).toBe(false);
  conflict.release();
  a.release();
  b.release();
});

test('filters abandoned ordinary sends before truncating to the eight most recently used blocks', () => {
  const { mount, source, message, turn } = mounted();
  const messages = Array.from({ length: 18 }, (_, n) => ({ ...message, id: 'a' + n }));
  const mountedBlocks = messages.map((reply, n) => {
    const block = mount(true, reply);
    block.used();
    block.show(slider(20 + n));
    return block;
  });
  const prefix = messages.slice(0, 9);
  expect(source().capture({ ...turn, messages: prefix })?.settings.map(s => s.message))
    .toEqual(prefix.slice(1).map(m => m.id));
  expect(source().capture({ ...turn, messages: [message, message] })).toBeUndefined();
  for (const block of mountedBlocks) block.release();
});

test('automatic capture excludes private blocks for life and refuses dynamic labels, options and duplicate names', () => {
  for (const tag of [
    '<input type="range" label={name} />',
    '<select label="Name" options={people} />',
    '<input type="text" label="Name" />',
    '<input type="range" label="Copies" /><input type="number" label="Copies" />',
    '<lineage />',
  ]) expect(authoredControls('function Answer() { return <stack>' + tag + '</stack> }')).toBeUndefined();
  const { mount, source, turn } = mounted();
  const block = mount();
  const controls = source();
  block.used();
  block.show(frame({ type: 'view', items: [
    { tag: 'input', depth: 0, type: 'text', text: 'PRIVATE' },
  ] }));
  block.show(null);
  block.show(slider(9));
  block.used();
  block.show(slider(16));
  expect(controls.capture(turn)).toBeUndefined();
  block.release();
});

test('rendered controls identify enabled interactions without labels, contents or values', () => {
  const kinds = renderedControls(frame(
    { type: 'slider', label: 'Private name', value: 4, min: 0, max: 10 },
    { type: 'toggle', label: 'Flag', value: 0 },
    { type: 'view', items: [
      { tag: 'select', depth: 0, options: ['Private option'], change: true },
      { tag: 'input', depth: 0, type: 'text', text: 'Private words', change: true },
      { tag: 'button', depth: 0, text: 'Go', press: true },
      { tag: 'input', depth: 0, type: 'number', change: true },
      { tag: 'plot', depth: 0, drag: true, scrub: true },
    ] },
  ));
  expect(kinds).toEqual(['number', 'toggle', 'choice', 'text', 'action', 'drag', 'scrub']);
  expect(renderedControls(frame(
    { type: 'button', label: 'Wait', disabled: true },
    { type: 'view', items: [
      { tag: 'input', depth: 0, type: 'number', change: true, disabled: true },
      { tag: 'button', depth: 0, text: 'Off', press: true, disabled: true },
      { tag: 'table', depth: 0 },
    ] },
  ))).toEqual([]);
});

test('an untouched frame is visible for selection only, until withdrawn or replaced', () => {
  const settings = createAnswerUiSettings();
  const block = createSettingsReporter(() => settings, () => ({ message: 'a1', block: 0 }));
  const state = () => settings.rendered?.(first);
  block.frame(slider(5), false);
  expect(state()).toBeUndefined();
  block.frame(slider(5));
  expect(state()).toEqual({ message: 'a1', controls: ['number'], changed: false });
  expect(settings.sent()).toBe(0);
  expect(settings.read()).toEqual([]);
  block.used();
  expect(state()?.changed).toBe(false);
  block.frame(slider(7));
  expect(settings.read(first)[0].controls[0].saidSince).toBe(0);
  expect(state()?.changed).toBe(true);
  block.frame(null);
  expect(state()).toBeUndefined();
  block.frame(frame({ type: 'toggle', label: 'New', value: 1 }));
  expect(state()).toEqual({ message: 'a1', controls: ['toggle'], changed: false });
  block.release();
  expect(state()).toBeUndefined();
  block.used();
  expect(state()).toBeUndefined();
  expect(settings.read()).toEqual([]);
  // React Strict Mode can run the same mount effect again after cleanup.
  block.frame(slider(5));
  expect(state()).toEqual({ message: 'a1', controls: ['number'], changed: false });
});

test('only mounted panels in the reply before a new, edited or regenerated request count', () => {
  const settings = createAnswerUiSettings();
  settings.track(() => undefined, () => ({ message: 'old', controls: ['text'], changed: true }));
  expect(settings.rendered?.(first)).toBeUndefined();
  const mount = (message: string, block: number) =>
    createSettingsReporter(() => settings, () => ({ message, block }));
  const a = mount('a1', 0);
  a.frame(slider(4));
  const b = mount('a1', 1);
  b.frame(frame({ type: 'button', label: 'Submit', disabled: false }));
  const c = mount('a2', 0);
  c.frame(frame({ type: 'toggle', label: 'Flag', value: 1 }));
  const messages = [...first.messages, { id: 'u2', role: 'user' }, { id: 'a2', role: 'assistant' }];
  const state = (target?: string) => settings.rendered?.({ messages, target });
  const answer = { message: 'a1', controls: ['number', 'action'], changed: false };
  expect(state()).toEqual({ message: 'a2', controls: ['toggle'], changed: false });
  expect(state('u2')).toEqual(answer);
  expect(state('a2')).toEqual(answer);
  expect(state('a1')).toBeUndefined();
  expect(state('missing')).toBeUndefined();
  c.release();
  expect(state()).toBeUndefined();
  expect(settings.rendered?.({ messages: messages.slice(0, -1) })).toBeUndefined();
});

test('a press must change a result outside its control before it counts', () => {
  const settings = createAnswerUiSettings();
  const block = createSettingsReporter(() => settings, () => ({ message: 'a1', block: 0 }));
  const changed = () => settings.rendered?.(first)?.changed;
  const counter = (text: string, value: string) => frame({
    type: 'view',
    items: [
      { tag: 'button', depth: 0, text, press: true },
      { tag: 'metric', depth: 0, label: 'Count', text: value },
    ],
  });
  block.frame(counter('Add', '0'));
  block.used();
  block.frame(counter('Try again', '0'));
  expect(changed()).toBe(false);
  block.frame(counter('Add', '1'));
  expect(changed()).toBe(false);
  block.used();
  block.frame(counter('Add', '2'), true, { code: 'constraint', index: 0, revision: 1 });
  expect(changed()).toBe(false);
  block.used();
  block.frame(counter('Add', '3'));
  expect(changed()).toBe(true);
  expect(settings.read(first)).toEqual([
    { message: 'a1', block: 0, controls: [], shows: ['Count: 3'] },
  ]);
});

test('clock ticks after a no-op or a refused edit do not count as control changes', () => {
  const settings = createAnswerUiSettings();
  const block = createSettingsReporter(() => settings, () => ({ message: 'a1', block: 0 }));
  const changed = () => settings.rendered?.(first)?.changed;
  const refusal = { code: 'constraint' as const, index: 0, revision: 1 };
  block.frame(slider(5));
  block.used();
  block.frame(slider(5));
  block.frame(slider(6));
  expect(changed()).toBe(false);
  expect(settings.read(first)[0].controls[0]).toEqual({
    label: 'Copies', value: 6, saidSince: 0,
  });
  block.used();
  block.frame(slider(7), true, refusal);
  block.frame(slider(8), true, refusal);
  expect(changed()).toBe(false);
  // Delivery publishes the frame before its refusal. Some renders see both.
  block.used();
  const refused = slider(9);
  block.frame(refused);
  block.frame(refused, true, refusal);
  expect(changed()).toBe(false);
  block.used();
  block.frame(slider(10));
  expect(changed()).toBe(true);
  block.used();
  block.frame(refused);
  block.frame(refused, true, refusal);
  expect(changed()).toBe(true);
});

test.each(['table', 'view'])('a press can update just the rows of a %s', (kind) => {
  const settings = createAnswerUiSettings();
  const block = createSettingsReporter(() => settings, () => ({ message: 'a1', block: 0 }));
  const rows = (count: string) => kind === 'table'
    ? frame(
        { type: 'button', label: 'Next', disabled: false },
        { type: 'table', rows: [['Count', count]] }
      )
    : frame({
        type: 'view',
        items: [
          { tag: 'button', depth: 0, text: 'Next', press: true },
          { tag: 'table', depth: 0, head: ['Name', 'Value'], rows: [['Count', count]] },
        ],
      });
  block.frame(rows('1'));
  block.used();
  block.frame(rows('1'));
  expect(settings.rendered?.(first)?.changed).toBe(false);
  block.used();
  block.frame(rows('2'));
  expect(settings.rendered?.(first)?.changed).toBe(true);
  expect(settings.read(first)[0].shows).toEqual([kind === 'table' ? 'Count: 2' : 'Count · 2']);
});

test('a local investigation also excludes nearby labels and values from follow-up settings', () => {
  const settings = createAnswerUiSettings();
  const block = createSettingsReporter(
    () => settings,
    () => ({ message: 'one', block: 0 })
  );
  block.frame(slider(40));
  block.used();
  const privateFrame = frame(
    { type: 'text', value: 'sensitive' },
    { type: 'view', items: [{ tag: 'lineage', depth: 0 }] }
  );
  block.frame(privateFrame);
  block.used();
  expect(renderedControls(privateFrame)).toEqual([]);
  const turn = { messages: [{ role: 'assistant', id: 'one' }] };
  expect(settings.rendered?.(turn)).toBeUndefined();
  expect(describeFrame(privateFrame)).toEqual({ controls: [], shows: [] });
  block.frame(slider(12));
  block.used();
  expect(settings.rendered?.(turn)).toBeUndefined();
  expect(settings.read()).toEqual([]);
  block.frame(null);
  block.frame(slider(45));
  block.used();
  expect(settings.read()).toHaveLength(1);
});

test('describes controls by their names and the text on screen', () => {
  expect(
    describeFrame(
      frame(
        {
          type: 'view',
          items: [
            { tag: 'stack', depth: 0 },
            {
              tag: 'input',
              depth: 1,
              type: 'range',
              label: 'Rate',
              min: 0,
              max: 10,
              step: 1,
              value: 7,
            },
            {
              tag: 'input',
              depth: 1,
              type: 'checkbox',
              label: 'Return trip',
              checked: true,
            },
            {
              tag: 'button',
              depth: 1,
              text: 'Weekly',
              press: true,
              pressed: true,
            },
            { tag: 'button', depth: 1, text: 'Reset', press: true },
            { tag: 'text', depth: 1, text: '$42 in fuel' },
          ],
        },
        {
          type: 'select',
          label: 'Size',
          value: 1,
          options: ['Small', 'Large'],
        },
        { type: 'toggle', label: 'Gift', value: 0 },
        { type: 'metric', label: 'Total', value: '$9' }
      )
    )
  ).toEqual({
    controls: [
      { label: 'Rate', value: 7 },
      { label: 'Return trip', value: true },
      { label: 'Weekly', value: true },
      { label: 'Size', value: 'Large' },
      { label: 'Gift', value: false },
    ],
    shows: ['$42 in fuel', 'Total: $9'],
  });
});

test('bounds what one block can say', () => {
  const nodes: AnswerUiNode[] = Array.from({ length: 60 }, () => ({
    type: 'text',
    value: 'x'.repeat(5000),
  }));
  const { shows } = describeFrame(frame(...nodes));
  expect(shows).toHaveLength(24);
  expect(shows.every((text) => text.length === 160)).toBe(true);
});

test('says what was typed on one line, bounded, and without what only looks like a line', () => {
  const field = (text: string): AnswerUiNode => ({
    type: 'view',
    items: [
      { tag: 'input', depth: 0, type: 'text', label: 'Pantry', text, change: true },
    ],
  });
  const value = (text: string) => describeFrame(frame(field(text))).controls[0];
  expect(value('')).toEqual({ label: 'Pantry', value: '' });
  expect(value('oats, rice')).toEqual({ label: 'Pantry', value: 'oats, rice' });
  // Their own words may be a list, so there is more room than for a label.
  const long = String(value('x'.repeat(1024)).value);
  expect(long).toHaveLength(500);
  expect(long.endsWith('…')).toBe(true);
  const breaks = 'a\u2028b\u2029c\u0085d\ne\u202ef';
  expect(value(breaks).value).toBe('a b c d e f');
  expect(
    describeFrame(frame({ type: 'text', value: breaks })).shows
  ).toEqual(['a b c d e f']);
});

test('drops invisible characters before a text is cut', () => {
  const said = (value: string) =>
    describeFrame(frame({ type: 'text', value })).shows[0];
  const hidden =
    '\u00ad\u061c\u200b\u200e\u200f\u2060\u2064\u206a\u206f\ufeff\u{e0001}\u{e0041}\u{e007f}\u{e0100}\u{e01ef}';
  expect(said(`a${hidden}b`)).toBe('ab');
  // They cannot push what is visible past the limit.
  expect(said(hidden.repeat(100) + 'seen')).toBe('seen');
  // Some scripts and emoji need the two joiners, or U+FE0F.
  const kept = '\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645 \u{1f469}\u200d\u{1f680} \u2764\ufe0f';
  expect(said(kept)).toBe(kept);
});

test('never sends half a character', () => {
  const emoji = String.fromCodePoint(0x1f600);
  const { shows } = describeFrame(
    frame(
      { type: 'text', value: 'x'.repeat(158) + emoji.repeat(3) },
      { type: 'text', value: 'a\ud83d' },
      { type: 'text', value: emoji }
    )
  );
  expect(shows.join('')).not.toMatch(/\p{Surrogate}/u);
  expect(shows[0]).toHaveLength(160);
  expect(shows[2]).toBe(emoji);
});

test('lists a block from its first use, with its latest values, until it starts over', () => {
  const settings = createAnswerUiSettings();
  const block = createSettingsReporter(
    () => settings,
    () => ({ message: 'a1', block: 0 })
  );
  block.frame(slider(30));
  expect(settings.read()).toEqual([]);
  block.used();
  block.frame(slider(55));
  expect(settings.read()).toEqual([
    {
      message: 'a1',
      block: 0,
      controls: [{ label: 'Copies', value: 55 }],
      shows: [],
    },
  ]);
  block.frame(null);
  block.frame(slider(30));
  expect(settings.read()).toEqual([]);
});

test('puts the block used last at the end and returns at most eight', () => {
  const settings = createAnswerUiSettings();
  const blocks = Array.from({ length: 10 }, (_, n) => {
    const block = createSettingsReporter(
      () => settings,
      () => ({ message: 'a' + n, block: 0 })
    );
    block.frame(slider(n + 1));
    block.used();
    return block;
  });
  blocks[0].used();
  expect(settings.read().map((b) => b.message)).toEqual([
    'a3',
    'a4',
    'a5',
    'a6',
    'a7',
    'a8',
    'a9',
    'a0',
  ]);
  blocks[0].release();
  expect(settings.read().at(-1)?.message).toBe('a9');
});

test('a block with no message id is never listed', () => {
  const settings = createAnswerUiSettings();
  const block = createSettingsReporter(
    () => settings,
    () => ({ message: undefined, block: 0 })
  );
  block.frame(slider(2));
  block.used();
  expect(settings.read()).toEqual([]);
});

test('the eight most recently used blocks come from before the question being rerun', () => {
  const settings = createAnswerUiSettings();
  const messages = Array.from({ length: 9 }, (_, i) => {
    const message = 'a' + (i + 1);
    const block = createSettingsReporter(() => settings, () => ({ message, block: 0 }));
    block.frame(slider(20));
    block.used();
    block.frame(slider(21 + i));
    return [{ id: 'u' + (i + 1), role: 'user' }, { id: message, role: 'assistant' }];
  }).flat();
  const latest = ['a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9'];
  const read = (target?: string) => settings.read({ messages, target });
  expect(read().map((b) => b.message)).toEqual(latest);
  for (const target of ['u2', 'a2']) {
    expect(settings.rendered?.({ messages, target })?.message).toBe('a1');
    expect(read(target)).toEqual([{
      message: 'a1', block: 0, shows: [],
      controls: [{ label: 'Copies', value: 21, saidSince: 0 }],
    }]);
  }
  expect(read('u4').map((b) => b.message)).toEqual(['a1', 'a2', 'a3']);
  expect(read('a1')).toEqual([]);
  expect(read('unknown')).toEqual([]);
  expect(settings.read().map((b) => b.message)).toEqual(latest);
});

/** One conversation, with what a chat does to it: say, edit and answer again. */
function talk() {
  const settings = createAnswerUiSettings();
  const block = createSettingsReporter(
    () => settings,
    () => ({ message: 'a1', block: 0 })
  );
  let messages: { id: string; role: string }[] = [];
  let ids = 0;
  let shown: [string, number][] = [
    ['Price', 40],
    ['Coats', 2],
  ];
  const show = () =>
    block.frame(
      frame(
        ...shown.map(([label, value]): AnswerUiNode => ({
          type: 'slider',
          label,
          value,
          min: 0,
          max: 100,
        }))
      )
    );
  // Each control that moved, with the messages sent since.
  const send = (target?: string) => {
    const moved = Object.fromEntries(
      settings
        .read({ messages, target })
        .flatMap((b) => b.controls)
        .flatMap(({ label, saidSince }) =>
          saidSince === undefined ? [] : [[label, saidSince]]
        )
    );
    if (target) {
      const at = messages.findIndex(({ id }) => id === target);
      messages = messages.slice(0, messages[at].role === 'user' ? at : at - 1);
    }
    messages = [
      ...messages,
      { id: 'u' + ++ids, role: 'user' },
      { id: 'a' + ids, role: 'assistant' },
    ];
    return moved;
  };
  show();
  return {
    settings,
    block,
    say: () => send(),
    again: () => send(messages.at(-1)?.id),
    edit: (id: string) => send(id),
    load: (count: number) => {
      messages = Array.from({ length: count }, (_, n) => ({
        id: 'old' + n,
        role: n % 2 ? 'assistant' : 'user',
      }));
    },
    move(...next: [string, number][]) {
      block.used();
      shown = next;
      show();
    },
  };
}

test('says how many messages came after a control last moved, and only of one that did', () => {
  const chat = talk();
  expect(chat.say()).toEqual({});
  chat.move(['Price', 55], ['Coats', 2]);
  expect(chat.say()).toEqual({ Price: 0 });
  // "What about $65?" was said after the price moved.
  expect(chat.say()).toEqual({ Price: 1 });
  chat.move(['Price', 55], ['Coats', 3]);
  expect(chat.say()).toEqual({ Price: 2, Coats: 0 });
  expect(chat.say()).toEqual({ Price: 3, Coats: 1 });
  chat.move(['Price', 60], ['Coats', 3]);
  expect(chat.say()).toEqual({ Price: 0, Coats: 2 });
});

test('a control that came back to where it was has moved', () => {
  const chat = talk();
  chat.say();
  chat.move(['Price', 70], ['Coats', 2]);
  chat.move(['Price', 40], ['Coats', 2]);
  expect(chat.say()).toEqual({ Price: 0 });
  chat.move(['Price', 70], ['Coats', 2]);
  expect(chat.say()).toEqual({ Price: 0 });
  chat.move(['Price', 40], ['Coats', 2]);
  expect(chat.say()).toEqual({ Price: 0 });
});

test('an answer made again and an edited message count from the messages before them', () => {
  const chat = talk();
  chat.say();
  chat.move(['Price', 55], ['Coats', 2]);
  expect(chat.say()).toEqual({ Price: 0 });
  expect(chat.again()).toEqual({ Price: 0 });
  chat.move(['Price', 55], ['Coats', 3]);
  expect(chat.again()).toEqual({ Price: 0, Coats: 0 });
  expect(chat.say()).toEqual({ Price: 1, Coats: 1 });
  // Back to the second message: both moved after the first.
  expect(chat.edit('u4')).toEqual({ Price: 0, Coats: 0 });
  expect(chat.say()).toEqual({ Price: 1, Coats: 1 });
  // The first question has no earlier answer to take settings from.
  expect(chat.edit('u1')).toEqual({});
});

test('what moved after a reload or in another conversation is newer than what was said before', () => {
  const chat = talk();
  chat.load(8);
  chat.move(['Price', 55], ['Coats', 2]);
  expect(chat.say()).toEqual({ Price: 0 });
  expect(chat.say()).toEqual({ Price: 1 });
  // Another conversation on the same page, shorter and then longer.
  for (const count of [2, 40]) {
    chat.block.frame(null);
    chat.load(count);
    chat.move(['Price', 10], ['Coats', 2]);
    chat.block.used();
    chat.move(['Price', 20], ['Coats', 2]);
    expect(chat.say()).toEqual({ Price: 0 });
    expect(chat.say()).toEqual({ Price: 1 });
  }
});

test('follows a control whose name or place changes', () => {
  const chat = talk();
  chat.say();
  chat.move(['Extra', 1], ['Price', 40], ['Coats', 2]);
  expect(chat.say()).toEqual({});
  chat.move(['Extra', 1], ['Price: 45', 45], ['Coats', 2]);
  expect(chat.say()).toEqual({ 'Price: 45': 0 });
});

test('says nothing about order to an application that does not give the conversation', () => {
  const chat = talk();
  chat.move(['Price', 55], ['Coats', 2]);
  expect(chat.settings.read()[0].controls).toEqual([
    { label: 'Price', value: 55 },
    { label: 'Coats', value: 2 },
  ]);
  // Reading like that is not sending a message.
  expect(chat.say()).toEqual({ Price: 0 });
});
