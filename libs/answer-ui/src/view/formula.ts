import { fitTogether, type Turns } from './label-room.js';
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
/** A bracket that was opened, so that a long line may go on below inside it. */
interface Edge {
  readonly k: 'edge';
  readonly v: string;
  readonly open: boolean;
  /** It stands beside a fraction and grows with it. */
  readonly tall: boolean;
}
/** A place between two words where a line may go on below. */
interface Rest {
  readonly k: 'rest';
}
type Bit = Mathy | Edge | Rest;
/**
 * Where a line may go on below. `open` is before the signs between its parts,
 * `deep` also inside brackets, and `flat` also between words, beside a
 * division, which then stays on the line, and inside a root.
 */
type Broken = 'open' | 'deep' | 'flat';
const wordLike = (n: Bit | undefined) => !!n && (n.k === 'text' || (n.k === 'id' && n.v.length > 1));

function row(parts: readonly Bit[]): Element[] {
  return parts.flatMap((part, i) => {
    if (part.k === 'edge') {
      const sign = part.v === '|' ? close('|', part.open ? 'prefix' : 'postfix') : math('mo', part.v);
      sign.setAttribute('form', part.open ? 'prefix' : 'postfix');
      if (!part.tall) sign.setAttribute('stretchy', 'false');
      return [sign];
    }
    if (part.k === 'rest') return [];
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
function typeset(parts: readonly Bit[]) {
  const el = math('math', ...row(parts));
  // Fractions get their full size.
  el.setAttribute('displaystyle', 'true');
  // The sign a piece begins with stands between two things, with room on both sides.
  if (el.firstElementChild?.localName === 'mo' && parts.length > 1 && parts[0].k !== 'edge') el.firstElementChild.setAttribute('form', 'infix');
  return el;
}
/** The signs a line of its kind may break before. */
const breaking = (sign: string, how: Broken) => breaks.has(sign) || (how === 'flat' && sign === '/');
/**
 * The parts of a line with its brackets opened, and its divisions that stay
 * on the line, so that a line too long for the page can also go on below
 * inside them. A bracket keeps what is raised on it.
 */
function opened(parts: readonly Mathy[], how: Broken): Bit[] {
  const flat = how === 'flat';
  return parts.flatMap((part): Bit[] => {
    if (flat && part.k === 'text' && part.v.includes(' '))
      return part.v.split(' ').flatMap((word, i, all): Bit[] =>
        i < all.length - 1 ? [{ k: 'text', v: word + '\u00a0' }, { k: 'rest' }] : [{ k: 'text', v: word }]
      );
    // What was over or under a bar has brackets again.
    const beside = (n: Mathy): Bit[] => opened([n.k === 'row' ? { k: 'fence', open: '(', close: ')', a: n } : n], how);
    if (flat && part.k === 'root' && !part.n && part.a.k === 'row') return [{ k: 'op', v: '√' }, ...beside(part.a)];
    if (flat && part.k === 'frac' && part.bar) return [...beside(part.a), { k: 'op', v: '/' }, ...beside(part.b)];
    if (part.k === 'slash' && (flat || part.a.k === 'row'))
      return [...opened(part.a.k === 'row' ? part.a.c : [part.a], how), { k: 'op', v: '/' }, ...opened([part.b], how)];
    const called = part.k === 'apply' && !part.bare ? part : undefined;
    const raised = part.k === 'script' && !part.over ? part : undefined;
    const fence = called?.a ?? raised?.a ?? part;
    if (fence.k !== 'fence' || !fence.open || !fence.close) return [part];
    const inner = opened(fence.a.k === 'row' ? fence.a.c : [fence.a], how);
    // With nowhere to break inside, it is better left whole.
    if (!inner.some((bit, i) => bit.k === 'rest' || (i && bit.k === 'op' && breaking(bit.v, how)))) return [part];
    const tall = !flat && stacked(fence.a) > 0;
    return [
      ...(called ? [called.f, { k: 'gap', tight: true } as const] : []),
      { k: 'edge', v: fence.open, open: true, tall },
      ...inner,
      { k: 'edge', v: fence.close, open: false, tall },
      // What was raised on the bracket stands after it, on nothing.
      ...(raised ? [{ ...raised, a: { k: 'row', c: [] } } as const] : []),
    ];
  });
}
/**
 * A side of a line in the pieces a narrow screen may put below each other:
 * each starts with a sign that stands between two things, or after a comma.
 */
function pieces(parts: readonly Mathy[], how: Broken) {
  const out: Bit[][] = [[]];
  const bits = how === 'open' ? parts : opened(parts, how);
  bits.forEach((part, i) => {
    const sign = part.k === 'op' ? part.v : '';
    const last = out[out.length - 1];
    // A bracket that closes stays with what it closes, also after a comma.
    if (part.k === 'edge' && !part.open && !last.length && out.length > 1) out.pop();
    // Nothing is left alone with the bracket that opens it.
    else if (i && breaking(sign, how) && last.some((bit) => bit.k !== 'edge' || !bit.open)) out.push([]);
    out[out.length - 1].push(part);
    if (sign === ',' || sign === ';' || part.k === 'rest') out.push([]);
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
/** The width each box was last fitted to. */
const fitted = new WeakMap<Element, number>();
/** The smallest a line is set, as a share of its size, to stay on the page. */
const smallest = 0.8;

/**
 * Typeset one line from its text. `run` sets it as one run of pieces, with no
 * column for what is before its first sign.
 */
function set(line: HTMLElement, text: string, run = false, how: Broken = 'open') {
  const [left, right] = sides(readFormula(text));
  const [before, after] = [element('span', 'formula-left'), element('span', 'formula-right')];
  (run ? after : before).append(...pieces(left, how));
  after.append(...pieces(right, how));
  // The lines of a derivation line up on their first sign. One without a sign starts where they start.
  const whole = run || right[0]?.k !== 'op' || !relations.has(right[0].v);
  line.replaceChildren(...(whole ? [after] : [before, after]));
  line.toggleAttribute('data-whole', whole);
  line.toggleAttribute('data-run', run);
}

/**
 * Keep every line on the page. The lines of a derivation line up on their
 * first sign, which leaves a line with much before that sign no room after
 * it, and a long product in brackets has no sign to break before. Such a
 * line is set as one run and broken inside its brackets too, and at last
 * between its words. A formula that is only a little too wide is set a little
 * smaller instead, all its lines alike. Only what is still too wide after
 * that scrolls. It takes turns with the others of its answer.
 */
function* fit(box: HTMLElement): Turns {
  const lines = box.firstElementChild as HTMLElement;
  yield;
  const [room, moved] = [lines.clientWidth, box.scrollLeft];
  fitted.set(box, box.clientWidth);
  yield;
  // Not on a page yet, or one that lays nothing out.
  if (!room) return;
  if (moved) box.scrollLeft = 0;
  const all = Array.from(lines.children) as HTMLElement[];
  const again = (line: HTMLElement, run: boolean, how?: Broken) => set(line, drawn.get(line) ?? '', run, how);
  // Each starts again as it is set best. The room may have grown.
  lines.style.removeProperty('--formula-scale');
  for (const line of all) if (line.hasAttribute('data-run')) again(line, false);
  // What is before the sign takes its width from every line. One that takes much of it is no column to line up on.
  for (const line of all) {
    const before = line.querySelector('.formula-left');
    if (!before) continue;
    yield;
    const large = before.getBoundingClientRect().width > room * 0.4;
    yield;
    if (large) again(line, true);
  }
  yield;
  const end = lines.getBoundingClientRect().right;
  /** The share of its size at which the widest piece of a line ends where the line does. */
  const share = (line: Element) => {
    let least = 1;
    for (const piece of Array.from(line.querySelectorAll('math'))) {
      const { left, right, width } = piece.getBoundingClientRect();
      if (width > 0 && right > end + 0.5) least = Math.min(least, Math.max(0, end - left) / width);
    }
    return least;
  };
  let scale = 1;
  for (const line of all) {
    let needs = share(line);
    if (needs >= 1) continue;
    for (const how of ['deep', 'flat'] as const) {
      if (needs >= smallest) break;
      yield;
      again(line, true, how);
      yield;
      needs = share(line);
    }
    // A hair less, so that rounding never leaves it a pixel over.
    if (needs < 1) scale = Math.min(scale, Math.max(smallest, Math.floor(needs * 100 - 1) / 100));
  }
  yield;
  if (scale < 1) lines.style.setProperty('--formula-scale', String(scale));
  yield;
  const over = overOf(box);
  yield;
  showOver(box, over);
}

/** How much wider the formula is than its box, and how much of that is to come. */
const overOf = (box: HTMLElement) => {
  const over = box.scrollWidth - box.clientWidth;
  return [over, over - Math.abs(box.scrollLeft)] as const;
};
/** What is still too wide scrolls in its box and not the page. The box is a tab stop only while there is something to scroll. */
function showOver(box: HTMLElement, [over, more]: ReturnType<typeof overOf>) {
  box.toggleAttribute('data-more', more > 1);
  if (over > 1) {
    if (box.getAttribute('tabindex') !== '0') box.tabIndex = 0;
  } else if (document.activeElement !== box) box.removeAttribute('tabindex');
}

/** Look again when a person scrolls it, or when its own size changes, as with a font that comes late. */
function watch(box: HTMLElement) {
  if (typeof ResizeObserver === 'undefined') return;
  const look = () => {
    // For another width it is fitted first, and looked at then.
    if (fitted.get(box) === box.clientWidth) showOver(box, overOf(box));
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
  let changed = lines.children.length !== p.lines.length;
  while (lines.children.length > p.lines.length) lines.lastElementChild?.remove();
  p.lines.forEach((text, i) => {
    const line = (lines.children[i] ?? lines.appendChild(element('div', 'formula-line'))) as HTMLElement;
    if (drawn.get(line) !== text) {
      drawn.set(line, text);
      set(line, text);
      line.setAttribute('role', 'math');
      line.setAttribute('aria-label', sayFormula(text));
      changed = true;
    }
    line.toggleAttribute('data-mark', i === p.mark);
    if (i === p.mark) line.setAttribute('aria-current', 'true');
    else line.removeAttribute('aria-current');
  });
  // A mark alone moves nothing.
  if (changed) fitTogether(box, () => fit(box));
}
