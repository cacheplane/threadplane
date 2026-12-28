// @vitest-environment jsdom
import { assert, expect, test, vi } from 'vitest';
import type { ViewItem } from '../api.js';
import { equationPart } from './equation.js';

function mount(original = '2(x + 3) = 10', attempt?: string) {
  const el = equationPart.make();
  document.body.replaceChildren(el);
  const press = vi.fn();
  let was: ViewItem | undefined;
  const draw = (source = original, given = attempt, disabled = false) => {
    const p = {
      tag: 'equation',
      depth: 0,
      original: source,
      attempt: given,
      label: 'Distribution',
    } as ViewItem;
    equationPart.draw(el, p, { i: 0, press, disabled, was });
    was = p;
  };
  draw();
  const input = el.querySelector('input');
  assert.isNotNull(input);
  const button = el.querySelector('button');
  assert.isNotNull(button);
  const status = () => el.querySelector('[role=status]')?.textContent;
  const type = (text: string) => {
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return status();
  };
  return { el, input, button, press, draw, status, type };
}

test('a distribution hint leaves the answer hidden until the learner asks', () => {
  const { el, input, button, status, type, press } = mount(
    undefined,
    '2x + 3 = 10'
  );
  expect(el.getAttribute('aria-label')).toBe('Distribution');
  expect(equationPart.focus?.(el)).toBe(input);
  expect(input.labels?.[0]?.textContent).toContain('Your next line');
  expect(status()).toMatch(/2.*multipl.*3/);
  expect(el.textContent).not.toContain('x = 2');
  expect(button.hidden).toBe(false);
  expect(button.textContent).toBe('Show a value that fails');
  button.click();
  expect(button.getAttribute('aria-expanded')).toBe('true');
  expect(el.textContent).toContain('x = 2');
  expect(el.textContent).toContain('10 = 10');
  expect(el.textContent).toContain('7 ≠ 10');
  expect(type('2x + 6 = 10')).toMatch(/Equivalent.*distribut/);
  expect(button.hidden).toBe(true);
  expect(el.textContent).not.toContain('7 ≠ 10');
  expect(type('x + 3 = 5')).toMatch(/^Equivalent/);
  expect(status()).not.toMatch(/distribut/);
  expect(type('2x + 3 = 10')).toMatch(/multipl/);
  expect(button.getAttribute('aria-expanded')).toBe('false');
  expect(press).not.toHaveBeenCalled();
});

test.each([
  ['0.1x + .2 = .3', 'x = 1'],
  ['0.1 + 0.2 = x', 'x = 3/10'],
  ['2x = 1', '(1/2)x = 1/4'],
  ['−(x + 1) = 2', '3 × (x + 1) ÷ 2 = -3'],
  ['x + x = x + 1/3', '1 = 3x'],
  ['2(x+3) = 10', 'x / (3 - 1) = 1'],
  ['x = x', '0 = 0'],
  ['x = x + 1', '0 = 5'],
])('compares %s and %s exactly', (original, attempt) => {
  expect(mount(original, attempt).status()).toMatch(/^Equivalent/);
});

test.each([
  ['x = 9007199254740993', 'x = 9007199254740992', 'x = 9007199254740993'],
  ['3x = -1', 'x = −0.3333333333333333', 'x = -1/3'],
  ['x = 0', 'x = x', '1 ≠ 0'],
  ['x = x', 'x = 0', '1 ≠ 0'],
  ['x = 1', 'x = x + 1', '1 ≠ 2'],
  ['x = x + 1', 'x = 1', '1 ≠ 2'],
  ['x = x', 'x = x + 1', '0 ≠ 1'],
  ['1 = 2', 'x = x', '1 ≠ 2'],
])('shows a value that distinguishes %s and %s', (original, attempt, fails) => {
  const { el, button } = mount(original, attempt);
  expect(button.hidden).toBe(false);
  button.click();
  expect(el.textContent).toContain(fails);
  expect(el.textContent).toContain('≠');
  button.click();
  expect(button.getAttribute('aria-expanded')).toBe('false');
  expect(el.textContent).not.toContain('≠');
});

test('two contradictions can agree even when the expansion changed a term', () => {
  const { status, type } = mount('2(x + 3) = 2x + 1', '2x + 3 = 2x + 1');
  expect(status()).toMatch(/^Equivalent/);
  expect(status()).not.toMatch(/distributed/);
  expect(type('2x + 6 = 2x + 1')).toMatch(/distributed/);
});

test('distinguishes equal all-value and empty solution sets', () => {
  expect(mount('2(x + 3) = 2x + 6', '1 = 1').status()).toMatch(
    /^Equivalent.*every value/i
  );
  expect(mount('x + 1 = x', '3 = 4').status()).toMatch(
    /^Equivalent.*neither.*solution/i
  );
});

test('pasting two lines never joins digits into a different equation', () => {
  const { input, button, status, type } = mount('x = 23', 'x = 2');
  button.click();
  function paste(text: string) {
    const event = new Event('paste', { cancelable: true });
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: () => text },
    });
    input.dispatchEvent(event);
    return event.defaultPrevented;
  }
  expect(paste('x = 2\n3')).toBe(true);
  expect(input.value).toBe('x = 2');
  expect(status()).toMatch(/one line/i);
  expect(button.hidden).toBe(true);
  expect(paste('x = 23\r\n')).toBe(false);
  expect(type('x = 23')).toMatch(/^Equivalent/);
});

test('unfinished and unsupported lines receive guidance without a verdict', () => {
  const { type, button, el } = mount();
  for (const line of ['2x +', '2x =', 'x + (2', 'x = .', '2x'])
    expect(type(line)).toMatch(/finish/i);
  for (const line of [
    'x^2 = 4',
    'x*x = 0',
    '1/x=2',
    'x / (1-1) = 0',
    '3y = 2',
    'x==2',
    'x=1=2',
    '1 2x=2',
    'x=1.2.3',
    '<img>',
  ]) {
    expect(type(line)).toMatch(/check|use|linear|divide/i);
    expect(button.hidden).toBe(true);
  }
  expect(type('1/2x = 4')).toMatch(/parentheses/i);
  expect(type('x = ' + '0'.repeat(254))).toMatch(/256/);
  expect(type(' '.repeat(257))).toMatch(/256/);
  expect(el.querySelector('img')).toBeNull();
  expect(mount('x*x=1', 'x=1').status()).toMatch(/original/i);
});

test('keeps the local draft on redraw and discards it when the seed changes', () => {
  const { el, input, type, button, draw } = mount(undefined, 'x=2');
  type('x=3');
  button.click();
  draw(undefined, undefined, true);
  expect(input.disabled).toBe(true);
  expect(button.disabled).toBe(true);
  expect(input.value).toBe('x=3');
  expect(el.textContent).toContain('2 ≠ 3');
  draw();
  expect(input.disabled).toBe(false);
  expect(input.value).toBe('x=3');
  draw('x + 3 = 4', 'x=2');
  expect(input.value).toBe('x=2');
  expect(button.getAttribute('aria-expanded')).toBe('false');
  draw('x + 3 = 4', 'x=1');
  expect(input.value).toBe('x=1');
  expect(button.hidden).toBe(true);
});
