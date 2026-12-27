import external from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { expect, test } from 'vitest';
import * as z from 'zod';
import type { TokensItem } from '../view/tokens';
import {
  checkTokens,
  tokenMeaning,
  tokenParts,
  tokensAttributes,
  tokensFields,
  tokensGuest,
  tokenString,
  tokenText,
} from './tokens';

// The helpers the guest gives every shape. `color` is the real one.
const helpers = `const word=v=>{if(typeof v!=="string"&&typeof v!=="number"&&typeof v!=="boolean")throw Error("Expected text");return String(v)};
const list=(v,what)=>{if(!Array.isArray(v))throw Error("Expected a list of "+what);return v};
const read=v=>v;
const color=v=>{
  if(typeof v!=="string"||!/^#[0-9a-f]+$/i.test(read(v)))return v;
  const hex=v.toLowerCase();
  return hex.length===4||hex.length===5?"#"+hex[1]+hex[1]+hex[2]+hex[2]+hex[3]+hex[3]:hex.length===9?hex.slice(0,7):hex;
};`;
type Props = Record<string, unknown>;
const guest = new Function(helpers + 'return ' + tokensGuest)() as (
  rest: Props,
  children: unknown[],
  handlers: Props
) => unknown;
const onMark = () => undefined;
/** What the props a model wrote become, and what the host is to call. */
function shaped(props: Props, handlers: Props = {}) {
  const rest = { ...props };
  const children = ['words'];
  const call = guest(rest, children, handlers);
  // Words between the tags are not drawn.
  expect(children).toEqual([]);
  return [rest, call] as const;
}
const made = (props: Props, handlers?: Props) => shaped(props, handlers)[0];
const item = z.strictObject({ tag: z.literal('tokens'), depth: z.int(), ...tokensFields });
/** What the frame validator and the check say about an item. */
function refused(fields: Props) {
  const parsed = item.safeParse({ tag: 'tokens', depth: 0, ...fields });
  return parsed.success ? checkTokens(parsed.data) : 'shape';
}
const parts = [
  ['KJFK', 'Station'],
  ['121851Z', 'Day 12 at 18:51 UTC'],
];

test('parts are pairs of a text and its meaning, under any of their names', () => {
  expect(made({ parts })).toEqual({ parts });
  for (const key of ['items', 'segments', 'pieces', 'tokens']) expect(made({ [key]: parts })).toEqual({ parts });
  expect(made({ parts, items: [] })).toEqual({ parts });
  expect(made({ parts: [] })).toEqual({ parts: [] });
  // Numbers are written out. A part alone, or one without a meaning, is plain.
  expect(made({ parts: [[754, 8], ['-'], '/', ['a', null], ['b', '  x  '], [true, false]] })).toEqual({
    parts: [['754', '8'], ['-', ''], ['/', ''], ['a', ''], ['b', 'x'], ['true', 'false']],
  });
  // Every part keeps its place, so that a mark means the same to both sides.
  expect(made({ parts: [['', 'gone'], [' ', 'A space'], [null]] })).toEqual({
    parts: [['', 'gone'], [' ', 'A space'], ['', '']],
  });
  expect(made({ parts: [['a\tb\nc', 'one\r\nline\u0000']] })).toEqual({ parts: [['a b c', 'one line']] });
});

test('records with the fields models give them', () => {
  expect(
    made({
      parts: [
        { $text: 'a', $meaning: 'A' },
        { $token: 'b', $meaning: 'B', $paint: 'good' },
        { $value: 'c', $label: 'C', $color: '#ABC' },
        { $part: 'd', $description: 'D', $tone: 'error' },
        { $text: 'e', $means: 5 },
        {},
      ],
    })
  ).toEqual({
    parts: [['a', 'A'], ['b', 'B', 'good'], ['c', 'C', '#aabbcc'], ['d', 'D', 'bad'], ['e', '5'], ['', '']],
  });
});

test('a third entry tints the part, in a color of the page or its own', () => {
  const paint = (color: unknown) => (made({ parts: [['a', 'A', color]] }).parts as unknown[][])[0][2];
  for (const name of ['ink', 'muted', 'signal', 'tint', 'paper', 'good', 'warn', 'bad', 'info']) {
    expect(paint(name)).toBe(name);
    expect(paint(' ' + name.toUpperCase() + ' ')).toBe(name);
  }
  for (const [tone, words] of Object.entries({
    good: 'success ok positive green',
    warn: 'warning caution amber yellow orange',
    bad: 'danger error negative red critical',
    info: 'note blue neutral',
  }))
    for (const written of words.split(' ')) expect(paint(written)).toBe(tone);
  expect(paint('#1A7F4B')).toBe('#1a7f4b');
  expect(paint('#fa0')).toBe('#ffaa00');
  expect(paint('#11223344')).toBe('#112233');
  // Any other word is no color, not a refusal.
  for (const none of ['purple', 'constructor', '#12', 'rgb(1,2,3)', '', 3, null, {}, true])
    expect(paint(none)).toBeUndefined();
});

test('a label by its own name and by habit', () => {
  for (const key of ['label', 'title', 'name', 'caption'])
    expect(made({ [key]: ' METAR ', parts })).toEqual({ label: 'METAR', parts });
  expect(made({ label: ' ', parts })).toEqual({ parts });
  expect(made({ label: 12, parts })).toEqual({ label: '12', parts });
});

test('a mark is the place of a part, or its text', () => {
  expect(made({ parts, mark: 1 })).toEqual({ parts, mark: 1 });
  expect(made({ parts, mark: '1' })).toEqual({ parts, mark: 1 });
  expect(made({ parts, mark: 0.6 })).toEqual({ parts, mark: 1 });
  expect(made({ parts, mark: '121851Z' })).toEqual({ parts, mark: 1 });
  for (const key of ['current', 'active', 'selected']) expect(made({ parts, [key]: 0 })).toEqual({ parts, mark: 0 });
  // A part that is a number is found by it, and one with spaces around it without them.
  const url = [['GET ', 'verb'], ['/users', 'path'], [':', ''], ['443', 'port'], ['get', 'other']];
  expect(['443', 'GET', 'get', '/Users', '1', 3].map((mark) => made({ parts: url, mark }).mark)).toEqual([3, 0, 4, 1, 1, 3]);
  expect(made({ parts: url, mark: '443' }, { onMark }).mark).toBe(3);
  // A place outside the parts is none.
  for (const mark of [2, -1, 1.6, 'nothing', null, undefined, true, NaN, {}])
    expect(made({ parts, mark })).toEqual({ parts });
  expect(made({ parts: [], mark: 0 })).toEqual({ parts: [] });
});

test('with onMark the mark can move, and is always on a part', () => {
  const [rest, call] = shaped({ parts, mark: 1 }, { onMark });
  expect(rest).toEqual({ parts, mark: 1, scrub: true });
  expect(call).toBe(onMark);
  for (const [mark, at] of [[7, 1], [-3, 0], ['x', 0], [NaN, 0], ['KJFK', 0], [0.4, 0]] as const)
    expect(made({ parts, mark }, { onMark })).toEqual({ parts, mark: at, scrub: true });
  // Not written, it starts on the first part that says something.
  const plain = [['(', ''], ['\\d', 'A digit'], [')', '']];
  expect(made({ parts: plain }, { onMark }).mark).toBe(1);
  expect(made({ parts: [['(', '']] }, { onMark }).mark).toBe(0);
  // `onChange` is a habit for it, and the real name wins.
  const onChange = () => undefined;
  expect(shaped({ parts }, { onChange })).toEqual([{ parts, mark: 0, scrub: true }, onChange]);
  expect(shaped({ parts }, { onMark, onChange })[1]).toBe(onMark);
  // Nothing to mark: nothing to call.
  expect(shaped({ parts: [] }, { onMark })).toEqual([{ parts: [] }, undefined]);
  expect(shaped({ parts })).toEqual([{ parts }, undefined]);
});

test('a part, a meaning and a string that are too long end in an ellipsis, and are drawn all the same', () => {
  const dots = '\u2026';
  expect(made({ parts: [['a', 'A'], ['x'.repeat(tokenText + 1), 'y'.repeat(tokenMeaning + 1)]] }).parts).toEqual([
    ['a', 'A'],
    ['x'.repeat(tokenText - 1) + dots, 'y'.repeat(tokenMeaning - 1) + dots],
  ]);
  // The longest parts give way, and only as far as they have to.
  const shown = (...sizes: number[]) =>
    (made({ parts: sizes.map((n) => ['x'.repeat(n), 'A']) }).parts as [string, string][]).map(([text]) => text.length);
  expect(shown(600, 600, 600, 600, 2)).toEqual([599, 599, 599, 599, 2]);
  expect(shown(400, 300, 5000, 20, 580, 600)).toEqual([400, 300, 560, 20, 560, 560]);
  const all = shown(...Array<number>(tokenParts).fill(3000));
  expect(all).toEqual(Array(tokenParts).fill(tokenString / tokenParts));
  expect(refused(made({ parts: Array(tokenParts).fill(['x'.repeat(3000), 'y'.repeat(3000)]) }))).toBeUndefined();
});

test('refuses in words what cannot be drawn', () => {
  const run = (props: Props, handlers: Props = {}) => () => guest({ ...props }, [], handlers);
  for (const props of [{}, { parts: 'KJFK 121851Z' }, { parts: { $a: 1 } }, { parts: null }])
    expect(run(props)).toThrow('tokens needs parts, a list of [text, meaning]');
  const many = Array.from({ length: tokenParts + 1 }, (_, i) => ['p' + i, '']);
  expect(run({ parts: many })).toThrow('tokens holds up to 40 parts and this has 41: join some or show fewer');
  expect(made({ parts: many.slice(1) }).parts).toHaveLength(tokenParts);
  expect(made({ parts: [['x'.repeat(tokenText), 'y'.repeat(tokenMeaning)]] }).parts).toHaveLength(1);
  // The filler of a line of a log is long.
  const filler = [' ' + 'x'.repeat(398) + ' ', ''];
  expect(made({ parts: [['a', 'A'], filler, ['b', 'B'], filler] }).parts).toHaveLength(4);
  expect(made({ parts: Array(tokenString / 400).fill(filler) }).parts).toHaveLength(6);
  expect(run({ parts: [[['a'], 'A']] })).toThrow('tokens part 1 must be text');
  expect(run({ parts: [['a', {}]] })).toThrow('tokens meaning 1 must be text');
  expect(run({ parts, label: [] })).toThrow('tokens label must be text');
  // A name is not the string: too long, it ends in an ellipsis.
  expect(made({ parts, label: 'x'.repeat(121) }).label).toBe('x'.repeat(119) + '\u2026');
  expect(run({ parts }, { onMark: 3 })).toThrow('tokens onMark must be a function');
});

test('every prop it reads is one the compiler lets a model write, and nothing else stays', () => {
  const read = [...tokensGuest.matchAll(/take\(([^)]*)\)/g)].flatMap(([, names]) =>
    [...names.matchAll(/"(\w+)"/g)].map(([, name]) => name)
  );
  expect(new Set([...read, 'onMark', 'onChange'])).toEqual(new Set(tokensAttributes));
  expect(new Set(tokensAttributes).size).toBe(tokensAttributes.length);
  // `scrub` is how a frame says onMark, as for a chart.
  for (const key of Object.keys(tokensFields)) expect(tokensAttributes).toContain(key === 'scrub' ? 'onMark' : key);
  // The handlers never reach it among the props.
  const props = tokensAttributes.filter((name) => !name.startsWith('on'));
  const all = Object.fromEntries(props.map((name) => [name, name === 'parts' ? parts : 1]));
  expect(Object.keys(made(all)).sort()).toEqual(['label', 'mark', 'parts']);
});

test('what it makes passes the validator, which refuses the rest', () => {
  const [rest] = shaped(
    { title: 'chmod', pieces: [['rwx', 'Owner', 'green'], { $text: 'r-x', $meaning: 'Group', $paint: '#F80' }, '---'], active: 'r-x' },
    { onMark }
  );
  expect(rest).toEqual({
    label: 'chmod',
    parts: [['rwx', 'Owner', 'good'], ['r-x', 'Group', '#ff8800'], ['---', '']],
    mark: 1,
    scrub: true,
  });
  expect(refused(rest)).toBeUndefined();
  expect(refused({ parts: [] })).toBeUndefined();
  expect(refused({ parts, mark: 1 })).toBeUndefined();
  expect(refused({ parts: Array(tokenParts).fill(['x'.repeat(tokenString / tokenParts), 'y'.repeat(tokenMeaning), 'info']) })).toBeUndefined();
  expect(refused({ parts: Array(tokenString / tokenText).fill(['x'.repeat(tokenText), '']) })).toBeUndefined();
  expect(refused({ parts: [...Array(tokenString / tokenText).fill(['x'.repeat(tokenText), '']), ['a', 'A']] })).toBe(
    'tokens parts hold up to 2400 characters in all'
  );
  for (const wrong of [
    {},
    { parts: Array(tokenParts + 1).fill(['a', '']) },
    { parts: [['x'.repeat(tokenText + 1), '']] },
    { parts: [['a', 'x'.repeat(tokenMeaning + 1)]] },
    { parts: [['a']] },
    { parts: [['a', 'A', 'purple']] },
    { parts: [['a', 'A', '#ABCDEF']] },
    { parts: [['a', 'A', 'good', 'more']] },
    { parts: [['a\nb', '']] },
    { parts: [['a', 'one\u0000']] },
    { parts: ['a'] },
    { parts, mark: -1 },
    { parts, mark: 0.5 },
    { parts, mark: tokenParts },
    { parts, scrub: false },
    { parts, label: '' },
    { parts, items: parts },
  ])
    expect(refused(wrong)).toBe('shape');
  expect(refused({ parts, mark: 2 })).toBe('tokens mark must be the place of a part, from 0');
  expect(refused({ parts, scrub: true })).toBe('tokens with onMark needs a mark');
  // The item the page draws is the item the validator lets through.
  const drawn: TokensItem = item.parse({ tag: 'tokens', depth: 0, parts, mark: 0, scrub: true });
  expect(drawn.mark).toBe(0);
});

test('runs in the engine of the guest as it does here', async () => {
  const engine = await newQuickJSWASMModuleFromVariant(external);
  const context = engine.newContext();
  const props = {
    caption: ' METAR ',
    segments: [['KJFK', 'Station\n\u0007', 'Blue'], { $token: '24018G25KT', $meaning: 'Wind', $tone: '#fa0' }, 12, ['\ud83d\u{1f6eb}', null]],
    current: '24018G25KT',
  };
  const result = context.evalCode(
    `${helpers}const rest=${JSON.stringify(props)};const call=(${tokensGuest})(rest,[],{onMark:i=>i+1});JSON.stringify([rest,call(2)])`
  );
  const handle = context.unwrapResult(result);
  expect(JSON.parse(context.dump(handle))).toEqual([made(props, { onMark }), 3]);
  handle.dispose();
  const failed = context.evalCode(`(${tokensGuest})({},[],{})`);
  expect(failed.error && context.dump(failed.error).message).toBe('tokens needs parts, a list of [text, meaning]');
  failed.error?.dispose();
  context.dispose();
});
