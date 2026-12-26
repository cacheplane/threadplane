// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Frame, ViewItem } from '../api.js';
import { createAnswerUiView } from './dom.js';
import { newResults } from './results.js';

const view = (...items: ViewItem[]): Frame => ({
  revision: 0,
  nodes: [{ type: 'view', items }],
});
const range: ViewItem = { tag: 'input', type: 'range', depth: 0, label: 'Guests', min: 0, max: 9, value: 4, change: true };
const metric = (text: string): ViewItem => ({ tag: 'metric', depth: 0, label: 'Total', text });
const words = (text: string, depth = 0): ViewItem => ({ tag: 'text', depth, text });
const answer = (total: string, note = 'Fits') => view(range, metric(total), words(note));

let host: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  host = document.body.appendChild(document.createElement('div'));
});
afterEach(() => {
  vi.useRealTimers();
  host.remove();
});
const said = () => host.querySelector('[role=status]')?.textContent ?? null;
const move = (value: string) => {
  const input = host.querySelector('input') as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('input'));
};

test('says once what changed, when the person stops', () => {
  const shown = createAnswerUiView(host);
  shown.render(answer('$40'), () => undefined);
  expect(said()).toBeNull();
  // The slider says its own value.
  expect(host.querySelector('output')?.getAttribute('aria-live')).toBe('off');
  for (const [value, total] of [['5', '$50'], ['6', '$60'], ['7', '$70']]) {
    move(value);
    shown.render(answer(total, 'Too many'), () => undefined);
    vi.advanceTimersByTime(300);
    expect(said()).toBe('');
  }
  vi.advanceTimersByTime(400);
  expect(said()).toBe('Total: $70. Too many');
  shown.destroy();
});

test('compares with what the person last heard, not with the last step', () => {
  const shown = createAnswerUiView(host);
  shown.render(answer('$40'), () => undefined);
  move('5');
  shown.render(answer('$50'), () => undefined);
  move('4');
  shown.render(answer('$40'), () => undefined);
  vi.advanceTimersByTime(700);
  expect(said()).toBe('');
  shown.destroy();
});

test('says nothing for what only a clock changed', () => {
  const shown = createAnswerUiView(host);
  shown.render(answer('1 s'), () => undefined);
  for (let i = 2; i < 40; i++) {
    shown.render(answer(i + ' s'), () => undefined);
    vi.advanceTimersByTime(100);
  }
  expect(said()).toBeNull();
  shown.destroy();
});

test('leaves out the words on cards to press and in drawings, and stays short', () => {
  const card = (name: string): ViewItem[] => [
    { tag: 'box', depth: 0, label: 'Seat', press: true },
    words(name, 1),
    { tag: 'svg', depth: 0, width: 100, height: 100 },
    { ...words(name, 1), x: 5, y: 5 },
  ];
  expect(newResults(view(...card('Free'), words('A')), view(...card('Taken'), words('B')))).toBe('B');
  const long = Array.from({ length: 40 }, (_, i) => words('Line number ' + i));
  expect(newResults(view(), view(...long)).length).toBeLessThanOrEqual(200);
});

test('a button that is switched off keeps the focus and does nothing', () => {
  const shown = createAnswerUiView(host);
  const press = vi.fn();
  const quiz = (disabled: boolean, note: string) =>
    view({ tag: 'button', depth: 0, text: 'está', press: true, disabled }, words(note));
  shown.render(quiz(false, 'Pick one'), press);
  const button = host.querySelector('button') as HTMLButtonElement;
  button.focus();
  button.click();
  shown.render(quiz(true, 'Right'), press);
  expect(document.activeElement).toBe(button);
  expect([button.disabled, button.getAttribute('aria-disabled')]).toEqual([false, 'true']);
  button.click();
  expect(press).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(700);
  expect(said()).toBe('Right');
  button.blur();
  expect([button.disabled, button.getAttribute('aria-disabled')]).toEqual([true, null]);
  shown.destroy();
});

test('a button that is gone leaves the person in the same place', () => {
  const shown = createAnswerUiView(host);
  shown.render(view({ tag: 'button', depth: 0, text: 'Start', press: true }, words('Ready?')), () => undefined);
  (host.querySelector('button') as HTMLButtonElement).focus();
  shown.render(view(words('Done')), () => undefined);
  expect(host.contains(document.activeElement)).toBe(true);
  expect(document.activeElement?.matches('button,input,select')).toBe(false);
  shown.destroy();
});
