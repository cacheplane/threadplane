import type { ViewItem } from '../api.js';
import { drawCells } from './cells.js';
import { disable, fillSelect, type Part } from './part.js';

type Operation = 'take' | 'drop';

/** Carry the original positions through both orders. Equal counts alone would lose identity. */
function run(visible: boolean[], operation: Operation, limit: number) {
  const records = visible.map((_, i) => i + 1);
  const filter = (ids: number[]) => ids.filter((id) => visible[id - 1]);
  const cut = (ids: number[]) =>
    operation === 'take' ? ids.slice(0, limit) : ids.slice(limit);
  const first = cut(filter(records));
  const last = filter(cut(records));
  return {
    first,
    last,
    same:
      first.length === last.length && first.every((id, i) => id === last[i]),
  };
}

/** Shortest first, archived before visible at each position. At most 511 lists, including empty. */
export function compareLists(
  operation: Operation,
  limit: number,
  length: number
) {
  const failures: boolean[][] = [];
  let total = 0;
  for (let n = 0; n <= length; n++) {
    for (let mask = 0; mask < 2 ** n; mask++) {
      const visible = Array.from(
        { length: n },
        (_, i) => !!(mask & (1 << (n - i - 1)))
      );
      if (!run(visible, operation, limit).same) failures.push(visible);
      total++;
    }
  }
  return { total, failures };
}

function records(ids: number[]) {
  if (!ids.length) return 'No records';
  return (ids.length === 1 ? 'Record ' : 'Records ') + ids.join(', ');
}

function mount(el: HTMLElement) {
  el.className = 'counterexample';
  el.setAttribute('role', 'group');
  const title = document.createElement('b');
  title.setAttribute('aria-hidden', 'true');
  const summary = document.createElement('div');
  summary.setAttribute('role', 'status');
  const controls = document.createElement('div');
  controls.className = 'counterexample-controls';
  function selector(name: string, values: string[]) {
    const label = document.createElement('label');
    const select = document.createElement('select');
    select.setAttribute('aria-label', name);
    fillSelect(select, values);
    select.onchange = () => {
      if (!select.disabled) search();
    };
    label.append(name, select);
    controls.append(label);
    return select;
  }
  const bounds = Array.from({ length: 9 }, (_, i) => String(i));
  const operation = selector('Operation', ['Take', 'Drop']);
  const limit = selector('Limit', bounds);
  const length = selector('Max length', bounds);
  const cells = document.createElement('div');
  const result = document.createElement('div');
  result.setAttribute('aria-live', 'polite');
  result.setAttribute('aria-atomic', 'true');
  const output = document.createElement('dl');
  const verdict = document.createElement('b');
  result.append(verdict, output);
  const browse = document.createElement('button');
  browse.type = 'button';
  el.append(title, summary, controls, cells, result, browse);

  let seed: ViewItem | undefined;
  let failures: boolean[][] = [];
  let at = 0;
  let sample: boolean[] = [];
  // Keep the reader's fixture across searches, even if a smaller bound
  // temporarily puts it outside the set being checked.
  let fixture: boolean[] | undefined;
  const action = (): Operation =>
    operation.selectedIndex === 0 ? 'take' : 'drop';

  function search() {
    const checked = compareLists(
      action(),
      limit.selectedIndex,
      length.selectedIndex
    );
    failures = checked.failures;
    const count = failures.length;
    summary.textContent =
      checked.total === 1
        ? 'Both orders agree on the empty list. It is the only list checked.'
        : (count
            ? count + ' of ' + checked.total + ' lists disagree.'
            : 'Agree on all ' + checked.total + ' lists.') +
          ' Checked every visible/archived pattern from length 0 to ' +
          length.value +
          '.';
    if (!fixture || fixture.length > length.selectedIndex) return show(0);
    sample = fixture;
    at = failures.findIndex(
      (list) =>
        list.length === sample.length && list.every((v, i) => v === sample[i])
    );
    render();
  }
  function show(index: number) {
    at = index;
    sample =
      failures[at] ??
      Array.from(
        { length: length.selectedIndex },
        (_, i) => i % 2 === 1 || i === length.selectedIndex - 1
      );
    render();
  }
  function render() {
    const off = operation.disabled;
    const caption =
      at < 0
        ? 'Your example'
        : !failures.length
        ? 'Example'
        : at === 0
        ? 'Smallest difference'
        : 'Difference ' + (at + 1) + ' of ' + failures.length;
    drawCells(
      cells,
      {
        label:
          caption +
          (sample.length ? ' · Toggle a record to change its visibility' : ''),
        rows: [
          [
            '',
            sample.map((visible, i) => [
              'Record ' + (i + 1),
              visible ? 'Visible' : 'Archived',
              visible ? 'signal' : 'tint',
            ]),
          ],
        ],
        press: true,
      },
      {
        press(i) {
          if (operation.disabled) return;
          at = -1;
          sample = sample.map((v, j) => (i === j ? !v : v));
          fixture = sample;
          render();
        },
      },
      { disabled: off }
    );
    cells.querySelectorAll('button').forEach((button, i) => {
      button.setAttribute('aria-label', 'Record ' + (i + 1) + ' visible');
      button.setAttribute('aria-pressed', String(sample[i]));
    });

    const { first, last, same } = run(sample, action(), limit.selectedIndex);
    verdict.textContent = same ? 'Both orders agree here' : 'Different results';
    output.replaceChildren();
    function line(name: string, ids: number[]) {
      const term = document.createElement('dt');
      term.textContent = name;
      const value = document.createElement('dd');
      value.textContent = records(ids);
      output.append(term, value);
    }
    // Keep the number with the operation on a narrow screen.
    line('Keep visible, then ' + action() + '\u00a0' + limit.value, first);
    line(
      operation.value + '\u00a0' + limit.value + ', then keep visible',
      last
    );

    const next = at < 0 || at + 1 === failures.length ? 0 : at + 1;
    browse.hidden = !at && failures.length < 2;
    browse.textContent = next
      ? 'Next difference'
      : failures.length
      ? 'Show smallest difference'
      : 'Reset example';
    disable(browse, off);
    browse.onclick = () => {
      if (operation.disabled) return;
      fixture = undefined;
      show(next);
    };
  }
  return (p: ViewItem, disabled: boolean) => {
    for (const control of [operation, limit, length])
      control.disabled = disabled;
    if (
      seed &&
      seed.label === p.label &&
      seed.limit === p.limit &&
      seed.length === p.length &&
      seed.sample === p.sample &&
      seed.operation === p.operation
    )
      return render();
    seed = p;
    el.setAttribute(
      'aria-label',
      p.label || 'Compare the order of list operations'
    );
    title.textContent = p.label ?? '';
    title.hidden = !p.label;
    operation.selectedIndex = p.operation === 'drop' ? 1 : 0;
    limit.selectedIndex = p.limit ?? 2;
    length.selectedIndex = p.length ?? 3;
    fixture = p.sample === undefined ? undefined : Array.from(p.sample, (c) => c === 'V');
    search();
  };
}

const mounted = new WeakMap<HTMLElement, ReturnType<typeof mount>>();
export const counterexamplePart: Part = {
  make: () => document.createElement('div'),
  draw(el, item, { disabled }) {
    let update = mounted.get(el);
    if (!update) mounted.set(el, (update = mount(el)));
    update(item, disabled || !!item.disabled);
  },
  focus: (el) => el.querySelector('select'),
};
