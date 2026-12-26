import { expect, test } from 'vitest';
import type { AnswerUiNode, Frame } from './api.js';
import { createAnswerUiSettings } from './settings';
import { createSettingsReporter, describeFrame } from './view/settings-report';

const frame = (...nodes: AnswerUiNode[]): Frame => ({ revision: 1, nodes });
const slider = (value: number) =>
  frame({ type: 'slider', label: 'Copies', value, min: 1, max: 100 });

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
  // And back to the first, before which nothing was said.
  expect(chat.edit('u1')).toEqual({ Price: 0, Coats: 0 });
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
