import { beforeAll, describe, expect, test } from 'vitest';
import { compileAnswerUi } from './compiler-api';
import { viewChange } from './primitives';
import type { Frame } from './protocol';
import { createRuntime } from './runtime';

// JavaScript and JSX that authors wrote and the language used to refuse.
let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
type Item = Record<string, unknown>;
function open(source: string) {
  const guest = engine.open();
  const programs = compileAnswerUi(`:::jsx\n${source}\n:::`);
  const frame = programs.map((p) => guest.install(p)).at(-1) as Frame;
  return { guest, frame };
}
const items = (frame: { nodes: unknown[] }, node: number) =>
  (frame.nodes[node] as { items: Item[] }).items;
const answer = (setup: string, body: string, before = '') =>
  `${before}\nfunction Answer() {\nconst [n, setN] = useState(1)\n${setup}\nreturn (\n<stack>
<input type="range" label="N" min={0} max={9} value={n} onChange={setN} />\n${body}\n</stack>\n)\n}`;
/** What an expression is as a text, at each value of `n`. */
function shows(setup: string, code: string, before = '', at = [1]) {
  const { guest } = open(answer(setup, `<text>{"" + ${code}}</text>`, before));
  try {
    return at.map((n) => items(guest.input(2, 0, viewChange(0, n)), 1)[0].text);
  } finally {
    guest.dispose();
  }
}
const refusal = (source: string) => {
  try {
    open(source).guest.dispose();
  } catch (error) {
    const { cause, message } = error as Error;
    return String(cause ?? message);
  }
  return 'drawn';
};

describe('taking a list or a record apart', () => {
  const states = 'const states = [["First", 1, { kind: "a", at: [3, 4] }], ["Second", 2, { kind: "b", at: [5, 6] }]]\n';
  test('works on a constant of the answer, which follows the controls', () => {
    expect(shows(states + 'const [name, size] = states[n]', 'name + size', '', [1, 0])).toEqual(['Second2', 'First1']);
    expect(shows(states + 'const { kind } = states[n][2]', 'kind', '', [1, 0])).toEqual(['b', 'a']);
  });
  test('works inside functions, before the answer and in it', () => {
    const apart = 'const [name, , { kind, at: [x, y] }] = row\nreturn name + kind + x + y';
    expect(shows(states + `function tell(row) {\n${apart}\n}`, 'tell(states[n])')).toEqual(['Secondb56']);
    expect(shows(states, 'tell(states[n])', `function tell(row) {\n${apart}\n}`)).toEqual(['Secondb56']);
    expect(shows(states + `const tell = (row) => {\n${apart}\n}`, 'tell(states[n])')).toEqual(['Secondb56']);
  });
  test('goes as deep as it is written, in a constant and in what a function takes', () => {
    expect(shows(states + 'const [[, first], [, second, { at: [x] }]] = states', '[first, second, x].join()')).toEqual(['1,2,5']);
    expect(shows(states, 'states.map(([name, size, { at: [x] }]) => name + size + x).join()')).toEqual(['First13,Second25']);
    expect(shows('', 'far([3, 4])', 'function far([x, y]) { return Math.hypot(x, y) }')).toEqual(['5']);
  });
  test('gives what is missing the value written for it', () => {
    expect(shows('const [a, b = a + 1] = [n]\nconst { c = 7, "d-e": d = 8 } = { "d-e": 9 }', '[a, b, c, d].join()')).toEqual(['1,2,7,9']);
    expect(shows('', '[draw({ x: 1 }), draw({ x: 1, size: 2 })].join()', 'function draw({ x, size = 4 }) { return x + size }')).toEqual(['5,3']);
    expect(shows('const times = (x, by = 3) => x * by', '[times(2), times(2, 2)].join()')).toEqual(['6,4']);
  });
  test('takes the rest of a list', () => {
    expect(shows('const [first, ...others] = [n, 2, 3]', 'first + "|" + others.join()')).toEqual(['1|2,3']);
  });
  test('takes a text apart into its characters', () => {
    expect(shows('const [h, i] = "hi"', 'i + h')).toEqual(['ih']);
  });
  test('says what it needs when there is no list', () => {
    expect(refusal(answer('const [name, size] = [[1, 2]][n]', '<text>{name}</text>'))).toBe('const [name, size] needs a list, and got undefined');
    expect(refusal(answer('const [name] = { name: 1 }', '<text>{name}</text>'))).toBe('const [name] needs a list, and got a record');
  });
  test('says what is not there in a record, inside another one and in a function', () => {
    const text = '<text>{a}</text>';
    expect(refusal(answer('const { a, "b-c": b } = [][n]', text))).toBe('const {a, b-c} needs a record, and got undefined');
    expect(refusal(answer('const { a } = null', text))).toBe('const {a} needs a record, and got null');
    expect(refusal(answer('const [[a, { b }]] = []', text))).toBe('[a, …] needs a list, and got undefined');
    expect(refusal(answer('const { at: { a } } = {}', text))).toBe('{a} needs a record, and got undefined');
    expect(refusal(answer('const a = [[1, 2], undefined].map(([x, , y]) => x)', text))).toBe('[x, , y] needs a list, and got undefined');
    expect(refusal(answer('', '<text>{first()}</text>', 'function first({ a }) { return a }'))).toBe('{a} needs a record, and got undefined');
    // What is written for a missing one still comes first.
    expect(shows('const { at: { a } = { a: 3 }, b: [c] = [4] } = {}', '(a + c)')).toEqual(['7']);
    expect(shows('const first = ({ a = 2 } = {}) => a', 'first()')).toEqual(['2']);
  });
  test('gives the rest as a list of its own, which may change', () => {
    expect(shows('const list = [n, 2, 3]\nconst swap = () => {\nconst [first, ...rest] = list\nrest.push(first)\nrest[0] = 9\nreturn rest.join() + "|" + list.join()\n}', 'swap()')).toEqual(['9,3,1|1,2,3']);
  });
  test('says how to write what it does not take', () => {
    expect(refusal(answer('const last = ([a, ...b]) => b', '<text>a</text>'))).toBe('Take the rest of a list in a const of its own, or with .slice');
    expect(refusal(answer('const { a, ...b } = { a: 1 }', '<text>a</text>'))).toBe('Name each field to take from a record');
  });
  test('can never reach a built-in property', () => {
    expect(shows('const { constructor: a, length: b } = [1]', '[a, b].map((x) => x === undefined).join()')).toEqual(['true,true']);
  });
  test('makes a long list pay for its rest, however often it is taken', () => {
    const setup = `const long = Array.from({ length: 200 }, () => Array(512).fill(1)).flat()
const rest = () => {\nconst [a, ...b] = long\nreturn b.length\n}`;
    expect(shows(setup, 'rest()')).toEqual(['102399']);
    expect(() => open(answer(setup, '<text>{Array.from({ length: 512 }, rest).join()}</text>'))).toThrow('work limit exceeded');
  });
});

describe('names that the language uses too', () => {
  test('a name of the answer comes before the one of the language', () => {
    expect(shows('const clock = "10:00"', 'clock')).toEqual(['10:00']);
    expect(shows('const Math = { max: 3 }', 'Math.max')).toEqual(['3']);
    expect(shows('const String = (x) => "<" + x + ">"', 'String(n)')).toEqual(['<1>']);
    expect(shows('const Number = 4', 'Number')).toEqual(['4']);
    expect(shows('', 'Array(3).join() + "|" + Array(n)', 'function Array(x) { return [x, x] }')).toEqual(['3,3|1,1']);
    expect(shows('', '["a", "b"].map((clock) => clock + clock).join()')).toEqual(['aa,bb']);
    expect(shows('', 'clock({ String: 2 })', 'function clock({ String }) { return String * 2 }')).toEqual(['4']);
  });
  test('and the names it leaves alone mean what they did', () => {
    expect(shows('const clock = "10:00"', '(Math.max(1, 2) + String(3) + Math.floor(Math.PI))')).toEqual(['233']);
  });
  test('a clock still ticks where its name is a state or a time of day', () => {
    const { guest, frame } = open(`function Answer() {
const [clock, setClock] = useState(0)
useEffect(() => clock.every(1000, () => setClock((t) => t + 1)), [])
return <stack>
<text>{"t" + clock}</text>
</stack>
}`);
    expect(items(frame, 0)[0].text).toBe('t0');
    const [{ id, ms }] = guest.clocks();
    expect(ms).toBe(1000);
    expect(guest.tick(1, id)).toMatchObject({ nodes: [{ items: [{ text: 't1' }] }] });
    guest.dispose();
  });
  test('a list called clock keeps its own every', () => {
    expect(shows('const clock = [1, 2]', 'clock.every((x) => x > 0)')).toEqual(['true']);
  });
  test('the two that cannot be hidden are named', () => {
    expect(refusal(answer('const useState = 1', '<text>a</text>'))).toBe('useState is a word of the language: choose another name');
    expect(refusal(answer('', '<text>{[1].map((useEffect) => 1)}</text>'))).toBe('useEffect is a word of the language: choose another name');
  });
});

describe('a function that calls itself', () => {
  test('can be an arrow', () => {
    expect(shows('const height = (k) => k === 0 ? 0 : 1 + height(k - 1)', 'height(n)', '', [1, 6])).toEqual(['1', '6']);
    expect(shows('const tree = [1, [2, [3]]]\nconst depth = (t) => { if (!Array.isArray(t)) return 0\nreturn 1 + Math.max(...t.map(depth)) }', 'depth(tree)')).toEqual(['3']);
    expect(shows('', 'sum(4)', 'function sum(k) { const add = (i) => i ? i + add(i - 1) : 0\nreturn add(k) }')).toEqual(['10']);
  });
  test('means itself, not another of that name', () => {
    expect(shows('const pick = (k) => { const go = (j) => j ? go(j - 1) : "own"\nreturn go(k) }', 'pick(2)', 'function go() { return "other" }')).toEqual(['own']);
  });
  test('stops when it has no end', () => {
    expect(refusal(answer('const on = (k) => 1 + on(k)', '<text>{on(1)}</text>'))).not.toBe('drawn');
  });
  test('a value still cannot be made of itself', () => {
    expect(refusal(answer('const a = a + 1', '<text>{a}</text>'))).toMatch(/^Unbound name a/);
  });
});

describe('an answer without an outer stack', () => {
  test('draws one element', () => {
    const { guest, frame } = open('function Answer() {\n  return (\n    <code label="The change" remove={1} add={2} lines={["a", "b"]} />\n  )\n}');
    expect(frame.nodes).toHaveLength(1);
    expect(items(frame, 0)).toMatchObject([{ tag: 'code', label: 'The change' }]);
    guest.dispose();
  });
  test('runs its controls', () => {
    const { guest } = open('function Answer() {\nconst [n, setN] = useState(1)\nreturn <box>\n<input type="range" label="N" min={0} max={9} value={n} onChange={setN} />\n<text>{n * 2}</text>\n</box>\n}');
    expect(items(guest.input(1, 0, viewChange(1, 4)), 0)[2].text).toBe('8');
    guest.dispose();
  });
  test('draws the element of a component, and those of a fragment as direct children', () => {
    const card = open('function Card({ name }) { return <text>{name}</text> }\nfunction Answer() { return <Card name="A" /> }');
    expect(items(card.frame, 0)).toMatchObject([{ tag: 'text', text: 'A' }]);
    card.guest.dispose();
    const both = open('function Answer() {\nreturn <>\n<text>A</text>\n<text>B</text>\n</>\n}');
    expect(both.frame.nodes).toHaveLength(2);
    both.guest.dispose();
  });
  test('takes a stack that says how it looks', () => {
    const { guest, frame } = open('function Answer() {\nreturn <stack gap={2}>\n<text>A</text>\n<text>B</text>\n</stack>\n}');
    expect(items(frame, 0)).toMatchObject([{ tag: 'stack' }, { text: 'A' }, { text: 'B' }]);
    guest.dispose();
  });
  test('says what can be drawn when it is given a record or a function', () => {
    const wrong = 'Expected an element, a text or a number';
    expect(refusal(answer('const row = { tag: "text" }', '{row}'))).toBe(wrong);
    expect(refusal(answer('const row = () => 1', '{row}'))).toBe(wrong);
  });
  test('says what to return when it is none', () => {
    const wrong = 'Answer must return an element, such as <stack>…</stack>';
    expect(refusal('function Answer() { return 5 }')).toBe(wrong);
    expect(refusal('function Answer() { const a = 1 }')).toBe(wrong);
  });
});

describe('whole days', () => {
  const told = (code: string) => shows('', code)[0];
  test('are added to a date and counted between two', () => {
    expect(told('addDays("2026-08-23", 90)')).toBe('2026-11-21');
    expect(told('daysBetween("2026-08-23", "2026-11-21")')).toBe('90');
    expect(told('daysBetween("2026-11-21", "2026-08-23")')).toBe('-90');
    expect(told('addDays("2026-08-23", -n * 400)')).toBe('2025-07-19');
    expect(told('[addDays("2028-02-28", 1), addDays("2027-02-28", 1), addDays("2026-12-31", 1), addDays("1970-01-01", -1)].join()')).toBe(
      '2028-02-29,2027-03-01,2027-01-01,1969-12-31'
    );
  });
  test('are the days that JavaScript counts, over four centuries', () => {
    const from = Date.UTC(1890, 0, 1);
    const gaps = Array.from({ length: 80 }, (_, i) => i * 1861);
    expect(told(`Array.from({ length: 80 }, (_, i) => addDays("1890-01-01", i * 1861)).join()`)).toBe(
      gaps.map((n) => new Date(from + n * 864e5).toISOString().slice(0, 10)).join()
    );
    expect(told(`Array.from({ length: 80 }, (_, i) => daysBetween("1890-01-01", addDays("1890-01-01", i * 1861))).join()`)).toBe(gaps.join());
  });
  test('keep the time of a date that has one', () => {
    expect(told('addDays("2026-08-23T09:30", 1.5)')).toBe('2026-08-24T21:30');
    expect(told('addDays("2026-08-23T00:00", 1)')).toBe('2026-08-24T00:00');
    expect(told('daysBetween("2026-08-23T06:00", "2026-08-24T18:00")')).toBe('1.5');
    expect(told('daysBetween("2026-08-23", "2026-08-23T18:00")')).toBe('0.75');
    // Without a time the answer is the day that moment is on.
    expect(told('addDays("2026-08-23", 1.5) + addDays("2026-08-23", -0.5)')).toBe('2026-08-242026-08-22');
    // The noise of binary fractions is no day.
    expect(told('addDays("2026-08-23", 0.1 * 3 / 0.1 - 1e-13)')).toBe('2026-08-26');
  });
  test('read a date as a timeline does', () => {
    expect(told('[addDays("23 Aug 2026", 90), addDays("Aug 23, 2026", "90"), addDays("2026/08/23", 90)].join()')).toBe('2026-11-21,2026-11-21,2026-11-21');
  });
  test('work in functions, in lists and as a value', () => {
    expect(shows('', 'due("2026-08-23")', 'function due(day) { return addDays(day, 90) }')).toEqual(['2026-11-21']);
    expect(told('["2026-08-23", "2026-08-30"].map(addDays).join()')).toBe('2026-08-23,2026-08-31');
    expect(shows('const due = addDays("2026-08-23", n * 30)', 'due + (due < "2026-10-01")', '', [1, 3])).toEqual(['2026-09-22true', '2026-11-21false']);
  });
  test('leave their names to a program that has its own', () => {
    expect(shows('', 'addDays(1, 2)', 'function addDays(a, b) { return a + b }')).toEqual(['3']);
    expect(shows('const daysBetween = 4', 'daysBetween')).toEqual(['4']);
  });
  test.each([
    ['addDays("soon", 1)', 'addDays needs a date such as "2026-08-23" or "2026-08-23T09:30", and got "soon"'],
    ['addDays("2026-13-01", 1)', 'addDays needs a date such as "2026-08-23" or "2026-08-23T09:30", and got "2026-13-01"'],
    ['daysBetween("2026-08-23", 20261121)', 'daysBetween needs a date such as "2026-08-23" or "2026-08-23T09:30", and got 20261121'],
    ['daysBetween([1], "2026-08-23")', 'daysBetween needs a date such as "2026-08-23" or "2026-08-23T09:30", and got a list'],
    ['addDays("2026-08-23")', 'addDays needs a number of days, and got undefined'],
    ['addDays("2026-08-23", "x")', 'addDays needs a number of days, and got "x"'],
    ['addDays("9999-12-31", 0.9999999)', 'addDays goes past the years 1 to 9999'],
    ['addDays("2026-08-23", 1e7)', 'addDays goes past the years 1 to 9999'],
  ])('%s says what is wrong', (code, reason) => {
    expect(refusal(answer('', `<text>{${code}}</text>`))).toBe(reason);
  });
});
