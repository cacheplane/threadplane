import type { ViewItem } from '../api.js';
import { disable, fillSelect, type Part } from './part.js';

function fraction(amount: number, count: number) {
  if (amount % count === 0) return String(amount / count);
  let a = amount;
  let b = count;
  while (b) [a, b] = [b, a % b];
  return `${amount / a}/${count / a}`;
}

function mount(el: HTMLElement, item: ViewItem) {
  const { terms = [], total = 0, unit } = item;
  const measure = (n: number | string) => (unit ? n + ' ' + unit : String(n));
  const title = document.createElement('b');
  const status = document.createElement('div');
  status.setAttribute('role', 'status');
  const headline = document.createElement('b');
  const detail = document.createElement('span');
  status.append(headline, detail);
  const actions = document.createElement('div');
  actions.className = 'balance-actions';
  const select =
    item.solveFor === undefined ? document.createElement('select') : undefined;
  let bound = 0;
  let off = false;
  if (select) {
    select.setAttribute('aria-label', 'Solve for');
    const reserved = terms.some(
      ([name]) => name === 'Total' || name === 'None'
    );
    fillSelect(select, [
      ...terms.map(([name], i) => (reserved ? `${i + 1}. ${name}` : name)),
      'Total',
      'None',
    ]);
    const target = document.createElement('label');
    target.append('Solve for', select);
    actions.append(target);
    select.onchange = () => {
      if (!off) calculate();
    };
  }
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = 'Reset';
  actions.append(reset);
  const fields = document.createElement('div');
  fields.className = 'balance-fields';

  function field(name: string, caption: string, start: number, count = false) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'number';
    input.inputMode = 'numeric';
    input.min = count ? '1' : '0';
    input.max = count ? '10000' : '1000000000';
    input.step = '1';
    input.value = String(start);
    input.setAttribute('aria-label', name);
    input.onkeydown = (event) => {
      if (event.key === 'Enter' && !event.isComposing) event.preventDefault();
    };
    input.oninput = () => {
      if (!input.disabled) calculate();
    };
    const answer = document.createElement('b');
    label.append(caption, input, answer);
    return { input, label, answer, name, start };
  }
  const capacity = field('Total', unit ? `Total (${unit})` : 'Total', total);
  fields.append(capacity.label);
  const rows = terms.map(([name, n, value]) => {
    const count = field(name + ' count', 'Count', n, true);
    const each = field(name + ' each', unit ? `Each (${unit})` : 'Each', value);
    const row = document.createElement('div');
    const caption = document.createElement('span');
    caption.textContent = name;
    row.append(caption, count.label, each.label);
    fields.append(row);
    return { name, count, each };
  });
  const all = [capacity, ...rows.flatMap(({ count, each }) => [count, each])];
  el.setAttribute('role', 'group');
  el.replaceChildren(title, status, actions, fields);

  function say(result: string, why: string) {
    if (headline.textContent !== result) headline.textContent = result;
    if (detail.textContent !== why) detail.textContent = why;
  }

  function calculate() {
    const at = select?.selectedIndex ?? bound;
    const solved = at === rows.length ? capacity : rows[at]?.each;
    let problem = '';
    for (const field of all) {
      const { input, answer } = field;
      input.hidden = field === solved;
      input.disabled = off || input.hidden;
      answer.hidden = !input.hidden;
      answer.textContent = '—';
      if (
        !input.hidden &&
        (!/^\d+$/.test(input.value) ||
          input.valueAsNumber < +input.min ||
          input.valueAsNumber > +input.max)
      ) {
        input.setAttribute('aria-invalid', 'true');
        problem ||= `${field.name} needs a whole number from ${input.min} to ${input.max}.`;
      } else input.removeAttribute('aria-invalid');
    }
    disable(
      reset,
      off ||
        ((!select || at === 0) &&
          all.every((f) => f.input.value === String(f.start)))
    );
    if (problem) return say('Check the inputs', problem);
    // Eight terms of at most 10,000 × 10⁹ each stay within safe integers.
    // Only the requested value is unknown. The others are never rewritten.
    const parts = rows
      .filter((_, i) => i !== at)
      .map(
        ({ count, each }) =>
          count.input.valueAsNumber * each.input.valueAsNumber
      );
    const used = parts.reduce((sum, term) => sum + term, 0);
    if (solved === capacity) {
      capacity.answer.textContent = String(used);
      return say(
        'Total · ' + measure(used),
        parts.join(' + ') + ' = ' + measure(used)
      );
    }
    const fixed = capacity.input.valueAsNumber;
    const left = fixed - used;
    const delta =
      left < 0
        ? measure(-left) + ' over'
        : left
        ? measure(left) + ' left'
        : 'Exact fit';
    if (!solved)
      return say(delta, `The terms use ${measure(used)} of ${measure(fixed)}.`);
    if (left < 0)
      return say('Impossible', `The other terms alone are ${delta} the total.`);
    const row = rows[at];
    const count = row.count.input.valueAsNumber;
    const exact = fraction(left, count);
    // Up to four places, with no rounding. The input limits keep the product safe.
    const value = (left * 10000) % count ? exact : String(left / count);
    solved.answer.textContent = value;
    say(
      `${row.name} · ${measure(value)} each`,
      `${fixed} − ${used} = ${left}. ${left} ÷ ${count} = ${exact}.` +
        (left % count ? ' No whole number fits exactly.' : '')
    );
  }

  reset.onclick = () => {
    if (off) return;
    for (const field of all) field.input.value = String(field.start);
    if (select) select.selectedIndex = 0;
    calculate();
  };
  return (disabled: boolean, { label, solveFor }: ViewItem) => {
    title.textContent = label ?? '';
    title.hidden = !label;
    el.setAttribute('aria-label', label || 'Balance');
    off = disabled;
    if (select) select.disabled = disabled;
    else bound = rows.findIndex((row) => row.name === solveFor);
    calculate();
  };
}

const mounted = new WeakMap<
  HTMLElement,
  { source: string; update: ReturnType<typeof mount> }
>();

export const balancePart: Part = {
  make: () => document.createElement('div'),
  draw(el, item, { disabled }) {
    // A bound choice may move its term to the front. Keep fields and drafts
    // by name. Only the unbound selector uses the first position as a default.
    const local = item.solveFor === undefined;
    const source = JSON.stringify([
      local ? item.label : undefined,
      item.unit,
      item.total,
      local,
      local
        ? item.terms
        : item.terms?.slice().sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    ]);
    let state = mounted.get(el);
    if (state?.source !== source)
      mounted.set(el, (state = { source, update: mount(el, item) }));
    state.update(disabled || !!item.disabled, item);
  },
  focus: (el) => el.querySelector('select, input:not([hidden])'),
};
