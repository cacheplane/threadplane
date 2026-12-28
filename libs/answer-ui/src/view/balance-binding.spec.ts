// @vitest-environment jsdom
import { afterEach, assert, expect, test } from 'vitest';
import type { ViewItem } from '../api';
import { compileAnswerUi } from '../compiler-api';
import { view } from '../primitives';
import { validateFrame } from '../protocol';
import { createRuntime } from '../runtime';
import { balancePart } from './balance';
import { createAnswerUiView } from './dom';

const engine = await createRuntime();
afterEach(() => document.body.replaceChildren());

const budget = {
  tag: 'balance',
  depth: 0,
  total: 60,
  terms: [
    ['Talks', 3, 12],
    ['Breaks', 2, 6],
  ],
} satisfies ViewItem;

test('a binding names exactly one term, including a term called Total', () => {
  const accepts = (solveFor: unknown, terms = budget.terms) =>
    view.safeParse({ type: 'view', items: [{ ...budget, terms, solveFor }] })
      .success;
  expect(accepts('Breaks')).toBe(true);
  expect(
    accepts('Total', [
      ['Total', 3, 12],
      ['Other', 2, 6],
    ])
  ).toBe(true);
  for (const value of ['Total', 'None', 'breaks', 'Breaks ', '', null, 1])
    expect(accepts(value)).toBe(false);
});

test('an unknown target cannot enter a frame from a compiled answer', () => {
  const [program] = compileAnswerUi(`:::jsx
function Answer() {
  return <balance total={60} terms={[["Talks",3,12],["Breaks",2,6]]} solveFor="Missing" />
}
:::`);
  const guest = engine.open();
  try {
    expect(() => guest.install(program)).toThrow();
  } finally {
    guest.dispose();
  }
});

test('a choice bound to the target is the only switch and keeps focus and drafts', () => {
  const source = `:::jsx
function Answer() {
  const [part, setPart] = useState("Talks")
  return (<stack>
    <choice label="Adjust" options={["Talks","Breaks"]} value={part} onChange={setPart} />
    <balance label="Program" total={60} unit="min" solveFor={part} terms={[["Talks",3,12],["Breaks",2,6]]} />
  </stack>)
}
:::`;
  const host = document.body.appendChild(document.createElement('div'));
  const page = createAnswerUiView(host);
  const guest = engine.open();
  try {
    const initial = compileAnswerUi(source)
      .map((program) => guest.install(program))
      .at(-1);
    assert.isDefined(initial);
    let frame = initial;
    function draw() {
      validateFrame(frame);
      page.render(frame, (node, code) => {
        if (typeof code !== 'number') throw Error('Expected a choice');
        frame = guest.input(frame.revision, node, code);
        draw();
      });
    }
    draw();
    const balance = host.querySelector<HTMLElement>(
      '[data-primitive="balance"]'
    );
    assert.isNotNull(balance);
    expect(balance.getAttribute('aria-label')).toBe('Program');
    expect(balance.querySelector('select')).toBeNull();
    const status = balance.querySelector('[role="status"]');
    assert.isNotNull(status);
    expect(status.textContent).toContain('Talks · 16 min each');
    const each = balance.querySelector<HTMLInputElement>(
      '[aria-label="Breaks each"]'
    );
    assert.isNotNull(each);
    each.value = '9';
    each.dispatchEvent(new Event('input'));
    expect(status.textContent).toContain('Talks · 14 min each');
    const radios = host.querySelectorAll<HTMLButtonElement>(
      '[aria-label="Adjust"] [role="radio"]'
    );
    radios[0].focus();
    radios[0].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
    );
    expect(document.activeElement).toBe(radios[1]);
    expect(status.textContent).toContain('Breaks · 12 min each');
    expect(each.hidden).toBe(true);
    radios[0].click();
    expect(each.hidden).toBe(false);
    expect(each.value).toBe('9');
    expect(status.textContent).toContain('Talks · 14 min each');
  } finally {
    page.destroy();
    guest.dispose();
  }
});

test('reset and a term reorder respect the bound target without losing a draft', () => {
  const el = document.body.appendChild(balancePart.make());
  const draw = (item: ViewItem, disabled = false) =>
    balancePart.draw(el, item, { i: 0, press: () => undefined, disabled });
  draw({ ...budget, label: 'Adjust talks', solveFor: 'Talks' });
  const total = el.querySelector<HTMLInputElement>('[aria-label="Total"]');
  const reset = el.querySelector('button');
  assert.isNotNull(total);
  assert.isNotNull(reset);
  expect(balancePart.focus?.(el)).toBe(total);
  total.value = '56';
  total.dispatchEvent(new Event('input'));
  total.focus();
  const next = {
    ...budget,
    label: 'Adjust breaks',
    solveFor: 'Breaks',
    terms: budget.terms.slice().reverse(),
  };
  draw(next);
  expect(el.getAttribute('aria-label')).toBe('Adjust breaks');
  expect(el.firstElementChild?.textContent).toBe('Adjust breaks');
  expect(document.activeElement).toBe(total);
  expect(el.querySelector('[role="status"]')?.textContent).toContain(
    'Breaks · 10 each'
  );
  draw(next, true);
  expect(total.disabled).toBe(true);
  draw(next);
  expect(total.value).toBe('56');
  reset.click();
  expect(total.value).toBe('60');
  expect(el.querySelector('[role="status"]')?.textContent).toContain(
    'Breaks · 12 each'
  );
  expect(reset.disabled).toBe(true);
});

test('an independent choice sharing term names leaves the local selector intact', () => {
  const host = document.body.appendChild(document.createElement('div'));
  const page = createAnswerUiView(host);
  page.render(
    {
      revision: 1,
      nodes: [
        {
          type: 'view',
          items: [
            {
              tag: 'choice',
              depth: 0,
              label: 'Highlight',
              options: ['Talks', 'Breaks'],
              value: 0,
              change: true,
            },
          ],
        },
        { type: 'view', items: [budget] },
      ],
    },
    () => undefined
  );
  expect(host.querySelector('[aria-label="Highlight"]')).not.toBeNull();
  expect(host.querySelector('select[aria-label="Solve for"]')).not.toBeNull();
  page.destroy();
});
