/** A run of letters that would push the other columns of a table away. */
export const isLong = (text: string) => /\S{25}/.test(text);

/**
 * A cell of a table. Its words stay whole, except in one with a run of
 * letters that would push the other columns away.
 */
export function cell(tag: 'th' | 'td', text: string): HTMLTableCellElement {
  const el = document.createElement(tag);
  el.textContent = text;
  el.toggleAttribute('data-long', isLong(text));
  return el;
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
    if (over > 1) {
      box.tabIndex = 0;
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', table.getAttribute('aria-label') ?? '');
    } else if (document.activeElement !== box)
      for (const name of ['tabindex', 'role', 'aria-label'])
        box.removeAttribute(name);
  };
  box.onscroll = look;
  const watch = new ResizeObserver(look);
  watch.observe(box);
  watch.observe(table);
  return box;
}
