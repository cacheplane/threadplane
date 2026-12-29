// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import type { ViewItem } from '../api';
import { lineagePart } from './lineage';

afterEach(() => document.body.replaceChildren());

function mount(item: Partial<ViewItem> = {}) {
  const el = document.body.appendChild(lineagePart.make());
  const press = vi.fn();
  const draw = (disabled = false, props = item) =>
    lineagePart.draw(
      el,
      { tag: 'lineage', depth: 0, ...props },
      { i: 250, press, disabled }
    );
  draw();
  const button = (name: string) => {
    const found = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent === name
    );
    if (!found) throw Error('Missing button ' + name);
    return found;
  };
  const write = (name: string, text: string) => {
    const area = el.querySelector<HTMLTextAreaElement>(
      `textarea[aria-label="${name}"]`
    );
    if (!area) throw Error('Missing textarea ' + name);
    area.value = text;
    area.dispatchEvent(new Event('input', { bubbles: true }));
    return area;
  };
  const columns = (name: string) => {
    const select = el.querySelector<HTMLSelectElement>(
      `select[aria-label="${name}"]`
    );
    if (!select) throw Error('Missing column selector ' + name);
    return select;
  };
  const rows = (selector: string) =>
    Array.from(el.querySelectorAll(selector + ' tbody tr'), (row) =>
      Array.from(row.children, (cell) => cell.textContent)
    );
  const totals = () =>
    Array.from(el.querySelectorAll('.lineage-totals b'), (n) => n.textContent);
  return { el, press, draw, button, write, columns, rows, totals };
}

test('explains the sample on arrival and traces a key through a change of rule', () => {
  const { el, button, totals, rows, press } = mount();
  expect(el.textContent).toContain('Sample tables');
  expect(totals()).toEqual(['20', '32']);
  expect(el.textContent).toContain('A contributes 12 twice');
  expect(el.textContent).toContain('B contributes 8 once');
  expect(rows('.lineage-records')).toEqual([
    ['A', '12', 'red, blue', '12 + 12 = 24'],
    ['B', '8', 'red', '8'],
  ]);
  const a = button('A');
  a.focus();
  a.click();
  expect(document.activeElement).toBe(a);
  expect(rows('.lineage-evidence')).toEqual([
    ['2', 'red', '12'],
    ['3', 'blue', '12'],
  ]);
  button('Once per matched key').click();
  expect(totals()).toEqual(['20', '20']);
  expect(a.getAttribute('aria-pressed')).toBe('true');
  expect(rows('.lineage-evidence')).toEqual([
    ['2', 'red'],
    ['3', 'blue'],
  ]);
  expect(rows('.lineage-records')[0].at(-1)).toBe('12');
  expect(press).not.toHaveBeenCalled();
});

test('applies the confirmed columns together, preserving selection across reordered rows', () => {
  const { el, button, write, columns, press, rows, totals } = mount();
  button('A').click();
  button('Edit or paste tables').click();
  write('Records', 'Units\tOther\tOrder\n12\t\tB\n12\t\tA');
  write('Matches', 'ID\tTag\nA\tred\nA\tred\nz\t=<img>');
  expect(Array.from(columns('Records key').options, (o) => o.text)).toEqual([
    'Units',
    'Other',
    'Order',
  ]);
  columns('Records key').selectedIndex = 2;
  columns('Amount').selectedIndex = 0;
  button('Apply tables').click();
  expect(totals()).toEqual(['24', '24']);
  expect(el.textContent).toContain('A contributes 12 twice');
  expect(el.textContent).toContain('B has no match');
  expect(button('A').getAttribute('aria-pressed')).toBe('true');
  expect(rows('.lineage-evidence')).toEqual([
    ['2', 'red', '12'],
    ['3', 'red', '12'],
  ]);
  expect(rows('.lineage-excluded')).toEqual([['4', 'z', '=<img>']]);
  expect(el.querySelector('img')).toBeNull();
  button('B').click();
  expect(el.querySelector('.lineage-detail')?.textContent).toMatch(
    /row 2.*no match/i
  );
  expect(rows('.lineage-evidence')).toEqual([]);
  button('Once per matched key').click();
  expect(totals()).toEqual(['24', '12']);
  expect(press).not.toHaveBeenCalled();
});

test('flags invalid rows, keeps the draft for repair and lets the reader clear both tables', () => {
  const { el, button, write, totals } = mount({
    records: [['K', 3]],
    matches: [['K', 'Y']],
  });
  button('Edit or paste tables').click();
  const area = write('Records', 'ID\tUnits\nsecret\t');
  button('Apply tables').click();
  expect(el.querySelector('[role=alert]')?.textContent).toMatch(
    /row 2.*integer/i
  );
  expect(area.value).toContain('secret');
  write('Records', 'ID\tUnits\nsecret\t0');
  write('Matches', 'ID\tLabel\nsecret\tprivate');
  button('Apply tables').click();
  expect(el.textContent).toContain('private');
  button('Edit or paste tables').click();
  button('Clear both').click();
  expect(Array.from(el.querySelectorAll('textarea'), (t) => t.value)).toEqual([
    '',
    '',
  ]);
  expect(el.textContent).not.toMatch(/secret|private/);
  expect(el.querySelector('tbody tr')).toBeNull();
  button('Restore original').click();
  expect(totals()).toEqual(['3', '3']);
  expect(button('K')).toBeDefined();
});

test('rejects an oversized paste instead of silently using a prefix', () => {
  const { el, button, write } = mount();
  button('Edit or paste tables').click();
  const area = write('Records', 'Key\tAmount\nA\t1' + ' '.repeat(65536));
  expect(area.value).toBe('');
  expect(el.querySelector('[role=alert]')?.textContent).toContain('65,536');
});

test('keeps local drafts across redraws and clears them on a new source or disposal', () => {
  const { el, draw, button, write, press } = mount({ records: [['A', 8]] });
  button('Edit or paste tables').click();
  const area = write('Records', 'Key\tN\nprivate\t8');
  draw(true);
  expect(area.disabled).toBe(true);
  expect(button('Apply tables').disabled).toBe(true);
  draw(false, { records: [['A', 8]] });
  expect(area.value).toContain('private');
  draw(false, { records: [['X', 1]] });
  expect(el.textContent).toContain('X has no match');
  expect(el.querySelector('textarea')?.value).not.toContain('private');
  button('Edit or paste tables').click();
  write('Records', 'Key\tN\nprivate\t8');
  lineagePart.leave?.(el);
  expect(el.childElementCount).toBe(0);
  expect(press).not.toHaveBeenCalled();
});
