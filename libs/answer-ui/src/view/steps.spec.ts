// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { describeSteps, drawSteps, type StepsAct, type StepsItem } from './steps.js';
import { stepsStyles } from './steps-styles.js';

function mount() {
  const el = document.createElement('div');
  document.body.replaceChildren(el);
  return el;
}
const flow: StepsItem = {
  label: 'Engine failure in flight',
  items: [
    ['Pitch for best glide, 68 kt', ''],
    ['Pick a field within reach', ''],
    ['Fuel selector to the fullest tank', 'Both, where there is one'],
    ['Squawk 7700 and call Mayday', ''],
  ],
  mark: 2,
};
const list: StepsItem = {
  label: 'Before landing',
  items: [
    ['Gas: fullest tank, pump on', ''],
    ['Undercarriage: down and locked', ''],
    ['Mixture: rich', 'Full forward'],
  ],
  done: [true, false, false],
  change: true,
};
const rows = (el: Element) => Array.from(el.querySelectorAll('ol > li'));
const marks = (el: Element) => rows(el).map((li) => li.querySelector('.step-mark')?.textContent);
const press = (el: Element, key: string, more: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more });
  el.dispatchEvent(event);
  return event.defaultPrevented;
};

test('steps are a list with a name, numbered by the host', () => {
  const el = mount();
  drawSteps(el, { ...flow, mark: undefined });
  const ol = el.querySelector('ol') as HTMLOListElement;
  expect(ol.getAttribute('role')).toBe('list');
  expect(ol.getAttribute('aria-label')).toBe('Engine failure in flight');
  // The name is drawn once and said once.
  const caption = el.querySelector('.steps-label') as HTMLElement;
  expect(caption.textContent).toBe('Engine failure in flight');
  expect(caption.getAttribute('aria-hidden')).toBe('true');
  expect(rows(el)).toHaveLength(4);
  expect(marks(el)).toEqual(['1', '2', '3', '4']);
  expect(rows(el).map((li) => li.querySelector('.step-mark')?.getAttribute('aria-hidden'))).toEqual(Array(4).fill('true'));
  expect(rows(el).map((li) => li.querySelector('.step-text')?.textContent)).toEqual(flow.items.map(([text]) => text));
  // Nothing in it can be used.
  expect(el.querySelector('button, input, [tabindex]')).toBeNull();
  expect(el.querySelector('[aria-current]')).toBeNull();
  expect((el.querySelector('.steps-count') as HTMLElement).hidden).toBe(true);
});
test('a second line shows only where there is one', () => {
  const el = mount();
  drawSteps(el, flow);
  const details = rows(el).map((li) => li.querySelector('.step-detail') as HTMLElement);
  expect(details.map((d) => d.hidden)).toEqual([true, true, false, true]);
  expect(details[2].textContent).toBe('Both, where there is one');
});
test('the current step is marked for the eye and said, and what is before it is done', () => {
  const el = mount();
  drawSteps(el, flow);
  const lis = rows(el);
  expect(lis.map((li) => li.getAttribute('aria-current'))).toEqual([null, null, 'step', null]);
  expect(lis.map((li) => li.hasAttribute('data-current'))).toEqual([false, false, true, false]);
  expect(lis.map((li) => li.hasAttribute('data-done'))).toEqual([true, true, false, false]);
  // A check stands where the number was, and a screen reader hears "done".
  expect(marks(el)).toEqual(['\u2713\ufe0e', '\u2713\ufe0e', '3', '4']);
  expect(lis.map((li) => li.querySelector('.step-said')?.textContent)).toEqual([', done', ', done', '', '']);
});
test('a list of ticks says what is done, whatever the current step is', () => {
  const el = mount();
  drawSteps(el, { ...flow, mark: 0, done: [false, true, true, false] });
  expect(rows(el).map((li) => li.hasAttribute('data-done'))).toEqual([false, true, true, false]);
  expect(rows(el)[0].getAttribute('aria-current')).toBe('step');
  const tally = el.querySelector('.steps-count') as HTMLElement;
  expect(tally.hidden).toBe(false);
  expect(tally.textContent).toBe('2 of 4 done');
  expect(tally.getAttribute('role')).toBe('status');
  // Ticks without onChange are only read.
  expect(el.querySelector('input')).toBeNull();
});
test('with onMark every step is a button that makes it the current one', () => {
  const el = mount();
  const act = { mark: vi.fn() };
  drawSteps(el, { ...flow, scrub: true }, act);
  const buttons = Array.from(el.querySelectorAll('button'));
  expect(buttons).toHaveLength(4);
  expect(buttons.every((b) => b.type === 'button' && b.parentElement?.localName === 'li')).toBe(true);
  // The button is where the focus is, so it says which step is the current one.
  expect(buttons.map((b) => b.getAttribute('aria-current'))).toEqual([null, null, 'step', null]);
  expect(rows(el).some((li) => li.hasAttribute('aria-current'))).toBe(false);
  expect(buttons[0].textContent).toBe('\u2713\ufe0ePitch for best glide, 68 kt, done');
  buttons[3].click();
  expect(act.mark).toHaveBeenCalledWith(3);
  buttons[0].click();
  expect(act.mark).toHaveBeenLastCalledWith(0);
});
test('a step in use stays the same element when another becomes the current one', () => {
  const el = mount();
  let p: StepsItem = { ...flow, mark: 0, scrub: true };
  const act: StepsAct = {
    mark: (at) => {
      p = { ...p, mark: at };
      drawSteps(el, p, act);
    },
  };
  drawSteps(el, p, act);
  const [ol, lis, buttons] = [el.querySelector('ol'), rows(el), Array.from(el.querySelectorAll('button'))];
  for (const at of [1, 2, 3]) {
    buttons[at].focus();
    buttons[at].click();
    expect(document.activeElement).toBe(buttons[at]);
    expect(buttons.map((b) => b.getAttribute('aria-current') === 'step')).toEqual([0, 1, 2, 3].map((i) => i === at));
    expect(marks(el)).toEqual([0, 1, 2, 3].map((i) => (i < at ? '\u2713\ufe0e' : String(i + 1))));
  }
  expect(el.querySelector('ol')).toBe(ol);
  expect(rows(el)).toEqual(lis);
  expect(Array.from(el.querySelectorAll('button'))).toEqual(buttons);
});
test('arrow keys, Home and End move among the steps, and every step is still a tab stop', () => {
  const el = mount();
  drawSteps(el, { ...flow, scrub: true }, {});
  const buttons = Array.from(el.querySelectorAll('button'));
  buttons[0].focus();
  expect(press(buttons[0], 'ArrowDown')).toBe(true);
  expect(document.activeElement).toBe(buttons[1]);
  press(buttons[1], 'ArrowRight');
  expect(document.activeElement).toBe(buttons[2]);
  press(buttons[2], 'ArrowUp');
  press(buttons[1], 'ArrowLeft');
  expect(document.activeElement).toBe(buttons[0]);
  // At an end the key is left to the page.
  expect(press(buttons[0], 'ArrowUp')).toBe(false);
  expect(document.activeElement).toBe(buttons[0]);
  press(buttons[0], 'End');
  expect(document.activeElement).toBe(buttons[3]);
  expect(press(buttons[3], 'ArrowDown')).toBe(false);
  press(buttons[3], 'Home');
  expect(document.activeElement).toBe(buttons[0]);
  // A key with a modifier belongs to the browser.
  expect(press(buttons[0], 'ArrowDown', { altKey: true })).toBe(false);
  expect(press(buttons[0], 'a')).toBe(false);
  expect(document.activeElement).toBe(buttons[0]);
  expect(buttons.every((b) => !b.hasAttribute('tabindex'))).toBe(true);
});
test('with onChange every step has a real checkbox, labelled by its words', () => {
  const el = mount();
  const act = { change: vi.fn() };
  drawSteps(el, list, act);
  const boxes = Array.from(el.querySelectorAll('input'));
  expect(boxes).toHaveLength(3);
  expect(boxes.every((b) => b.type === 'checkbox' && b.parentElement?.localName === 'label')).toBe(true);
  expect(boxes.map((b) => b.checked)).toEqual([true, false, false]);
  expect(boxes.map((b) => b.labels?.[0]?.textContent)).toEqual([
    'Gas: fullest tank, pump on',
    'Undercarriage: down and locked',
    'Mixture: richFull forward',
  ]);
  // The box says that it is ticked. No number stands in for it.
  expect(el.querySelector('.step-mark')).toBeNull();
  expect(rows(el).map((li) => li.querySelector('.step-said')?.textContent)).toEqual(['', '', '']);
  boxes[1].click();
  expect(act.change).toHaveBeenLastCalledWith(1, true);
  boxes[0].click();
  expect(act.change).toHaveBeenLastCalledWith(0, false);
  // A press on the words is a press on the box.
  (rows(el)[2].querySelector('.step-text') as HTMLElement).click();
  expect(act.change).toHaveBeenLastCalledWith(2, true);
});
test('a checklist worked by keyboard keeps the focus on its box across frames', () => {
  const el = mount();
  let p = list;
  const act: StepsAct = {
    change: (at, on) => {
      p = { ...p, done: p.done?.map((was, i) => (i === at ? on : was)) };
      drawSteps(el, p, act);
    },
  };
  drawSteps(el, p, act);
  const boxes = Array.from(el.querySelectorAll('input'));
  const tally = el.querySelector('.steps-count') as HTMLElement;
  expect(tally.textContent).toBe('1 of 3 done');
  boxes[0].focus();
  press(boxes[0], 'ArrowDown');
  expect(document.activeElement).toBe(boxes[1]);
  // Space on a checkbox is a click.
  boxes[1].click();
  expect(document.activeElement).toBe(boxes[1]);
  expect(Array.from(el.querySelectorAll('input'))).toEqual(boxes);
  expect(boxes.map((b) => b.checked)).toEqual([true, true, false]);
  expect(p.done).toEqual([true, true, false]);
  // The same line says the new count, so a screen reader announces it.
  expect(el.querySelector('.steps-count')).toBe(tally);
  expect(tally.textContent).toBe('2 of 3 done');
  boxes[1].click();
  expect(tally.textContent).toBe('1 of 3 done');
  press(boxes[1], 'End');
  expect(document.activeElement).toBe(boxes[2]);
});
test('a box follows the frame, also when the handler did nothing', () => {
  const el = mount();
  drawSteps(el, list, {});
  const box = el.querySelector('input') as HTMLInputElement;
  box.click();
  expect(box.checked).toBe(false);
  drawSteps(el, list, {});
  expect(box.checked).toBe(true);
});
test('a list to tick shows the current step on its item', () => {
  const el = mount();
  drawSteps(el, { ...list, mark: 1 });
  expect(rows(el).map((li) => li.getAttribute('aria-current'))).toEqual([null, 'step', null]);
  expect(rows(el).map((li) => li.hasAttribute('data-done'))).toEqual([true, false, false]);
});
test('a box to tick wins over a step to press: one row holds one control', () => {
  const el = mount();
  drawSteps(el, { ...list, mark: 1, scrub: true });
  expect(el.querySelectorAll('input')).toHaveLength(3);
  expect(el.querySelector('button')).toBeNull();
});
test('the same element takes very different steps, one frame after another', () => {
  const el = mount();
  drawSteps(el, flow);
  const ol = el.querySelector('ol');
  const first = rows(el)[0];
  drawSteps(el, list, {});
  expect(el.querySelector('ol')).toBe(ol);
  expect(rows(el)).toHaveLength(3);
  expect(rows(el)[0]).toBe(first);
  expect(el.querySelectorAll('input')).toHaveLength(3);
  expect(el.querySelector('.step-mark, [aria-current]')).toBeNull();
  expect(ol?.getAttribute('aria-label')).toBe('Before landing');
  drawSteps(el, { items: [['Turn it off and on again', '']], mark: 0, scrub: true }, {});
  expect(rows(el)).toHaveLength(1);
  expect(rows(el)[0]).toBe(first);
  expect(el.querySelectorAll('button')).toHaveLength(1);
  expect(el.querySelector('input')).toBeNull();
  expect(ol?.hasAttribute('aria-label')).toBe(false);
  expect((el.querySelector('.steps-label') as HTMLElement).hidden).toBe(true);
  expect((el.querySelector('.steps-count') as HTMLElement).hidden).toBe(true);
  drawSteps(el, { items: Array.from({ length: 24 }, (_, i) => [`Step ${i + 1}`, ''] as const) });
  expect(rows(el)).toHaveLength(24);
  expect(marks(el).at(-1)).toBe('24');
  expect(el.querySelector('button, input')).toBeNull();
  expect(el.children).toHaveLength(3);
});
test('words are written only when they change', () => {
  const el = mount();
  drawSteps(el, flow);
  const text = rows(el)[0].querySelector('.step-text')?.firstChild;
  drawSteps(el, { ...flow, mark: 3 });
  expect(rows(el)[0].querySelector('.step-text')?.firstChild).toBe(text);
  drawSteps(el, { ...flow, items: [['Pitch for 70 kt', ''], ...flow.items.slice(1)] });
  expect(rows(el)[0].querySelector('.step-text')?.textContent).toBe('Pitch for 70 kt');
});
test('what a model wrote is only ever text', () => {
  const el = mount();
  drawSteps(el, { label: '<b>Name</b>', items: [['<img src=x onerror=alert(1)>', '<script>1</script>']] });
  expect(el.querySelector('img, script, b')).toBeNull();
  expect(el.querySelector('.step-text')?.textContent).toBe('<img src=x onerror=alert(1)>');
  expect(el.querySelector('ol')?.getAttribute('aria-label')).toBe('<b>Name</b>');
});
test('switched off, steps do nothing', () => {
  const el = mount();
  const act = { mark: vi.fn(), change: vi.fn() };
  drawSteps(el, { ...flow, scrub: true }, act, { disabled: true });
  const buttons = Array.from(el.querySelectorAll('button'));
  expect(buttons.every((b) => b.disabled)).toBe(true);
  buttons[0].click();
  expect(act.mark).not.toHaveBeenCalled();
  drawSteps(el, { ...flow, scrub: true }, act);
  expect(buttons.every((b) => !b.disabled && !b.hasAttribute('aria-disabled'))).toBe(true);
  drawSteps(el, list, act, { disabled: true });
  expect(Array.from(el.querySelectorAll('input')).every((b) => b.disabled)).toBe(true);
  drawSteps(el, list, act);
  expect(Array.from(el.querySelectorAll('input')).every((b) => !b.disabled)).toBe(true);
});
test('a button in use that is switched off keeps the focus and does nothing', () => {
  const el = mount();
  const act = { mark: vi.fn() };
  drawSteps(el, { ...flow, scrub: true }, act);
  const buttons = Array.from(el.querySelectorAll('button'));
  buttons[1].focus();
  drawSteps(el, { ...flow, scrub: true }, act, { disabled: true });
  expect(document.activeElement).toBe(buttons[1]);
  expect(buttons[1].disabled).toBe(false);
  expect(buttons[1].getAttribute('aria-disabled')).toBe('true');
  expect(buttons[0].disabled).toBe(true);
  buttons[1].click();
  expect(act.mark).not.toHaveBeenCalled();
  // Once the person leaves it, it is off like the others.
  buttons[1].blur();
  expect(buttons[1].disabled).toBe(true);
  expect(buttons[1].hasAttribute('aria-disabled')).toBe(false);
});
test('the steps in plain words say all that is drawn', () => {
  expect(describeSteps(flow)).toBe(
    [
      'Engine failure in flight: 4 steps',
      '1. Pitch for best glide, 68 kt (done)',
      '2. Pick a field within reach (done)',
      '3. Fuel selector to the fullest tank — Both, where there is one (current)',
      '4. Squawk 7700 and call Mayday',
    ].join('\n')
  );
  expect(describeSteps({ ...list, mark: 0 })).toBe(
    [
      'Before landing: 3 steps, 1 of 3 done',
      '1. Gas: fullest tank, pump on (done, current)',
      '2. Undercarriage: down and locked',
      '3. Mixture: rich — Full forward',
    ].join('\n')
  );
  expect(describeSteps({ items: [['Turn it off and on again', '']] })).toBe('1 step\n1. Turn it off and on again');
});
test('the style sheet is scoped to the steps, and covers every reader', () => {
  const rules = stepsStyles.split('\n').filter((line) => /^[^\s@}/]/.test(line));
  expect(rules.length).toBeGreaterThan(20);
  for (const rule of rules) expect(rule.startsWith(".tp-answer-ui-view [data-primitive='steps']"), rule).toBe(true);
  expect(stepsStyles).toContain('@media (forced-colors: active)');
  expect(stepsStyles).toContain('@media (prefers-reduced-motion: no-preference)');
  expect(stepsStyles).toContain('@media (hover: hover)');
  const tokens = new Set(stepsStyles.match(/--tp-answer-ui-[a-z-]+/g));
  expect([...tokens].sort()).toEqual(
    ['good', 'ink', 'line', 'muted', 'paper', 'radius', 'signal', 'tint'].map((name) => `--tp-answer-ui-${name}-used`)
  );
  expect(stepsStyles).toContain('var(--tp-answer-ui-good-used)');
  expect(stepsStyles).toMatch(/\.steps-list \{[^}]*display: grid/);
  expect(stepsStyles).toMatch(/\.steps-list \.step \{[^}]*grid-template-columns: 24px minmax\(0, 1fr\)/);
  expect(stepsStyles).toMatch(/\.step:is\(button, label\) \{ min-height: 44px/);
  expect(stepsStyles).toMatch(/\[data-current\] > \.step \{ outline: 2px solid CanvasText/);
});
