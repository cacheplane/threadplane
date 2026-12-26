import { expect, test, vi } from 'vitest';
import * as z from 'zod';
import type { StepsItem } from '../view/steps.js';
import { checkSteps, stepsAttributes, stepsFields, stepsGuest, stepsLongest, stepsMost } from './steps.js';

type Props = Record<string, unknown>;
type Handlers = { onChange?: unknown; onMark?: unknown; onPress?: unknown; onDrag?: unknown };
type Guest = (rest: Props, children: unknown[], handlers: Handlers) => ((...a: unknown[]) => unknown) | undefined;
// The source runs as it does in the guest, with stand-ins for the helpers it finds there.
const guest = new Function('word', 'list', 'color', 'read', `return ${stepsGuest}`)(
  String,
  (v: unknown) => v,
  (v: unknown) => v,
  (v: unknown) => v
) as Guest;
/** The item the props turn into, and what the host may call. */
function shape(props: Props, children: unknown[] = [], handlers: Handlers = {}) {
  const rest = { ...props };
  const call = guest(rest, children, handlers);
  return { item: rest as Props & Partial<StepsItem>, call };
}
const item = z.strictObject({
  label: z.string().optional(),
  mark: z.number().optional(),
  scrub: z.boolean().optional(),
  change: z.boolean().optional(),
  ...stepsFields,
});
const three = ['Pitch', 'Pick a field', 'Fuel'];

test('steps are text, a text with a second line, or a record', () => {
  const { item: made, call } = shape({
    items: ['Pitch for best glide', ['Find the commit', 'git log'], { text: 'Push', detail: 'git push' }, 4],
  });
  expect(made).toEqual({
    items: [
      ['Pitch for best glide', ''],
      ['Find the commit', 'git log'],
      ['Push', 'git push'],
      ['4', ''],
    ],
  });
  expect(call).toBeUndefined();
  expect(item.safeParse(made).success).toBe(true);
  expect(checkSteps(made)).toBeUndefined();
});
test('a record made by the answer has a dollar sign before each name, and other names for both', () => {
  const { item: made } = shape({
    items: [
      { $text: 'One', $detail: 'first' },
      { title: 'Two', description: 'second' },
      { label: 'Three', note: 'third' },
      { name: 'Four', hint: 'fourth' },
      { step: 'Five', details: 'fifth' },
    ],
  });
  expect(made.items).toEqual([
    ['One', 'first'],
    ['Two', 'second'],
    ['Three', 'third'],
    ['Four', 'fourth'],
    ['Five', 'fifth'],
  ]);
});
test('the children are the steps when there is no list', () => {
  const { item: made } = shape({}, ['Pitch', ['Pick a field', [false, 'Fuel']], null]);
  expect(made.items).toEqual(three.map((text) => [text, '']));
});
test.each(['steps', 'list', 'rows', 'data'])('%s is a habit for items', (name) => {
  const { item: made } = shape({ [name]: three });
  expect(made).toEqual({ items: three.map((text) => [text, '']) });
});
test('a list wins over the children, and the name over its habits', () => {
  const { item: made } = shape({ items: ['A'], steps: ['B'], label: 'Name', title: 'Other' }, ['C']);
  expect(made).toEqual({ items: [['A', '']], label: 'Name' });
});
test('space is one space, and what is empty is no step', () => {
  const { item: made } = shape({ items: ['  Pitch \n for   glide ', '', '   ', null, false, true, ['', 'Only a note'], {}] });
  expect(made.items).toEqual([
    ['Pitch for glide', ''],
    ['Only a note', ''],
  ]);
});
test.each(['label', 'title', 'caption'])('%s names the list', (name) => {
  expect(shape({ items: three, [name]: ' Engine  failure ' }).item.label).toBe('Engine failure');
});
test('a long name is cut, and an empty one is none', () => {
  const { label } = shape({ items: three, label: 'x'.repeat(200) }).item;
  expect(label).toHaveLength(120);
  expect(label?.endsWith('\u2026')).toBe(true);
  expect('label' in shape({ items: three, label: ' ' }).item).toBe(false);
  expect('label' in shape({ items: three, label: null }).item).toBe(false);
});
test.each(['mark', 'current', 'active', 'step'])('%s makes one step the current one', (name) => {
  expect(shape({ items: three, [name]: 2 }).item).toEqual({ items: three.map((text) => [text, '']), mark: 2 });
});
test('the current step is the nearest one, and a place outside the list is none', () => {
  expect(shape({ items: three, mark: 1.4 }).item.mark).toBe(1);
  expect(shape({ items: three, mark: '2' }).item.mark).toBe(2);
  expect(shape({ items: three, mark: 0 }).item.mark).toBe(0);
  for (const mark of [3, -1, 'two', null, false, '', NaN])
    expect('mark' in shape({ items: three, mark }).item).toBe(false);
});
test('steps that are only read keep nothing the reader could use', () => {
  const { item: made, call } = shape({ items: three, mark: 1, checked: [true, false, false] });
  expect(made).toEqual({ items: three.map((text) => [text, '']), mark: 1, done: [true, false, false] });
  expect(call).toBeUndefined();
  expect(checkSteps(made)).toBeUndefined();
});
test.each(['checked', 'done', 'completed'])('%s says which steps are done', (name) => {
  expect(shape({ items: three, [name]: [true, false, true] }).item.done).toEqual([true, false, true]);
});
test('ticks are one for each step: a short list is filled, a long one is cut', () => {
  expect(shape({ items: three, checked: [true] }).item.done).toEqual([true, false, false]);
  expect(shape({ items: three, checked: [true, true, true, true] }).item.done).toEqual([true, true, true]);
  expect(shape({ items: three, checked: [] }).item.done).toEqual([false, false, false]);
});
test('ticks may be ones and zeros, or the positions of the steps that are done', () => {
  expect(shape({ items: three, checked: [1, 0, 1] }).item.done).toEqual([true, false, true]);
  expect(shape({ items: three, checked: [2] }).item.done).toEqual([false, false, true]);
  expect(shape({ items: three, checked: [0, 2] }).item.done).toEqual([true, false, true]);
});
test.each([[[true, 'no', false]], ['all'], [3], [[-1]], [[0.5]]])('ticks of another kind are refused: %j', (checked) => {
  expect(() => shape({ items: three, checked })).toThrow(
    'steps: checked must be a list of true and false, one for each step'
  );
});
test('onChange makes a list to tick, and gets the position, the tick and the whole new list', () => {
  const onChange = vi.fn();
  const { item: made, call } = shape({ items: three, checked: [true, false, false] }, [], { onChange });
  expect(made).toEqual({ items: three.map((text) => [text, '']), done: [true, false, false], change: true });
  expect(item.safeParse(made).success).toBe(true);
  expect(checkSteps(made)).toBeUndefined();
  call?.(2, true);
  expect(onChange).toHaveBeenLastCalledWith(2, true, [true, false, true]);
  // The host sends a number. It is a tick all the same.
  call?.(0, 0);
  expect(onChange).toHaveBeenLastCalledWith(0, false, [false, false, false]);
});
test('a list to tick starts with nothing ticked', () => {
  const { item: made } = shape({ items: three }, [], { onChange: () => undefined });
  expect(made.done).toEqual([false, false, false]);
  expect(made.change).toBe(true);
});
test('onMark makes steps to press, and gets the position', () => {
  const onMark = vi.fn();
  const { item: made, call } = shape({ items: three, mark: 1 }, [], { onMark });
  expect(made).toEqual({ items: three.map((text) => [text, '']), mark: 1, scrub: true });
  expect(item.safeParse(made).success).toBe(true);
  expect(checkSteps(made)).toBeUndefined();
  call?.(2);
  expect(onMark).toHaveBeenCalledWith(2);
});
test('steps to press start at the first step, and stay inside the list', () => {
  const onMark = () => undefined;
  expect(shape({ items: three }, [], { onMark }).item.mark).toBe(0);
  expect(shape({ items: three, mark: 9 }, [], { onMark }).item.mark).toBe(2);
  expect(shape({ items: three, mark: -4 }, [], { onMark }).item.mark).toBe(0);
  expect(shape({ items: three, mark: 'x' }, [], { onMark }).item.mark).toBe(0);
});
test('with both handlers the list is one to tick, which still shows the current step', () => {
  const [onChange, onMark] = [vi.fn(), vi.fn()];
  const { item: made, call } = shape({ items: three, mark: 1 }, [], { onChange, onMark });
  expect(made).toEqual({
    items: three.map((text) => [text, '']),
    mark: 1,
    done: [false, false, false],
    change: true,
  });
  call?.(1, true);
  expect(onChange).toHaveBeenCalledWith(1, true, [false, true, false]);
  expect(onMark).not.toHaveBeenCalled();
});
test('every prop is taken, so nothing is left for the host to refuse', () => {
  const props = Object.fromEntries(stepsAttributes.filter((name) => !name.startsWith('on')).map((name) => [name, undefined]));
  const { item: made } = shape({ ...props, items: three });
  expect(Object.keys(made)).toEqual(['items']);
  expect(stepsAttributes).toEqual(expect.arrayContaining(['label', 'items', 'mark', 'checked', 'onMark', 'onChange']));
  expect(new Set(stepsAttributes).size).toBe(stepsAttributes.length);
});
test('the limits are the most that is drawn', () => {
  const most = Array.from({ length: stepsMost }, (_, i) => `Step ${i + 1}`);
  expect(shape({ items: most }).item.items).toHaveLength(stepsMost);
  expect(shape({ items: ['x'.repeat(stepsLongest), ['a', 'y'.repeat(stepsLongest)]] }).item.items).toHaveLength(2);
  expect(() => shape({ items: [...most, 'One more'] })).toThrow('steps: items holds at most 24 steps, not 25');
});
test('a detail is as long as a paragraph, and words past the most end in an ellipsis', () => {
  const paragraph = Array.from({ length: 100 }, (_, i) => 'word' + (i % 10)).join(' ');
  expect(paragraph).toHaveLength(599);
  const { item: made } = shape({ items: [['Say it', paragraph], paragraph] });
  expect(made.items).toEqual([['Say it', paragraph], [paragraph, '']]);
  expect(checkSteps(item.parse(made))).toBeUndefined();
  // Nothing is refused for its length. The reader gets the list, and sees where it was cut.
  const long = 'x'.repeat(stepsLongest + 40);
  const { item: cut } = shape({ items: [[long, long], ['Fine', '\u{1f6eb}'.repeat(stepsLongest)]], label: 'n'.repeat(130) });
  expect(cut.items?.[0]).toEqual(['x'.repeat(stepsLongest - 1) + '\u2026', 'x'.repeat(stepsLongest - 1) + '\u2026']);
  // Never half of a character.
  expect(cut.items?.[1][1]).toBe('\u{1f6eb}'.repeat(stepsLongest / 2 - 1) + '\u2026');
  expect(cut.label).toBe('n'.repeat(119) + '\u2026');
  expect(item.safeParse(cut).success).toBe(true);
});
test.each([
  [{ items: [] }, 'steps: items needs at least one step'],
  [{}, 'steps: items needs at least one step'],
  [{ items: ['', null] }, 'steps: items needs at least one step'],
  [{ items: 'Pitch, then pick a field' }, 'steps: items must be a list of steps'],
  [{ items: { a: 'Pitch' } }, 'steps: items must be a list of steps'],
  [{ items: [() => 'Pitch'] }, 'steps: step 1 must be text'],
  [{ items: ['Pitch', ['Pick', {}]] }, 'steps: the detail of step 2 must be text'],
  [{ items: three, label: ['Name'] }, 'steps: label must be text'],
])('what cannot be drawn is refused by name: %j', (props, message) => {
  expect(() => shape(props)).toThrow(message);
});
test('a handler that is not a function is refused', () => {
  expect(() => shape({ items: three }, [], { onChange: 'tick' })).toThrow('steps: onChange must be a function');
  expect(() => shape({ items: three }, [], { onMark: 1 })).toThrow('steps: onMark must be a function');
});

test('the fields take what the guest makes and nothing else', () => {
  const good = { items: [['Pitch', ''] as const, ['Pick', 'a field'] as const], done: [true, false] };
  expect(item.safeParse(good).success).toBe(true);
  expect(item.safeParse({}).success).toBe(true);
  for (const bad of [
    { items: [] },
    { items: [['', '']] },
    { items: [['Pitch']] },
    { items: ['Pitch'] },
    { items: [['x'.repeat(stepsLongest + 1), '']] },
    { items: [['Pitch', 'x'.repeat(stepsLongest + 1)]] },
    { items: Array.from({ length: stepsMost + 1 }, () => ['Step', '']) },
    { items: [['Pitch', '', 'more']] },
    { done: [] },
    { done: [1] },
    { done: Array.from({ length: stepsMost + 1 }, () => true) },
    { items: [['Pitch', '']], checked: [true] },
  ])
    expect(item.safeParse(bad).success, JSON.stringify(bad).slice(0, 60)).toBe(false);
});
test.each<[Partial<StepsItem>, string | undefined]>([
  [{ items: [['Pitch', '']] }, undefined],
  [{ items: [['Pitch', '']], mark: 0, scrub: true }, undefined],
  [{ items: [['Pitch', '']], done: [false], change: true, mark: 0 }, undefined],
  [{}, 'steps: items needs at least one step'],
  [{ items: [] }, 'steps: items needs at least one step'],
  [{ items: [['Pitch', '']], mark: 1 }, 'steps: mark 1 is not one of the 1 steps'],
  [{ items: [['Pitch', '']], mark: -1 }, 'steps: mark -1 is not one of the 1 steps'],
  [{ items: [['Pitch', '']], mark: 0.5 }, 'steps: mark 0.5 is not one of the 1 steps'],
  [{ items: [['Pitch', '']], done: [true, false] }, 'steps: checked has 2 entries for 1 steps'],
  [{ items: [['Pitch', '']], change: true }, 'steps: onChange needs checked'],
  [{ items: [['Pitch', '']], scrub: true }, 'steps: onMark needs mark'],
  [{ items: [['Pitch', '']], mark: 0, scrub: true, done: [false], change: true }, 'steps: use onMark or onChange, not both'],
])('the validator names what is wrong with %j', (p, message) => {
  expect(checkSteps(p)).toBe(message);
});
