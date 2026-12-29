import { drawRows } from './grid-rows.js';

/** A run of letters that would push the other columns of a table away. */
export const isLong = (text: string) => /\S{25}/.test(text);

function nameScroller(box: HTMLElement, table: HTMLTableElement) {
  const name = table.getAttribute('aria-label')?.trim() || 'Scrollable table';
  if (box.getAttribute('aria-label') !== name) box.setAttribute('aria-label', name);
}

/** Native headings and cells kept across updates, including changes in width. */
export function fillSheet(
  table: HTMLTableElement,
  head: readonly string[] | undefined,
  rows: readonly (readonly string[])[],
  options: {
    rowKeys?: readonly string[];
    write?: (cell: HTMLTableCellElement, text: string, r: number, c: number) => void;
    row?: (tr: HTMLTableRowElement, values: readonly string[], index: number) => void;
  } = {}
) {
  function line(tr: HTMLTableRowElement, values: readonly string[], r: number) {
    while (tr.cells.length > values.length) tr.deleteCell(-1);
    values.forEach((text, c) => {
      let cell = tr.cells[c];
      if (!cell) {
        const heading = r === -1 || c === 0;
        cell = document.createElement(heading ? 'th' : 'td');
        if (heading) cell.scope = r === -1 ? 'col' : 'row';
        tr.append(cell);
      }
      cell.toggleAttribute('data-long', isLong(text));
      if (options.write) options.write(cell, text, r, c);
      else if (cell.textContent !== text) cell.textContent = text;
    });
    if (r !== -1) options.row?.(tr, values, r);
  }
  if (head) {
    const section = table.createTHead();
    line(section.rows[0] ?? section.insertRow(), head, -1);
  } else table.deleteTHead();
  const body = table.tBodies[0] ?? table.createTBody();
  drawRows(body, rows, options.rowKeys, () => document.createElement('tr'), line);
  // A new title alone does not trigger ResizeObserver while streaming.
  const box = table.parentElement;
  if (box?.matches('.sheet[role="group"]')) nameScroller(box, table);
  return body;
}

/**
 * Put a table in a box of its own. Words keep whole, so a table can be wider
 * than a phone: it then scrolls in there and not the page. The box is a tab
 * stop only while there is something to scroll.
 */
export function sheet(table: HTMLTableElement): HTMLDivElement {
  const box = document.createElement('div');
  box.className = 'sheet';
  box.append(table);
  if (typeof ResizeObserver === 'undefined') return box;
  const look = () => {
    const over = box.scrollWidth - box.clientWidth;
    // It scrolls the other way on a page that reads from right to left.
    box.toggleAttribute('data-more', over - Math.abs(box.scrollLeft) > 1);
    if (over > 1 || box.scrollHeight - box.clientHeight > 1) {
      box.tabIndex = 0;
      box.setAttribute('role', 'group');
      nameScroller(box, table);
    } else if ((box.getRootNode() as Document | ShadowRoot).activeElement !== box)
      for (const name of ['tabindex', 'role', 'aria-label'])
        box.removeAttribute(name);
  };
  box.onscroll = look;
  box.onblur = look;
  const watch = new ResizeObserver(look);
  watch.observe(box);
  watch.observe(table);
  return box;
}
