import type { ViewItem } from '../api.js';
import { viewMark } from './codes.js';
import { disable, rowMarks, rowsOf, type Drawing } from './part.js';
import { cell, isLong, sheet } from './sheet.js';
import { sayToned } from './sign.js';

const numeric = /^[-+]?\D{0,3}\d[\d,.\s]*\D{0,3}$/;
/** How many columns and rows a table was built for, and whether its rows are buttons. */
const built = new WeakMap<HTMLTableElement, string>();
const attributeOf = (el: Element, key: string, value?: string) =>
  value === undefined ? el.removeAttribute(key) : el.setAttribute(key, value);

/** A table under its title. The table scrolls in a box of its own, and the title stays. */
export function makeTable() {
  const el = document.createElement('div');
  const title = document.createElement('span');
  title.className = 'table-title';
  // The table has it as its name.
  title.setAttribute('aria-hidden', 'true');
  el.append(title, sheet(document.createElement('table')));
  return el;
}

const said = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Show the label of each table above it, unless words before it in the block say the same. */
export function titleTables(host: Element) {
  /** Each part of an answer is a view of its own, so this asks the page: a text, or the line that opens details. All are read once, for every table. */
  const told = new Map<Element, (readonly [el: Element, words: string])[]>();
  const wordsIn = (block: Element) => {
    let words = told.get(block);
    if (!words)
      told.set(
        block,
        (words = Array.from(block.querySelectorAll("[data-primitive='text'], summary")).map((el) => [el, said(el.textContent ?? '')]))
      );
    return words;
  };
  for (const title of Array.from(host.querySelectorAll<HTMLElement>('.table-title'))) {
    const label = said(title.textContent ?? '');
    title.hidden =
      !title.textContent ||
      (!!label &&
        wordsIn(title.closest('.tp-answer-ui-view') ?? host).some(
          ([el, words]) =>
            words === label && !!(el.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING)
        ));
  }
}

/**
 * Show a table item in a table of the page. Rows that are pointed out say so
 * with `aria-current`, and a cell with a tone has its sign before its words.
 * Where the person can move the mark, the first cell of each row holds a
 * button that says whether its row is marked, and all of the row takes the
 * press. The rows stay the same elements while the table keeps its shape, so
 * a press that began before a frame still ends on its row.
 */
export function fillTable(
  el: Element,
  p: ViewItem,
  { i, press, disabled }: Pick<Drawing, 'i' | 'press' | 'disabled'>
) {
  const table = el.querySelector('table') as HTMLTableElement;
  const { head = [], tones = [], strong = [] } = p;
  const rows = rowsOf(p);
  const marks = rowMarks(p);
  const pressable = !!p.scrub;
  attributeOf(table, 'aria-label', p.label);
  (el.firstElementChild as HTMLElement).textContent = p.label ?? '';
  // A column reads as numbers when every cell in it does.
  const right = head.map(
    (_, c) =>
      c > 0 && rows.length > 0 && rows.every((row) => numeric.test(row[c]))
  );
  const shape = [head.length, rows.length, pressable].join();
  if (built.get(table) !== shape) {
    const line = (heading: boolean) => {
      const tr = document.createElement('tr');
      head.forEach((_, c) => {
        const el = cell(heading || c === 0 ? 'th' : 'td', '');
        if (el.tagName === 'TH')
          el.setAttribute('scope', heading ? 'col' : 'row');
        if (pressable && !heading && c === 0) {
          const button = document.createElement('button');
          button.type = 'button';
          el.append(button);
        }
        tr.append(el);
      });
      return tr;
    };
    const top = document.createElement('thead');
    top.append(line(true));
    const body = document.createElement('tbody');
    body.append(...rows.map(() => line(false)));
    table.replaceChildren(top, body);
    built.set(table, shape);
  }
  const [top, body] = [table.tHead, table.tBodies[0]];
  const toned = new Map(tones.map(([r, c, tone]) => [r + ',' + c, tone]));
  const write = (tr: HTMLTableRowElement, row: readonly string[], r: number) =>
    row.forEach((text, c) => {
      const el = tr.cells[c];
      const tone = toned.get(r + ',' + c);
      el.toggleAttribute('data-number', right[c]);
      el.toggleAttribute('data-long', isLong(text));
      el.toggleAttribute('data-strong', strong.includes(c));
      // The color is the cell's. A button in it has the same.
      sayToned(el, text, tone, el.querySelector('button') ?? el);
    });
  if (top) write(top.rows[0], head, -1);
  rows.forEach((row, r) => {
    const tr = body.rows[r];
    const marked = marks.includes(r);
    write(tr, row, r);
    attributeOf(tr, 'aria-current', marked ? 'true' : undefined);
    const button = tr.querySelector('button');
    if (!button) return;
    button.setAttribute('aria-pressed', String(marked));
    // A row with nothing in its first cell goes by the rest of it, or by its number.
    attributeOf(
      button,
      'aria-label',
      row[0].trim()
        ? undefined
        : row.filter((text) => text.trim()).join(', ') || String(r + 1)
    );
    disable(button, disabled);
  });
  table.toggleAttribute('data-marks', pressable || marks.length > 0);
  table.toggleAttribute('data-press', pressable && !disabled);
  const buttons = () =>
    Array.from(body.querySelectorAll<HTMLButtonElement>('button'));
  table.onclick = !pressable
    ? null
    : (e) => {
        const tr = (e.target as Element).closest?.('tbody > tr');
        const at = Array.prototype.indexOf.call(body.rows, tr);
        const button = buttons()[at];
        if (!button || button.disabled || button.hasAttribute('aria-disabled'))
          return;
        // Someone who marks words to copy them presses nothing.
        const chosen = table.ownerDocument.getSelection?.();
        if (chosen && !chosen.isCollapsed && table.contains(chosen.anchorNode))
          return;
        press(viewMark(i, at));
      };
  // Each row is a tab stop. The arrow keys also go from one to the next.
  table.onkeydown = !pressable
    ? null
    : (e) => {
        const all = buttons();
        const at = all.indexOf(e.target as HTMLButtonElement);
        if (at < 0 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const to =
          e.key === 'ArrowDown'
            ? at + 1
            : e.key === 'ArrowUp'
            ? at - 1
            : e.key === 'Home'
            ? 0
            : e.key === 'End'
            ? all.length - 1
            : -1;
        if (!all[to]) return;
        e.preventDefault();
        all[to].focus();
      };
}
