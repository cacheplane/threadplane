// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { describeFormula, drawFormula, type FormulaItem } from './formula.js';
import { formulaStyles } from './formula-styles.js';

function mount() {
  const el = document.createElement('div');
  document.body.replaceChildren(el);
  return el;
}
/** MathML as one line: a tag with what is in it, or with its text. */
const ml = (el: Element): string =>
  el.children.length
    ? `${el.localName}(${Array.from(el.children, ml).join(' ')})`
    : el.localName +
      (el.textContent ? ':' + el.textContent.replace('\u2062', 'times').replace('\u2061', 'of') : '') +
      (el.getAttribute('width') ? ':' + el.getAttribute('width') : '');
const lines = (el: Element) => Array.from(el.querySelectorAll('.formula-line'));
/** The left and right side of each line, each a list of pieces. */
const typeset = (source: string) => {
  const el = document.createElement('div');
  drawFormula(el, { lines: [source] });
  const [line] = lines(el);
  return Array.from(line.children, (side) => Array.from(side.children, ml).join(' | '));
};
const derivation: FormulaItem = {
  label: 'Load factor in a 60° bank',
  lines: ['n = 1 / cos(bank)', '= 1 / cos(60°)', '= 1 / 0.5', '= 2'],
  mark: 2,
};

test('a formula is a named group of lines, each one mathematics with its words', () => {
  const el = mount();
  drawFormula(el, { label: 'Load factor', lines: ['n = 1 / cos(bank)'] });
  const [caption, box] = Array.from(el.children) as HTMLElement[];
  expect(caption.className).toBe('formula-label');
  expect(caption.textContent).toBe('Load factor');
  // The name is drawn once and said once.
  expect(caption.getAttribute('aria-hidden')).toBe('true');
  expect(box.getAttribute('role')).toBe('group');
  expect(box.getAttribute('aria-label')).toBe('Load factor');
  const [line] = lines(el);
  expect(line.getAttribute('role')).toBe('math');
  expect(line.getAttribute('aria-label')).toBe('n equals 1 over cos of bank');
  const maths = Array.from(line.querySelectorAll('math'));
  expect(maths.length).toBeGreaterThan(0);
  expect(maths.every((m) => m.namespaceURI === 'http://www.w3.org/1998/Math/MathML')).toBe(true);
  expect(maths.every((m) => m.getAttribute('displaystyle') === 'true')).toBe(true);
  expect(el.querySelector('button, input, a, [tabindex]')).toBeNull();
});
test('without a name the group is a formula', () => {
  const el = mount();
  drawFormula(el, { lines: ['a = b'] });
  expect((el.firstElementChild as HTMLElement).hidden).toBe(true);
  expect(el.querySelector('.formula-box')?.getAttribute('aria-label')).toBe('Formula');
});
test.each([
  ['n = 1 / cos(bank)', ['math(mi:n)', 'math(mo:= mfrac(mn:1 mrow(mi:cos mo:of mrow(mo:( mi:bank mo:)))))']],
  ['Vs_turn = Vs * sqrt(n)', ['math(msub(mi:Vs mi:turn))', 'math(mo:= mi:Vs) | math(mo:× msqrt(mi:n))']],
  [
    'x = (-b +- sqrt(b^2 - 4ac)) / (2a)',
    [
      'math(mi:x)',
      'math(mo:= mfrac(mrow(mrow(mo:− mi:b) mo:± msqrt(mrow(msup(mi:b mn:2) mo:− mn:4 mo:times mi:a mo:times mi:c))) mrow(mn:2 mo:times mi:a)))',
    ],
  ],
  ['TAS ≈ CAS × sqrt(rho0 / rho)', ['math(mi:TAS)', 'math(mo:≈ mi:CAS) | math(mo:× msqrt(msub(mi:ρ mn:0) mo:/ mi:ρ))']],
  ['r = V^2 / (g * tan(bank))', ['math(mi:r)', 'math(mo:= mfrac(msup(mi:V mn:2) mrow(mi:g mo:· mi:tan mo:of mrow(mo:( mi:bank mo:)))))']],
  [
    'rate of turn = 1,091 × tan(bank) / TAS',
    ['math(mtext:rate of turn)', 'math(mo:= mfrac(mrow(mn:1,091 mo:× mi:tan mo:of mrow(mo:( mi:bank mo:))) mi:TAS))'],
  ],
  ['T(n) = 2T(n/2) + n', ['math(mi:T mo:of mrow(mo:( mi:n mo:)))', 'math(mo:= mn:2 mo:times mi:T mo:of mrow(mo:( mi:n mo:/ mn:2 mo:))) | math(mo:+ mi:n)']],
  ['O(n log n)', ['math(mi:O mo:of mrow(mo:( mrow(mi:n mspace:0.17em mi:log mo:of mspace:0.17em mi:n) mo:)))']],
  ['sum_(i=1)^n i = n(n+1)/2', ['math(mrow(msubsup(mo:∑ mrow(mi:i mo:= mn:1) mi:n) mi:i))', 'math(mo:= mfrac(mrow(mi:n mo:of mrow(mo:( mrow(mi:n mo:+ mn:1) mo:))) mn:2))']],
  ['V_{s0}', ['math(msub(mi:V mi:s0))']],
  ['x_1^2', ['math(msubsup(mi:x mn:1 mn:2))']],
  ['cbrt(x)', ['math(mroot(mi:x mn:3))']],
  ['abs(x - y) <= epsilon', ['math(mrow(mo:| mrow(mi:x mo:− mi:y) mo:|))', 'math(mo:≤ mi:ε)']],
  ['250 kt', ['math(mrow(mn:250 mspace:0.17em mtext:kt))']],
  ['45°', ['math(mrow(mn:45 mtext:°))']],
  ['½ ρ V² S', ['math(mfrac(mn:1 mn:2) mspace:0.17em mi:ρ mspace:0.17em msup(mi:V mn:2) mspace:0.17em mi:S)']],
  ['binom(n, k)', ['math(mrow(mo:( mfrac(mi:n mi:k) mo:)))']],
  ['"speed" = distance / time', ['math(mtext:speed)', 'math(mo:= mfrac(mi:distance mi:time))']],
  ['= 2', ['', 'math(mo:= mn:2)']],
])('%s is typeset', (source, sides) => {
  expect(typeset(source)).toEqual(sides);
});
test('a limit has what it goes to below it', () => {
  const [, right] = typeset("f'(x) = lim_(h->0) f(h)");
  expect(right).toContain('munder(mi:lim mrow(mi:h mo:→ mn:0))');
});
test('a binomial is a fraction without its bar', () => {
  const el = mount();
  drawFormula(el, { lines: ['binom(n, k)'] });
  expect(el.querySelector('mfrac')?.getAttribute('linethickness')).toBe('0');
});
test('brackets grow around a fraction and not around a line of text', () => {
  const el = mount();
  drawFormula(el, { lines: ['cos(bank)', '(1 + a / b)'] });
  const [flat, tall] = lines(el).map((line) => Array.from(line.querySelectorAll('mo')).filter((mo) => '()'.includes(mo.textContent ?? '')));
  expect(flat.map((mo) => mo.getAttribute('stretchy'))).toEqual(['false', 'false']);
  expect(tall.map((mo) => mo.getAttribute('stretchy'))).toEqual([null, null]);
});
test('a sign that touches what it belongs to has no room of its own', () => {
  const el = mount();
  drawFormula(el, { lines: ['n!', '|x|'] });
  const signs = Array.from(el.querySelectorAll('mo')).filter((mo) => '!|'.includes(mo.textContent ?? ''));
  expect(signs).toHaveLength(3);
  expect(signs.every((mo) => mo.getAttribute('lspace') === '0' && mo.getAttribute('rspace') === '0')).toBe(true);
});
test('the sign a piece begins with stands between two things', () => {
  const el = mount();
  drawFormula(el, { lines: ['a = b + c', '-x'] });
  const [first, second] = lines(el);
  const starts = Array.from(first.querySelectorAll('.formula-right > math'), (m) => m.firstElementChild);
  expect(starts.map((mo) => mo?.textContent)).toEqual(['=', '+']);
  expect(starts.every((mo) => mo?.getAttribute('form') === 'infix')).toBe(true);
  // A sign before one thing is its own.
  expect(second.querySelector('mo')?.hasAttribute('form')).toBe(false);
});
test('a line breaks only before a sign between two things, so each piece is whole', () => {
  const [left, right] = typeset('density altitude = pressure altitude + 120 × (OAT − ISA)');
  expect(left).toBe('math(mtext:density altitude)');
  expect(right.split(' | ')).toEqual([
    'math(mo:= mtext:pressure altitude)',
    'math(mo:+ mn:120)',
    'math(mo:× mrow(mo:( mrow(mi:OAT mo:− mi:ISA) mo:)))',
  ]);
  expect(typeset('F(0) = 0, F(1) = 1')[1].split(' | ')).toHaveLength(3);
});
/**
 * jsdom lays nothing out. Here a letter is ten pixels wide and the pieces of
 * a line stand one below the other, so a piece is too wide where its letters are.
 */
function measured(room: number, body: () => void) {
  const wide = function (this: Element) {
    const scale = Number((this.closest('.formula-lines') as HTMLElement | null)?.style.getPropertyValue('--formula-scale') || 1);
    const width = this.localName === 'math' ? (this.textContent ?? '').replace(/[\u2061\u2062]/g, '').length * 10 * scale : this.matches('.formula-left') ? (this.textContent ?? '').length * 10 : room;
    return { left: 0, right: width, width } as DOMRect;
  };
  const client = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(room);
  const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(wide);
  try {
    body();
  } finally {
    client.mockRestore();
    rect.mockRestore();
  }
}
const said = (el: Element) => Array.from(el.querySelectorAll('math'), (m) => (m.textContent ?? '').replace(/[\u2061\u2062]/g, ''));
const scaled = (el: Element) => el.querySelector<HTMLElement>('.formula-lines')?.style.getPropertyValue('--formula-scale');
test('a piece that is a little too wide is set smaller, with every line of its formula', () => {
  measured(100, () => {
    const el = mount();
    drawFormula(el, { lines: ['a = (bcd + efgh)', 'k = 2'] });
    // "=(bcd+efgh)" has eleven letters, and room for ten.
    expect(said(el)).toEqual(['a', '=(bcd+efgh)', 'k', '=2']);
    expect(Number(scaled(el))).toBeCloseTo(0.89);
    // A shorter one has its full size again.
    drawFormula(el, { lines: ['a = b', 'k = 2'] });
    expect(scaled(el)).toBe('');
  });
});
test('a piece much too wide goes on below: inside its brackets, then between its words and at a division', () => {
  measured(100, () => {
    const el = mount();
    drawFormula(el, { lines: ['ab = (cdefgh + ijklmn - opqrst)^2', '= 9'] });
    expect(said(el)).toEqual(['ab', '=(cdefgh', '+ijklmn', '−opqrst)2', '=9']);
    // It no longer lines up with the others: what is before its sign is in the run.
    expect(lines(el).map((line) => line.hasAttribute('data-run'))).toEqual([true, false]);
    expect(scaled(el)).toBe('');
    drawFormula(el, { lines: ['ab = (first load + last load) / (days of rest)'] });
    expect(said(el)).toEqual(['ab', '=(first\u00a0', 'load', '+last\u00a0', 'load)', '/(days\u00a0', 'of\u00a0', 'rest)']);
    expect(el.querySelector('mfrac')).toBeNull();
    drawFormula(el, { lines: ['ab = sqrt(cdefgh + ijklmn)'] });
    expect(said(el)).toEqual(['ab', '=√(cdefgh', '+ijklmn)']);
    // Every sign stands at the start of what goes on below, and none at an end.
    expect(said(el).some((piece) => /[+−×/=]$/.test(piece))).toBe(false);
  });
});
test('a line with much before its sign is one run, so that what is after it has room', () => {
  measured(100, () => {
    const el = mount();
    drawFormula(el, { lines: ['abcdefg = h', '= 2'] });
    expect(lines(el)[0].hasAttribute('data-run')).toBe(true);
    expect(lines(el)[1].hasAttribute('data-run')).toBe(false);
  });
});
test('the lines of a derivation line up on their first sign', () => {
  const el = mount();
  drawFormula(el, derivation);
  expect(el.querySelector('.formula-lines')?.hasAttribute('data-flow')).toBe(false);
  for (const line of lines(el)) {
    expect(Array.from(line.children, (side) => side.className)).toEqual(['formula-left', 'formula-right']);
    expect(line.querySelector('.formula-right mo')?.textContent).toBe('=');
    expect(line.hasAttribute('data-whole')).toBe(false);
  }
  expect(lines(el).map((line) => line.firstElementChild?.children.length)).toEqual([1, 0, 0, 0]);
  // One without a sign starts where the others start.
  drawFormula(el, { lines: ['O(1)', 'O(n)'] });
  for (const line of lines(el)) {
    expect(Array.from(line.children, (side) => side.className)).toEqual(['formula-right']);
    expect(line.hasAttribute('data-whole')).toBe(true);
  }
});
test('one formula runs on like a sentence', () => {
  const el = mount();
  drawFormula(el, { lines: ['a = b'] });
  const flow = el.querySelector('.formula-lines') as Element;
  expect(flow.hasAttribute('data-flow')).toBe(true);
  drawFormula(el, { lines: ['a = b', '= c'] });
  expect(flow.hasAttribute('data-flow')).toBe(false);
});
test('the marked line is pointed out, for the eye and for a screen reader', () => {
  const el = mount();
  drawFormula(el, derivation);
  expect(lines(el).map((line) => line.hasAttribute('data-mark'))).toEqual([false, false, true, false]);
  expect(lines(el).map((line) => line.getAttribute('aria-current'))).toEqual([null, null, 'true', null]);
  drawFormula(el, { ...derivation, mark: 0 });
  expect(lines(el).map((line) => line.getAttribute('aria-current'))).toEqual(['true', null, null, null]);
  drawFormula(el, { ...derivation, mark: undefined });
  expect(el.querySelector('[data-mark], [aria-current]')).toBeNull();
});
test('a line that did not change is left alone, and one that did is typeset again', () => {
  const el = mount();
  drawFormula(el, derivation);
  const [box, kept, maths] = [el.querySelector('.formula-box'), lines(el), lines(el).map((line) => line.querySelector('math'))];
  drawFormula(el, { ...derivation, mark: 3, lines: [...derivation.lines.slice(0, 3), '= 2.0'] });
  expect(el.querySelector('.formula-box')).toBe(box);
  expect(lines(el)).toEqual(kept);
  expect(lines(el).slice(0, 3).map((line) => line.querySelector('math'))).toEqual(maths.slice(0, 3));
  expect(kept[3].querySelector('math')).not.toBe(maths[3]);
  expect(kept[3].querySelector('mn')?.textContent).toBe('2.0');
  expect(kept[3].getAttribute('aria-label')).toBe('equals 2.0');
});
test('the same element takes very different formulas, one frame after another', () => {
  const el = mount();
  drawFormula(el, derivation);
  const first = lines(el)[0];
  drawFormula(el, { lines: ['O(n log n)'] });
  expect(lines(el)).toEqual([first]);
  expect(first.getAttribute('aria-label')).toBe('O of n log n');
  expect(first.hasAttribute('data-mark')).toBe(false);
  expect((el.firstElementChild as HTMLElement).hidden).toBe(true);
  expect(el.firstElementChild?.textContent).toBe('');
  drawFormula(el, { label: 'Growth', lines: Array.from({ length: 12 }, (_, i) => `x_${i} = ${i}`), mark: 11 });
  expect(lines(el)).toHaveLength(12);
  expect(lines(el)[0]).toBe(first);
  expect(lines(el)[11].getAttribute('aria-current')).toBe('true');
  expect(el.querySelector('.formula-box')?.getAttribute('aria-label')).toBe('Growth');
  expect(el.children).toHaveLength(2);
});
test.each(['@@ ## ((unbalanced]^^__$)', ')))///^*^_', '\\frac{', '<img src=x onerror=alert(1)>', '('.repeat(200), ''])(
  'what cannot be read is shown as the text it is: %j',
  (source) => {
    const el = mount();
    expect(() => drawFormula(el, { label: '<b>x</b>', lines: [source] })).not.toThrow();
    // Only MathML and the host's own boxes: what was typed is text.
    expect(el.querySelector('img, script, b, a')).toBeNull();
    for (const node of el.querySelectorAll('.formula-line *'))
      expect(['span', 'math', 'mi', 'mn', 'mo', 'mtext', 'mrow', 'mfrac', 'msqrt', 'mroot', 'msub', 'msup', 'msubsup', 'munder', 'mspace']).toContain(node.localName);
    // Every letter that was typed is still there to read.
    const typed = source.replace(/[^a-zA-Z]/g, '');
    expect((el.querySelector('.formula-line')?.textContent ?? '').replace(/[^a-zA-Z]/g, '')).toBe(typed);
    expect(el.firstElementChild?.textContent).toBe('<b>x</b>');
  }
);
test('only numbers the host chose reach an attribute', () => {
  const el = mount();
  drawFormula(el, { lines: ['x = (-b +- sqrt(b^2 - 4ac)) / (2a) + |y|! + 250 kt + binom(n, k) + lim_(h->0) h + "a b" c'] });
  const allowed: Record<string, string[]> = {
    displaystyle: ['true'],
    form: ['infix', 'prefix', 'postfix'],
    lspace: ['0', '0.25em'],
    rspace: ['0', '0.25em'],
    stretchy: ['false'],
    width: ['0.17em', '0.3em'],
    linethickness: ['0'],
    mathvariant: ['normal'],
  };
  for (const node of el.querySelectorAll('math, math *'))
    for (const { name, value } of Array.from(node.attributes)) expect(allowed[name], name).toContain(value);
});
test('the formula in plain words says every line, and which one is marked', () => {
  expect(describeFormula(derivation)).toBe(
    [
      'Load factor in a 60° bank: n equals 1 over cos of bank',
      'equals 1 over cos of 60 degrees',
      'equals 1 over 0.5 (marked)',
      'equals 2',
    ].join('\n')
  );
  expect(describeFormula({ lines: ['Vs_turn = Vs * sqrt(n)'] })).toBe('Vs sub turn equals Vs times the square root of n');
});
test('the style sheet is scoped to the formula, and covers every reader', () => {
  const rules = formulaStyles.split('\n').filter((line) => /^[^\s@}/]/.test(line));
  expect(rules.length).toBeGreaterThan(10);
  for (const rule of rules) expect(rule.startsWith(".tp-answer-ui-view [data-primitive='formula']"), rule).toBe(true);
  expect(formulaStyles).toContain('@media (forced-colors: active)');
  expect(formulaStyles).toContain('@media (prefers-reduced-motion: no-preference)');
  expect(formulaStyles).not.toContain('border-inline-start');
  expect(formulaStyles).toMatch(/\.formula-line\[data-mark\] \{[^}]*background:[^}]*box-shadow: inset/);
  // A wide formula scrolls in its own box.
  expect(formulaStyles).toMatch(/\.formula-box \{ overflow: auto hidden;/);
  const paints = new Set(formulaStyles.match(/--tp-answer-ui-[a-z-]+/g));
  expect([...paints].sort()).toEqual(['ink', 'line', 'mark', 'muted', 'paper', 'radius', 'tint'].map((name) => `--tp-answer-ui-${name}-used`));
});
test('whatever is typed is drawn: a thousand lines of chance never throw', () => {
  const bits = ['a', 'x', '2', '1,000', ' ', '(', ')', '[', ']', '{', '}', '|', '/', '*', '^', '_', '**', '+', '-', '=', '<=', 'sqrt(', 'abs(', 'sum_', 'lim_', '\\frac', '\\sqrt', '\\left', '\\', '$', '"', 'text(', 'kt', '°', '%', '!', "'", '½', '√', 'rho', 'log', 'binom(', ',', '→', '∑', '\t', '²', '₁'];
  let seed = 7;
  const chance = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const el = mount();
  for (let i = 0; i < 1000; i++) {
    let line = '';
    for (let n = 1 + Math.floor(chance() * 40); n > 0; n--) line += bits[Math.floor(chance() * bits.length)];
    expect(() => drawFormula(el, { lines: [line, line.slice(1)], mark: i % 2 }), line).not.toThrow();
    expect(() => describeFormula({ lines: [line] }), line).not.toThrow();
    // Broken wherever it can be, it still says every sign it had.
    if (i % 10) continue;
    const whole = said(el).join('').replace(/[()\s]/g, '');
    measured(20, () => drawFormula(el, { lines: ['', ''] }));
    measured(20, () => drawFormula(el, { lines: [line, line.slice(1)] }));
    expect([...said(el).join('').replace(/[()/√\s]/g, '')].sort().join(''), line).toBe([...whole.replace(/[/√]/g, '')].sort().join(''));
  }
  expect(lines(el)).toHaveLength(2);
  // Seconds of work alone, and many more beside other tests.
}, 60_000);
