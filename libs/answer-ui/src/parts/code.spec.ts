import external from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { expect, test } from 'vitest';
import * as z from 'zod';
import type { CodeItem } from '../view/code';
import { checkCode, codeAttributes, codeFields, codeGuest, codeLines, codeText } from './code';

// The helpers the guest gives every shape, in their plainest form.
const helpers = `const word=v=>{if(typeof v!=="string"&&typeof v!=="number"&&typeof v!=="boolean")throw Error("Expected text");return String(v)};
const list=(v,what)=>{if(!Array.isArray(v))throw Error("Expected a list of "+what);return v};
const color=v=>v;const read=v=>v;`;
type Props = Record<string, unknown>;
const guest = new Function(helpers + 'return ' + codeGuest)() as (
  rest: Props,
  children: unknown[],
  handlers: Props
) => unknown;
/** What the props a model wrote become. */
function shaped(props: Props, ...children: unknown[]) {
  const rest = { ...props };
  expect(guest(rest, children, {})).toBeUndefined();
  // The page draws nothing below a listing.
  expect(children).toEqual([]);
  return rest;
}
const item = z.strictObject({ tag: z.literal('code'), depth: z.int(), ...codeFields });
/** What the frame validator and the check say about an item. */
function refused(fields: Props) {
  const parsed = item.safeParse({ tag: 'code', depth: 0, ...fields });
  return parsed.success ? checkCode(parsed.data) : 'shape';
}

test('takes the lines from a list, from one text, or from between the tags', () => {
  const lines = ['def f(n):', '    return n * 2'];
  expect(shaped({ lines })).toEqual({ lines });
  expect(shaped({ value: lines.join('\n') })).toEqual({ lines });
  expect(shaped({}, lines.join('\n'))).toEqual({ lines });
  // Pieces between the tags are one text. A list there is the lines.
  expect(shaped({}, 'npm ', 'install', null, false)).toEqual({ lines: ['npm install'] });
  expect(shaped({}, lines)).toEqual({ lines });
  expect(shaped({ lines: lines.join('\n') })).toEqual({ lines });
  expect(shaped({ value: lines })).toEqual({ lines });
  expect(shaped({ lines: [1, true] })).toEqual({ lines: ['1', 'true'] });
  // The prop wins over what is between the tags.
  expect(shaped({ lines: ['a'] }, 'b')).toEqual({ lines: ['a'] });
});

test('nothing to show is an empty listing, and an empty line is a line', () => {
  for (const props of [{ lines: [] }, { value: '' }, {}, { value: '\n' }])
    expect(shaped(props)).toEqual({ lines: [] });
  expect(shaped({ lines: [''] })).toEqual({ lines: [''] });
  expect(shaped({ value: 'a\n\nb' })).toEqual({ lines: ['a', '', 'b'] });
});

test('one text loses the breaks around it and the indent of the answer', () => {
  const text = '\n      if (a) {\n        b();\n\n      }\n    ';
  expect(shaped({ value: text })).toEqual({ lines: ['if (a) {', '  b();', '', '}'] });
  expect(shaped({}, text)).toEqual({ lines: ['if (a) {', '  b();', '', '}'] });
  // Only one break at each end, and every kind of break.
  expect(shaped({ value: 'a\r\nb\rc\u2028d\n\n' })).toEqual({ lines: ['a', 'b', 'c', 'd', ''] });
  // Lines given one by one keep the indent they were given.
  expect(shaped({ lines: ['  a', '  b\n'] })).toEqual({ lines: ['  a', '  b'] });
});

test('tabs become two spaces, and what cannot be shown becomes a mark', () => {
  expect(shaped({ lines: ['\tif x:', 'a\tb  \t'] })).toEqual({ lines: ['  if x:', 'a  b'] });
  expect(shaped({ lines: ['a\u0000b\u001b[0m', 'x\u202ey', '\ud83d'] })).toEqual({
    lines: ['a\ufffdb\ufffd[0m', 'x\ufffdy', '\ufffd'],
  });
  // Whole characters outside the first plane stay.
  expect(shaped({ lines: ['"\u{1f6eb}" + "\u05e9"'] })).toEqual({ lines: ['"\u{1f6eb}" + "\u05e9"'] });
});

test('a label and a language, by their own names and by habit', () => {
  for (const key of ['label', 'title', 'filename', 'fileName', 'file', 'caption'])
    expect(shaped({ [key]: ' main.py ', lines: [] })).toEqual({ label: 'main.py', lines: [] });
  expect(shaped({ label: 'a', title: 'b', lines: [] })).toEqual({ label: 'a', lines: [] });
  expect(shaped({ label: '  ', lines: [] })).toEqual({ lines: [] });
  for (const key of ['language', 'lang'])
    expect(shaped({ [key]: ' Python ', lines: [] })).toEqual({ language: 'Python', lines: [] });
  // No name of a language is this long.
  expect(shaped({ language: 'x'.repeat(25), lines: [] })).toEqual({ lines: [] });
  expect(shaped({ language: null, label: undefined, lines: [] })).toEqual({ lines: [] });
});

test('lines to point out are a number, a list or ranges, in order and each once', () => {
  const lines = ['a', 'b', 'c', 'd', 'e', 'f'];
  expect(shaped({ lines, mark: 2 }).mark).toEqual([2]);
  expect(shaped({ lines, mark: [5, 2, 2, 3.2] }).mark).toEqual([2, 3, 5]);
  expect(shaped({ lines, mark: '2-4, 6' }).mark).toEqual([2, 3, 4, 6]);
  expect(shaped({ lines, mark: ['1', [3]] }).mark).toEqual([1, 3]);
  // Lines that are not there are dropped, and with them the prop.
  expect(shaped({ lines, mark: [0, 7, -1, 6, NaN, Infinity, 'x', null, {}] }).mark).toEqual([6]);
  for (const mark of [[], 9, '9-999999', true, null, 'all'])
    expect(shaped({ lines, mark })).toEqual({ lines });
  for (const key of ['highlight', 'highlights', 'highlightLines', 'marks'])
    expect(shaped({ lines, [key]: [1] })).toEqual({ lines, mark: [1] });
  expect(shaped({ lines, mark: [1], highlight: [2] })).toEqual({ lines, mark: [1] });
});

test('new lines and lines that are gone, and never both', () => {
  const lines = ['a', 'b', 'c'];
  expect(shaped({ lines, add: [3], remove: 2 })).toEqual({ lines, add: [3], remove: [2] });
  expect(shaped({ lines, added: '2-3', removed: [1] })).toEqual({ lines, add: [2, 3], remove: [1] });
  expect(shaped({ lines, additions: 1, deletions: 2 })).toEqual({ lines, add: [1], remove: [2] });
  expect(shaped({ lines, add: [1, 2], remove: [2, 3] })).toEqual({ lines, add: [1, 2], remove: [3] });
  expect(shaped({ lines, add: [2], remove: [2] })).toEqual({ lines, add: [2] });
});

test('lines to leave out are named as the others are, and none that says something is among them', () => {
  const lines = ['a', 'b', 'c', 'd', 'e', 'f'];
  expect(shaped({ lines, skip: '2-5' })).toEqual({ lines, skip: [2, 3, 4, 5] });
  expect(shaped({ lines, start: 10, skip: '11-12' }).skip).toEqual([2, 3]);
  expect(shaped({ lines, skip: '1-6', mark: 2, add: 4, remove: 3 }).skip).toEqual([1, 5, 6]);
  for (const key of ['skipped', 'skipLines', 'hide', 'collapse'])
    expect(shaped({ lines, [key]: [2] })).toEqual({ lines, skip: [2] });
  for (const skip of [9, true, false, null, 'all']) expect(shaped({ lines, skip })).toEqual({ lines });
  expect(refused({ lines, skip: [2, 3] })).toBeUndefined();
  expect(refused({ lines, skip: [7] })).toMatch(/^code skip must name lines/);
});

test('a line is named by its place among those that were written, whatever number a difference shows', () => {
  const lines = ['a', 'b', 'c', 'd', 'e'];
  // Line 3 became line 4 here. The page writes 3 beside both, and 4 beside `d`.
  expect(shaped({ lines, remove: 3, add: 4, mark: 5 })).toEqual({ lines, remove: [3], add: [4], mark: [5] });
  expect(shaped({ lines, start: 10, remove: 12, add: 13, mark: 14 })).toEqual({ lines, start: 10, remove: [3], add: [4], mark: [5] });
});

test('a first number, and marks by the numbers that go on from it', () => {
  const lines = ['a', 'b', 'c'];
  expect(shaped({ lines, start: 40 })).toEqual({ lines, start: 40 });
  expect(shaped({ lines, start: 40, mark: [41, 39, 43], add: 42 })).toEqual({ lines, start: 40, mark: [2], add: [3] });
  // None of them is a number in sight, so they were counted from one.
  expect(shaped({ lines, start: 40, mark: [1, 3] })).toEqual({ lines, start: 40, mark: [1, 3] });
  expect(shaped({ lines, start: 0, mark: 0 })).toEqual({ lines, start: 0, mark: [1] });
  for (const [key, start] of [['startLine', '7'], ['firstLine', 6.6]] as const)
    expect(shaped({ lines, [key]: start })).toEqual({ lines, start: 7 });
  for (const start of [1, '1', null, 'x', -3, NaN]) expect(shaped({ lines, start })).toEqual({ lines });
  expect(shaped({ lines, start: 1e9 })).toEqual({ lines, start: 999999 });
});

test('with a first number every line is counted from it, and all props of a listing count the same way', () => {
  const lines = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
  // A number that is a line either way is counted from the first number.
  expect(shaped({ lines, start: 3, mark: 4 }).mark).toEqual([2]);
  expect(shaped({ lines, start: 3, mark: 4, remove: 5, add: '6-7', skip: '9-11' })).toEqual({ lines, start: 3, mark: [2], remove: [3], add: [4, 5], skip: [7, 8, 9] });
  // Line 2 is before the first line, so they were counted from one, and so was line 3.
  expect(shaped({ lines, start: 3, remove: 2, add: 3 })).toEqual({ lines, start: 3, remove: [2], add: [3] });
  // One number that is no line either way does not change how the others count.
  expect(shaped({ lines, start: 3, mark: 0, add: 4 })).toEqual({ lines, start: 3, add: [2] });
});

test('numbers are left to the page unless the answer says', () => {
  const lines = ['a'];
  expect(shaped({ lines })).toEqual({ lines });
  for (const off of [false, 0, 'false', 'off', 'no', 'none'])
    expect(shaped({ lines, numbers: off })).toEqual({ lines, numbers: false });
  for (const on of [true, 1, 'true', 'on'])
    expect(shaped({ lines, numbers: on })).toEqual({ lines, numbers: true });
  expect(shaped({ lines, lineNumbers: false })).toEqual({ lines, numbers: false });
  expect(shaped({ lines, showLineNumbers: true })).toEqual({ lines, numbers: true });
});

test('a long line is all there, whatever the page draws of it', () => {
  const key = 'x'.repeat(5000);
  expect(shaped({ lines: ['ok', key] }).lines).toEqual(['ok', key]);
  expect(refused({ lines: ['ok', key] })).toBeUndefined();
  expect(shaped({ value: 'x'.repeat(codeText) + '   ' }).lines).toEqual(['x'.repeat(codeText)]);
});

test('refuses in words what cannot be drawn, and cuts nothing off', () => {
  const run = (props: Props, ...children: unknown[]) => () => guest({ ...props }, children, {});
  const many = Array.from({ length: codeLines + 1 }, (_, i) => 'line ' + i);
  expect(run({ lines: many })).toThrow('code holds up to 80 lines and this has 81: show the part that matters');
  expect(run({ value: many.join('\n') })).toThrow('code holds up to 80 lines');
  expect(shaped({ lines: many.slice(1) }).lines).toHaveLength(codeLines);
  expect(run({ lines: ['x', 'x'.repeat(codeText)] })).toThrow(
    'code holds up to 48000 characters and this has 48001: show the part that matters'
  );
  expect(run({ lines: [['a']] })).toThrow('code lines must be text');
  expect(run({ value: { $a: 1 } })).toThrow('code value must be text');
  expect(run({}, { tag: 'text', props: {}, children: ['a'] })).toThrow('code children must be text');
  expect(run({ lines: [], label: {} })).toThrow('code label must be text');
  // A name that is too long for its line ends in an ellipsis. No line of the code does.
  expect(shaped({ lines: [], label: 'x'.repeat(121) }).label).toBe('x'.repeat(119) + '\u2026');
  expect(shaped({ lines: [], label: 'x'.repeat(120) }).label).toBe('x'.repeat(120));
  expect(run({ lines: [], language: [] })).toThrow('code language must be text');
});

test('notes follow displayed or relative line numbers and cannot hide the source', () => {
  const lines = ['a', 'b', 'c'];
  expect(shaped({ lines, start: 40, skip: [40, 41], notes: [[41, ' b '], [42, 'c']] }))
    .toMatchObject({ notes: [[2, 'b'], [3, 'c']], skip: [1] });
  expect(shaped({ lines, annotations: [[2, 'x'], [1, 'a'], [2, 'b'], [4, 'd']] }).notes)
    .toEqual([[1, 'a'], [2, 'b']]);
  expect(refused({ lines, notes: [[1, 'a'], [1, 'b']] })).toMatch(/notes/);
  expect(refused({ lines, notes: [[1, 'a\nb']] })).toBe('shape');
  expect(shaped({ lines, notes: [[true, 'no'], ['2', 'ok'], [3, '\u202e']] }).notes).toEqual([[2, 'ok']]);
});

test('every prop it reads is one the compiler lets a model write, and nothing else stays', () => {
  const read = [...codeGuest.matchAll(/(?:take|places)\(([^)]*)\)/g)].flatMap(([, names]) =>
    [...names.matchAll(/"(\w+)"/g)].map(([, name]) => name)
  );
  expect(new Set(read)).toEqual(new Set(codeAttributes));
  expect(new Set(codeAttributes).size).toBe(codeAttributes.length);
  for (const key of Object.keys(codeFields)) expect(codeAttributes).toContain(key);
  const all = Object.fromEntries(codeAttributes.map((name) => [name, name === 'lines' ? ['a'] : 1]));
  expect(Object.keys(shaped(all)).sort()).toEqual(['add', 'label', 'language', 'lines', 'mark', 'numbers']);
});

test('what it makes passes the validator, which refuses the rest', () => {
  const made = shaped({ lang: 'ts', title: 'a.ts', value: 'let a = 1\n\tlet b = "\u0007"', mark: 1, add: 2, start: 3, numbers: false });
  expect(refused(made)).toBeUndefined();
  const lines = ['a', 'b', 'c'];
  expect(refused({ lines: [] })).toBeUndefined();
  expect(refused({ lines, mark: [1, 3], add: [2], remove: [3], numbers: true, start: 0 })).toBeUndefined();
  expect(refused({ lines: Array(codeLines).fill('x'.repeat(codeText / codeLines)) })).toBeUndefined();
  for (const wrong of [
    {},
    { lines: Array(codeLines + 1).fill('') },
    { lines: ['x'.repeat(codeText + 1)] },
    { lines: ['a\nb'] },
    { lines: ['a\tb'] },
    { lines: ['a\u202eb'] },
    { lines: ['\ud83d'] },
    { lines, mark: [] },
    { lines, mark: 1 },
    { lines, mark: [0] },
    { lines, mark: [1.5] },
    { lines, start: -1 },
    { lines, start: 1.5 },
    { lines, numbers: 'no' },
    { lines, label: ' ' },
    { lines, language: 'x'.repeat(25) },
    { lines, value: 'a' },
    { lines, highlight: [1] },
  ])
    expect(refused(wrong)).toBe('shape');
  expect(refused({ lines: ['x', 'x'.repeat(codeText)] })).toBe('code holds up to 48000 characters in all');
  expect(refused({ lines, mark: [4] })).toBe('code mark must name lines from 1 to 3, each once and in order');
  expect(refused({ lines, add: [2, 1] })).toBe('code add must name lines from 1 to 3, each once and in order');
  expect(refused({ lines, remove: [2, 2] })).toMatch(/^code remove must name lines/);
  expect(refused({ lines, add: [1, 2], remove: [2] })).toBe('code add and remove name the same line');
  // The item the page draws is the item the validator lets through.
  const drawn: CodeItem = item.parse({ tag: 'code', depth: 0, lines });
  expect(drawn.lines).toEqual(lines);
});

test('runs in the engine of the guest as it does here', async () => {
  const engine = await newQuickJSWASMModuleFromVariant(external);
  const context = engine.newContext();
  const props = {
    lang: 'py',
    title: 'a.py',
    highlight: '2-3, 9',
    added: [1],
    startLine: 5,
    numbers: 'off',
    value: '\n\tdef f(n):\n\t\treturn "\u0007\u202e\ud83d" # \u{1f6eb}\n\n\tx = 1\n  ',
  };
  const result = context.evalCode(
    `${helpers}const rest=${JSON.stringify(props)};(${codeGuest})(rest,[],{});JSON.stringify(rest)`
  );
  const handle = context.unwrapResult(result);
  expect(JSON.parse(context.dump(handle))).toEqual(shaped(props));
  handle.dispose();
  const failed = context.evalCode(`(${codeGuest})({lines:Array(81).fill("")},[],{})`);
  expect(failed.error && context.dump(failed.error).message).toMatch(/^code holds up to 80 lines/);
  failed.error?.dispose();
  context.dispose();
});
