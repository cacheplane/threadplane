import { highlight, languageOf, type Token } from './highlight.js';
import { characters } from './text.js';

/** A listing of code, a difference between two versions, or a command line. */
export interface CodeItem {
  /** A file name or a title. */
  readonly label?: string;
  /** As the answer calls it: `py`, `TypeScript`, `bash`. */
  readonly language?: string;
  /** No line has a line break or a tab in it. A very long one is drawn as far as `lineMost`. */
  readonly lines: readonly string[];
  /** The places of the lines to point out, from 1, whatever `start` is. */
  readonly mark?: readonly number[];
  /** The places of the lines that are new. */
  readonly add?: readonly number[];
  /** The places of the lines that are gone. */
  readonly remove?: readonly number[];
  /** The places of the lines to leave out. A gap says how many there are. One that changed or is marked is shown. */
  readonly skip?: readonly number[];
  /** Whether the lines are numbered. Left out, the page decides. */
  readonly numbers?: boolean;
  readonly notes?: readonly (readonly [line: number, text: string])[];
  /** The number of the first line, 1 if left out. A line that is new has no number: see `numbersOf`. */
  readonly start?: number;
}

type Change = '' | 'add' | 'remove';
/** A piece of a line with its color, or the words for what is left out of the line. */
type Piece = readonly [kind: Token[0] | 'more', text: string];
interface Drawn {
  readonly head: HTMLElement;
  readonly name: HTMLElement;
  readonly kind: HTMLElement;
  readonly copy: HTMLButtonElement;
  readonly said: HTMLElement;
  readonly pre: HTMLElement;
  readonly code: HTMLElement;
  /** What the lines were colored from, and the pieces of each. */
  lines: readonly string[];
  language?: string;
  tokens: Piece[][];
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

/** What `diff` and `git` write around the lines of a file, beside the two names of the file. */
const around =
  /^(?:@@+(?: |$)|diff -|index [\da-f]+\.\.|(?:old|new|new file|deleted file) mode \d|(?:dis)?similarity index \d|(?:rename|copy) (?:from|to) |Binary files .* differ$|\\ )/;
/** Whether a line is none of the file. The two names of it follow each other: `--- old` alone is a comment of SQL that is gone. */
const heads = (lines: readonly string[], i: number) =>
  around.test(lines[i]) ||
  (/^--- /.test(lines[i]) && /^\+\+\+ /.test(lines[i + 1] ?? '')) ||
  (/^\+\+\+ /.test(lines[i]) && /^--- /.test(lines[i - 1] ?? ''));

/**
 * A difference as `diff` and `git` write it. The sign of a line goes to the
 * margin. The other lines lose their one space only where every line has a
 * sign or a space, since many answers leave it out. A head has no number.
 */
function unified(lines: readonly string[]): (readonly [Change, string, head?: true])[] {
  const signed = lines.every((line, i) => !line || heads(lines, i) || /^[ +-]/.test(line));
  return lines.map((line, i) =>
    heads(lines, i)
      ? ['', line, true]
      : // The line between two documents of YAML, which many answers write without a space.
      line === '---'
      ? ['', line]
      : line[0] === '+'
      ? ['add', line.slice(1)]
      : line[0] === '-'
      ? ['remove', line.slice(1)]
      : ['', signed ? line.slice(1) : line]
  );
}

/**
 * The number of each line, as the reader has them. In a difference, one that
 * stays or goes has its number in the old version, whatever was added above
 * it. A new line is in no file of the reader yet and has its plus sign alone,
 * so no number is there twice or out of order. A listing without a change
 * counts on.
 */
function numbersOf(p: CodeItem, change: (i: number) => Change, signs?: ReturnType<typeof unified>) {
  let next = p.start ?? 1;
  return p.lines.map((line, i): number | undefined => {
    const how = change(i);
    if (!how && signs?.[i][2]) {
      // The head of a piece says where in the file it is.
      const [, from] = /^@@+ -(\d{1,7})(?:,\d+)? \+\d{1,7}(?!\d)/.exec(line) ?? [];
      if (from) next = Number(from);
      return undefined;
    }
    return how === 'add' ? undefined : next++;
  });
}

/** What each line is, and what is shown of it. */
function read(p: CodeItem) {
  const { look } = languageOf(p.language);
  const signs = look === 'diff' ? unified(p.lines) : undefined;
  const places = (list: readonly number[] = []) => new Set(list);
  const [mark, add, remove, skip] = [places(p.mark), places(p.add), places(p.remove), places(p.skip)];
  const marked = (i: number) => mark.has(i + 1);
  const change = (i: number): Change =>
    add.has(i + 1) ? 'add' : remove.has(i + 1) ? 'remove' : signs?.[i][0] ?? '';
  const annotations = new Map(p.notes);
  const left = (i: number) => skip.has(i + 1) && !change(i) && !marked(i) && !annotations.has(i + 1);
  /** How many lines are left out from here on: 0 for a line that is shown, and nothing for one a gap before it counts. */
  const gap = (i: number) => {
    if (!left(i)) return 0;
    if (i && left(i - 1)) return undefined;
    let end = i;
    while (end < p.lines.length && left(end)) end++;
    return end - i;
  };
  return {
    look,
    shown: signs ? signs.map(([, text]) => text) : p.lines,
    numbers: numbersOf(p, change, signs),
    marked,
    annotations,
    change,
    gap,
  };
}
/**
 * The most characters of one line on the page. The rest of a longer one, such
 * as a key or a file in one line, is left out with a word on how much it is.
 * What the reader copies with the button is the whole. A rest shorter than
 * `lineSpare` is drawn, as the words for it would take the same room.
 */
export const lineMost = 600;
const lineSpare = 40;
/** The pieces of a line as they are drawn, and what is left out of it. */
function drawnOf(tokens: Piece[]): Piece[] {
  const line = tokens.map(([, text]) => text).join('');
  if (line.length <= lineMost + lineSpare) return tokens;
  let end = 0;
  // Whole characters only, such as a family emoji.
  for (const c of characters(line)) {
    if (end + c.length > lineMost) break;
    end += c.length;
  }
  const rest = Array.from(line.slice(end)).length.toLocaleString('en-US');
  const shown: Piece[] = [];
  let from = 0;
  for (const [kind, text] of tokens) {
    if (from < end) shown.push([kind, text.slice(0, end - from)]);
    from += text.length;
  }
  return [...shown, ['more', `\u2026 ${rest} characters not shown`]];
}
const leftOut = (count: number) => (count === 1 ? '1 line' : count + ' lines') + ' not shown';

const words: Record<Change, string> = { '': '', add: 'Added', remove: 'Removed' };
/** "Line 4, removed, marked", "Added line", or nothing for a line like any other. */
function state(number: number | undefined, change: Change, marked: boolean) {
  if (!change && !marked) return '';
  const line = number !== undefined ? 'Line ' + number : change ? words[change] + ' line' : 'Line';
  return [line, number === undefined ? '' : words[change].toLowerCase(), marked ? 'marked' : ''].filter(Boolean).join(', ');
}

/** "main.py, Python code", for a reader who cannot see it. */
function title(p: CodeItem) {
  const { name, look } = languageOf(p.language);
  // "Terminal" and "Diff" say what they are.
  const kind = name ? name + (look ? '' : ' code') : p.label ? '' : 'Code';
  return [p.label, kind].filter(Boolean).join(', ');
}

/** How much further in than the line itself what goes on below starts, and the most it is in all. */
const [further, furthest] = [2, 12];
/** A word up to this long has room on a line of its own on any page. A longer one has to break. */
const longWord = 20;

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
  const pre = element('pre');
  pre.dir = 'ltr';
  const code = element('code');
  pre.append(code);
  el.classList.add('listing');
  el.replaceChildren(head, pre);
  return { head, name, kind, copy, said, pre, code, lines: [], tokens: [] };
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

const same = (a: Piece[] | undefined, b: Piece[]) =>
  !!a && a.length === b.length && a.every(([kind, text], i) => kind === b[i][0] && text === b[i][1]);

/**
 * Draw a listing into `el`, which the caller made and keeps. Lines stay the
 * elements they are from frame to frame, so a
 * selection in a line that did not change survives a new mark.
 */
export function drawCode(el: HTMLElement, p: CodeItem): void {
  let at = drawn.get(el);
  if (!at || at.pre.parentElement !== el) drawn.set(el, (at = build(el)));
  const here = at;
  const { head, name, kind, copy, code } = here;
  const { look, shown, numbers, marked, change, gap, annotations } = read(p);
  const language = languageOf(p.language).name;
  const terminal = look === 'terminal';
  // One line, or what a command printed, is not found by its number.
  const numbered = (p.numbers ?? (!terminal && (shown.length > 1 || p.start !== undefined))) && numbers.some((n) => n !== undefined);
  const diff = shown.some((_, i) => change(i));

  if (terminal) el.setAttribute('data-look', 'terminal');
  else el.removeAttribute('data-look');
  el.toggleAttribute('data-numbers', numbered);
  el.toggleAttribute('data-diff', diff);

  name.textContent = p.label ?? '';
  kind.textContent = language;
  // Without a clipboard it would be a button that does nothing.
  const clipboard = el.ownerDocument.defaultView?.navigator.clipboard;
  copy.hidden = !clipboard;
  // A line too long to show whole can still be copied whole, with a name or without.
  head.hidden = !p.label && !language && !clipboard;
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
  const tokens = again ? highlight(shown, p.language).map(drawnOf) : here.tokens;
  code.style.setProperty('--digits', String(String(Math.max(0, ...numbers.map((n) => n ?? 0))).length));
  while (code.children.length > shown.length) code.lastElementChild?.remove();
  shown.forEach((_, i) => {
    const line = code.children[i] ?? code.appendChild(row());
    const [gutter, said, text, previousNote] = Array.from(line.children);
    const note = annotations.get(i + 1);
    if (!note) previousNote?.remove();
    else {
      const explanation = previousNote ?? line.appendChild(element('span', 'listing-note'));
      explanation.setAttribute('dir', 'auto');
      if (explanation.textContent !== note) explanation.textContent = note;
    }
    const [number, sign] = Array.from(gutter.children);
    const how = change(i);
    const skipped = gap(i);
    const wasGap = line.hasAttribute('data-gap');
    line.toggleAttribute('data-gap', !!skipped);
    line.toggleAttribute('hidden', skipped === undefined);
    line.toggleAttribute('data-mark', marked(i));
    if (how) line.setAttribute('data-change', how);
    else line.removeAttribute('data-change');
    if (skipped) {
      number.textContent = '\u22ee';
      sign.textContent = said.textContent = '';
      text.removeAttribute('data-split');
      return text.replaceChildren(leftOut(skipped));
    }
    number.textContent = String(numbers[i] ?? '');
    sign.textContent = how === 'add' ? '+' : how === 'remove' ? '\u2212' : '';
    const words = state(numbers[i], how, marked(i));
    said.textContent = words && words + ': ';
    if (!wasGap && text.firstChild && same(here.tokens[i], tokens[i])) return;
    // A line too long for the page goes on below, further in than it starts.
    const [, indent, word] = /^( *)(\S*)/.exec(shown[i]) as RegExpExecArray;
    (text as HTMLElement).style.setProperty('--hang', Math.min(indent.length + further, furthest) + 'ch');
    text.toggleAttribute('data-split', !!indent && word.length > longWord);
    text.replaceChildren(
      ...tokens[i].map(([type, piece]) => {
        if (!type) return piece;
        const span = element('span', '', piece);
        span.setAttribute('data-token', type);
        // `--name` is not to break after its hyphens.
        if (type === 'flag' && piece.length <= longWord) span.setAttribute('data-whole', '');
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
  const { shown, numbers, marked, change, gap, annotations } = read(p);
  const count = shown.length === 1 ? '1 line' : shown.length + ' lines';
  let last: number | undefined;
  // New lines have no number, so a run of them is said by the line it comes after.
  const notes = shown.flatMap((_, i) => {
    last = numbers[i] ?? last;
    if (change(i) !== 'add') return state(numbers[i], change(i), marked(i)) || [];
    const alike = (k: number) => change(k) === 'add' && marked(k) === marked(i);
    if (i && alike(i - 1)) return [];
    let end = i;
    while (end < shown.length && alike(end)) end++;
    const next = numbers.find((n) => n !== undefined);
    const where = last !== undefined ? ' after line ' + last : next !== undefined ? ' before line ' + next : '';
    return (end - i === 1 ? '1 line' : end - i + ' lines') + ' added' + where + (marked(i) ? ', marked' : '');
  });
  const listed = shown.flatMap((line, i) => {
    const skipped = gap(i);
    if (skipped !== 0) return skipped ? [`(${leftOut(skipped)})`] : [];
    const note = annotations.get(i + 1);
    return [drawnOf([['', line]]).map(([, text]) => text).join(' '), ...(note ? ['  ↳ ' + note] : [])];
  });
  return [[title(p), count, ...notes].join('. ') + '.', ...listed].join('\n');
}
