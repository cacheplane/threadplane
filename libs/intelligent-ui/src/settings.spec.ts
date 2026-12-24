import { expect, test } from 'vitest';
import type { AnswerNode, Frame } from './api.js';
import { createAnswerSettings } from './settings';
import { createSettingsReporter, describeFrame } from './view/settings-report';

const frame = (...nodes: AnswerNode[]): Frame => ({ revision: 1, nodes });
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
  const nodes: AnswerNode[] = Array.from({ length: 60 }, () => ({
    type: 'text',
    value: 'x'.repeat(5000),
  }));
  const { shows } = describeFrame(frame(...nodes));
  expect(shows).toHaveLength(24);
  expect(shows.every((text) => text.length === 160)).toBe(true);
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
  const settings = createAnswerSettings();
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
  const settings = createAnswerSettings();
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
  const settings = createAnswerSettings();
  const block = createSettingsReporter(
    () => settings,
    () => ({ message: undefined, block: 0 })
  );
  block.frame(slider(2));
  block.used();
  expect(settings.read()).toEqual([]);
});
