import external from '@jitl/quickjs-wasmfile-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { expect, test, vi } from 'vitest';
import * as z from 'zod';
import type { PlayerItem } from '../view/player.js';
import {
  acceptsPlayerStep,
  checkPlayer,
  playerAttributes,
  playerFields,
  playerGuest,
  playerLongest,
  playerMost,
  playerPace,
} from './player.js';
import { guest, record } from './try-guest.js';

const shape = guest(playerGuest);
const keep = () => undefined;
const whole = z.strictObject(playerFields);
/** What the guest makes of the props a model wrote. It has to pass the host as well. */
function item(props: Record<string, unknown>, handlers: Parameters<typeof shape>[1] = { onChange: keep }) {
  const { rest } = shape(props, handlers);
  const parsed = whole.parse(rest) as PlayerItem;
  expect(checkPlayer(parsed)).toBeUndefined();
  return rest;
}
const refused = (props: Record<string, unknown>, handlers: Parameters<typeof shape>[1] = { onChange: keep }) => {
  try {
    shape(props, handlers);
  } catch (e) {
    return (e as Error).message;
  }
  return undefined;
};
const search = ['Start: lo = 0, hi = 6', 'mid = 3: 12 is too small', 'lo = 4', 'mid = 5: 31 is too large', 'hi = 4', 'mid = 4: found 23', 'Done'];

test('the props of the contract become the fields of the item', () => {
  expect(item({ label: 'Step', step: 2, count: 7, captions: search, play: 900, loop: false })).toEqual({
    label: 'Step',
    step: 2,
    count: 7,
    captions: search,
    play: 900,
    change: true,
  });
  // One that is switched off keeps its step and takes nothing.
  expect(item({ count: 3, disabled: true })).toMatchObject({ disabled: true, change: true });
  expect(item({ count: 3, disabled: false })).not.toHaveProperty('disabled');
});

test('the least a player needs is a count and a handler', () => {
  expect(item({ count: 3 })).toEqual({ label: 'Step', step: 0, count: 3, change: true });
  // Captions say how many steps there are.
  expect(item({ captions: ['a', 'b'] })).toEqual({ label: 'Step', step: 0, count: 2, captions: ['a', 'b'], change: true });
});

test('the handler gets the step the reader went to', () => {
  const onChange = vi.fn();
  const { handler } = shape({ count: 4, step: 1 }, { onChange });
  handler?.(3);
  expect(onChange).toHaveBeenCalledWith(3);
  // It comes alone, or after a position as a chart code has it.
  handler?.(0, 2);
  expect(onChange).toHaveBeenLastCalledWith(2);
  // A step that is not there is not passed on.
  for (const wrong of [4, -1, 1.5, NaN]) handler?.(wrong);
  expect(onChange).toHaveBeenCalledTimes(2);
  // The names other tags have for it do as well.
  const onMark = vi.fn();
  shape({ count: 4 }, { onMark }).handler?.(2);
  expect(onMark).toHaveBeenCalledWith(2);
  const onStep = vi.fn();
  const made = shape({ count: 4, onStep });
  made.handler?.(1);
  expect(onStep).toHaveBeenCalledWith(1);
  expect(made.rest).toEqual({ label: 'Step', step: 0, count: 4, change: true });
});

test('a step is the nearest one there is', () => {
  const step = (value: unknown, count = 7) => item({ step: value, count }).step;
  expect([0, 3, 6, 2.4, 2.6, '4', ' 5 '].map((v) => step(v))).toEqual([0, 3, 6, 2, 3, 4, 5]);
  // Past either end it is the end. What is no number is the first step.
  expect([-1, 7, 99, -0.2].map((v) => step(v))).toEqual([0, 6, 6, 0]);
  expect([undefined, null, '', 'two', NaN, true, {}].map((v) => step(v))).toEqual(Array(7).fill(0));
});

test('every prop goes by the other names people use for it', () => {
  for (const name of ['title', 'name']) expect(item({ [name]: 'Frame', count: 2 }).label).toBe('Frame');
  for (const name of ['value', 'index', 'current', 'at', 'mark', 'position']) expect(item({ [name]: 2, count: 4 }).step).toBe(2);
  for (const name of ['total', 'steps', 'length', 'of', 'max']) expect(item({ [name]: 4 }).count).toBe(4);
  for (const name of ['caption', 'texts', 'labels', 'descriptions', 'notes'])
    expect(item({ [name]: ['a', 'b'] }).captions).toEqual(['a', 'b']);
  for (const name of ['autoplay', 'autoPlay', 'interval', 'speed', 'delay', 'every']) expect(item({ [name]: 800, count: 2 }).play).toBe(800);
  for (const name of ['repeat', 'wrap']) expect(item({ [name]: true, count: 2 }).loop).toBe(true);
  // The prop itself counts where both are written.
  expect(item({ step: 1, value: 3, count: 5, total: 9, label: 'Pass', title: 'Other' })).toEqual({ label: 'Pass', step: 1, count: 5, change: true });
  // None is left on the item for the host to refuse.
  const written = playerAttributes.filter((name) => !['onChange', 'onMark'].includes(name));
  const made = item({ ...Object.fromEntries(written.map((name) => [name, undefined])), count: 2 });
  expect(Object.keys(made).sort()).toEqual(['change', 'count', 'label', 'step']);
  for (const name of ['label', 'step', 'count', 'captions', 'play', 'loop', 'onChange']) expect(playerAttributes).toContain(name);
});

test('a label is a name, and Step where there is none', () => {
  expect(item({ count: 2, label: '  Frame ' }).label).toBe('Frame');
  expect(item({ count: 2, label: 7 }).label).toBe('7');
  expect([undefined, null, '', '   ', {}, []].map((label) => item({ count: 2, label }).label)).toEqual(Array(6).fill('Step'));
  // It holds as much as the label of any tag.
  expect(item({ count: 2, label: 'x'.repeat(120) }).label).toBe('x'.repeat(120));
  expect(item({ count: 2, label: 'x'.repeat(121) }).label).toBe('x'.repeat(119) + '\u2026');
});

test('captions are one text for each step, cut or filled to the count', () => {
  expect(item({ count: 3, captions: ['a', 'b'] }).captions).toEqual(['a', 'b', '']);
  expect(item({ count: 2, captions: ['a', 'b', 'c'] }).captions).toEqual(['a', 'b']);
  // Space is one space, and what is no text says nothing.
  expect(item({ captions: ['  two \n lines ', 7, null, false, undefined, {}, [1]] }).captions).toEqual(['two lines', '7', '', '', '', '', '']);
  // A record, with the names people give its text.
  expect(
    item({ captions: [record({ text: 'a' }), record({ caption: 'b' }), record({ label: 'c' }), record({ title: 'd' }), record({ description: 'e' })] }).captions
  ).toEqual(['a', 'b', 'c', 'd', 'e']);
  expect(item({ captions: ['x'.repeat(400)] }).captions).toEqual(['x'.repeat(playerLongest - 1) + '\u2026']);
  // Captions that say nothing are none.
  expect('captions' in item({ count: 2, captions: ['', ' '] })).toBe(false);
  expect('captions' in item({ count: 2, captions: [] })).toBe(false);
});

test('steps as a list are what the steps say', () => {
  expect(item({ steps: ['Compare', 'Swap'], step: 1 })).toEqual({ label: 'Step', step: 1, count: 2, captions: ['Compare', 'Swap'], change: true });
  // Captions beside it win, and the list still counts for nothing.
  expect(item({ steps: ['x', 'y', 'z'], captions: ['a', 'b'] })).toEqual({ label: 'Step', step: 0, count: 2, captions: ['a', 'b'], change: true });
});

test('one text is what the current step says', () => {
  expect(item({ count: 3, step: 1, caption: 'mid = 3' }).captions).toEqual(['', 'mid = 3', '']);
  expect('captions' in item({ count: 3, caption: '' })).toBe(false);
  expect('captions' in item({ count: 3, caption: false })).toBe(false);
});

test('play is milliseconds a step, kept to what a reader can follow', () => {
  const play = (value: unknown) => item({ count: 3, play: value }).play;
  expect([900, 300, 10000, '1200', 899.6].map(play)).toEqual([900, 300, 10000, 1200, 900]);
  expect([299, 30, 100].map(play)).toEqual([300, 300, 300]);
  expect([10001, 60000].map(play)).toEqual([10000, 10000]);
  // A number too small for milliseconds is seconds.
  expect([1, 1.5, 2, 0.5, 20].map(play)).toEqual([1000, 1500, 2000, 500, 10000]);
  expect([true, 'true'].map(play)).toEqual([1000, 1000]);
  // Nothing to play at.
  expect([undefined, null, false, 0, -5, '', 'fast', NaN].map(play)).toEqual(Array(8).fill(undefined));
  expect(playerPace).toEqual([300, 10000]);
});

test('loop is on only where it says so', () => {
  const loop = (value: unknown) => item({ count: 3, loop: value }).loop;
  expect([true, 'true', 1].map(loop)).toEqual([true, true, true]);
  expect([false, 'false', 0, null, undefined, 'no'].map(loop)).toEqual(Array(6).fill(undefined));
});

test('what cannot be walked is refused, with what to write', () => {
  expect(refused({})).toBe('player count: expected the number of steps, like count={7}, or captions with one text for each step');
  expect(refused({ count: 'many' })).toBe('player count: expected the number of steps, like count={7}, or captions with one text for each step');
  expect(refused({ count: 0 })).toBe('player count: there is nothing to step through. Draw the player only when there is at least 1 step');
  expect(refused({ captions: [] })).toBe('player count: there is nothing to step through. Draw the player only when there is at least 1 step');
  expect(refused({ count: -3 })).toMatch(/^player count: there is nothing to step through/);
  expect(refused({ count: playerMost + 1 })).toBe('player count: 201 steps are too many to step through. Walk 200 or fewer');
  expect(refused({ captions: Array(300).fill('x') })).toBe('player count: 300 steps are too many to step through. Walk 200 or fewer');
  expect(refused({ count: 3 }, {})).toBe('player onChange: expected a function that keeps the step, like onChange={setStep}');
  expect(refused({ count: 3 }, { onChange: 4 })).toBe('player onChange: expected a function that keeps the step, like onChange={setStep}');
  // The most there may be are drawn.
  expect(item({ count: playerMost, step: playerMost - 1 })).toEqual({ label: 'Step', step: 199, count: 200, change: true });
});

test('the host takes the item and nothing else', () => {
  const good = { label: 'Step', step: 2, count: 7, captions: search, play: 900, loop: true, change: true };
  expect(whole.safeParse(good).success).toBe(true);
  const bad: unknown[] = [
    { ...good, label: '' },
    { ...good, label: 'x'.repeat(121) },
    { ...good, step: -1 },
    { ...good, step: 1.5 },
    { ...good, step: 200 },
    { ...good, count: 0 },
    { ...good, count: 201 },
    { ...good, captions: [] },
    { ...good, captions: [1] },
    { ...good, captions: ['x'.repeat(241)] },
    { ...good, play: 299 },
    { ...good, play: 10001 },
    { ...good, play: 900.5 },
    { ...good, loop: false },
    { ...good, extra: 1 },
    { step: 0, count: 2 },
    // A player nobody can walk is none.
    { ...good, change: undefined },
    { ...good, disabled: false },
  ];
  for (const p of bad) expect(whole.safeParse(p).success, JSON.stringify(p).slice(0, 80)).toBe(false);
  // Fields that do not fit together are refused in words.
  expect(checkPlayer({ label: 'Step', step: 7, count: 7 })).toBe('player step: there are 7 steps, so the last is 6');
  expect(checkPlayer({ label: 'Step', step: 0, count: 3, captions: ['a'] })).toBe('player captions: 1 captions for 3 steps');
  expect(checkPlayer(good as PlayerItem)).toBeUndefined();
});

test('a reader may go to a whole step that is there, and nowhere else', () => {
  const p: PlayerItem = { label: 'Step', step: 2, count: 7, change: true };
  expect([0, 3, 6].every((step) => acceptsPlayerStep(p, step))).toBe(true);
  expect([-1, 7, 2.5, NaN, Infinity].some((step) => acceptsPlayerStep(p, step))).toBe(false);
  expect(acceptsPlayerStep({ ...p, disabled: true }, 3)).toBe(false);
});

test('the guest is one function expression that a 2020 engine reads', () => {
  expect(playerGuest.startsWith('(rest,children,handlers)=>{')).toBe(true);
  expect(playerGuest).not.toMatch(/\?\?=|\|\|=|&&=|\.at\(|\.replaceAll\(|structuredClone|#\w+\s*[=(;]/);
  expect(playerGuest).not.toMatch(/\b(document|window|globalThis|eval|Function|import)\b/);
});

test('runs in the engine of the guest as it does here', async () => {
  const helpers = `const read=v=>v;const word=String;const list=v=>v;const color=v=>v;`;
  const engine = await newQuickJSWASMModuleFromVariant(external);
  const context = engine.newContext();
  const props = { title: 'Frame', value: '9', steps: [' a  b ', { $text: 'c' }, 3, null], autoplay: 1.5, repeat: true };
  const result = context.evalCode(
    `${helpers}const rest=${JSON.stringify(props)};const call=(${playerGuest})(rest,[],{onChange:step=>step*2});JSON.stringify([rest,call(3)])`
  );
  const handle = context.unwrapResult(result);
  expect(JSON.parse(context.dump(handle))).toEqual([item(props), 6]);
  expect(item(props)).toEqual({ label: 'Frame', step: 3, count: 4, captions: ['a b', 'c', '3', ''], play: 1500, loop: true, change: true });
  handle.dispose();
  // The helpers are still there.
  const failed = context.evalCode(`(${playerGuest})({count:0},[],{onChange:()=>0})`);
  expect(failed.error && context.dump(failed.error).message).toBe(
    'player count: there is nothing to step through. Draw the player only when there is at least 1 step'
  );
  failed.error?.dispose();
  context.dispose();
});
