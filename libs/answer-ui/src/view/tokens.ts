import type { Paint } from '../api.js';

/** A theme color by name, or the real color of a thing. */
export type TokenPaint = Paint | 'good' | 'warn' | 'bad' | 'info';
/** A piece of a string, what it means, and a color for pieces that belong together. */
export type TokenPart = readonly [text: string, meaning: string, paint?: TokenPaint];
/** A string taken apart: a weather report, a pattern, a command and its flags. */
export interface TokensItem {
  readonly label?: string;
  /** In reading order. One without a meaning is a separator or a literal. */
  readonly parts: readonly TokenPart[];
  /** The place of the part to point out, from 0. */
  readonly mark?: number;
  /** The person can move the mark. */
  readonly scrub?: true;
}

const themed = /^(?:ink|muted|signal|tint|paper|good|warn|bad|info)$/;
const own = /^#[0-9a-f]{6}$/;

// Only the host creates markup. Parts and meanings are text.
function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const el = document.createElement(tag);
  el.className = className;
  if (text) el.textContent = text;
  return el;
}
/** A theme color by its name, and a color of the answer's own as a number the style sheet mixes. */
function paint(el: HTMLElement, color?: string) {
  const mine = color !== undefined && own.test(color);
  if (color !== undefined && (mine || themed.test(color)))
    el.setAttribute('data-paint', mine ? 'own' : color);
  else el.removeAttribute('data-paint');
  if (mine) el.style.setProperty('--paint', color);
  else el.style.removeProperty('--paint');
}
const write = (el: Element, text: string) => {
  if (el.textContent !== text) el.textContent = text;
};

/**
 * A chip in use that is switched off stays where the person is, and does
 * nothing. A browser would send the focus back to the top of the page.
 */
function disable(button: HTMLButtonElement, off: boolean) {
  const used = off && button.ownerDocument.activeElement === button;
  button.disabled = off && !used;
  button.onblur = used ? () => disable(button, true) : null;
  if (used) button.setAttribute('aria-disabled', 'true');
  else button.removeAttribute('aria-disabled');
}

/**
 * Draw the parts into `el`, which the caller made and keeps. With `act.mark`
 * and an item that says the mark can move, each part with a meaning is a
 * button and the meaning of the marked one is below. Without them every
 * meaning is listed.
 */
export function drawTokens(
  el: HTMLElement,
  p: TokensItem,
  act?: { mark?(at: number): void },
  options?: { disabled?: boolean }
): void {
  const { parts, mark } = p;
  const move = p.scrub ? act?.mark : undefined;
  const off = !!options?.disabled;
  if (el.children.length !== 4 || !el.classList.contains('tokens')) {
    el.classList.add('tokens');
    const row = element('div', 'tokens-row');
    // The string reads from left to right on every page, and so do the arrow keys.
    row.dir = 'ltr';
    const now = element('div', 'tokens-now');
    now.setAttribute('aria-live', 'polite');
    now.setAttribute('aria-atomic', 'true');
    now.append(element('b'), element('span'));
    // As tall as the longest meaning, so the page below stands still.
    const room = element('div', 'tokens-room');
    room.setAttribute('aria-hidden', 'true');
    room.append(element('b'), element('span'));
    const meaning = element('div', 'tokens-meaning');
    meaning.append(now, room);
    el.replaceChildren(element('div', 'tokens-name'), row, meaning, element('dl', 'tokens-list'));
  }
  const [name, row, meaning, list] = Array.from(el.children) as HTMLElement[];
  write(name, p.label ?? '');
  name.hidden = !p.label;
  // The row says the name itself where it is a set of buttons.
  if (move) name.setAttribute('aria-hidden', 'true');
  else name.removeAttribute('aria-hidden');
  for (const [key, value] of [
    ['role', 'toolbar'],
    ['aria-label', p.label ?? 'Parts'],
  ])
    if (move) row.setAttribute(key, value);
    else row.removeAttribute(key);

  while (row.children.length > parts.length) row.lastElementChild?.remove();
  const chips = parts.map(([text, means, color], i) => {
    const tag = move && means ? 'button' : 'span';
    let chip = row.children[i] as HTMLElement | undefined;
    if (chip?.localName !== tag) {
      const made = element(tag, 'token');
      if (chip) chip.replaceWith(made);
      else row.append(made);
      chip = made;
    }
    write(chip, text);
    chip.hidden = !text;
    chip.toggleAttribute('data-plain', !means);
    chip.toggleAttribute('data-mark', !move && i === mark);
    paint(chip, color);
    return chip;
  });
  const buttons = chips.filter((chip): chip is HTMLButtonElement => chip instanceof HTMLButtonElement);
  const active = el.ownerDocument.activeElement;
  // One tab stop: where the person is, the marked part, or the first.
  const stop =
    buttons.find((button) => button === active) ??
    buttons.find((button) => button === chips[mark ?? -1]) ??
    buttons[0];
  const go = (button: HTMLButtonElement) => {
    button.focus();
    const at = chips.indexOf(button);
    if (!off && at !== mark) move?.(at);
  };
  for (const button of buttons) {
    button.type = 'button';
    button.tabIndex = button === stop ? 0 : -1;
    button.setAttribute('aria-pressed', String(button === chips[mark ?? -1]));
    disable(button, off);
    button.onclick = () => go(button);
  }
  row.onkeydown = (e) => {
    const from = buttons.indexOf(e.target as HTMLButtonElement);
    const to =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? from + 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
        ? from - 1
        : e.key === 'Home'
        ? 0
        : e.key === 'End'
        ? buttons.length - 1
        : -1;
    if (from < 0 || to < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (buttons[to]) go(buttons[to]);
  };

  meaning.hidden = !move;
  list.hidden = !!move;
  if (move) {
    const [now, room] = Array.from(meaning.children);
    const [text = '', means = ''] = parts[mark ?? -1] ?? [];
    write(now.children[0], text);
    write(now.children[1], means);
    const longest = parts.reduce<TokenPart>((a, b) => (b[1].length > a[1].length ? b : a), ['', '']);
    write(room.children[0], longest[0]);
    write(room.children[1], longest[1]);
    list.replaceChildren();
    return;
  }
  const told = parts.map((part, i) => [part, i] as const).filter(([[text, means]]) => text && means);
  while (list.children.length > told.length) list.lastElementChild?.remove();
  told.forEach(([[text, means, color], i], at) => {
    let entry = list.children[at];
    if (!entry) {
      entry = element('div');
      const term = element('dt');
      term.dir = 'ltr';
      term.append(element('span', 'token'));
      entry.append(term, element('dd'));
      list.append(entry);
    }
    const [term, said] = Array.from(entry.children);
    entry.toggleAttribute('data-mark', i === mark);
    if (i === mark) term.setAttribute('aria-current', 'true');
    else term.removeAttribute('aria-current');
    write(term.children[0], text);
    paint(term.children[0] as HTMLElement, color);
    write(said, means);
  });
}

/** The string, then each part with its meaning, and the part that is marked. */
export function describeTokens(p: TokensItem): string {
  const shown = p.parts.filter(([text]) => text);
  const marked = p.parts[p.mark ?? -1]?.[0];
  return [
    (p.label ? p.label + ': ' : '') + shown.map(([text]) => text).join(' '),
    ...shown.filter(([, means]) => means).map(([text, means]) => text + ': ' + means),
    ...(marked ? ['Marked: ' + marked] : []),
  ]
    .filter(Boolean)
    .join('\n');
}
