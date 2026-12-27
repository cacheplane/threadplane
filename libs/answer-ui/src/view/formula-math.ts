// A formula as people type it, read into a tree. The renderer draws the tree
// and the same tree says it in words. Nothing here is refused: what cannot be
// read stays in the tree as the text it is.

/** One part of a formula. */
export type Mathy =
  | { readonly k: 'num'; readonly v: string }
  /** What a number is counted in. `close` is for a sign that touches it. */
  | { readonly k: 'unit'; readonly v: string; readonly close: boolean }
  /** A letter or a name. `fn` is a named function. */
  | { readonly k: 'id'; readonly v: string; readonly fn?: true }
  | { readonly k: 'text'; readonly v: string }
  | { readonly k: 'op'; readonly v: string }
  /** Two things side by side, which is a product. */
  | { readonly k: 'gap'; readonly tight: boolean }
  | { readonly k: 'row'; readonly c: readonly Mathy[] }
  /** One thing over another. Without a bar it is a binomial. */
  | { readonly k: 'frac'; readonly a: Mathy; readonly b: Mathy; readonly bar: boolean }
  /** A division that stays on the line. `loose` has words beside it, and room. */
  | { readonly k: 'slash'; readonly a: Mathy; readonly b: Mathy; readonly loose: boolean }
  | { readonly k: 'root'; readonly a: Mathy; readonly n?: Mathy }
  /** `over` puts what is lowered below a limit. */
  | { readonly k: 'script'; readonly a: Mathy; readonly sub?: Mathy; readonly sup?: Mathy; readonly over?: true }
  | { readonly k: 'fence'; readonly open: string; readonly close: string; readonly a: Mathy }
  /** A function and what it is of. `bare` has no parentheses. */
  | { readonly k: 'apply'; readonly f: Mathy; readonly a: Mathy; readonly bare: boolean };

interface Token {
  readonly k: 'num' | 'unit' | 'id' | 'text' | 'op' | 'open' | 'close' | 'sub' | 'sup' | 'raised' | 'lowered' | 'half' | 'cmd';
  readonly v: string;
  /** There was a space before it. */
  readonly sp: boolean;
}

/** A table with no names of its own, so that `constructor` is a word like any other. */
const table = <T>(entries: Record<string, T>): Record<string, T> => Object.assign(Object.create(null), entries);

const greek = table({
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η',
  theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο',
  pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  infty: '∞', infinity: '∞', inf: '∞', partial: '∂', nabla: '∇', ell: 'ℓ', hbar: 'ℏ',
});
/** What a LaTeX command stands for. */
const signs = table({
  cdot: '·', times: '×', div: '÷', pm: '±', mp: '∓', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠',
  approx: '≈', sim: '∼', simeq: '≃', cong: '≅', equiv: '≡', propto: '∝', to: '→', rightarrow: '→',
  Rightarrow: '⇒', implies: '⇒', leftarrow: '←', gets: '←', leftrightarrow: '↔', Leftrightarrow: '⇔', iff: '⇔',
  ldots: '…', dots: '…', cdots: '⋯', in: '∈', notin: '∉', cup: '∪', cap: '∩', forall: '∀', exists: '∃',
  ll: '≪', gg: '≫', deg: '°', circ: '°', prime: '′', sum: '∑', prod: '∏', int: '∫', neg: '¬',
});
/** The commands that also count without their backslash, which a JavaScript string eats. */
const bare = new Set(['cdot', 'times', 'approx', 'leq', 'geq', 'neq', 'le', 'ge', 'pm', 'ldots', 'cdots', 'equiv', 'propto']);
const brackets = table<[kind: 'open' | 'close', sign: string]>({
  lfloor: ['open', '⌊'], rfloor: ['close', '⌋'], lceil: ['open', '⌈'], rceil: ['close', '⌉'],
  langle: ['open', '⟨'], rangle: ['close', '⟩'], lbrace: ['open', '{'], rbrace: ['close', '}'],
  lvert: ['open', '|'], rvert: ['close', '|'],
});
/** Commands that say how to draw, which the host decides. */
const styling = new Set([
  'left', 'right', 'big', 'Big', 'bigg', 'Bigg', 'bigl', 'bigr', 'Bigl', 'Bigr', 'displaystyle', 'textstyle',
  'limits', 'nolimits', 'mathbf', 'mathit', 'mathbb', 'mathcal', 'mathsf', 'boldsymbol', 'bm', 'quad', 'qquad',
  'space', 'nonumber', 'tfrac',
]);
const worded = new Set(['text', 'textrm', 'mathrm', 'operatorname', 'mbox', 'textit', 'textbf', 'textnormal']);
const fns = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'asin', 'acos', 'atan', 'atan2', 'arcsin', 'arccos', 'arctan',
  'sinh', 'cosh', 'tanh', 'log', 'ln', 'lg', 'exp', 'min', 'max', 'gcd', 'lcm', 'mod', 'det', 'lim', 'sgn',
  'abs', 'floor', 'ceil', 'round', 'sqrt', 'cbrt', 'binom', 'frac',
]);
const closers = table({ '(': ')', '[': ']', '{': '}', '⌊': '⌋', '⌈': '⌉', '⟨': '⟩', '|': '|', '': '' });
/** Operators of several characters, the longest first, and of one. */
const long: readonly [string, string][] = [
  ['<=>', '⇔'], ['<->', '↔'], ['...', '…'], ['->', '→'], ['=>', '⇒'], ['<=', '≤'], ['>=', '≥'], ['!=', '≠'],
  ['~=', '≈'], ['~~', '≈'], ['==', '=='], [':=', ':='], ['+-', '±'], ['-+', '∓'], ['<<', '<<'], ['>>', '>>'],
  ['&&', '&&'], ['||', '||'],
];
const short = table({
  '-': '−', '–': '−', '—': '−', '⋅': '·', '∙': '·', '•': '·', '~': '∼', "'": '′', '’': '′', '∗': '*',
});
const single = '+−=<>,;:!%°/÷×·*≈≠≤≥±∓→⇒←↔⇔∝≡∼≃≅∈∉∪∩∀∃≪≫…⋯√∛∑∏∫′|¬&';
const raised = '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿⁱ';
const lowered = '₀₁₂₃₄₅₆₇₈₉₊₋ₙᵢⱼₖ';
const plain = { raised: '0123456789+−ni', lowered: '0123456789+−nijk' };
const halves = table({ '½': '1/2', '⅓': '1/3', '⅔': '2/3', '¼': '1/4', '¾': '3/4', '⅕': '1/5', '⅛': '1/8' });

const unitNames =
  'knots?|kts?|feet|ft|fpm|nmi?|NM|sm|SM|miles?|mi|km|cm|mm|inHg|hPa|kPa|Pa|mbar|mb|psi|kg|lbs?|lbf|oz|gal|hours?|hrs?|minutes?|mins?|seconds?|secs?|ms|μs|ns|kHz|MHz|GHz|Hz|degrees?|deg|rad|mph|kph|kmh|fps|rpm|[kKMGT]i?B|bytes?|bits?|bps|kW|hp|°[CFK]?|[msghKNWVALJ]';
const oneUnit = `(?:${unitNames})(?:\\^-?\\d|[²³])?`;
const unit = new RegExp(`^( ?)(${oneUnit}(?:[/·⋅*]${oneUnit})*)(?![\\p{L}\\p{N}_(^])`, 'u');
/** A lone letter is a unit only where nothing but an operator follows it. */
const lone = /^[msghKNWVALJ]$/;
const after = /^\s*(?:$|[),;=+\-−×·*\]])/;

/** Backslashes that JavaScript took for a tab, a form feed and the like. */
const restored = (text: string) =>
  text
    .replace(/\t(?=[a-zA-Z])/g, '\\t')
    .replace(/\f/g, '\\f')
    .replace(/\v/g, '\\v')
    .replaceAll('\b', '\\b')
    .replace(/\r(?=[a-zA-Z])/g, '\\r');
/** Without the dollar signs or brackets that LaTeX puts around a formula. */
const unwrapped = (text: string) => {
  const inner = /^\s*(\$\$?|\\\(|\\\[)([\s\S]*?)(\$\$?|\\\)|\\\])\s*$/.exec(text);
  return inner ? inner[2] : text;
};

/** Words with a hyphen between them, such as `long-term`. */
const hyphened = /^[\p{L}]{2,}(?:-[\p{L}]{2,})+(?![\p{L}\p{N}_(^])/u;

function tokens(text: string): Token[] {
  const out: Token[] = [];
  // Where the signs of a formula have spaces round them, a hyphen without them
  // belongs to its word. Where none has, it is the minus it looks like.
  const spaced = /\s[=+*/×·÷−-]\s/.test(text);
  /** For each bracket that is open, whether it holds the arguments of a call. */
  const calls: boolean[] = [];
  let sp = false;
  let i = 0;
  /** Where the last sign is that nothing here knows. */
  let unknown = -1;
  const push = (k: Token['k'], v: string) => {
    out.push({ k, v, sp });
    sp = false;
  };
  /** The words between braces or parentheses, as they are. */
  const within = (open: string, close: string) => {
    let depth = 0;
    for (let j = i; j < text.length; j++) {
      if (text[j] === open) depth++;
      else if (text[j] === close && !--depth) {
        const words = text.slice(i + 1, j);
        i = j + 1;
        return words;
      }
    }
    const words = text.slice(i + 1);
    i = text.length;
    return words;
  };
  while (i < text.length) {
    const rest = text.slice(i);
    const last = out.at(-1);
    let m: RegExpExecArray | null;
    if ((m = /^[\s\p{Cc}]+/u.exec(rest))) {
      sp = true;
      i += m[0].length;
    } else if ((m = /^\\{1,2}([A-Za-z]+)/.exec(rest))) {
      i += m[0].length;
      const name = m[1];
      const bracket = brackets[name];
      if (worded.has(name) && text[i] === '{') push('text', within('{', '}').trim());
      else if (styling.has(name)) sp = true;
      else if (bracket) push(...bracket);
      else if (['frac', 'dfrac', 'binom', 'dbinom', 'tbinom', 'sqrt'].includes(name)) push('cmd', name.replace(/^[dt](?=frac|binom)/, ''));
      // A degree is written as a small raised circle.
      else if (name === 'circ' && last?.k === 'sup') out[out.length - 1] = { k: 'op', v: '°', sp: false };
      else if (signs[name]) push('op', signs[name]);
      else push('id', name);
    } else if ((m = /^\\(.?)/.exec(rest))) {
      i += m[0].length;
      const sign = m[1];
      if (sign === '{' || sign === '}') push(sign === '{' ? 'open' : 'close', sign);
      else if (!sign || ',;:! \\'.includes(sign)) sp = true;
      else push('text', sign);
    } else if (
      (m = (!calls.at(-1) && /^[1-9]\d{0,2}(?:,\d{3})+(?![\d,])(?:\.\d+)?/.exec(rest)) ||
        /^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest))
    ) {
      i += m[0].length;
      push('num', m[0]);
      const counted = unit.exec(text.slice(i));
      if (!counted) continue;
      const [all, space, name] = counted;
      // 2m is twice m, and 2nm twice n times m. Other units need no space.
      if (lone.test(name) ? !(space && after.test(text.slice(i + all.length))) : !space && name === 'nm') continue;
      i += all.length;
      out.push({
        k: 'unit',
        v: name.replace(/\^-?\d/g, (power) => (power.length > 2 ? '⁻' : '') + raised[Number(power.at(-1))]).replace(/[*⋅]/g, '·'),
        sp: !!space,
      });
    } else if ((m = /^"([^"]*)"|^“([^”]*)”/.exec(rest))) {
      i += m[0].length;
      push('text', (m[1] ?? m[2]).trim());
    } else if ((m = /^[A-Za-z\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f][A-Za-z0-9\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f]*/.exec(rest))) {
      const compound = spaced ? hyphened.exec(rest) : null;
      if (compound) {
        i += compound[0].length;
        push('id', compound[0]);
        continue;
      }
      const word = m[0];
      i += word.length;
      const next = text[i];
      const known = fns.has(word) || word in greek || word in signs;
      if (word === 'text' && next === '(') push('text', within('(', ')').trim());
      else if (bare.has(word)) push('op', signs[word]);
      else if ((word === 'sum' || word === 'prod') && (next === '_' || next === '^')) push('op', signs[word]);
      // 4ac is three things, and so is the mc of mc^2. A name stays whole.
      else if (/^[a-z]{2,3}$/.test(word) && !known && ((last?.k === 'num' && !sp) || (word.length === 2 && next === '^')))
        for (const letter of word) push('id', letter);
      else push('id', word);
    } else if ((m = /^[\u0370-\u03ff\u2100-\u214f∞∂∇]/.exec(rest))) {
      i += 1;
      push('id', m[0]);
    } else if (rest.startsWith('**')) {
      i += 2;
      push('sup', '^');
    } else if (long.some(([sign]) => rest.startsWith(sign))) {
      const [sign, shown] = long.find(([sign]) => rest.startsWith(sign)) as [string, string];
      i += sign.length;
      push('op', shown);
    } else {
      const sign = short[rest[0]] ?? rest[0];
      i += 1;
      if ('([{'.includes(sign)) {
        // After a name with no space it holds what the name is of.
        calls.push(last?.k === 'id' && !sp);
        push('open', sign === '{' ? '' : sign);
      } else if (')]}'.includes(sign)) {
        calls.pop();
        push('close', sign === '}' ? '' : sign);
      } else if (sign === '_') push('sub', sign);
      else if (sign === '^') push('sup', sign);
      else if (raised.includes(sign) || lowered.includes(sign)) {
        const kind = raised.includes(sign) ? 'raised' : 'lowered';
        const digit = plain[kind][(kind === 'raised' ? raised : lowered).indexOf(sign)];
        // A run of them is one number.
        if (last?.k === kind && !sp) out[out.length - 1] = { ...last, v: last.v + digit };
        else push(kind, digit);
      } else if (halves[sign]) push('half', halves[sign]);
      else if (single.includes(sign)) push('op', sign);
      // Anything else is shown as it is. A run of it is one text.
      else if (last && unknown === out.length - 1 && !sp) out[unknown] = { ...last, v: last.v + sign };
      else {
        unknown = out.length;
        push('text', sign);
      }
    }
  }
  return crossed(out);
}

const prefix = '−+±∓¬';
const products = '*×·÷';
const postfix = '!%°′';
/**
 * A lone x with a space on each side, between two things, is the cross people
 * type for a product. Before a number it is always one, since the letter
 * comes after its number: `12 x 7`. Before anything else, as in
 * `rate x time`, it is one unless something else on the line says that x is a
 * letter: another x that is one, a y or a z, or a function of a letter as in
 * `2 x sin(t)`.
 */
function crossed(toks: Token[]): Token[] {
  const letter = (t: Token | undefined, of: RegExp) => t?.k === 'id' && of.test(t.v);
  const lone = (t: Token | undefined) => letter(t, /^x$/);
  const ends = (t: Token | undefined) =>
    !!t &&
    (['num', 'unit', 'text', 'close', 'raised', 'lowered', 'half'].includes(t.k) ||
      (t.k === 'id' && !lone(t) && !fns.has(t.v)) ||
      (t.k === 'op' && postfix.includes(t.v)));
  const starts = (i: number) => {
    const t = toks[i];
    if (!t?.sp || lone(t)) return false;
    if (t.k === 'id' && fns.has(t.v)) return !letter(toks[i + 1]?.k === 'open' ? toks[i + 2] : toks[i + 1], /^.$/u);
    // A minus that touches its number is the sign of the number.
    const minus = t.v === '−' && toks[i + 1]?.k === 'num' && !toks[i + 1].sp;
    return ['num', 'id', 'text', 'open', 'half', 'cmd'].includes(t.k) || (t.k === 'op' && (minus || '√∛'.includes(t.v)));
  };
  const sure = toks.map((t, i) => (lone(t) || (letter(t, /^X$/) && toks[i - 1]?.k === 'num')) && t.sp && ends(toks[i - 1]) && starts(i + 1) && ['num', 'half'].includes(toks[i + 1].k));
  const cross = toks.map((t, i) => sure[i] || (lone(t) && t.sp && ends(toks[i - 1]) && starts(i + 1)));
  const named = toks.some((t, i) => (lone(t) && !cross[i]) || letter(t, /^[yz]$/));
  return toks.map((t, i): Token => ((named ? sure : cross)[i] ? { k: 'op', v: '×', sp: true } : t));
}
const empty: Mathy = { k: 'row', c: [] };
const blank = (n: Mathy) => n.k === 'row' && !n.c.length;
const one = (list: readonly Mathy[]): Mathy => (list.length === 1 ? list[0] : { k: 'row', c: list });
const isWord = (n: Mathy | undefined): n is Mathy & { k: 'id' | 'text' } =>
  !!n && (n.k === 'text' || (n.k === 'id' && !n.fn && /^[\p{L}]{2,}$/u.test(n.v)));
/** The parts of a part. */
const inside = (n: Mathy): readonly (Mathy | undefined)[] =>
  n.k === 'row'
    ? n.c
    : n.k === 'frac' || n.k === 'slash'
    ? [n.a, n.b]
    : n.k === 'script'
    ? [n.a, n.sub, n.sup]
    : n.k === 'root'
    ? [n.a, n.n]
    : n.k === 'fence'
    ? [n.a]
    : n.k === 'apply'
    ? [n.f, n.a]
    : [];
/**
 * What is worked out for a part from the parts in it, kept with it. A part
 * never changes, and each division of a long line asks again about all of
 * them before it.
 */
function kept<T>(of: (n: Mathy) => T): (n: Mathy) => T {
  const known = new WeakMap<Mathy, T>();
  return (n) => {
    let value = known.get(n);
    if (value === undefined) known.set(n, (value = of(n)));
    return value;
  };
}
/** How many fractions are stacked in a part. */
export const stacked: (n: Mathy) => number = kept(
  (n) => (n.k === 'frac' ? 1 : 0) + Math.max(0, ...inside(n).map((part) => (part ? stacked(part) : 0)))
);
/** A phrase, or a word too long to stand above or below a bar. */
const wordy: (n: Mathy) => boolean = kept(
  (n) => (n.k === 'text' && (n.v.includes(' ') || n.v.length > 14)) || inside(n).some((part) => !!part && wordy(part))
);
/** One number or letter, with what is raised or lowered on it. */
const atom = (n: Mathy): boolean =>
  n.k === 'num' || n.k === 'id' || (n.k === 'script' && [n.a, n.sub, n.sup].every((part) => !part || atom(part)));
/** Parentheses that only group are not drawn where the drawing groups. */
const bared = (n: Mathy) => (n.k === 'fence' && n.open === '(' && n.close === ')' ? n.a : n);

/**
 * Read one formula. The parts are those of its outermost row: operands, and
 * the signs between them.
 */
export function readFormula(source: string): Mathy[] {
  const text = unwrapped(restored(source)).trim();
  let toks: Token[];
  try {
    toks = tokens(text);
  } catch {
    return [{ k: 'text', v: text }];
  }
  let nesting = 0;
  let deepest = 0;
  for (const t of toks) deepest = Math.max(deepest, (nesting += t.k === 'open' ? 1 : t.k === 'close' ? -1 : 0));
  // Nobody types brackets that deep. It would only be a way to use up the stack.
  if (deepest > 40) return [{ k: 'text', v: text }];
  let at = 0;
  /** How many raised or lowered parts we are in. A fraction there stays on the line. */
  let small = 0;
  /** How many roots we are in. The sign of a root only grows in a font made for mathematics. */
  let rooted = 0;
  /** How many absolute values are open. */
  let bars = 0;
  /**
   * What `phrase` read past a word and found to be no word. It is what comes
   * next, so it is taken from here: read again at every depth of a formula it
   * would take twice as long for each.
   */
  let ahead: { from: number; end: number; parts: Mathy[] } | undefined;
  const peek = () => toks[at] as Token | undefined;
  const is = (t: Token | undefined, signs: string) => t?.k === 'op' && signs.includes(t.v);
  /** Whether an operand can start here. */
  const begins = (t: Token | undefined) =>
    !!t && (['num', 'unit', 'id', 'text', 'open', 'half', 'cmd'].includes(t.k) || is(t, '√∛∑∏∫'));

  /** Whether what is at a place can be raised or lowered. */
  const scripted = (i: number) => begins(toks[i]) || (is(toks[i], prefix) && begins(toks[i + 1]));
  /** A sum, a product, an integral or a limit: all of the product after it is what it is of. */
  const big = (t: Token | undefined) => is(t, '∑∏∫') || (t?.k === 'id' && t.v === 'lim');

  const divide = (a: Mathy, b: Mathy): Mathy =>
    small || rooted || wordy(a) || wordy(b) || stacked(a) > 1 || stacked(b) > 1
      ? { k: 'slash', a, b, loose: wordy(a) || wordy(b) }
      : { k: 'frac', a: bared(a), b: bared(b), bar: true };

  /** What is between brackets, and the bracket that closed it. */
  function closed(open: string): [Mathy, string] {
    const inner = one(row());
    const t = peek();
    if (t?.k !== 'close') return [inner, closers[open] ?? ''];
    at++;
    // An interval may close with the other kind.
    return [inner, open && t.v ? t.v : closers[open] ?? ''];
  }
  /** What a root is of. */
  function under(read: () => Mathy): Mathy {
    rooted++;
    try {
      return bared(read());
    } finally {
      rooted--;
    }
  }
  /** Brackets around a part. A small fraction alone in them stays on the line, as in T(n/2). */
  const fence = (open: string, close: string, a: Mathy): Mathy => ({
    k: 'fence',
    open,
    close,
    a: a.k === 'frac' && a.bar && atom(a.a) && atom(a.b) ? { k: 'slash', a: a.a, b: a.b, loose: false } : a,
  });
  /** One argument of a command: what is in its braces, or the next thing. */
  function group(): Mathy {
    if (peek()?.k !== 'open') return begins(peek()) ? raisable() : empty;
    at++;
    return closed('')[0];
  }
  function attach(base: Mathy, key: 'sub' | 'sup', part: Mathy): Mathy {
    if (base.k === 'script' && !base[key]) return { ...base, [key]: part };
    // The limits of a sum stand beside it: above and below they need a font made for mathematics.
    const over = base.k === 'id' && base.v === 'lim';
    return { k: 'script', a: base, [key]: part, ...(over ? { over } : {}) };
  }
  /** What is raised or lowered: a group, or one thing with its sign. */
  function script(): Mathy {
    small++;
    try {
      const t = peek();
      if (t?.k === 'open') {
        at++;
        const [inner, close] = closed(t.v);
        return t.v === '(' || !t.v ? inner : fence(t.v, close, inner);
      }
      if (is(t, prefix)) {
        at++;
        return one([{ k: 'op', v: (t as Token).v }, ...(begins(peek()) ? [primary()] : [])]);
      }
      if (t?.k === 'id' || t?.k === 'num') {
        at++;
        return t.k === 'num' ? { k: 'num', v: t.v } : { k: 'id', v: greek[t.v] ?? t.v };
      }
      return begins(t) ? primary() : empty;
    } finally {
      small--;
    }
  }
  const counted = (t: Token): Mathy => ({ k: 'unit', v: t.v, close: !t.sp && t.v.startsWith('°') });
  /** A name: a function with what it is of, a Greek letter, or itself. */
  function named(word: string): Mathy {
    // i32 and x86 are names. x1 is a letter with a number below it.
    const numbered = /^(?:[iuf](?:8|16|32|64)|x(?:86|64))$/.test(word) ? null : /^(.*?[A-Za-z])(\d{1,2})$/.exec(word);
    const stem = numbered && !fns.has(word) ? numbered[1] : word;
    const below: Mathy | undefined = stem === word || !numbered ? undefined : { k: 'num', v: numbered[2] };
    if (!fns.has(stem)) {
      // x1 and rho0 are a letter with a number below it. A longer name keeps its digits.
      if (below && !small && (stem.length < 3 || stem in greek)) return attach({ k: 'id', v: greek[stem] ?? stem }, 'sub', below);
      const id: Mathy = { k: 'id', v: greek[word] ?? word };
      const t = peek();
      if (t?.k !== 'open' || t.sp || !t.v) return id;
      at++;
      const [inner, close] = closed(t.v);
      return { k: 'apply', f: id, a: fence(t.v, close, inner), bare: false };
    }
    let f: Mathy = { k: 'id', v: stem, fn: true };
    if (below) f = attach(f, 'sub', below);
    for (let t = peek(); (t?.k === 'sub' || t?.k === 'sup') && scripted(at + 1); t = peek()) {
      at++;
      f = attach(f, t.k, script());
    }
    const t = peek();
    // The backslash of \frac{a}{b} is lost in a JavaScript string.
    if (t?.k === 'open' && !t.v && (stem === 'frac' || stem === 'binom')) {
      const a = group();
      return { k: 'frac', a, b: group(), bar: stem === 'frac' };
    }
    if (t?.k === 'open' && !t.v && stem === 'sqrt') return { k: 'root', a: under(group) };
    if (t?.k === 'open' && t.v !== '') {
      at++;
      const root = stem === 'sqrt' || stem === 'cbrt';
      const [inner, close] = root ? [under(() => closed(t.v)[0]), ''] : closed(t.v);
      const parts = inner.k === 'row' ? inner.c : [inner];
      const comma = parts.findIndex((part) => part.k === 'op' && part.v === ',');
      if (stem === 'sqrt') return { k: 'root', a: inner };
      if (stem === 'cbrt') return { k: 'root', a: inner, n: { k: 'num', v: '3' } };
      if (stem === 'abs') return { k: 'fence', open: '|', close: '|', a: inner };
      if (stem === 'floor') return { k: 'fence', open: '⌊', close: '⌋', a: inner };
      if (stem === 'ceil') return { k: 'fence', open: '⌈', close: '⌉', a: inner };
      if ((stem === 'binom' || stem === 'frac') && comma > 0)
        return { k: 'frac', a: one(parts.slice(0, comma)), b: one(parts.slice(comma + 1)), bar: stem === 'frac' };
      return { k: 'apply', f, a: fence(t.v, close, inner), bare: false };
    }
    if (!begins(t)) return f;
    return stem === 'sqrt' ? { k: 'root', a: under(() => one(tight())) } : { k: 'apply', f, a: one(tight()), bare: true };
  }
  function primary(): Mathy {
    const t = toks[at++];
    if (t.k === 'text') return { k: 'text', v: t.v };
    if (t.k === 'num') {
      // A number and what it is counted in are one thing.
      const u = peek();
      return u?.k === 'unit' ? { k: 'row', c: [{ k: 'num', v: t.v }, counted(toks[at++])] } : { k: 'num', v: t.v };
    }
    if (t.k === 'unit') return counted(t);
    if (t.k === 'half') {
      const [a, b] = t.v.split('/');
      return { k: 'frac', a: { k: 'num', v: a }, b: { k: 'num', v: b }, bar: true };
    }
    if (t.k === 'id') return named(t.v);
    if (t.k === 'open') {
      const [inner, close] = closed(t.v);
      return t.v ? fence(t.v, close, inner) : inner;
    }
    if (t.k === 'cmd') {
      if (t.v === 'sqrt') {
        let n: Mathy | undefined;
        if (peek()?.k === 'open' && peek()?.v === '[') {
          at++;
          n = closed('[')[0];
        }
        return { k: 'root', a: under(group), ...(n ? { n } : {}) };
      }
      const [a, b] = [group(), group()];
      // A command with nothing after it is shown as it was typed.
      return blank(a) && blank(b) ? { k: 'text', v: '\\' + t.v } : { k: 'frac', a, b, bar: t.v === 'frac' };
    }
    if (is(t, '√∛')) {
      const a = begins(peek()) ? under(() => one(tight())) : empty;
      return t.v === '√' ? { k: 'root', a } : { k: 'root', a, n: { k: 'num', v: '3' } };
    }
    if (t.k === 'op' && t.v === '|') {
      bars++;
      const inner = one(row());
      bars--;
      if (is(peek(), '|')) at++;
      return { k: 'fence', open: '|', close: '|', a: inner };
    }
    // A sign where a thing was expected. It is shown as it is.
    return t.k === 'op' ? { k: 'op', v: t.v } : { k: 'text', v: t.v };
  }
  /** A thing with what is raised, lowered or put after it. */
  function raisable(): Mathy {
    let base = primary();
    for (;;) {
      const t = peek();
      if (t?.k === 'sub' || t?.k === 'sup') {
        // With nothing to raise or lower it is a sign like any other.
        if (!scripted(at + 1)) break;
        at++;
        base = attach(base, t.k, script());
      } else if (!t || t.sp) break;
      else if (t.k === 'raised' || t.k === 'lowered') {
        at++;
        base = attach(base, t.k === 'raised' ? 'sup' : 'sub', /^\d+$/.test(t.v) ? { k: 'num', v: t.v } : { k: 'text', v: t.v });
      } else if (is(t, '′')) {
        at++;
        base = attach(base, 'sup', { k: 'op', v: '′' });
      } else if (is(t, postfix)) {
        at++;
        base = { k: 'row', c: [base, { k: 'op', v: t.v }] };
      } else break;
    }
    return base;
  }
  /** Things with no space between them: 2x, 2T(n/2), (a+b)(a-b). */
  function tight(): Mathy[] {
    if (ahead?.from === at) {
      const { end, parts } = ahead;
      ahead = undefined;
      at = end;
      return parts;
    }
    const parts = [raisable()];
    for (let t = peek(); t && !t.sp && begins(t) && !big(t); t = peek()) parts.push({ k: 'gap', tight: true }, raisable());
    return parts;
  }
  /** A product, with the sign before it. */
  function signed(): Mathy[] {
    const t = peek();
    if (t && big(t)) {
      at++;
      let head: Mathy = t.k === 'op' ? { k: 'op', v: t.v } : { k: 'id', v: t.v, fn: true };
      for (let next = peek(); (next?.k === 'sub' || next?.k === 'sup') && scripted(at + 1); next = peek()) {
        at++;
        head = attach(head, next.k, script());
      }
      return [{ k: 'row', c: [head, ...(scripted(at) ? product() : [])] }];
    }
    if (!is(t, prefix)) return tight();
    at++;
    return [{ k: 'row', c: [{ k: 'op', v: (t as Token).v }, ...(begins(peek()) ? tight() : [])] }];
  }
  /** Words side by side are a phrase, and no product. */
  function phrase(parts: Mathy[]): Mathy[] {
    for (let word = parts[0]; parts.length === 1 && isWord(word) && peek()?.k === 'id' && !big(peek()); word = parts[0]) {
      const from = at;
      const next = tight();
      if (next.length !== 1 || !isWord(next[0])) {
        ahead = { from, end: at, parts: next };
        at = from;
        break;
      }
      parts = [{ k: 'text', v: word.v + ' ' + next[0].v }];
    }
    return parts;
  }
  /**
   * A star is a cross beside a number or a name, and a dot between letters.
   * One product has one kind of sign.
   */
  const starred = (parts: Mathy[]): Mathy[] => {
    const cross = parts.some((part, i) => (part.k === 'num' || part.k === 'unit' || isWord(part)) && [parts[i - 1], parts[i + 1]].some((next) => next?.k === 'op' && next.v === '*'));
    return parts.map((part) => (part.k === 'op' && part.v === '*' ? { k: 'op', v: cross ? '×' : '·' } : part));
  };
  function product(): Mathy[] {
    let parts = phrase(signed());
    for (let t = peek(); t; t = peek()) {
      if (is(t, '/')) {
        at++;
        // All that came before is over what comes next, as one reads it aloud.
        parts = begins(peek()) || is(peek(), prefix) ? [divide(one(starred(parts)), one(phrase(signed())))] : [...parts, { k: 'op', v: '/' }];
      } else if (is(t, products)) {
        at++;
        parts.push({ k: 'op', v: t.v }, ...(begins(peek()) || is(peek(), prefix) ? phrase(signed()) : []));
      } else if (big(t)) parts.push({ k: 'gap', tight: false }, ...signed());
      else if (begins(t)) parts.push({ k: 'gap', tight: false }, ...phrase(tight()));
      else break;
    }
    return starred(parts);
  }
  /** Products, and the signs between them, up to a bracket that closes. */
  function row(): Mathy[] {
    const out: Mathy[] = [];
    for (let t = peek(); t && t.k !== 'close'; t = peek()) {
      const operand = !!out.length && out.at(-1)?.k !== 'op';
      if (is(t, '|') && operand && bars) break;
      if (t.k === 'sub' || t.k === 'sup' || t.k === 'raised' || t.k === 'lowered') {
        at++;
        out.push({ k: 'text', v: t.k === 'sub' ? '_' : t.k === 'sup' ? '^' : t.v });
      } else if (t.k === 'op' && !is(t, '√∛∑∏∫') && (operand || !is(t, prefix + '|'))) {
        at++;
        // Between two numbers a percent sign is what is left of a division.
        out.push({ k: 'op', v: t.v === '%' && operand && begins(peek()) ? 'mod' : t.v });
      } else out.push(...product());
    }
    return out;
  }
  try {
    const out: Mathy[] = [];
    while (at < toks.length) {
      out.push(...row());
      // A bracket that closes nothing.
      const t = toks[at++];
      if (t?.v) out.push({ k: 'op', v: t.v });
    }
    return out;
  } catch {
    return [{ k: 'text', v: text }];
  }
}

/** The signs that say how two sides relate. Lines of a derivation line up on the first. */
export const relations = new Set(['=', '==', ':=', '≈', '≠', '≤', '≥', '<', '>', '≡', '∝', '∼', '≃', '≅', '→', '⇒', '⇔', '↔', '←']);
/** The signs between two things before which a long line may go on below. */
export const breaks = new Set([...relations, '+', '−', '±', '∓', '×', '·', '÷']);
/** A line in two: what is before its first such sign, and the rest. */
export function sides(parts: readonly Mathy[]): [left: readonly Mathy[], right: readonly Mathy[]] {
  const at = parts.findIndex((part) => part.k === 'op' && relations.has(part.v));
  return at < 0 ? [[], parts] : [parts.slice(0, at), parts.slice(at)];
}

const letters = table(Object.fromEntries(Object.entries(greek).reverse().map(([name, letter]) => [letter, name])));
const said = table({
  '=': 'equals', '==': 'equals', ':=': 'is defined as', '+': 'plus', '−': 'minus', '×': 'times', '·': 'times', '*': 'times',
  '÷': 'divided by', '/': 'over', '±': 'plus or minus', '∓': 'minus or plus', '≈': 'is approximately', '≠': 'is not equal to',
  '≤': 'is less than or equal to', '≥': 'is greater than or equal to', '<': 'is less than', '>': 'is greater than',
  '≪': 'is much less than', '≫': 'is much greater than', '→': 'goes to', '⇒': 'implies', '←': 'comes from',
  '↔': 'if and only if', '⇔': 'if and only if', '∝': 'is proportional to', '≡': 'is equivalent to', '∼': 'is about',
  '≃': 'is about', '≅': 'is about', '∈': 'in', '∉': 'not in', '!': 'factorial', '%': 'percent', '°': 'degrees',
  '′': 'prime', '…': 'and so on', '⋯': 'and so on', '∑': 'the sum', '∏': 'the product', '∫': 'the integral',
  '¬': 'not', '∞': 'infinity', mod: 'mod',
});
const units = table({
  kt: 'knots', kts: 'knots', kn: 'knots', ft: 'feet', fpm: 'feet per minute', nm: 'nautical miles', NM: 'nautical miles',
  nmi: 'nautical miles', sm: 'statute miles', SM: 'statute miles', '°': 'degrees', '°C': 'degrees Celsius',
  '°F': 'degrees Fahrenheit', '%': 'percent', hPa: 'hectopascals', inHg: 'inches of mercury', mph: 'miles per hour',
  'm/s': 'metres per second', 'm/s²': 'metres per second squared', 'ft/min': 'feet per minute', 'km/h': 'kilometres per hour',
});
/** A part that is one thing to the ear, and needs no parentheses. */
const whole = (n: Mathy): boolean =>
  ['num', 'unit', 'id', 'text', 'fence', 'root'].includes(n.k) ||
  (n.k === 'script' && whole(n.a)) ||
  (n.k === 'apply' && !n.bare) ||
  (n.k === 'row' && n.c.length === 2 && ((n.c[0].k === 'num' && n.c[1].k === 'unit') || (n.c[0].k === 'op' && whole(n.c[1]))));
const grouped = (n: Mathy) => (whole(n) ? words(n) : '(' + words(n) + ')');
/** A product is one thing after `of`. A sum is not. */
const product = (n: Mathy) => whole(n) || n.k === 'apply' || (n.k === 'row' && !n.c.some((part) => part.k === 'op' && !'×·*'.includes(part.v)));
/** What a formula says. Each part is said once, or the time would double with every depth. */
function words(n: Mathy): string {
  switch (n.k) {
    case 'num':
    case 'text':
      return n.v;
    case 'unit':
      return units[n.v] ?? n.v;
    case 'id':
      return letters[n.v] ?? n.v;
    case 'op':
      return said[n.v] ?? n.v;
    case 'gap':
      return '';
    case 'row':
      return n.c
        // Beside a fraction a product is said, or one would not hear where the fraction ends.
        .map((part, i) => (part.k === 'gap' && [n.c[i - 1], n.c[i + 1]].some((next) => next?.k === 'frac' || next?.k === 'slash') ? 'times' : words(part)))
        .filter(Boolean)
        .join(' ')
        .replace(/ ,/g, ',');
    case 'frac':
      return n.bar ? `${grouped(n.a)} over ${grouped(n.b)}` : `${grouped(n.a)} choose ${grouped(n.b)}`;
    case 'slash':
      return `${grouped(n.a)} over ${grouped(n.b)}`;
    case 'root': {
      const degree = n.n && words(n.n);
      const kind = degree === undefined ? 'square' : degree === '3' ? 'cube' : degree + 'th';
      return `the ${kind} root of ${grouped(n.a)}`;
    }
    case 'fence': {
      if (n.open === '|') return 'the absolute value of ' + grouped(n.a);
      if (n.open === '⌊') return 'the floor of ' + grouped(n.a);
      if (n.open === '⌈') return 'the ceiling of ' + grouped(n.a);
      return n.open + words(n.a) + n.close;
    }
    case 'script': {
      const { a, sub, sup } = n;
      if (n.over) return `the limit as ${sub ? words(sub) : ''} of`;
      if (a.k === 'op' && '∑∏∫'.includes(a.v)) return `${words(a)}${sub ? ' from ' + words(sub) : ''}${sup ? ' to ' + words(sup) : ''} of`;
      const below = !sub ? '' : a.k === 'id' && a.v === 'log' ? ' base ' + grouped(sub) : ' sub ' + grouped(sub);
      const power = !sup ? '' : words(sup);
      const above = !sup ? '' : power === '2' ? ' squared' : power === '3' ? ' cubed' : power === 'prime' ? ' prime' : ' to the power of ' + (whole(sup) ? power : '(' + power + ')');
      return grouped(a) + below + above;
    }
    case 'apply': {
      if (n.bare) return words(n.f) + ' ' + grouped(n.a);
      // T(n) is T of n. In a(b + c) the a is a factor like any other.
      const called = n.f.k !== 'id' || n.f.fn || n.f.v.length > 1 || 'fghTOPFGHCΘΩΓφψ'.includes(n.f.v);
      const inner = n.a.k === 'fence' && n.a.open === '(' ? n.a.a : n.a;
      return called ? `${words(n.f)} of ${product(inner) ? words(inner) : grouped(n.a)}` : `${words(n.f)} ${words(n.a)}`;
    }
  }
}

/** A formula in words, as one would read it aloud. */
export const sayFormula = (source: string): string => words({ k: 'row', c: readFormula(source) }).trim();
