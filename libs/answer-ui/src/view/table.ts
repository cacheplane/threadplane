import type { ViewItem } from '../api.js';
import { viewMark } from './codes.js';
import { disable, rowMarks, rowsOf, type Drawing } from './part.js';
import { fillSheet, sheet } from './sheet.js';
import { sayToned } from './sign.js';

// Align amounts and measurements, including signed values and scientific
// notation. Labels with digits such as "Q1" and "v2" stay with the text.
const numeric = /^[-+−]?(?:\p{Sc}\s?|[A-Z]{3}\s)?\d[\d,.\s]*(?:[Ee][-+−]?\d+)?(?:[%‰\p{Sc}]|[°\p{L}]{1,3}[²³]?)?$/u;
function numberColumn(rows: readonly (readonly string[])[], c: number) {
  let found = false;
  for (const row of rows) {
    const text = row[c]?.trim() ?? '';
    if (/^[-–—]?$/.test(text)) continue;
    if (!numeric.test(text)) return false;
    found = true;
  }
  return found;
}
function attributeOf(el: Element, key: string, value?: string) {
  if (value === undefined) el.removeAttribute(key);
  else if (el.getAttribute(key) !== value) el.setAttribute(key, value);
}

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
 * press. A row keeps its button across frames, even when rows arrive above it.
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
  const title = el.firstElementChild as HTMLElement;
  if (title.textContent !== (p.label ?? '')) title.textContent = p.label ?? '';
  const right = head.map((_, c) => c > 0 && numberColumn(rows, c));
  const toned = new Map(tones.map(([r, c, tone]) => [r + ',' + c, tone]));
  const body = fillSheet(table, head, rows, {
    rowKeys: p.rowKeys,
    write(el, text, r, c) {
      const tone = toned.get(r + ',' + c);
      el.toggleAttribute('data-number', right[c]);
      el.toggleAttribute('data-strong', strong.includes(c));
      const first = c === 0 && r >= 0;
      let button = first ? el.querySelector('button') : null;
      if (first && pressable && !button) {
        button = document.createElement('button');
        button.type = 'button';
        el.replaceChildren(button);
        el.removeAttribute('data-tone');
      } else if (!pressable && button) {
        button.remove();
        button = null;
        el.removeAttribute('data-tone');
      }
      sayToned(el, text, tone, button ?? el);
    },
    row(tr, row, r) {
      const marked = marks.includes(r);
      attributeOf(tr, 'aria-current', marked ? 'true' : undefined);
      const button = pressable && tr.querySelector('button');
      if (!button) return;
      attributeOf(button, 'aria-pressed', String(marked));
      // A row with nothing in its first cell goes by the rest of it, or by its number.
      attributeOf(
        button,
        'aria-label',
        row[0].trim()
          ? undefined
          : row.filter((text) => text.trim()).join(', ') || String(r + 1)
      );
      disable(button, disabled);
    },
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
