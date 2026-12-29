// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import type { ViewItem } from '../api';
import { balancePart } from './balance';

afterEach(() => document.body.replaceChildren());

const sample: ViewItem = {
  tag: 'balance',
  depth: 0,
  total: 90,
  unit: 'min',
  terms: [
    ['Talks', 6, 12],
    ['Breaks', 5, 3],
    ['Questions', 1, 3],
  ],
};
function mount(item = sample) {
  const el = document.body.appendChild(balancePart.make());
  const press = vi.fn();
  const draw = (disabled = false, p = item) =>
    balancePart.draw(el, p, { disabled, i: 0, press });
  draw();
  const input = (name: string) => {
    const field = el.querySelector<HTMLInputElement>(
      `input[aria-label="${name}"]`
    );
    if (!field) throw Error('Missing input ' + name);
    return field;
  };
  const change = (name: string, value: string) => {
    const field = input(name);
    field.value = value;
    field.dispatchEvent(new Event('input'));
  };
  const choose = (option: string) => {
    const select = el.querySelector('select');
    if (!select) throw Error('Missing target selector');
    select.value = option;
    select.dispatchEvent(new Event('change'));
  };
  const result = () => el.querySelector('[role=status]')?.textContent;
  return { el, draw, press, input, change, choose, result };
}

test('solves exactly one term and restores its manual value when the target moves', () => {
  const { change, result, input, choose, press } = mount();
  expect(result()).toContain('12 min each');
  expect(input('Talks each').disabled).toBe(true);
  change('Questions each', '15');
  expect(result()).toContain('10 min each');
  expect(result()).toContain('60 ÷ 6');
  choose('Total');
  expect(input('Talks each').value).toBe('12');
  expect(input('Talks each').disabled).toBe(false);
  expect(input('Total').disabled).toBe(true);
  expect(result()).toContain('102 min');
  choose('None');
  expect(result()).toContain('12 min over');
  expect(input('Total').value).toBe('90');
  change('Total', '102');
  expect(result()).toContain('Exact fit');
  change('Total', '105');
  expect(result()).toContain('3 min left');
  expect(press).not.toHaveBeenCalled();
});

test('uses short exact decimals without rounding a recurring fraction', () => {
  const { result, change } = mount({
    ...sample,
    total: 100,
    terms: [['Sessions', 5, 16], ['Pauses', 4, 7]],
  });
  expect(result()).toContain('14.4 min each');
  expect(result()).toContain('72 ÷ 5 = 72/5');
  change('Sessions count', '7');
  expect(result()).toContain('72/7 min each');
  change('Sessions count', '10000');
  expect(result()).toContain('0.0072 min each');
});

test('reports a reduced fraction, a zero solution, and an impossible negative value', () => {
  const { change, result, choose, input } = mount();
  change('Total', '88');
  expect(result()).toContain('35/3 min each');
  expect(result()).toMatch(/no whole/i);
  change('Total', '18');
  expect(result()).toContain('0 min each');
  change('Total', '16');
  expect(result()).toContain('Impossible');
  expect(result()).toContain('2 min over');
  expect(input('Breaks each').value).toBe('3');
  choose('Breaks');
  change('Total', '90');
  change('Breaks count', '3');
  expect(result()).toContain('5 min each');
});

test.each([
  ['Total', ''],
  ['Talks count', '0'],
  ['Talks count', '10001'],
  ['Breaks each', '-1'],
  ['Questions each', '2.5'],
  ['Total', '1000000001'],
])(
  'keeps %s draft %j editable without silently rounding, dropping, or clamping it',
  (name, value) => {
    const { input, change, result, draw } = mount();
    change(name, value);
    draw(false, { ...sample });
    expect(input(name).value).toBe(value);
    expect(input(name).getAttribute('aria-invalid')).toBe('true');
    expect(result()).toMatch(/whole number/i);
    expect(result()).not.toContain('12 min each');
    change(name, '3');
    expect(input(name).hasAttribute('aria-invalid')).toBe(false);
  }
);

test('keeps a large total exact and treats labels as text', () => {
  const { el, result, choose } = mount({
    ...sample,
    unit: '<img>',
    terms: Array.from({ length: 8 }, (_, i) => ['A' + i, 10000, 1e9]),
  });
  choose('Total');
  expect(result()).toContain('80000000000000 <img>');
  expect(el.querySelector('img')).toBeNull();
});

test('retains the draft on disable, resets on a new source and offers a local reset', () => {
  const { el, draw, change, result, input } = mount();
  change('Questions each', '15');
  draw(true);
  expect(el.querySelector('select')?.disabled).toBe(true);
  expect(input('Questions each').disabled).toBe(true);
  expect(el.querySelector('button')?.disabled).toBe(true);
  draw();
  expect(result()).toContain('10 min each');
  el.querySelector('button')?.click();
  expect(input('Questions each').value).toBe('3');
  expect(result()).toContain('12 min each');
  change('Questions each', '15');
  draw(false, { ...sample, total: 96 });
  expect(result()).toContain('13 min each');
});
