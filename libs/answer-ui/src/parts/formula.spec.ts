import { expect, test } from 'vitest';
import * as z from 'zod';
import type { FormulaItem } from '../view/formula.js';
import { checkFormula, formulaAttributes, formulaFields, formulaGuest, formulaLongest, formulaMost } from './formula.js';

type Props = Record<string, unknown>;
// The source runs as it does in the guest, with stand-ins for the helpers it finds there.
const guest = new Function('word', 'list', 'color', 'read', `return ${formulaGuest}`)(
  String,
  (v: unknown) => v,
  (v: unknown) => v,
  (v: unknown) => v
) as (rest: Props, children: unknown[], handlers: object) => unknown;
/** The item the props turn into. */
function shape(props: Props, children: unknown[] = []) {
  const rest = { ...props };
  expect(guest(rest, children, {})).toBeUndefined();
  return rest as Props & Partial<FormulaItem>;
}
const item = z.strictObject({ label: z.string().optional(), mark: z.number().optional(), ...formulaFields });

test('the text between the tags is the formula', () => {
  const made = shape({ label: 'Load factor' }, ['n = 1 / cos(bank)']);
  expect(made).toEqual({ label: 'Load factor', lines: ['n = 1 / cos(bank)'] });
  expect(item.safeParse(made).success).toBe(true);
  expect(checkFormula(made)).toBeUndefined();
});
test('children in pieces are one text, and numbers are text', () => {
  expect(shape({}, ['n = ', 2, [' / ', null, false, 'x']]).lines).toEqual(['n = 2 / x']);
});
test.each(['value', 'text', 'expression', 'expr', 'formula', 'math', 'latex', 'tex'])('%s holds the formula', (name) => {
  expect(shape({ [name]: 'Vs_turn = Vs * sqrt(n)' })).toEqual({ lines: ['Vs_turn = Vs * sqrt(n)'] });
});
test('a value wins over the children, and lines over a value', () => {
  expect(shape({ value: 'a = b' }, ['c = d']).lines).toEqual(['a = b']);
  expect(shape({ value: 'a = b', lines: ['e = f', '= g'] }, ['c = d']).lines).toEqual(['e = f', '= g']);
});
test.each(['lines', 'steps', 'rows'])('%s is a derivation, one formula on each line', (name) => {
  expect(shape({ [name]: ['n = 1 / cos(60°)', '= 1 / 0.5', null, '', false, '= 2', 42] })).toEqual({
    lines: ['n = 1 / cos(60°)', '= 1 / 0.5', '= 2', '42'],
  });
});
test('a line break, or the two backslashes of LaTeX, starts a new line', () => {
  expect(shape({ value: 'a = b\n= c\r\n= d' }).lines).toEqual(['a = b', '= c', '= d']);
  expect(shape({ value: 'a &= b \\\\ &= c' }).lines).toEqual(['a &= b', '&= c']);
  expect(shape({}, ['a = b\n\n  = c  ']).lines).toEqual(['a = b', '= c']);
});
test('space is one space', () => {
  expect(shape({ value: '  n   =\t 1 /  2 ' }).lines).toEqual(['n = 1 / 2']);
});
test('a backslash that a string took for a tab, a form feed or a line break is given back', () => {
  expect(shape({ value: 'a \times b' }).lines).toEqual(['a \\times b']);
  expect(shape({ value: '\frac{a}{b}' }).lines).toEqual(['\\frac{a}{b}']);
  expect(shape({ value: '\varphi + \beta' }).lines).toEqual(['\\varphi + \\beta']);
  expect(shape({ value: '\rho g h' }).lines).toEqual(['\\rho g h']);
  expect(shape({ value: 'a \neq b' }).lines).toEqual(['a \\neq b']);
  expect(shape({ value: '\nabla f' }).lines).toEqual(['\\nabla f']);
  // Commands that are whole stay whole.
  expect(shape({ value: '\\frac{a}{b} \\times \\rho' }).lines).toEqual(['\\frac{a}{b} \\times \\rho']);
});
test.each(['label', 'title', 'caption'])('%s names the formula', (name) => {
  expect(shape({ value: 'a = b', [name]: ' Load \n factor ' }).label).toBe('Load factor');
});
test('a long name is cut, and an empty one is none', () => {
  const { label } = shape({ value: 'a = b', label: 'x'.repeat(200) });
  expect(label).toHaveLength(120);
  expect(label?.endsWith('\u2026')).toBe(true);
  expect('label' in shape({ value: 'a = b', label: '' })).toBe(false);
  expect('label' in shape({ value: 'a = b', label: null })).toBe(false);
});
test.each(['mark', 'highlight', 'current', 'active', 'step'])('%s points out one line', (name) => {
  expect(shape({ lines: ['a = b', '= c', '= d'], [name]: 2 }).mark).toBe(2);
});
test('the marked line is the nearest one, and a place outside the formula is none', () => {
  const lines = ['a = b', '= c', '= d'];
  expect(shape({ lines, mark: 0 }).mark).toBe(0);
  expect(shape({ lines, mark: 1.4 }).mark).toBe(1);
  expect(shape({ lines, mark: '1' }).mark).toBe(1);
  for (const mark of [3, -1, 'last', null, false, '']) expect('mark' in shape({ lines, mark })).toBe(false);
});
test('every prop is taken, so nothing is left for the host to refuse', () => {
  const props = Object.fromEntries(formulaAttributes.map((name) => [name, undefined]));
  expect(Object.keys(shape({ ...props, value: 'a = b' }))).toEqual(['lines']);
  expect(formulaAttributes).toEqual(expect.arrayContaining(['label', 'value', 'lines', 'mark']));
  expect(new Set(formulaAttributes).size).toBe(formulaAttributes.length);
});
test('a line too long ends in an ellipsis after a sign, and never inside a bracket', () => {
  const cutOf = (value: string) => (shape({ lines: ['a = b', value] }).lines as string[])[1];
  const sum = 'x = ' + 'a_1 + '.repeat(200) + 'b';
  expect(sum.startsWith(cutOf(sum).slice(0, -2))).toBe(true);
  expect(cutOf(sum)).toMatch(/ a_1 \+ \u2026$/);
  expect(cutOf(sum).length).toBeGreaterThan(formulaLongest - 12);
  // Half of a fraction says something else than the fraction.
  const long = 'c + '.repeat(300) + 'd';
  expect(cutOf(`y = a + \\frac{${long}}{2}`)).toBe('y = a + \u2026');
  expect(cutOf(`y = a \\cdot sqrt(${long})`)).toBe('y = a \\cdot \u2026');
  expect(cutOf(`y = \\begin{cases} ${long} \\end{cases}`)).toBe('y = \u2026');
  // Nor half of an absolute value or of a set, whatever they are written with.
  for (const [open, shut] of [['|', '|'], ['\\left|', '\\right|'], ['\\{', '\\}'], ['\\lfloor', '\\rfloor'], ['\u230a', '\u230b']])
    expect(cutOf(`y = a + ${open} ${long} ${shut}`)).toBe('y = a + \u2026');
  // A bar alone stands between two things.
  expect(cutOf(`y = a | b + ${long}`)).toMatch(/^y = a \| b \+ c .* c \+ \u2026$/);
  // Without spaces, and never in a longer sign, a power or a number.
  expect(cutOf('x=' + 'a+'.repeat(600) + 'b')).toMatch(/^x=(?:a\+){498} \u2026$/);
  for (const odd of ['a=>b', '1e+5', 'x^+y']) expect(cutOf(`y = ${odd}${'z'.repeat(1000)}`)).toBe('y = \u2026');
  // The space after a backslash and a comma is no comma.
  expect(cutOf(`y = 3\\, ${'z'.repeat(1000)}`)).toBe('y = \u2026');
  // The dollar signs around it go, as one alone would be drawn, and it may fit without them.
  expect(cutOf(`$$${sum}$$`)).toBe(cutOf(sum));
  expect(cutOf(`$${'x'.repeat(formulaLongest)}$`)).toBe('x'.repeat(formulaLongest));
  // The arguments of a command are no terms.
  expect(() => cutOf(`\\frac {a} {${long}}`)).toThrow('formula: line 2 is longer than 1000 characters and cannot be cut');
  expect(item.safeParse({ lines: [cutOf(sum)] }).success).toBe(true);
});
test('the limits are the most that is drawn', () => {
  const most = Array.from({ length: formulaMost }, (_, i) => `x = ${i}`);
  expect(shape({ lines: most }).lines).toHaveLength(formulaMost);
  expect(shape({ value: 'x'.repeat(formulaLongest) }).lines).toEqual(['x'.repeat(formulaLongest)]);
  expect(() => shape({ lines: [...most, 'x = 12'] })).toThrow('formula: lines holds at most 12 lines, not 13');
  expect(() => shape({ lines: ['a = b', 'x'.repeat(formulaLongest + 1)] })).toThrow(
    'formula: line 2 is longer than 1000 characters and cannot be cut without changing what it says. Write it on two lines'
  );
});
test.each([
  [{}, 'formula: value needs a formula'],
  [{ value: '   ' }, 'formula: value needs a formula'],
  [{ lines: [] }, 'formula: value needs a formula'],
  [{ lines: ['', null] }, 'formula: value needs a formula'],
  [{ lines: 'a = b' }, 'formula: lines must be a list of formulas'],
  [{ lines: [['a = b']] }, 'formula: line 1 must be text'],
  [{ value: { a: 1 } }, 'formula: value must be text'],
  [{ value: 'a = b', label: ['Name'] }, 'formula: label must be text'],
])('what cannot be drawn is refused by name: %j', (props, message) => {
  expect(() => shape(props)).toThrow(message);
});
test('children that are not text are refused', () => {
  expect(() => shape({}, [{ tag: 'text' }])).toThrow('formula: its text must be text');
});
test('a formula is never refused for what it says', () => {
  for (const value of ['@@ ## ((unbalanced]^^__$)', ')))///^*^_', '\\frac{', '{}{}{}', '<script>alert(1)</script>'])
    expect(shape({ value }).lines).toEqual([value]);
});

test('the field takes what the guest makes and nothing else', () => {
  expect(item.safeParse({ lines: ['a = b', '= c'], mark: 1, label: 'Name' }).success).toBe(true);
  expect(item.safeParse({}).success).toBe(true);
  for (const bad of [
    { lines: [] },
    { lines: [''] },
    { lines: [1] },
    { lines: 'a = b' },
    { lines: ['x'.repeat(formulaLongest + 1)] },
    { lines: Array.from({ length: formulaMost + 1 }, () => 'a') },
    { lines: ['a'], value: 'a' },
  ])
    expect(item.safeParse(bad).success, JSON.stringify(bad).slice(0, 60)).toBe(false);
});
test.each<[Partial<FormulaItem>, string | undefined]>([
  [{ lines: ['a = b'] }, undefined],
  [{ lines: ['a = b', '= c'], mark: 1 }, undefined],
  [{}, 'formula: value needs a formula'],
  [{ lines: [] }, 'formula: value needs a formula'],
  [{ lines: ['a = b'], mark: 1 }, 'formula: mark 1 is not one of the 1 lines'],
  [{ lines: ['a = b'], mark: -1 }, 'formula: mark -1 is not one of the 1 lines'],
  [{ lines: ['a = b'], mark: 0.5 }, 'formula: mark 0.5 is not one of the 1 lines'],
])('the validator names what is wrong with %j', (p, message) => {
  expect(checkFormula(p)).toBe(message);
});
