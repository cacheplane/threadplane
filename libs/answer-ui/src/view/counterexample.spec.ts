// @vitest-environment jsdom
import { assert, expect, test, vi } from 'vitest';
import type { ViewItem } from '../api.js';
import { compareLists, counterexamplePart } from './counterexample.js';

test('exact coverage for both operations agrees with the combinatorial count', () => {
  for (const operation of ['take', 'drop'] as const) {
    for (let limit = 0; limit <= 8; limit++) {
      let total = 0;
      let disagree = 0;
      for (let length = 0; length <= 8; length++) {
        total += 2 ** length;
        // A difference requires an archived record within the prefix and a
        // visible record after it. Count the choices for these two parts.
        if (length > limit)
          disagree += (2 ** limit - 1) * (2 ** (length - limit) - 1);
        const result = compareLists(operation, limit, length);
        expect(result.total).toBe(total);
        expect(result.failures).toHaveLength(disagree);
        expect(new Set(result.failures.map(String)).size).toBe(disagree);
        if (disagree)
          expect(result.failures[0]).toEqual([
            ...Array(limit).fill(false),
            true,
          ]);
      }
    }
  }
});

test('opens on the exact list in the explanation, even when tied or agreeing', () => {
  const { visible, results, draw, set, browse } = mount({ sample: 'AVV' });
  expect(visible()).toEqual([false, true, true]);
  expect(results()).toEqual(['Records 2, 3', 'Record 2']);
  browse.click();
  expect(visible()).toEqual([true, false, true]);
  draw({ sample: 'VV' });
  expect(visible()).toEqual([true, true]);
  expect(results()[0]).toBe(results()[1]);
  browse.click();
  expect(visible()).toEqual([false, false, true]);
  set('Max length', '1');
  expect(visible()).toHaveLength(1);
});

function mount(config: Partial<ViewItem> = {}) {
  const el = counterexamplePart.make();
  document.body.replaceChildren(el);
  const press = vi.fn();
  const draw = (props = config, disabled = false) =>
    counterexamplePart.draw(
      el,
      { tag: 'counterexample', depth: 0, ...props },
      { i: 0, press, disabled }
    );
  draw();
  const set = (name: string, value: string) => {
    const select = el.querySelector<HTMLSelectElement>(
      'select[aria-label="' + name + '"]'
    );
    assert.isNotNull(select);
    select.value = value;
    select.dispatchEvent(new Event('change'));
  };
  const inputs = () =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('button.cell'));
  const visible = () =>
    inputs().map((button) => button.getAttribute('aria-pressed') === 'true');
  const results = () =>
    Array.from(el.querySelectorAll('dd'), (dd) => dd.textContent);
  const browse = el.querySelector<HTMLButtonElement>('button:not(.cell)');
  assert.isNotNull(browse);
  return { el, draw, set, inputs, visible, results, browse, press };
}

test('keeps the supplied or edited list while it fits the search, until the reader browses', () => {
  const { visible, results, set, inputs, browse, el } = mount({
    operation: 'drop', limit: 2, length: 4, sample: 'AVV',
  });
  expect(results()).toEqual(['No records', 'Record 3']);
  set('Limit', '1');
  expect(visible()).toEqual([false, true, true]);
  expect(results()).toEqual(['Record 3', 'Records 2, 3']);
  set('Max length', '0');
  expect(visible()).toEqual([]);
  set('Max length', '4');
  expect(visible()).toEqual([false, true, true]);
  inputs()[0].click();
  set('Operation', 'Take');
  expect(visible()).toEqual([true, true, true]);
  expect(results()).toEqual(['Record 1', 'Record 1']);
  set('Max length', '3');
  expect(visible()).toHaveLength(3);
  expect(el.textContent).toContain('15 lists');
  browse.click();
  expect(visible()).toEqual([false, true]);
  set('Limit', '2');
  expect(visible()).toEqual([false, false, true]);
  set('Max length', '0');
  expect(visible()).toEqual([]);
});

test('opens on the shortest witness, archived before visible, then cycles through the other failures', () => {
  const { el, visible, results, browse } = mount();
  expect(el.textContent).toContain('3 of 15 lists disagree');
  expect(el.textContent).toMatch(/length 0 to 3/);
  expect(el.textContent).toMatch(/Smallest difference/);
  expect(visible()).toEqual([false, false, true]);
  expect(results()).toEqual(['Record 3', 'No records']);
  browse.click();
  expect(visible()).toEqual([false, true, true]);
  expect(results()).toEqual(['Records 2, 3', 'Record 2']);
  browse.click();
  expect(visible()).toEqual([true, false, true]);
  expect(results()).toEqual(['Records 1, 3', 'Record 1']);
  browse.click();
  expect(visible()).toEqual([false, false, true]);
});

test('changing the bound distinguishes an agreement in scope from another failure', () => {
  const { el, set, results, visible, press } = mount();
  set('Limit', '3');
  expect(el.textContent).toMatch(/Agree on all 15 lists/);
  expect(results()[0]).toBe(results()[1]);
  set('Max length', '4');
  expect(el.textContent).toMatch(/7 of 31 lists disagree/);
  expect(visible()).toEqual([false, false, false, true]);
  expect(results()).toEqual(['Record 4', 'No records']);
  set('Operation', 'Drop');
  expect(results()).toEqual(['No records', 'Record 4']);
  set('Max length', '0');
  expect(visible()).toEqual([]);
  expect(results()).toEqual(['No records', 'No records']);
  expect(el.textContent).toMatch(/empty list/i);
  expect(press).not.toHaveBeenCalled();
});

test('each result names the operation and its limit together, including drop zero', () => {
  const { el, results } = mount({ operation: 'drop', limit: 0, length: 2 });
  expect(el.textContent).toContain('Agree on all 7 lists');
  expect(el.textContent).toContain('length 0 to 2');
  expect(
    Array.from(el.querySelectorAll('dt'), (term) => term.textContent)
  ).toEqual([
    'Keep visible, then drop\u00a00',
    'Drop\u00a00, then keep visible',
  ]);
  expect(results()).toEqual(['Record 2', 'Record 2']);
});

test('toggling a record changes the example alone and a pause preserves the draft', () => {
  const { el, draw, inputs, visible, results, browse, press } = mount({
    operation: 'drop',
  });
  expect(results()).toEqual(['No records', 'Record 3']);
  const first = inputs()[0];
  first.focus();
  first.click();
  expect(document.activeElement).toBe(first);
  inputs()[1].click();
  expect(visible()).toEqual([true, true, true]);
  expect(results()).toEqual(['Record 3', 'Record 3']);
  expect(el.textContent).toMatch(/3 of 15 lists disagree/);
  expect(el.textContent).toMatch(/Your example/);
  draw(undefined, true);
  expect(
    Array.from(el.querySelectorAll('select')).every(
      (control) => control.disabled
    )
  ).toBe(true);
  expect(browse.disabled).toBe(true);
  first.click();
  expect(visible()).toEqual([true, true, true]);
  draw();
  expect(visible()).toEqual([true, true, true]);
  browse.click();
  expect(visible()).toEqual([false, false, true]);
  draw({ limit: 1 });
  expect(visible()).toEqual([false, true]);
  expect(results()).toEqual(['Record 2', 'No records']);
  expect(press).not.toHaveBeenCalled();
});
