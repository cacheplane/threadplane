import { highlight, languageOf, type Token } from './highlight.js';

/** A listing of code, a difference between two versions, or a command line. */
export interface CodeItem {
  /** A file name or a title. */
  readonly label?: string;
  /** As the answer calls it: `py`, `TypeScript`, `bash`. */
  readonly language?: string;
  /** No line has a line break or a tab in it. */
  readonly lines: readonly string[];
  /** The places of the lines to point out, from 1, whatever `start` is. */
  readonly mark?: readonly number[];
  /** The places of the lines that are new. */
  readonly add?: readonly number[];
  /** The places of the lines that are gone. */
  readonly remove?: readonly number[];
  /** Whether the lines are numbered. Left out, the page decides. */
  readonly numbers?: boolean;
  /** The number of the first line, 1 if left out. */
  readonly start?: number;
}

type Change = '' | 'add' | 'remove';
interface Drawn {
  readonly head: HTMLElement;
  readonly name: HTMLElement;
  readonly kind: HTMLElement;
  readonly copy: HTMLButtonElement;
  readonly said: HTMLElement;
  readonly box: HTMLElement;
  readonly code: HTMLElement;
  /** What the lines were colored from, and the pieces of each. */
  lines: readonly string[];
  language?: string;
  tokens: Token[][];
  /** What the box is called while it can be scrolled. */
  title: string;
  /** Takes "Copied" away again. */
  timer?: ReturnType<typeof setTimeout>;
}
const drawn = new WeakMap<HTMLElement, Drawn>();

// Only the host creates markup. Names, numbers and code are text.
function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

/**
 * A difference as `diff` and `git` write it. The sign of a line goes to the
 * margin. The other lines lose their one space only where every line has a
 * sign or a space, since many answers leave it out.
 */
function unified(lines: readonly string[]): (readonly [Change, string])[] {
  const head = /^(?:\+\+\+|---|diff |index |@@|\\ )/;
  const signed = lines.every((line) => !line || head.test(line) || /^[ +-]/.test(line));
  return lines.map((line) =>
    head.test(line)
      ? ['', line]
      : line[0] === '+'
      ? ['add', line.slice(1)]
      : line[0] === '-'
      ? ['remove', line.slice(1)]
      : ['', signed ? line.slice(1) : line]
  );
}

/** What each line is, and what is shown of it. */
function read(p: CodeItem) {
  const { look } = languageOf(p.language);
  const signs = look === 'diff' ? unified(p.lines) : undefined;
  const places = (list: readonly number[] = []) => new Set(list);
  const [mark, add, remove] = [places(p.mark), places(p.add), places(p.remove)];
  return {
    look,
    shown: signs ? signs.map(([, text]) => text) : p.lines,
    marked: (i: number) => mark.has(i + 1),
    change: (i: number): Change =>
      add.has(i + 1) ? 'add' : remove.has(i + 1) ? 'remove' : signs?.[i][0] ?? '',
  };
}

const words: Record<Change, string> = { '': '', add: 'added', remove: 'removed' };
/** "Line 4, added, marked", or nothing for a line like any other. */
function state(number: number, change: Change, marked: boolean) {
  const all = [words[change], marked ? 'marked' : ''].filter(Boolean);
  return all.length ? ['Line ' + number, ...all].join(', ') : '';
}

/** "main.py, Python code", for the box and for a reader who cannot see it. */
function title(p: CodeItem) {
  const { name, look } = languageOf(p.language);
  // "Terminal" and "Diff" say what they are.
  const kind = name ? name + (look ? '' : ' code') : p.label ? '' : 'Code';
  return [p.label, kind].filter(Boolean).join(', ');
}

/**
 * The box of the lines is a tab stop only while there is something to scroll,
 * as a table is. Its end fades where there is more.
 */
function watch(box: HTMLElement, at: Drawn) {
  if (typeof ResizeObserver === 'undefined') return;
  const look = () => {
    const over = box.scrollWidth - box.clientWidth;
    box.toggleAttribute('data-more', over - box.scrollLeft > 1);
    if (over > 1) {
      box.tabIndex = 0;
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', at.title);
    } else if (box.ownerDocument.activeElement !== box)
      for (const name of ['tabindex', 'role', 'aria-label']) box.removeAttribute(name);
  };
  box.onscroll = look;
  const watcher = new ResizeObserver(look);
  watcher.observe(box);
  watcher.observe(box.firstElementChild as Element);
}

function build(el: HTMLElement): Drawn {
  const head = element('div', 'listing-head');
  const copy = element('button', '', 'Copy');
  copy.type = 'button';
  copy.setAttribute('aria-label', 'Copy code');
  const said = element('span', 'listing-said');
  said.setAttribute('role', 'status');
  const name = element('span', 'listing-name');
  // A file name reads from left to right on every page, like the code.
  name.dir = 'ltr';
  const kind = element('span', 'listing-kind');
  head.append(name, kind, copy, said);
  const box = element('div', 'listing-scroll');
  box.dir = 'ltr';
  const pre = element('pre');
  const code = element('code');
  pre.append(code);
  box.append(pre);
  el.classList.add('listing');
  el.replaceChildren(head, box);
  const at: Drawn = { head, name, kind, copy, said, box, code, lines: [], tokens: [], title: '' };
  watch(box, at);
  return at;
}

function row() {
  const line = element('span', 'listing-line');
  const gutter = element('span', 'listing-gutter');
  // The number is in what is said of a line that stands out.
  gutter.setAttribute('aria-hidden', 'true');
  gutter.append(element('span', 'listing-no'), element('span', 'listing-sign'));
  line.append(gutter, element('span', 'listing-said'), element('span', 'listing-text'));
  return line;
}

const same = (a: Token[] | undefined, b: Token[]) =>
  !!a && a.length === b.length && a.every(([kind, text], i) => kind === b[i][0] && text === b[i][1]);

/**
 * Draw a listing into `el`, which the caller made and keeps. Lines stay the
 * elements they are from frame to frame, so the place the reader scrolled to
 * and a selection in a line that did not change both survive a new mark.
 */
export function drawCode(el: HTMLElement, p: CodeItem): void {
  let at = drawn.get(el);
  if (!at || at.box.parentElement !== el) drawn.set(el, (at = build(el)));
  const here = at;
  const { head, name, kind, copy, code } = here;
  const { look, shown, marked, change } = read(p);
  const start = p.start ?? 1;
  const language = languageOf(p.language).name;
  const terminal = look === 'terminal';
  // One line, or what a command printed, is not found by its number.
  const numbered = p.numbers ?? (!terminal && (shown.length > 1 || p.start !== undefined));
  const diff = shown.some((_, i) => change(i));

  if (terminal) el.setAttribute('data-look', 'terminal');
  else el.removeAttribute('data-look');
  el.toggleAttribute('data-numbers', numbered);
  el.toggleAttribute('data-diff', diff);
  here.title = title(p);
  if (here.box.hasAttribute('role')) here.box.setAttribute('aria-label', here.title);

  head.hidden = !p.label && !language;
  name.textContent = p.label ?? '';
  kind.textContent = language;
  // Without a clipboard it would be a button that does nothing.
  const clipboard = el.ownerDocument.defaultView?.navigator.clipboard;
  copy.hidden = !clipboard;
  copy.onclick = () =>
    void clipboard?.writeText(p.lines.join('\n')).then(
      () => {
        copy.textContent = here.said.textContent = 'Copied';
        clearTimeout(here.timer);
        here.timer = setTimeout(() => {
          copy.textContent = 'Copy';
          here.said.textContent = '';
        }, 2000);
      },
      // The page may not write there. The code is still there to select.
      () => undefined
    );

  const again =
    here.language !== p.language ||
    here.lines.length !== shown.length ||
    shown.some((line, i) => line !== here.lines[i]);
  const tokens = again ? highlight(shown, p.language) : here.tokens;
  code.style.setProperty('--digits', String(String(start + Math.max(0, shown.length - 1)).length));
  while (code.children.length > shown.length) code.lastElementChild?.remove();
  shown.forEach((_, i) => {
    const line = code.children[i] ?? code.appendChild(row());
    const [gutter, said, text] = Array.from(line.children);
    const [number, sign] = Array.from(gutter.children);
    const how = change(i);
    line.toggleAttribute('data-mark', marked(i));
    if (how) line.setAttribute('data-change', how);
    else line.removeAttribute('data-change');
    number.textContent = String(start + i);
    sign.textContent = how === 'add' ? '+' : how === 'remove' ? '\u2212' : '';
    const words = state(start + i, how, marked(i));
    said.textContent = words && words + ': ';
    if (text.firstChild && same(here.tokens[i], tokens[i])) return;
    text.replaceChildren(
      ...tokens[i].map(([type, piece]) => {
        if (!type) return piece;
        const span = element('span', '', piece);
        span.setAttribute('data-token', type);
        return span;
      }),
      // Inside the line, so that a selection copies one line break for each.
      '\n'
    );
  });
  here.lines = shown;
  here.language = p.language;
  here.tokens = tokens;
}

/** A listing in words: what it is, which lines stand out, and the lines. */
export function describeCode(p: CodeItem): string {
  const { shown, marked, change } = read(p);
  const start = p.start ?? 1;
  const count = shown.length === 1 ? '1 line' : shown.length + ' lines';
  const notes = shown.map((_, i) => state(start + i, change(i), marked(i))).filter(Boolean);
  return [[title(p), count, ...notes].join('. ') + '.', ...shown].join('\n');
}
