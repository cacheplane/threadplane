import { breaks, readFormula, relations, sayFormula, sides, stacked, type Mathy } from './formula-math.js';

/** A formula, or the lines of a derivation, as people type them. */
export interface FormulaItem {
  /** Names the formula. */
  readonly label?: string;
  /** One formula on each line. */
  readonly lines: readonly string[];
  /** The position of the line to point out. */
  readonly mark?: number;
}

/** The formula in words, one line for each of its lines. */
export function describeFormula(p: FormulaItem): string {
  const lines = p.lines.map((line, i) => sayFormula(line) + (i === p.mark ? ' (marked)' : ''));
  return (p.label ? p.label + ': ' : '') + lines.join('\n');
}

// MathML, made one element at a time. What a model typed is only ever the
// text of a number, a name or a sign.
const ns = 'http://www.w3.org/1998/Math/MathML';
function math(tag: string, ...inside: (Element | string)[]) {
  const el = document.createElementNS(ns, tag);
  for (const part of inside)
    if (typeof part === 'string') el.textContent = part;
    else el.append(part);
  return el;
}
function space(width: '0.17em' | '0.3em') {
  const el = math('mspace');
  el.setAttribute('width', width);
  return el;
}
/** A sign with no room of its own, such as a degree or the bar of an absolute value. */
function close(sign: string, form?: 'prefix' | 'postfix') {
  const el = math('mo', sign);
  el.setAttribute('lspace', '0');
  el.setAttribute('rspace', '0');
  if (form) el.setAttribute('form', form);
  return el;
}
const one = (parts: Element[]) => (parts.length === 1 ? parts[0] : math('mrow', ...parts));
const wordLike = (n: Mathy | undefined) => !!n && (n.k === 'text' || (n.k === 'id' && n.v.length > 1));

function row(parts: readonly Mathy[]): Element[] {
  return parts.flatMap((part, i) => {
    if (part.k !== 'gap') return draw(part);
    const next = parts[i + 1];
    const before = parts[i - 1];
    // Words need the room of a space. Letters and numbers stand closer.
    return part.tight ? [math('mo', '\u2062')] : [space(wordLike(next) || wordLike(before) ? '0.3em' : '0.17em')];
  });
}
function draw(n: Mathy): Element[] {
  switch (n.k) {
    case 'num':
      return [math('mn', n.v)];
    case 'unit':
      // A unit is set off from its number, and a sign such as a degree is not.
      return n.close ? [math('mtext', n.v)] : [space('0.17em'), math('mtext', n.v)];
    case 'text':
      return [math('mtext', n.v)];
    case 'id': {
      const el = math('mi', n.v);
      // A capital Greek letter stands upright, as in print.
      if (/^[Α-Ω]$/.test(n.v)) el.setAttribute('mathvariant', 'normal');
      return [el];
    }
    case 'op':
      return ['°′!%'.includes(n.v) ? close(n.v, 'postfix') : math('mo', n.v)];
    case 'gap':
      return [];
    case 'row':
      return [math('mrow', ...row(n.c))];
    case 'frac': {
      const el = math('mfrac', one(draw(n.a)), one(draw(n.b)));
      if (n.bar) return [el];
      el.setAttribute('linethickness', '0');
      return [math('mrow', math('mo', '('), el, math('mo', ')'))];
    }
    case 'slash': {
      const sign = n.loose ? math('mo', '/') : close('/');
      if (n.loose) sign.setAttribute('lspace', '0.25em');
      if (n.loose) sign.setAttribute('rspace', '0.25em');
      return [one(draw(n.a)), sign, one(draw(n.b))];
    }
    case 'root':
      return [n.n ? math('mroot', one(draw(n.a)), one(draw(n.n))) : math('msqrt', ...draw(n.a))];
    case 'script': {
      const { sub, sup } = n;
      const prime = sup?.k === 'op' && sup.v === '′';
      const parts = [n.a, sub, sup].flatMap((part) => (part ? [part === sup && prime ? close('′') : one(draw(part))] : []));
      const el = math(sub && sup ? 'msubsup' : n.over ? 'munder' : sub ? 'msub' : 'msup', ...parts);
      // A limit has no sign after it to keep what follows away.
      return n.over ? [el, space('0.17em')] : [el];
    }
    case 'fence': {
      const [open, shut] = n.open === '|' ? [close('|', 'prefix'), close('|', 'postfix')] : [math('mo', n.open), math('mo', n.close)];
      // Brackets grow around a fraction. Around a line of text they would only grow by its descenders.
      if (!stacked(n.a)) for (const el of [open, shut]) el.setAttribute('stretchy', 'false');
      return [math('mrow', open, ...draw(n.a), shut)];
    }
    case 'apply':
      return [...draw(n.f), math('mo', '\u2061'), ...(n.bare ? [space('0.17em')] : []), ...draw(n.a)];
  }
}

/** Some parts of a line as one `math` element, which a browser never breaks. */
function typeset(parts: readonly Mathy[]) {
  const el = math('math', ...row(parts));
  // Fractions get their full size.
  el.setAttribute('displaystyle', 'true');
  // The sign a piece begins with stands between two things, with room on both sides.
  if (el.firstElementChild?.localName === 'mo' && parts.length > 1) el.firstElementChild.setAttribute('form', 'infix');
  return el;
}
/**
 * A side of a line in the pieces a narrow screen may put below each other:
 * each starts with a sign that stands between two things, or after a comma.
 */
function pieces(parts: readonly Mathy[]) {
  const out: Mathy[][] = [[]];
  parts.forEach((part, i) => {
    const sign = part.k === 'op' ? part.v : '';
    if (i && breaks.has(sign) && out[out.length - 1].length) out.push([]);
    out[out.length - 1].push(part);
    if (sign === ',' || sign === ';') out.push([]);
  });
  return out.filter((piece) => piece.length).map(typeset);
}

function element(tag: 'div' | 'span', className: string) {
  const el = document.createElement(tag);
  el.className = className;
  return el;
}
/** What each line was drawn from, so that a line that did not change is left alone. */
const drawn = new WeakMap<Element, string>();

/**
 * A formula can be wider than a phone. It then scrolls in its box and not the
 * page. The box is a tab stop only while there is something to scroll.
 */
function watch(box: HTMLElement) {
  if (typeof ResizeObserver === 'undefined') return;
  const look = () => {
    const over = box.scrollWidth - box.clientWidth;
    box.toggleAttribute('data-more', over - Math.abs(box.scrollLeft) > 1);
    if (over > 1) box.tabIndex = 0;
    else if (document.activeElement !== box) box.removeAttribute('tabindex');
  };
  box.onscroll = look;
  const watcher = new ResizeObserver(look);
  watcher.observe(box);
  if (box.firstElementChild) watcher.observe(box.firstElementChild);
}

/**
 * Draw the formula into an element the caller made, and again on every frame.
 * Each line is typeset from the text the model wrote, and says that text in
 * words to a screen reader that does not read MathML.
 */
export function drawFormula(el: HTMLElement, p: FormulaItem): void {
  let box = el.querySelector<HTMLElement>(':scope > .formula-box');
  if (!box) {
    const caption = element('div', 'formula-label');
    // The box has the name. Said twice it is noise.
    caption.setAttribute('aria-hidden', 'true');
    box = element('div', 'formula-box');
    box.setAttribute('role', 'group');
    box.append(element('div', 'formula-lines'));
    el.replaceChildren(caption, box);
    watch(box);
  }
  const caption = el.firstElementChild as HTMLElement;
  if (caption.textContent !== (p.label ?? '')) caption.textContent = p.label ?? '';
  caption.hidden = !p.label;
  box.setAttribute('aria-label', p.label ?? 'Formula');
  const lines = box.firstElementChild as HTMLElement;
  // One formula runs on like a sentence. Several are set in two columns.
  lines.toggleAttribute('data-flow', p.lines.length === 1);
  while (lines.children.length > p.lines.length) lines.lastElementChild?.remove();
  p.lines.forEach((text, i) => {
    const line = lines.children[i] ?? lines.appendChild(element('div', 'formula-line'));
    if (drawn.get(line) !== text) {
      drawn.set(line, text);
      const [left, right] = sides(readFormula(text));
      const [before, after] = [element('span', 'formula-left'), element('span', 'formula-right')];
      before.append(...pieces(left));
      after.append(...pieces(right));
      // The lines of a derivation line up on their first sign. One without a sign starts where they start.
      const whole = right[0]?.k !== 'op' || !relations.has(right[0].v);
      line.replaceChildren(...(whole ? [after] : [before, after]));
      line.toggleAttribute('data-whole', whole);
      line.setAttribute('role', 'math');
      line.setAttribute('aria-label', sayFormula(text));
    }
    line.toggleAttribute('data-mark', i === p.mark);
    if (i === p.mark) line.setAttribute('aria-current', 'true');
    else line.removeAttribute('aria-current');
  });
}
