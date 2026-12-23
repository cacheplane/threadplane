import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { interactiveLimits } from '@threadplane/content/messages';
import {
  compileAnswer,
  compileMessage,
  instructions,
  messageInstructions,
} from './compiler-api';
import { createRuntime } from './runtime';
import { messageProfile, profile } from '../server/profile';

const root = resolve(import.meta.dirname, '..');
function cli(...args: string[]) {
  return execFileSync(
    process.execPath,
    [
      resolve(root, '../../node_modules/tsx/dist/cli.mjs'),
      'package/cli.ts',
      ...args,
    ],
    { cwd: root, encoding: 'utf8' }
  );
}

test('the compiler entry returns exactly what the CLI prints', () => {
  expect(cli('instructions', '--message')).toBe(messageInstructions() + '\n');
  expect(cli('instructions')).toBe(instructions() + '\n');
  expect(messageInstructions()).toBe(messageProfile);
  expect(instructions()).toBe(profile);
  expect(messageInstructions()).not.toBe(instructions());
}, 30000);

test('the message instructions name the shared tag and block limit and forbid quoting a block', () => {
  const { language, blocks } = interactiveLimits();
  const text = messageInstructions();
  expect(text).toContain('```' + language + '\n');
  expect(blocks).toBe(4);
  expect(text).toContain('Use at most four');
  expect(text).toMatch(/Never quote or nest an interactive block/);
  expect(text).toMatch(/column one/);
  // The single-file contract has no fence to quote.
  expect(instructions()).not.toMatch(/Never quote or nest/);
});

const wrap = (declarations: string, body: string) =>
  ':::jsx\nfunction Answer(){\n' +
  declarations +
  '\nreturn <stack>\n' +
  body +
  '\n</stack>}\n:::';
test('the instructions state the state seeds and text tones the compiler and guest accept', async () => {
  for (const text of [instructions(), messageInstructions()]) {
    expect(text).toContain(
      'a finite number, a boolean, a string of at most 1,024 characters, or a flat array of at most 256 such values'
    );
    expect(text).not.toContain('number, boolean or flat number array');
    expect(text).toContain('tone?:Paint');
    expect(text).not.toContain('tone?:"muted"');
  }
  const guest = (await createRuntime()).open();
  try {
    const [program] = compileAnswer(
      wrap(
        'const [name]=useState("' +
          'x'.repeat(1024) +
          '")\nconst [mixed]=useState([1,true,"a"])\nconst [many]=useState(Array.from({length:256},(_,i)=>i))',
        ['ink', 'muted', 'signal', 'tint', 'paper']
          .map((tone) => '<text tone="' + tone + '">{name.length+mixed.length+many.length}</text>')
          .join('\n')
      )
    );
    const frame = guest.install(program);
    const node = frame.nodes[0];
    if (node.type !== 'view') throw Error('Expected JSX');
    expect(node.items.map((item) => item.tone)).toContain('ink');
  } finally {
    guest.dispose();
  }
  for (const [seed, tone] of [
    ['"' + 'x'.repeat(1025) + '"', 'ink'],
    ['[[1]]', 'ink'],
    ['Array.from({length:257},(_,i)=>i)', 'ink'],
    ['1', 'red'],
  ]) {
    const refused = (await createRuntime()).open();
    try {
      expect(() =>
        refused.install(
          compileAnswer(
            wrap(
              'const [value]=useState(' + seed + ')',
              '<text tone="' + tone + '">{String(value).length}</text>'
            )
          )[0]
        )
      ).toThrow();
    } finally {
      refused.dispose();
    }
  }
});

test('the advertised message format validates', () => {
  const { language } = interactiveLimits();
  const sample = messageInstructions()
    .split('Working file shape, syntax only:\n')[1]
    .split('\n\nOptional pure components')[0];
  expect(
    compileMessage('Intro.\n\n```' + language + '\n' + sample + '\n```\n\nDone.')
  ).toHaveLength(1);
});
