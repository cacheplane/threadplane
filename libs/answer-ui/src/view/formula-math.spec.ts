import { expect, test } from 'vitest';
import { breaks, readFormula, relations, sayFormula, sides, stacked, type Mathy } from './formula-math.js';

const id = (v: string): Mathy => ({ k: 'id', v });
const num = (v: string): Mathy => ({ k: 'num', v });
const op = (v: string): Mathy => ({ k: 'op', v });
const tight: Mathy = { k: 'gap', tight: true };
const loose: Mathy = { k: 'gap', tight: false };

test('numbers keep their decimals, their separators and their exponent', () => {
  expect(readFormula('3.14')).toEqual([num('3.14')]);
  expect(readFormula('1,091')).toEqual([num('1,091')]);
  expect(readFormula('1,000,000')).toEqual([num('1,000,000')]);
  expect(readFormula('1e-9')).toEqual([num('1e-9')]);
  // In what a function is of, a comma is between two things.
  expect(sayFormula('max(1, 2)')).toBe('max of (1, 2)');
});
test('a unit after a number stays with it, as text', () => {
  expect(readFormula('250 kt')).toEqual([{ k: 'row', c: [num('250'), { k: 'unit', v: 'kt', close: false }] }]);
  expect(readFormula('45°')).toEqual([{ k: 'row', c: [num('45'), { k: 'unit', v: '°', close: true }] }]);
  expect(readFormula('15 °C')).toEqual([{ k: 'row', c: [num('15'), { k: 'unit', v: '°C', close: false }] }]);
  expect(sayFormula('altitude / 1,000 ft')).toBe('altitude over 1,000 feet');
  expect(sayFormula('9.81 m/s^2')).toContain('9.81');
});
test('one letter is a symbol, more letters are a name, and Greek names are their letters', () => {
  expect(readFormula('x')).toEqual([id('x')]);
  expect(readFormula('TAS')).toEqual([id('TAS')]);
  expect(readFormula('rho')).toEqual([id('ρ')]);
  expect(readFormula('Delta')).toEqual([id('Δ')]);
  expect(readFormula('ρ')).toEqual([id('ρ')]);
  expect(readFormula('pi r^2')).toEqual([id('π'), loose, { k: 'script', a: id('r'), sup: num('2') }]);
});
test('words side by side are one piece of text', () => {
  expect(readFormula('density altitude')).toEqual([{ k: 'text', v: 'density altitude' }]);
  expect(readFormula('"speed"')).toEqual([{ k: 'text', v: 'speed' }]);
  expect(readFormula('text(lift force)')).toEqual([{ k: 'text', v: 'lift force' }]);
});
test('subscripts: after an underscore, in braces, and the digits a name ends with', () => {
  expect(readFormula('V_s')).toEqual([{ k: 'script', a: id('V'), sub: id('s') }]);
  expect(readFormula('V_{s0}')).toEqual([{ k: 'script', a: id('V'), sub: id('s0') }]);
  expect(readFormula('Vs_turn')).toEqual([{ k: 'script', a: id('Vs'), sub: id('turn') }]);
  expect(readFormula('x1')).toEqual([{ k: 'script', a: id('x'), sub: num('1') }]);
  expect(readFormula('rho0')).toEqual([{ k: 'script', a: id('ρ'), sub: num('0') }]);
  expect(readFormula('x₁')).toEqual([{ k: 'script', a: id('x'), sub: num('1') }]);
  // The name of a type is a name.
  expect(readFormula('i32')).toEqual([id('i32')]);
});
test('superscripts: a caret, two stars, a raised digit and both at once', () => {
  const squared: Mathy = { k: 'script', a: id('x'), sup: num('2') };
  expect(readFormula('x^2')).toEqual([squared]);
  expect(readFormula('x**2')).toEqual([squared]);
  expect(readFormula('x²')).toEqual([squared]);
  expect(readFormula('x_1^2')).toEqual([{ k: 'script', a: id('x'), sub: num('1'), sup: num('2') }]);
  expect(sayFormula('e^(i pi) + 1 = 0')).toBe('e to the power of (i pi) plus 1 equals 0');
  expect(sayFormula('x^3')).toBe('x cubed');
});
test('roots', () => {
  expect(readFormula('sqrt(n)')).toEqual([{ k: 'root', a: id('n') }]);
  expect(readFormula('√2')).toEqual([{ k: 'root', a: num('2') }]);
  expect(readFormula('cbrt(x)')).toEqual([{ k: 'root', a: id('x'), n: num('3') }]);
  expect(readFormula('\\sqrt[3]{x}')).toEqual([{ k: 'root', a: id('x'), n: num('3') }]);
});
test('a division is a fraction, and parentheses that only group are dropped', () => {
  expect(readFormula('a / b')).toEqual([{ k: 'frac', a: id('a'), b: id('b'), bar: true }]);
  const [frac] = readFormula('(a + b) / (2a)');
  expect(frac).toEqual({
    k: 'frac',
    a: { k: 'row', c: [id('a'), op('+'), id('b')] },
    b: { k: 'row', c: [num('2'), tight, id('a')] },
    bar: true,
  });
  // All that is before the sign is over what is after it.
  expect(sayFormula('1,091 × tan(bank) / TAS')).toBe('(1,091 times tan of bank) over TAS');
  expect(sayFormula('a/b/c')).toBe('(a over b) over c');
});
test('a division stays on the line among words, in a root, in a script and in small brackets', () => {
  expect(readFormula('glide distance / altitude lost')).toEqual([
    { k: 'slash', a: { k: 'text', v: 'glide distance' }, b: { k: 'text', v: 'altitude lost' }, loose: true },
  ]);
  expect(readFormula('sqrt(a / b)')).toEqual([{ k: 'root', a: { k: 'slash', a: id('a'), b: id('b'), loose: false } }]);
  expect(readFormula('x^(1/2)')).toEqual([
    { k: 'script', a: id('x'), sup: { k: 'slash', a: num('1'), b: num('2'), loose: false } },
  ]);
  expect(readFormula('T(n/2)')).toEqual([
    {
      k: 'apply',
      f: id('T'),
      a: { k: 'fence', open: '(', close: ')', a: { k: 'slash', a: id('n'), b: num('2'), loose: false } },
      bare: false,
    },
  ]);
});
test('a fraction of fractions stacks only so deep', () => {
  expect(stacked(readFormula('a / b')[0])).toBe(1);
  // Two small fractions under and over a bar stay on their lines.
  expect(stacked(readFormula('(a / b) / (c / d)')[0])).toBe(1);
  expect(stacked(readFormula('(a + 1) / ((b + 1) / (c + 1))')[0])).toBe(2);
  // A third level would be too small to read.
  const [deep] = readFormula('((a + 1) / ((b + 1) / (c + 1))) / (d + 1)');
  expect(deep.k).toBe('slash');
});
test('a product has a cross between numbers and words, and a dot between symbols', () => {
  expect(readFormula('3 * 4')).toEqual([num('3'), op('×'), num('4')]);
  expect(readFormula('a * b')).toEqual([id('a'), op('·'), id('b')]);
  expect(readFormula('wind * sin(x)')[1]).toEqual(op('×'));
  expect(readFormula('a · b')[1]).toEqual(op('·'));
  expect(readFormula('a × b')[1]).toEqual(op('×'));
  expect(readFormula('2a')).toEqual([num('2'), tight, id('a')]);
  expect(readFormula('2 a')).toEqual([num('2'), loose, id('a')]);
  expect(readFormula('4ac')).toEqual([num('4'), tight, id('a'), tight, id('c')]);
  expect(sayFormula('E = mc^2')).toBe('E equals m c squared');
});
test.each([
  ['12 x 7', '12 times 7'],
  ['12 X 7', '12 times 7'],
  ['hours x rate', 'hours times rate'],
  ['hours x 3', 'hours times 3'],
  ['3 x (4 + 5)', '3 times (4 plus 5)'],
  ['(a + b) x 3', '(a plus b) times 3'],
  ['20% x 300', '20 percent times 300'],
  ['5 x sin(30)', '5 times sin of 30'],
  ['12 x -3', '12 times minus 3'],
  // Before a number it is never the letter, whatever else is on the line.
  ['x = 3 x 4', 'x equals 3 times 4'],
])('an x between two things is a cross: %s', (source, said) => {
  expect(sayFormula(source)).toBe(said);
});
test.each([
  ['2 x + 3', '2 x plus 3'],
  ['2 x - 3', '2 x minus 3'],
  ['y = 2 x -3', 'y equals 2 x minus 3'],
  ['x * y', 'x times y'],
  ['2 x y', '2 x y'],
  ['2 x (y + 1)', '2 x (y plus 1)'],
  ['2 x sin(t)', '2 x sin of t'],
  ['f(x) = 2 x (x + 1)', 'f of x equals 2 x (x plus 1)'],
  ['x', 'x'],
  ['2 X', '2 X'],
])('an x that is a letter stays one: %s', (source, said) => {
  expect(sayFormula(source)).toBe(said);
});
test('a hyphen between two things is a minus, with or without its spaces', () => {
  for (const source of ['income - rent', 'income-rent']) expect(readFormula(source)).toEqual([id('income'), op('−'), id('rent')]);
  expect(readFormula('15-2')).toEqual([num('15'), op('−'), num('2')]);
});
test('a hyphen inside a word stays one where the signs have spaces', () => {
  expect(readFormula('long-term = base - 2')).toEqual([id('long-term'), op('='), id('base'), op('−'), num('2')]);
  expect(sayFormula('long-term rate = base - 2')).toBe('long-term rate equals base minus 2');
  // A number, a single letter and a bracket are things to take away from.
  for (const source of ['a = n-1', 'a = 7-3', 'a = b-c', 'a = (b)-(c)', 'a = rate-f(n)'])
    expect(JSON.stringify(readFormula(source))).toContain('−');
});
test.each([
  ['a <= b', 'a is less than or equal to b'],
  ['a >= b', 'a is greater than or equal to b'],
  ['a != b', 'a is not equal to b'],
  ['a ≈ b', 'a is approximately b'],
  ['a ~= b', 'a is approximately b'],
  ['x -> y', 'x goes to y'],
  ['p => q', 'p implies q'],
  ['a +- b', 'a plus or minus b'],
  ['a ± b', 'a plus or minus b'],
  ['45°', '45 degrees'],
  ['50%', '50 percent'],
  ['n!', 'n factorial'],
  ['-x', 'minus x'],
])('the signs people type: %s', (source, said) => {
  expect(sayFormula(source)).toBe(said);
});
test('named functions stand upright with what they are of', () => {
  const [cos] = readFormula('cos(bank)');
  expect(cos).toEqual({
    k: 'apply',
    f: { k: 'id', v: 'cos', fn: true },
    a: { k: 'fence', open: '(', close: ')', a: id('bank') },
    bare: false,
  });
  for (const name of ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'log', 'ln', 'exp', 'min', 'max'])
    expect(sayFormula(`${name}(x)`)).toBe(`${name} of x`);
  expect(sayFormula('log2(n)')).toBe('log base 2 of n');
  expect(sayFormula('log10(n)')).toBe('log base 10 of n');
  expect(sayFormula('sin^2(x) + cos^2(x) = 1')).toBe('sin squared of x plus cos squared of x equals 1');
  expect(sayFormula('O(n log n)')).toBe('O of n log n');
});
test('absolute values, floors and ceilings are their brackets', () => {
  expect(readFormula('abs(x)')).toEqual([{ k: 'fence', open: '|', close: '|', a: id('x') }]);
  expect(readFormula('|x|')).toEqual([{ k: 'fence', open: '|', close: '|', a: id('x') }]);
  expect(readFormula('floor(x)')).toEqual([{ k: 'fence', open: '⌊', close: '⌋', a: id('x') }]);
  expect(readFormula('ceil(x)')).toEqual([{ k: 'fence', open: '⌈', close: '⌉', a: id('x') }]);
  expect(sayFormula('abs(x - y) <= epsilon')).toBe('the absolute value of (x minus y) is less than or equal to epsilon');
});
test('sums, limits, binomials and the fractions of a keyboard', () => {
  expect(sayFormula('sum_(i=1)^n i = n(n+1)/2')).toBe('the sum from i equals 1 to n of i equals n (n plus 1) over 2');
  expect(sayFormula('lim_(h->0) f(h)')).toBe('the limit as h goes to 0 of f of h');
  expect(readFormula('binom(n, k)')).toEqual([{ k: 'frac', a: id('n'), b: id('k'), bar: false }]);
  expect(sayFormula('binom(n, k)')).toBe('n choose k');
  expect(readFormula('½')).toEqual([{ k: 'frac', a: num('1'), b: num('2'), bar: true }]);
  expect(sayFormula('¾ x')).toBe('3 over 4 times x');
  expect(sayFormula('hash = (a * 31 + b) % m')).toBe('hash equals (a times 31 plus b) mod m');
});
test('LaTeX reads as what it stands for', () => {
  expect(readFormula('\\frac{a}{b}')).toEqual(readFormula('a / b'));
  expect(readFormula('\\sqrt{x}')).toEqual(readFormula('sqrt(x)'));
  expect(readFormula('a \\cdot b')).toEqual(readFormula('a · b'));
  expect(readFormula('3 \\times 4')).toEqual(readFormula('3 × 4'));
  expect(readFormula('a \\le b \\ge c')).toEqual(readFormula('a ≤ b ≥ c'));
  expect(readFormula('a \\approx b')).toEqual(readFormula('a ≈ b'));
  expect(readFormula('\\rho')).toEqual([id('ρ')]);
  expect(readFormula('\\text{lift force}')).toEqual([{ k: 'text', v: 'lift force' }]);
  expect(readFormula('\\left( a \\right)')).toEqual(readFormula('( a )'));
  expect(readFormula('$a = b$')).toEqual(readFormula('a = b'));
  expect(readFormula('$$a = b$$')).toEqual(readFormula('a = b'));
  expect(readFormula('\\(a = b\\)')).toEqual(readFormula('a = b'));
  expect(sayFormula('\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}')).toBe(sayFormula('(-b +- sqrt(b^2 - 4ac)) / (2a)'));
  expect(sayFormula('\\binom{n}{k}')).toBe('n choose k');
});
test('a backslash that a string ate still gives the command', () => {
  // "\times" is a tab and "imes", "\frac" a form feed and "rac", "\rho" a return and "ho".
  expect(readFormula('a \times b')).toEqual(readFormula('a × b'));
  expect(readFormula('\frac{a}{b}')).toEqual(readFormula('a / b'));
  expect(readFormula('\rho')).toEqual([id('ρ')]);
  expect(readFormula('\beta')).toEqual([id('β')]);
  // Where the backslash is simply gone, the bare word still means the sign.
  expect(readFormula('a cdot b')).toEqual(readFormula('a · b'));
  expect(readFormula('a times b')).toEqual(readFormula('a × b'));
  expect(readFormula('a leq b')).toEqual(readFormula('a ≤ b'));
});
test.each([
  '@@ ## ((unbalanced]^^__$)',
  ')))///^*^_',
  '\\frac{',
  '{}{}{}',
  '^',
  '_',
  '/',
  '((((',
  'a.constructor',
  'toString __proto__ hasOwnProperty',
  '<script>alert(1)</script>',
  '🙂 = 🙃',
  '('.repeat(200) + 'x' + ')'.repeat(200),
  '',
  '   ',
])('nothing is refused, and nothing throws: %j', (source) => {
  expect(() => readFormula(source)).not.toThrow();
  expect(() => sayFormula(source)).not.toThrow();
  // Every letter that was typed is still there to read.
  const letters = (text: string) => text.replace(/[^a-zA-Z]/g, '');
  const said = JSON.stringify(readFormula(source));
  for (const word of source.match(/[a-zA-Z]{4,}/g) ?? []) expect(letters(said)).toContain(word);
});
test('a name that every object has is a word like any other', () => {
  expect(readFormula('constructor')).toEqual([id('constructor')]);
  expect(readFormula('toString')).toEqual([id('toString')]);
});
test('a line splits at its first sign of relation, which is where derivations line up', () => {
  const [left, right] = sides(readFormula('n = 1 / cos(60°) = 2'));
  expect(left).toEqual([id('n')]);
  expect(right[0]).toEqual(op('='));
  expect(right.filter((part) => part.k === 'op' && part.v === '=')).toHaveLength(2);
  expect(sides(readFormula('= 2'))).toEqual([[], [op('='), num('2')]]);
  const whole = readFormula('O(n log n)');
  expect(sides(whole)).toEqual([[], whole]);
  // A sign inside brackets is not the sign of the line.
  expect(sides(readFormula('f(x = 1)'))[0]).toEqual([]);
  expect([...relations].every((sign) => breaks.has(sign))).toBe(true);
});
test.each([
  ['n = 1 / cos(bank)', 'n equals 1 over cos of bank'],
  ['Vs_turn = Vs * sqrt(n)', 'Vs sub turn equals Vs times the square root of n'],
  ['x = (-b +- sqrt(b^2 - 4ac)) / (2a)', 'x equals (minus b plus or minus the square root of (b squared minus 4 a c)) over (2 a)'],
  ['density altitude ≈ pressure altitude + 120 × (OAT − ISA)', 'density altitude is approximately pressure altitude plus 120 times (OAT minus ISA)'],
  ['TAS ≈ CAS × sqrt(rho0 / rho)', 'TAS is approximately CAS times the square root of (rho sub 0 over rho)'],
  ['r = V^2 / (g * tan(bank))', 'r equals V squared over (g times tan of bank)'],
  ['rate of turn = 1,091 × tan(bank) / TAS', 'rate of turn equals (1,091 times tan of bank) over TAS'],
  ['glide distance = altitude × (L / D)', 'glide distance equals altitude times (L over D)'],
  ['crosswind = wind × sin(angle)', 'crosswind equals wind times sin of angle'],
  ['(a + b)^2 = a^2 + 2ab + b^2', '(a plus b) squared equals a squared plus 2 a b plus b squared'],
  ['T(n) = 2T(n/2) + n', 'T of n equals 2 T of (n over 2) plus n'],
  ['O(2^n)', 'O of 2 to the power of n'],
  ['C_L = W / (½ rho V^2 S)', 'C sub L equals W over (1 over 2 times rho V squared S)'],
  ['250 kt', '250 knots'],
  ['15 °C', '15 degrees Celsius'],
])('the showcase in words: %s', (source, said) => {
  expect(sayFormula(source)).toBe(said);
});
test('what is in a power, in the degree of a root or after words is said once at every depth', () => {
  expect(sayFormula('a^(b^(c^(x + 1)))')).toBe('a to the power of b to the power of c to the power of (x plus 1)');
  expect(sayFormula('\\sqrt[n]{y} + \\sqrt[3]{y} + \\sqrt[\\sqrt[n]{2}]{y}')).toBe(
    'the nth root of y plus the cube root of y plus the the nth root of 2th root of y'
  );
  // Words before a bracket are a product with it, or the name of a function.
  const reads = (source: string) => sayFormula(source).split(' ').filter((word) => word === 'cd').length;
  for (const depth of [1, 2, 5, 12]) expect(reads('ab cd('.repeat(depth) + 'x' + ')'.repeat(depth))).toBe(depth);
});
