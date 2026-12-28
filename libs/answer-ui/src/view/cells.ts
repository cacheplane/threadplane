import type { Paint as Named } from '../api.js';
import { drawRows } from './grid-rows.js';
import { fitTogether, several, widthOf } from './label-room.js';
import { disable } from './part.js';

/** A theme color, one of the four that carry a meaning, or a color of its own. */
export type CellsPaint = Named | 'good' | 'warn' | 'bad' | 'info';
/** What a cell holds, a small line under that, and its color. An empty text is an empty cell. */
export type Cell = readonly [text: string, caption?: string, paint?: CellsPaint];

/** Equal cells in a row or a grid: an array, a string, bits, bytes, a queue, slots, a board. */
export interface CellsItem {
  readonly label?: string;
  /** The rows of one grid, each with its name. A list is one row, and a row without a name has ''. */
  readonly rows: readonly (readonly [name: string, cells: readonly Cell[]])[];
  /** The number over the first cell, or a name for each cell of a row. Without it nothing is over them. */
  readonly index?: number | readonly string[];
  /** The numbers count down from `index`, as the bits of a number do. */
  readonly reverse?: true;
  /** How many cells make a line. Without it a row wraps where the page ends. */
  readonly columns?: number;
  /** A small gap after every so many cells. */
  readonly group?: number;
  /** The last cell is followed by the first: a span may run around the end. */
  readonly ring?: true;
  /** An arrow under a cell with its name. One place before a row or past it is the edge there. */
  readonly pointers?: readonly (readonly [row: number, at: number, name: string, paint?: CellsPaint])[];
  /** A bracket over the cells `from` to `to` of a row, both included, with its name. */
  readonly spans?: readonly (readonly [row: number, from: number, to: number, name: string, paint?: CellsPaint])[];
  /** Cells to point out, to draw faint and to draw hatched: counted through all rows from 0, in order. */
  readonly mark?: readonly number[];
  readonly dim?: readonly number[];
  readonly hatch?: readonly number[];
  /** Each cell is a button. */
  readonly press?: true;
  readonly disabled?: true;
}
/** What the reader can do with the cells. */
export interface CellsAct {
  /** Press the cell at this place of this row. */
  press?(position: number, row: number): void;
}

/** How many characters of a value a cell shows. The words have all of it. */
const shown = 12;
const cut = (text: string) => {
  const signs = Array.from(text);
  return signs.length > shown ? signs.slice(0, shown - 1).join('') + '…' : text;
};
const meanings: Record<string, string> = { good: 'good', warn: 'warning', bad: 'problem' };

/** Where each cell is and what is said of it, worked out once for the picture and for the words. */
function told(p: CellsItem) {
  const { index, pointers = [], spans = [] } = p;
  const lengths = p.rows.map(([, cells]) => cells.length);
  const starts = lengths.map((_, r) => lengths.slice(0, r).reduce((sum, n) => sum + n, 0));
  const [mark, dim, hatch] = [p.mark, p.dim, p.hatch].map((places) => new Set(places));
  // Zeros and ones are the bits of a number.
  const bits = p.rows.map(([, cells]) => cells.length > 1 && cells.every(([text]) => text === '0' || text === '1'));
  const number = (i: number) => (typeof index === 'number' ? (p.reverse ? index - i : index + i) : i + 1);
  /** The name over a cell. In a grid the names over its first line are those of its columns. */
  const named = (i: number) => {
    if (typeof index !== 'object') return '';
    const line = p.columns && index.length <= p.columns ? Math.floor(i / p.columns) : 0;
    const name = index[i - line * (p.columns ?? 0)] ?? '';
    return name && line ? `${name}, line ${line + 1}` : name;
  };
  /** A cell by the number or the name over it, or by its place where nothing is. */
  const where = (r: number, i: number) =>
    named(i) || (typeof index === 'number' ? `${bits[r] ? 'bit' : 'index'} ${number(i)}` : `cell ${number(i)}`);
  const range = (r: number, from: number, to: number) =>
    from === to
      ? where(r, from)
      : named(from) && named(to)
      ? `${named(from)} to ${named(to)}`
      : `${typeof index !== 'number' ? 'cells' : bits[r] ? 'bits' : 'index'} ${number(from)} to ${number(to)}`;
  /** A span around the end of a ring holds the cells from its start on and those up to its end. */
  const inside = (from: number, to: number, i: number) => (from <= to ? i >= from && i <= to : i >= from || i <= to);
  /** What points at a cell and how it is drawn, in words. */
  const notes = (r: number, i: number, ranges = true) => {
    const paint = p.rows[r][1][i][2];
    return [
      ...pointers.filter(([row, at]) => row === r && at === i).map(([, , name]) => name),
      ...(ranges ? spans.filter(([row, from, to]) => row === r && inside(from, to, i)).map(([, , , name]) => name) : []),
      mark.has(starts[r] + i) ? 'marked' : '',
      (paint && meanings[paint]) ?? '',
      dim.has(starts[r] + i) ? 'dimmed' : '',
      hatch.has(starts[r] + i) ? 'hatched' : '',
    ].filter(Boolean);
  };
  /** Pointers that stand at an edge of a row and at no cell. */
  const outside = (r: number) =>
    pointers
      .filter(([row, at]) => row === r && (at < 0 || at >= lengths[r]))
      .map(([, at, name]) => `${name || 'pointer'} ${!lengths[r] ? 'at the empty row' : at < 0 ? 'before the first cell' : 'past the last cell'}`);
  /** The color behind a cell that a span gives it. The last one wins. */
  const wash = (r: number, i: number) =>
    spans.reduce<CellsPaint | undefined>(
      (found, [row, from, to, , paint]) => (paint && row === r && inside(from, to, i) ? paint : found),
      undefined
    );
  return { lengths, starts, mark, dim, hatch, where, range, inside, notes, outside, wash };
}

/** All that the cells show, in plain words: each cell with what points at it, then the spans. */
export function describeCells(p: CellsItem): string {
  const { lengths, where, range, inside, notes, outside } = told(p);
  const total = lengths.reduce((sum, n) => sum + n, 0);
  const several = p.rows.length > 1;
  // A long run of single characters reads as the text it is.
  const compact = total > 16 && p.rows.every(([, cells]) => cells.every(([text]) => Array.from(text).length < 2));
  const count = (n: number) => (n === 1 ? '1 cell' : n ? n + ' cells' : 'empty');
  const lines = [`${p.label ? p.label + ': ' : ''}${several ? p.rows.length + ' rows, ' : ''}${count(total)}`];
  p.rows.forEach(([name, cells], r) => {
    // A gap where the cells have one, and a line for each line of a grid.
    const after = (i: number) => (i + 1 === cells.length ? '' : p.columns && (i + 1) % p.columns === 0 ? '\n' : p.group && (i + 1) % p.group === 0 ? ' ' : '');
    const run = cells.map(([text], i) => (text || '_') + after(i)).join('');
    if (several) lines.push(`${name || 'Row ' + (r + 1)}: ${compact && cells.length ? run : count(cells.length)}`);
    else if (compact) lines.push(run);
    cells.forEach(([text, caption], i) => {
      const said = notes(r, i, !compact);
      // The text above has said it already.
      if (compact && !said.length && !caption) return;
      lines.push(`${where(r, i)}: ${text || 'empty'}${caption ? ', ' + caption : ''}${said.length ? ` (${said.join(', ')})` : ''}`);
    });
    lines.push(...outside(r));
    for (const [row, from, to, title] of p.spans ?? []) {
      if (row !== r) continue;
      const held = cells.filter((_, i) => inside(from, to, i)).map(([text]) => text);
      // Around the end, the cells from the start come first.
      const values = (from <= to ? held : [...held.slice(to + 1), ...held.slice(0, to + 1)]).map((text) => text || (compact ? '_' : 'empty'));
      const place = from <= to ? range(r, from, to) : `${where(r, from)} to ${where(r, to)}, around the end`;
      // Of empty cells, how many there are says more than each.
      const said = held.some(Boolean) ? values.join(compact ? '' : ', ') : count(held.length);
      lines.push(`${place}: ${[title, said].filter(Boolean).join(title && said === count(held.length) ? ', ' : ' ')}`);
    }
  });
  return lines.join('\n');
}

// Only the host creates markup and geometry. Values, captions and names are text.
function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const el = document.createElement(tag);
  el.className = className;
  if (text) el.textContent = text;
  return el;
}
/** Write words only when they changed, so a selection in them stays. */
function write(el: Element, text: string) {
  if (el.textContent !== text) el.textContent = text;
}
/** A theme color by its name for the style sheet, and a color of the answer's own as a value it mixes. */
function paintOn(el: HTMLElement, key: 'paint' | 'wash', color?: CellsPaint) {
  const own = color?.startsWith('#');
  if (color === undefined) el.removeAttribute('data-' + key);
  else el.setAttribute('data-' + key, own ? 'own' : color);
  if (own && color) el.style.setProperty('--' + key, color);
  else el.style.removeProperty('--' + key);
}
const px = (n: number) => Math.round(n * 10) / 10 + 'px';

interface Sizes {
  /** The widest value, and the widest of all that a cell must hold. */
  readonly text: number;
  readonly wide: number;
  /** The widest number over a cell, and the widest name of a row. */
  readonly number: number;
  readonly name: number;
  /** How high a cell is, and a line of small words. */
  readonly cell: number;
  readonly small: number;
  /** The names of the pointers and of the spans. */
  readonly pointers: readonly number[];
  readonly spans: readonly number[];
}

/**
 * Where everything goes in a grid `room` wide. Cells are equal and as wide as
 * the widest value needs. A row too long for the page wraps, after a whole
 * group where there are groups, and the lines are as long as each other.
 * Nothing leaves the grid, and no name covers another: each finds a lane.
 */
function layout(p: CellsItem, room: number, size: Sizes) {
  const { rows, group, columns, index, pointers = [], spans = [] } = p;
  const longest = Math.max(1, ...rows.map(([, cells]) => cells.length));
  const between = group ? 6 : 0;
  const gaps = (n: number) => (group ? Math.floor((n - 1) / group) * between : 0);
  // A cell to press is at least 24 wide. One to read may be as narrow as a digit.
  const least = Math.max(p.press ? 24 : 16, Math.ceil(size.wide) + 6);
  const usual = Math.max(p.press ? 32 : 28, Math.ceil(size.wide) + 14);
  /** How many cells of the least width a line holds. */
  const fit = (space: number) => {
    let n = longest;
    while (n > 1 && n * least + gaps(n) + 1 > space) n--;
    return n;
  };
  // Short names stand beside their rows, where that costs no line. Others stand above.
  const side = size.name > 0 && size.name <= Math.min(96, room * 0.3) && (columns !== undefined || fit(room - size.name - 8) === longest);
  const left = side ? Math.ceil(size.name) + 8 : 0;
  const space = room - left;
  let n = Math.min(columns ?? longest, longest);
  if (columns === undefined) {
    const most = fit(space);
    const whole = group && most >= group ? most - (most % group) : most;
    if (whole < longest) {
      n = Math.ceil(longest / Math.ceil(longest / whole));
      if (group && whole % group === 0) n = Math.ceil(n / group) * group;
    }
  }
  const cw = Math.max(8, Math.min(usual, Math.floor((space - gaps(n) - 1) / n)));
  const x = (c: number) => left + c * cw + (group ? Math.floor(c / group) * between : 0);

  const lines = rows.flatMap(([, cells], row) =>
    Array.from({ length: Math.max(1, Math.ceil(cells.length / n)) }, (_, k) => ({
      row,
      from: k * n,
      count: Math.max(0, Math.min(n, cells.length - k * n)),
      y: 0,
    }))
  );
  const first = rows.map((_, r) => lines.findIndex((line) => line.row === r));
  const lineOf = (r: number, at: number) =>
    first[r] + Math.max(0, Math.min(Math.ceil(rows[r][1].length / n) - 1, Math.floor(at / n)));

  // A span is a bracket on each line it reaches. Where it goes on, that end is open.
  const segs = spans.flatMap(([r, from, to], span) => {
    const last = rows[r][1].length - 1;
    const runs = from <= to ? [[from, to, 0]] : [[from, last, 2], [0, to, 1]];
    return runs.flatMap(([a, b, around]) =>
      lines.flatMap((line, at) => {
        const [c1, c2] = [Math.max(a, line.from), Math.min(b, line.from + line.count - 1)];
        if (line.row !== r || c1 > c2) return [];
        const [x1, x2] = [x(c1 - line.from) + 2, x(c2 - line.from) + cw - 1];
        const width = Math.min(room, size.spans[span] ? size.spans[span] + 4 : 0);
        // The name is over the middle of its bracket, and stops at the ends of the grid.
        const start = Math.max(0, Math.min(room - width, (x1 + x2 - width) / 2));
        const open = (around & 1) | (c1 > a ? 1 : 0) | (around & 2) | (c2 < b ? 2 : 0);
        return [{ span, line: at, x1, x2, start, width, open, lane: 0, y: 0 }];
      })
    );
  });
  // The shortest is nearest to its cells, so one inside another is under it.
  const order = segs.map((_, i) => i).sort((a, b) => segs[a].x2 - segs[a].x1 - (segs[b].x2 - segs[b].x1) || segs[a].x1 - segs[b].x1);
  order.forEach((i, k) => {
    const me = segs[i];
    const taken = () =>
      order.slice(0, k).some((j) => {
        const other = segs[j];
        if (other.line !== me.line || other.lane !== me.lane) return false;
        const names = me.width > 0 && other.width > 0 && me.start < other.start + other.width + 6 && me.start + me.width + 6 > other.start;
        return names || (me.x1 < other.x2 + 3 && me.x2 + 3 > other.x1);
      });
    while (taken()) me.lane++;
  });

  // The name of a pointer is under its arrow, and stops at the ends of the grid.
  const points = pointers.map(([r, at], i) => {
    const length = rows[r][1].length;
    const line = lineOf(r, at);
    const c = Math.max(0, Math.min(length - 1, at)) - lines[line].from;
    // One before the row or past it stands at that edge, with all of its arrow in the grid.
    const edge = at < 0 || !length ? x(0) : at >= length ? x(c) + cw + 1 : x(c) + (cw + 1) / 2;
    const cx = Math.max(5, Math.min(room - 5, edge));
    const width = Math.min(room, size.pointers[i] + 4);
    return { line, cx, start: Math.max(0, Math.min(room - width, cx - width / 2)), width, slot: 0, arrow: true, y: 0 };
  });
  const across = points.map((_, i) => i).sort((a, b) => points[a].cx - points[b].cx || a - b);
  across.forEach((i, k) => {
    const me = points[i];
    const before = across.slice(0, k).map((j) => points[j]).filter((other) => other.line === me.line);
    // Several on one cell share its arrow and stand under each other.
    me.arrow = !before.some((other) => other.cx === me.cx);
    while (before.some((other) => other.slot === me.slot && me.start < other.start + other.width + 3 && me.start + me.width + 3 > other.start))
      me.slot++;
  });

  // Lines of a grid touch, as do rows without names that fit on a line each. Others stand apart.
  const board = !size.name && lines.length === rows.length;
  const lane = size.small + 8;
  let y = 0;
  let under = false;
  const titles: (readonly [x: number, y: number] | undefined)[] = rows.map(() => undefined);
  const numbers: { x: number; y: number; text: string }[] = [];
  // Numbers too wide for a cell stand over every second one, or fewer.
  const strides = [1, 2, 4, 5, 8, 10, 16, 20, 32, 50, 64, 100].filter((s) => !group || s % group === 0 || group % s === 0);
  const stride = typeof index === 'number' ? strides.find((s) => size.number + 4 <= s * cw) ?? 128 : 1;
  lines.forEach((line, at) => {
    const { row, from, count } = line;
    const start = from === 0;
    const above = segs.filter((seg) => seg.line === at);
    const lanes = above.length ? Math.max(...above.map((seg) => seg.lane)) + 1 : 0;
    const title = start && !side && !!rows[row][0];
    const over = (c: number) =>
      typeof index === 'number' ? String(p.reverse ? index - from - c : index + from + c) : index?.[from + c] ?? '';
    const numbered = row === 0 && Array.from({ length: count }, (_, c) => over(c)).some(Boolean);
    const below = points.filter((point) => point.line === at);
    if (at) {
      const gap = start ? (board ? -1 : 8) : columns !== undefined ? -1 : 4;
      y += under || lanes || title || numbered ? Math.max(gap, 6) : gap;
    }
    if (title) {
      titles[row] = [0, y];
      y += size.small + 3;
    }
    for (const seg of above) seg.y = y + (lanes - 1 - seg.lane) * lane;
    y += lanes * lane;
    if (numbered) {
      // Each over the middle of its cell, and no further than the ends of the grid.
      const half = size.number / 2;
      for (let c = 0; c < count; c++)
        if (over(c) && (from + c) % stride === 0)
          numbers.push({ x: Math.max(half, Math.min(room - half, x(c) + (cw + 1) / 2)), y, text: over(c) });
      y += size.small + 2;
    }
    line.y = y;
    if (start && side && rows[row][0]) titles[row] = [0, y + (size.cell - size.small) / 2];
    y += size.cell;
    for (const point of below) point.y = y;
    under = below.length > 0;
    if (under) y += 9 + (Math.max(...below.map((point) => point.slot)) + 1) * size.small + 2;
  });
  // Ends of a strip are round. Lines that touch are a grid, and square.
  const round = lines.length === 1 || !(board || columns !== undefined);
  const edge = (c: number, count: number) =>
    round ? (c === 0 || (group && c % group === 0) ? 1 : 0) + (c === count - 1 || (group && c % group === group - 1) ? 2 : 0) : 0;
  const cells = lines.flatMap((line) =>
    Array.from({ length: line.count }, (_, c) => [x(c), line.y, edge(c, line.count)] as const)
  );
  // Values too wide for a column of the answer's grid are drawn smaller, down to ten pixels.
  const shrink = Math.max(0.72, Math.min(1, (cw - 3) / Math.max(1, size.text)));
  return { n, cw, x, shrink, height: y, lines, first, cells, titles, numbers, segs, points };
}

/** What a row holds beside its cells: its name, a word for an empty one, and pointers at its edges in words. */
const fixed = 3;
function makeCell(tag: 'span' | 'button') {
  const cell = element(tag, 'cell');
  if (cell instanceof HTMLButtonElement) cell.type = 'button';
  else cell.setAttribute('role', 'listitem');
  const [value, caption] = [element('span', 'cell-value'), element('span', 'cell-caption')];
  // The words say all of it: where the cell is, the whole value and what points at it.
  for (const part of [value, caption]) part.setAttribute('aria-hidden', 'true');
  cell.append(value, caption, element('span', 'cell-said'));
  return cell;
}
const names = new WeakMap<Element, string>();
/** One child for each name. A name that was there keeps its element, which then glides to its new place. */
function byName<E extends HTMLElement>(parent: Element, wanted: readonly string[], make: () => E) {
  const old = Array.from(parent.children) as E[];
  const kept = wanted.map((name) => {
    const at = old.findIndex((child) => names.get(child) === name);
    return at < 0 ? undefined : old.splice(at, 1)[0];
  });
  const all = kept.map((child, i) => {
    const el = child ?? old.shift() ?? parent.appendChild(make());
    names.set(el, wanted[i]);
    return el;
  });
  for (const child of old) child.remove();
  return all;
}

/**
 * Draw the cells into an element the caller made. It is called for every
 * frame with the same element: cells, pointers and spans stay the elements
 * they were and take the new values, so the focus stays on a cell in use and
 * a pointer glides to its new place. The page lays them out for its width,
 * now and whenever that changes.
 */
export function drawCells(el: HTMLElement, p: CellsItem, act: CellsAct = {}, options: { readonly disabled?: boolean } = {}): void {
  const off = !!options.disabled || !!p.disabled;
  const press = p.press ? act.press : undefined;
  const { pointers = [], spans = [] } = p;
  let grid = el.querySelector<HTMLElement>(':scope > .cells-grid');
  if (!grid) {
    el.classList.add('cells');
    grid = element('div', 'cells-grid');
    // Cells run from left to right on every page, as an array does, and so do the arrow keys.
    grid.dir = 'ltr';
    // What a cell, a number and a name measure here, for the layout.
    const probe = element('div', 'cells-probe');
    const captioned = element('span', 'cell');
    captioned.append(element('span', 'cell-value', '0'), element('span', 'cell-caption', '0'));
    const plain = element('span', 'cell');
    plain.append(element('span', 'cell-value', '0'));
    probe.append(plain, captioned, element('span', 'cells-num', '0'), element('span'));
    grid.append(probe, element('div', 'cells-rows'), element('div', 'cells-nums'), element('div', 'cells-spans'), element('div', 'cells-points'));
    // The cells say what is over and under them.
    for (const part of [0, 2, 3, 4]) grid.children[part].setAttribute('aria-hidden', 'true');
    el.replaceChildren(element('div', 'cells-head'), grid);
  }
  const head = el.children[0] as HTMLElement;
  const [probe, holder, nums, brackets, arrows] = Array.from(grid.children) as HTMLElement[];
  const info = told(p);
  const { lengths, starts } = info;
  const total = lengths.reduce((sum, n) => sum + n, 0);
  write(head, p.label ?? '');
  head.hidden = !p.label;
  // One row without a name takes the name of all of it. Said twice it is noise.
  const lone = p.rows.length === 1 && !p.rows[0][0];
  if (lone && p.label) head.setAttribute('aria-hidden', 'true');
  else head.removeAttribute('aria-hidden');

  const makeRow = () => {
    const row = element('div', 'cells-row');
    const title = element('span', 'cells-name');
    title.setAttribute('aria-hidden', 'true');
    row.append(title, element('span', 'cells-none', 'empty'), element('span', 'cell-said'));
    return row;
  };
  const drawRow = (row: HTMLElement, values: readonly string[], r: number) => {
    const [name, cells] = p.rows[r];
    const [title, none, more] = Array.from(row.children) as HTMLElement[];
    row.setAttribute('role', press ? 'group' : 'list');
    row.setAttribute('aria-label', name || (lone ? p.label ?? 'Cells' : 'Row ' + (r + 1)));
    write(title, name);
    title.hidden = !name;
    none.hidden = cells.length > 0;
    write(more, info.outside(r).join(', '));
    more.hidden = !more.textContent;
    for (const part of [none, more])
      if (press) part.removeAttribute('role');
      else part.setAttribute('role', 'listitem');
    while (row.children.length > fixed + cells.length) row.lastElementChild?.remove();
    values.forEach((text, i) => {
      const [, caption = '', paint] = cells[i];
      const tag = press ? 'button' : 'span';
      let cell = row.children[fixed + i] as HTMLElement | undefined;
      if (cell?.localName !== tag) {
        const made = makeCell(tag);
        if (cell) cell.replaceWith(made);
        else row.append(made);
        cell = made;
      }
      const [value, below, said] = Array.from(cell.children) as HTMLElement[];
      const place = starts[r] + i;
      write(value, cut(text));
      write(below, caption);
      below.hidden = !caption;
      // Where nothing is over the cells, how many there are says where one is.
      const where = info.where(r, i) + (p.index === undefined ? ' of ' + cells.length : '');
      write(said, [`${where}: ${text || 'empty'}`, caption, ...info.notes(r, i)].filter(Boolean).join(', '));
      cell.toggleAttribute('data-mark', info.mark.has(place));
      cell.toggleAttribute('data-dim', info.dim.has(place));
      cell.toggleAttribute('data-hatch', info.hatch.has(place));
      paintOn(cell, 'paint', paint);
      paintOn(cell, 'wash', info.wash(r, i));
      if (cell instanceof HTMLButtonElement) {
        const button = cell;
        disable(button, off);
        button.onclick = () => {
          if (!button.hasAttribute('aria-disabled')) press?.(i, r);
        };
      }
    });
  };
  const rowEls = drawRows(
    holder,
    p.rows.map(([, cells]) => cells.map(([text]) => text)),
    p.rows.map(([name]) => name),
    makeRow,
    drawRow
  );
  const cellEls = rowEls.flatMap((row) => Array.from(row.children).slice(fixed)) as HTMLElement[];
  const flat = p.rows.flatMap(([, cells]) => cells);

  // One tab stop: where the person is, the first marked cell, or the first.
  const buttons = cellEls.filter((cell): cell is HTMLButtonElement => cell instanceof HTMLButtonElement);
  const active = el.ownerDocument.activeElement;
  const stop = buttons.find((button) => button === active) ?? buttons.find((button) => button.hasAttribute('data-mark')) ?? buttons[0];
  const rove = (to?: HTMLButtonElement) => {
    for (const button of buttons) button.tabIndex = button === to ? 0 : -1;
  };
  rove(stop);
  for (const button of buttons) button.onfocus = () => rove(button);
  // How many cells make a line, which the layout says.
  let n = 1;
  // Left and right go through a row in its order, on to its next line. Up and down go from line to line and row to row.
  // Home and End go to the ends of a line, and with Control to the ends of it all.
  holder.onkeydown = (e) => {
    const from = buttons.indexOf(e.target as HTMLButtonElement);
    const ends = e.key === 'Home' || e.key === 'End';
    if (from < 0 || e.altKey || e.metaKey || e.shiftKey || (e.ctrlKey && !ends)) return;
    let r = 0;
    while (r < starts.length - 1 && from >= starts[r + 1]) r++;
    const i = from - starts[r];
    const column = i % n;
    /** The cell at this column in the nearest row that has cells, on its first line or its last. */
    const beside = (step: 1 | -1) => {
      let q = r + step;
      while (lengths[q] === 0) q += step;
      if (lengths[q] === undefined) return -1;
      const line = step > 0 ? 0 : Math.floor((lengths[q] - 1) / n) * n;
      return starts[q] + Math.min(lengths[q] - 1, line + column);
    };
    const to =
      e.key === 'ArrowRight'
        ? i + 1 < lengths[r] ? from + 1 : -1
        : e.key === 'ArrowLeft'
        ? i > 0 ? from - 1 : -1
        : e.key === 'ArrowDown'
        ? i + n < lengths[r] ? from + n : i - column + n < lengths[r] ? starts[r] + lengths[r] - 1 : beside(1)
        : e.key === 'ArrowUp'
        ? i >= n ? from - n : beside(-1)
        : e.key === 'Home'
        ? e.ctrlKey ? 0 : from - column
        : e.key === 'End'
        ? e.ctrlKey ? total - 1 : starts[r] + Math.min(lengths[r] - 1, i - column + n - 1)
        : -1;
    if (to < 0) return;
    e.preventDefault();
    buttons[to].focus();
  };

  const pointEls = byName(arrows, pointers.map(([, , name]) => name), () => {
    const point = element('span', 'cells-pointer');
    point.append(element('i'), element('b'));
    return point;
  });
  pointers.forEach(([, , name, paint], i) => {
    write(pointEls[i].children[1], name);
    paintOn(pointEls[i], 'paint', paint);
  });
  const sized = several(probe.children[3], spans.length, () => element('b', 'cells-span-name'));
  spans.forEach(([, , , name], i) => write(sized[i], name));
  const titles = rowEls.map((row) => row.children[0] as HTMLElement);
  const longer = (a: string, b: string) => (b.length > a.length ? b : a);

  fitTogether(grid, function* (room) {
    // Measured at their full size, before they are made to fit.
    grid.style.removeProperty('--shrink');
    const num = probe.children[2] as HTMLElement;
    const longest = Math.max(1, ...lengths);
    write(num, typeof p.index === 'number' ? longer(String(p.index), String(p.reverse ? p.index - longest + 1 : p.index + longest - 1)) : (p.index ?? []).reduce(longer, ''));
    for (const title of titles) title.style.maxWidth = px(room);
    yield;
    const wide = (part: Element, text: string, each: number) => (part as HTMLElement).scrollWidth || Math.ceil(Array.from(text).length * each);
    const text = Math.max(0, ...cellEls.map((cell, i) => wide(cell.children[0], cut(flat[i][0]), 8.4)));
    const caption = Math.max(0, ...cellEls.map((cell, i) => (flat[i][1] ? wide(cell.children[1], flat[i][1] ?? '', 6.7) : 0)));
    const number = p.index === undefined ? 0 : widthOf(num, 12);
    const size: Sizes = {
      text,
      // A caption or a name over a cell widens it only as far as a value may.
      wide: Math.max(text, Math.min(104, caption), typeof p.index === 'object' ? Math.min(104, number) : 0),
      number,
      name: Math.max(0, ...titles.map((title, r) => (p.rows[r][0] ? widthOf(title, 12) : 0))),
      cell: Math.max(p.press ? 32 : 0, (probe.children[caption ? 1 : 0] as HTMLElement).offsetHeight || (caption ? 44 : 30)),
      small: num.offsetHeight || 16,
      pointers: pointEls.map((point) => (point.textContent ? widthOf(point.children[1] as HTMLElement, 12) : 0)),
      spans: sized.map((name) => (name.textContent ? widthOf(name, 12) : 0)),
    };
    yield;
    const lay = layout(p, room, size);
    n = lay.n;
    grid.style.height = px(lay.height);
    grid.style.setProperty('--cw', String(lay.cw + 1));
    grid.style.setProperty('--ch', String(size.cell));
    grid.style.setProperty('--shrink', String(Math.round(lay.shrink * 100) / 100));
    cellEls.forEach((cell, i) => {
      const [x, y, edge] = lay.cells[i];
      cell.style.left = px(x);
      cell.style.top = px(y);
      cell.toggleAttribute('data-start', (edge & 1) > 0);
      cell.toggleAttribute('data-end', (edge & 2) > 0);
    });
    rowEls.forEach((row, r) => {
      const [x, y] = lay.titles[r] ?? [0, 0];
      titles[r].style.left = px(x);
      titles[r].style.top = px(y);
      const none = row.children[1] as HTMLElement;
      none.style.left = px(lay.x(0));
      none.style.top = px(lay.lines[lay.first[r]].y);
    });
    several(nums, lay.numbers.length, () => element('span', 'cells-num')).forEach((el, i) => {
      const { x, y, text } = lay.numbers[i];
      write(el, text);
      el.style.left = px(x);
      el.style.top = px(y);
    });
    several(brackets, lay.segs.length, () => {
      const seg = element('span', 'cells-span');
      seg.append(element('b', 'cells-span-name'), element('i'));
      return seg;
    }).forEach((seg, i) => {
      const { span, x1, x2, y, start, open } = lay.segs[i];
      const [name] = Array.from(seg.children) as HTMLElement[];
      write(name, spans[span][3]);
      name.hidden = !spans[span][3];
      name.style.left = px(start - x1);
      name.style.maxWidth = px(room);
      paintOn(seg, 'paint', spans[span][4]);
      if (open) seg.setAttribute('data-open', String(open));
      else seg.removeAttribute('data-open');
      seg.style.left = px(x1);
      seg.style.top = px(y);
      seg.style.width = px(x2 - x1);
      seg.style.height = px(size.small + 7);
    });
    pointEls.forEach((point, i) => {
      const { cx, y, start, slot, arrow } = lay.points[i];
      const [stem, name] = Array.from(point.children) as HTMLElement[];
      point.style.left = px(cx);
      point.style.top = px(y);
      point.toggleAttribute('data-more', !arrow);
      stem.style.height = px(5 + slot * size.small);
      name.style.left = px(start - cx);
      name.style.top = px(9 + slot * size.small);
      name.style.maxWidth = px(room);
    });
  });
}
