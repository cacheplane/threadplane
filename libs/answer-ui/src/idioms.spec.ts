import { beforeAll, describe, expect, test } from 'vitest';
import { compileAnswerUi } from './compiler-api';
import { viewChange } from './primitives';
import { validateFrame, type Frame } from './protocol';
import { createRuntime } from './runtime';

// Harmless JavaScript that models write without thinking about it.
let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
const file = (setup: string, body: string, before = '') =>
  `:::jsx\n${before}\nfunction Answer() {\nconst [n, setN] = useState(1)\n${setup}\nreturn <stack>
<input type="range" label="N" min={0} max={9} value={n} onChange={setN} />\n${body}\n</stack>\n}\n:::`;
function open(setup: string, body: string, before = '') {
  const guest = engine.open();
  const programs = compileAnswerUi(file(setup, body, before));
  const frame = programs.map((p) => guest.install(p)).at(-1) as Frame;
  return { guest, frame };
}
const items = (frame: { nodes: unknown[] }, node = 1) =>
  (frame.nodes[node] as { items: Record<string, unknown>[] }).items;
/** What each expression is as a text. */
function values(codes: string[], setup = '', before = '') {
  const { guest, frame } = open(
    setup,
    codes.map((code) => `<text>{"" + String(${code})}</text>`).join('\n'),
    before
  );
  guest.dispose();
  return codes.map((_, i) => items(frame, i + 1)[0].text);
}
/** The same in Node, for what has to be ordinary JavaScript. */
const real = (code: string) =>
  String(new Function('n', `return (${code})`)(1));
const agrees = (codes: string[]) =>
  codes.forEach((code, i) => expect(values([code]), codes[i]).toEqual([real(code)]));

describe('rounding up and down', () => {
  test('needs no more pieces for the noise of binary fractions', () => {
    expect(2.4 * 1.8 / (0.3 * 0.6)).toBeGreaterThan(24);
    const cases: [string, string][] = [
      ['Math.ceil(2.4 * 1.8 / (0.3 * 0.6))', '24'],
      ['Math.ceil(0.1 * 3 / 0.1)', '3'],
      // What is left after most of it was taken away.
      ['Math.ceil((1000.1 - 1000) / 0.1)', '1'],
    ];
    expect(values(cases.map(([code]) => code))).toEqual(
      cases.map(([, value]) => value)
    );
  });

  test('is what JavaScript does for every other number', () => {
    const numbers = [
      '24.0001', '24.0000001', '23.9999', '-24.0001', '-0.5', '0.5', '0', '-0', '1e-9', '-1e-9',
      '1234567.891', '99999999.999', '999999999.001', '123456789012345.6', '9007199254740991',
      '-9007199254740991', '4503599627370495.5', '1e15 + 0.3', '1e21', '1e300', '1 / 0', '-1 / 0', '0 / 0',
      // Next to nothing is still something, and below zero it is as it was.
      '1e-16', '0.1 + 0.2 - 0.3', '-1e-16', '-23.999999999999996', '-24.000000000000004',
    ];
    for (const name of ['ceil', 'floor', 'trunc']) {
      const all = numbers.map((n) => `Math.${name}(${n})`);
      expect(values([`[${all.join(',')}].join(";")`]), name).toEqual([
        real(`[${all.join(',')}].join(";")`),
      ]);
    }
    agrees(['Math.ceil("2.2")', 'Math.floor("x")', 'Math.ceil(...[1.2, 5])', 'Math.ceil(true)']);
    // Rounding down gives places in lists, so it is never more than the number.
    agrees(['Math.floor(0.29 * 100)', 'Math.trunc(0.29 * 100)', 'Math.floor(24 - 4e-15)']);
    // Half of a digit is a matter of taste, so this is left as it is.
    agrees(['Math.round(1.005 * 100)', 'Math.round(-2.5)', 'Math.round(2.5)']);
  });

  test('keeps every place that a clock comes to inside its list', () => {
    // How far a clock is, in parts, where noise puts it next to a whole number.
    const up = new Map<number, Set<number>>();
    const down = new Map<number, Set<number>>();
    const note = (all: typeof up, parts: number, x: number) => {
      const off = Math.abs(x - Math.round(x));
      if (off && off < 1e-9) all.set(parts, (all.get(parts) ?? new Set()).add(x));
    };
    for (const step of [0.05, 0.1, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8])
      for (let cycle = 1; cycle <= 30; cycle++)
        for (const parts of [2, 3, 4, 5, 6, 8]) {
          let on = 0;
          let wrapped = 0;
          for (let i = 0; i < 1000; i++) {
            on += step;
            wrapped = (wrapped + step) % cycle;
            note(up, parts, (on % cycle) / (cycle / parts));
            note(up, parts, ((on % cycle) / cycle) * parts);
            note(up, parts, wrapped / (cycle / parts));
          }
          for (let left = cycle; left > 0; left -= step)
            note(down, parts, left / (cycle / parts));
        }
    const outside = (all: typeof up, place: string) => {
      let seen = 0;
      for (const [parts, set] of all) {
        // The largest and smallest are the ones that can fall out.
        const sorted = [...set].sort((a, b) => a - b);
        const ends = [...sorted.slice(0, 100), ...sorted.slice(-100)];
        seen += ends.length;
        expect(
          values([
            `[${ends.join(',')}].filter(x => { const i = ${place.replace('parts', String(parts))}; return i < 0 || i >= ${parts} }).join()`,
          ]),
          `${place} of ${parts}`
        ).toEqual(['']);
      }
      expect(seen).toBeGreaterThan(100);
    };
    outside(up, 'Math.floor(x)');
    outside(up, 'Math.trunc(x)');
    outside(down, 'parts - Math.ceil(x)');
    outside(down, 'Math.ceil(x) - 1');
  });

  test.each([
    ['counts up', '0', 'x + 0.1', 'Math.floor((t % 18) / 6)', 181],
    ['counts up and wraps', '0', '(x + 0.1) % 18', 'Math.floor(t / 6)', 181],
    ['counts down', '6', 'x > 0 ? x - 0.1 : 6', '3 - Math.ceil(t > 0 ? t / 2 : 3)', 61],
  ])('does not stop a clock that %s', (_, from, next, place, ticks) => {
    const guest = engine.open();
    const frames = compileAnswerUi(`:::jsx
function Answer() {
const [t, setT] = useState(${from})
const [on, setOn] = useState(false)
const phases = [{ name: "In" }, { name: "Hold" }, { name: "Out" }]
useEffect(() => { if (!on) return; return clock.every(100, () => setT(x => ${next})) }, [on])
return <stack>
<button onPress={() => setOn(true)}>Start</button>
<text>{phases[${place}].name}</text>
</stack>
}
:::`).map((p) => guest.install(p));
    const { revision } = frames.at(-1) as Frame;
    guest.inputMessage(revision, 0, 1);
    const [{ id }] = guest.clocks() as { id: number }[];
    const replies = Array.from({ length: ticks }, () => guest.tick(revision, id) as { type?: string });
    expect(replies.filter((reply) => reply.type === 'stalled')).toEqual([]);
    guest.dispose();
  });
});

describe('built-in functions without effects', () => {
  test('work as calls', () => {
    agrees([
      'Boolean(0)', 'Boolean("a")', 'Number.isFinite(1 / 0)', 'Number.isFinite("1")', 'Number.isInteger(5)',
      'Number.isInteger(5.5)', 'Number.isNaN(0 / 0)', 'Number.isNaN("x")', 'Number.isSafeInteger(2 ** 53)',
      'Number.parseFloat("1.5 kg")', 'Number.parseInt("12px", 10)', 'parseFloat(" 2.50")', 'parseInt("ff", 16)',
      'isNaN("x")', 'isFinite("12")', 'Array.isArray([1])', 'Array.isArray("a")', 'Object.is(0 / 0, 0 / 0)',
      'Object.is(n, 2)', 'String.fromCharCode("a".charCodeAt(0) + 3)', 'new Array(3).fill(2).join()',
      'Array.from("abc", (x, i) => x + i).join()', 'Array.from([1, 2]).length',
    ]);
  });

  test('work where a function is expected', () => {
    agrees([
      '[n > 5 && "a", "b", "", "c"].filter(Boolean).join()', '["1", "2"].map(Number).reduce((a, b) => a + b, 0)',
      '[1, 2].map(String).join("")', '["1.5", "x"].map(parseFloat).join()', '[1, 1 / 0].every(Number.isFinite)',
      '[1, 2.5].some(Number.isInteger)', '[1.4, 2.6].map(Math.round).join()', '[[1], 2].filter(Array.isArray).length',
    ]);
    expect(values(['[2.4 * 1.8 / (0.3 * 0.6)].map(Math.ceil).join()'])).toEqual(['24']);
  });

  test('have their constants', () => {
    agrees([
      '[3, 1].reduce((a, b) => Math.min(a, b), Infinity)', 'n < Infinity', '-Infinity', 'NaN',
      'Number.MAX_SAFE_INTEGER', 'Number.MIN_SAFE_INTEGER', 'Number.EPSILON', 'Number.MAX_VALUE',
      'Number.MIN_VALUE', 'Number.POSITIVE_INFINITY', 'Number.NEGATIVE_INFINITY', 'Number.NaN',
    ]);
  });

  test('read texts and lists', () => {
    agrees([
      '"abc".charAt(1)', '"abc".charCodeAt(1)', '"é".codePointAt(0)', '"abcd".substring(1, 3)', '" a ".trimStart() + "|"',
      '" a ".trimEnd() + "|"', '"abab".lastIndexOf("ab")', '[1, 2, 1].lastIndexOf(1)', '[1, 2, 3].findLast(x => x < 3)',
      '[1, 2, 3].findLastIndex(x => x < 3)', '["a", "b"].reduceRight((a, b) => a + b, "")',
      '[3, 1, 2].toSorted((a, b) => a - b).join()', '[3, 1, 2].toReversed().join()',
    ]);
  });

  test('give way to a name of the program', () => {
    expect(
      values(
        ['Boolean(1)', 'parseInt(2)', '[1].map(Number).join()', 'isFinite', 'NaN'],
        'const parseInt = x => "own " + x\nconst isFinite = "mine"\nconst NaN = 7\nfunction Number(x) { return "no " + x }',
        'function Boolean(x) { return "file " + x }'
      )
    ).toEqual(['file 1', 'own 2', 'no 1', 'mine', '7']);
    // A record of that name has fields, not the methods of the built-in.
    expect(values(['Number.MAX_VALUE'], 'const Number = { MAX_VALUE: 3 }')).toEqual(['3']);
    for (const code of ['Number.isFinite(1)', 'Array.isArray([1])', 'Object.is(1, 1)'])
      expect(() => values([code], `const ${code.split('.')[0]} = [1]`), code).toThrow('Unsupported method');
  });

  test('stay the only ones', () => {
    for (const code of [
      'Object', 'Array', 'globalThis', 'Function("1")', 'eval("1")', 'Number.prototype', 'Number.constructor',
      'Array.constructor("1")', 'Object.assign([1], [2])', 'Object.getPrototypeOf(n)', 'Array.prototype',
      'Boolean.call(1)', 'Boolean.constructor("1")', 'constructor.constructor("1")', 'Math.random()', '[1].map(Math.random)',
      '[1].map(Math.max)', 'parseInt.constructor("1")', 'isNaN.bind(1)', 'JSON.stringify([1])', 'new Date()', 'new Array(3)',
      'new Function("1")', 'Array.from({length: 600})', 'Array.from(9)',
    ])
      expect(() => values([code]), code).toThrow();
  });
});

describe('replacing in a text', () => {
  test('takes texts, once or everywhere', () => {
    agrees([
      '"a b a b".replace("a", "x")', '"a b a b".replaceAll("a", "xyz")', '"abc".replace("z", "x")', '"abc".replaceAll("", "-")',
      '"".replaceAll("", "-")', '"abc".replace("", "-")', '"1,234,567".replaceAll(",", "")', '"cost: X".replace("X", 5)',
      '"X".replace("X", "$5")',
    ]);
    // A dollar sign is a dollar sign.
    expect(values(['"X-".replace("X", "$&$`")'])).toEqual(['$&$`-']);
  });

  test('says so when it gets a pattern', () => {
    for (const code of ['"a b".replace(/ /g, "")', '"a b".split(/ /).length', '/a/.test("a")'])
      expect(() => values([code]), code).toThrow('Regular expressions are not supported');
  });

  test('makes no longer text than any other method', () => {
    const long = '"a".repeat(8000)';
    expect(values([`${long}.replaceAll("a", "bc").length`])).toEqual(['16000']);
    expect(() => values([`${long}.replaceAll("a", "bcd").length`])).toThrow();
    expect(() => values([`${long}.replaceAll("a", ${long}).length`])).toThrow();
  });
});

test('texts from codes are no longer than others', () => {
  const codes = (n: number) => `...Array(32).fill(Array(${n}).fill(97)).flat()`;
  expect(values([`String.fromCharCode(${codes(512)}).length`])).toEqual(['16384']);
  expect(() => values([`String.fromCharCode(${codes(512)}, 97).length`])).toThrow();
});

describe('writing to a list', () => {
  const go = (handler: string, setup = '') => {
    const { guest, frame } = open(
      `const [list, setList] = useState([1, 2, 3])\nconst base = [7, 8]\n${setup}`,
      `<button onPress={() => { ${handler} }}>Go</button>\n<text>{list.join() + "|" + base.join()}</text>`
    );
    const reply = guest.inputMessage(frame.revision, 1, 1) as { type?: string };
    const text = reply.type ?? items(guest.input(frame.revision, 0, viewChange(0, 4)), 2)[0].text;
    const { state } = guest.checkpoint();
    guest.dispose();
    return { text, state };
  };

  test.each([
    ['one entry of a copy', 'const next = list.slice(); next[1] = 9; setList(next)', '1,9,3'],
    ['a copy by spreading', 'const next = [...list]; next[n] = next[0] + 4; setList(next)', '1,5,3'],
    ['the function that sets it', 'setList(old => { const next = old.map(x => x); next[0] = 0; return next })', '0,2,3'],
    ['a condition', 'const next = list.concat(); if (n > 0) { next[2] = 6 } setList(next)', '1,2,6'],
    ['adding to an entry', 'const next = list.slice(); next[0] += 5; next[1] -= 1; next[2] *= 2; setList(next)', '6,1,6'],
    ['counting', 'const next = list.slice(); next[0]++; next[2]--; setList(next)', '2,2,2'],
    ['the next place', 'const next = list.slice(); next[next.length] = 4; setList(next)', '1,2,3,4'],
    ['push', 'const next = list.slice(); next.push(4, 5); setList(next)', '1,2,3,4,5'],
    ['push of what the list was before', 'const next = list.slice(); next.push(next.length, next.length, next.at(-1)); setList(next)', '1,2,3,3,3,3'],
    ['a place that was not found', 'const next = list.slice(); next[list.indexOf(9)] = 4; setList(next)', '1,2,3'],
    ['a digit kept as text', 'const next = list.slice(); next["1"] = 4; setList(next)', '1,4,3'],
    ['a sorted copy', 'const next = list.sort((a, b) => b - a); next[0] = 5; setList(next)', '5,2,1'],
  ])('works for %s', (_, handler, after) => {
    expect(go(handler).text).toBe(after + '|7,8');
  });

  test('never leaves a hole or takes a list for something else', () => {
    for (const handler of [
      'const next = list.slice(); next[9] = 4; setList(next)',
      'const next = "abc".slice(); next[0] = "x"; setList([next])',
      // What state cannot hold is refused, also when it comes in afterwards.
      'const next = list.slice(); setList(next); next[0] = [1]',
      'const next = list.slice(); setList(next); next[0] = () => 1',
    ])
      expect(go(handler), handler).toEqual({ text: 'rejected', state: [1, [1, 2, 3]] });
  });

  test('works while the answer is calculated', () => {
    const { guest, frame } = open(
      'const tips = []\nconst marks = Array(3).fill("-")\nmarks[n] = "x"\ntips.push("a" + n)',
      '<text>{marks.join("") + tips.join()}</text>'
    );
    expect(items(frame)[0].text).toBe('-x-a1');
    expect(items(guest.input(frame.revision, 0, viewChange(0, 2)))[0].text).toBe('--xa2');
    guest.dispose();
  });

  test('cannot reach state, a value of the answer or a list of another function', () => {
    for (const handler of [
      'list[0] = 9',
      'base[0] = 9',
      'list.push(9)',
      'base.push(9)',
      'base[0]++',
      'n = 9',
      'n++',
      'const same = list; same[0] = 9',
      'const next = [list]; next[0][0] = 9',
      'const next = [{ a: 1 }]; next[0].a = 9',
      'const one = { a: 1 }; one.a = 9',
      'const one = { a: 1 }; one["a"] = 9',
      'const next = list.slice(); [1].map(x => { next[0] = x; return x })',
      'Math[0] = 9',
      'const next = list.slice(); next.length = 0',
      'const next = list.slice(); next[0] ||= 1',
      'const next = list.slice(); next.push(...list)',
      'const next = list.slice(); setN(next[0] = 9)',
      '[1, 2][0] = 9',
    ])
      expect(() => go(handler), handler).toThrow();
    expect(() => go('list[0] = 9')).toThrow(/setter.*made in the same function/);
    // Sorting in place is the same: the page would not show it.
    expect(() => go('base.sort()')).toThrow('Use the list that .sort returns');
    expect(() => go('base.reverse()')).toThrow('Use the list that .reverse returns');
  });
});

describe('elements', () => {
  test('an ellipse is a plain shape', () => {
    const drawing = (shape: string) =>
      `<svg width={200} height={100} label="Bird">${shape}</svg>`;
    const body = '<ellipse cx={90} cy={50} rx={40 + n} ry={20} fill="ink" stroke="#123456" strokeWidth={2} />';
    const { guest, frame } = open('', drawing(body));
    expect(items(frame)[1]).toEqual({
      tag: 'ellipse', depth: 1, cx: 90, cy: 50, rx: 41, ry: 20, fill: 'ink', stroke: '#123456', strokeWidth: 2,
    });
    expect(() => validateFrame(frame)).not.toThrow();
    guest.dispose();
    for (const wrong of [
      body.replace(' ry={20}', ''),
      body.replace('ry={20}', 'ry={-1}'),
      body.replace('ellipse', 'ellipse label="Body" onPress={() => setN(2)}'),
      body.replace('ellipse', 'ellipse label="Body" onDrag={x => setN(x)}'),
    ])
      expect(() => open('', drawing(wrong)), wrong).toThrow();
    // Only a drawing holds a shape.
    expect(() => open('', body)).toThrow();
    expect(() => open('', drawing('<circle cx={9} cy={9} r={9} ry={9} fill="ink" />'))).toThrow();
  });

  test('a button without words between its tags says its label', () => {
    const { guest, frame } = open(
      '',
      '<button label={n > 1 ? "Again" : "Check"} onPress={() => setN(2)} />\n<button label="Own" onPress={() => setN(3)}>Words</button>'
    );
    expect(items(frame)[0]).toMatchObject({ text: 'Check', press: true });
    expect(items(frame, 2)[0]).toMatchObject({ text: 'Words', label: 'Own' });
    expect(items(guest.input(frame.revision, 1, 1))[0]).toMatchObject({ text: 'Again' });
    guest.dispose();
    for (const attributes of ['', 'label ', 'label="" '])
      expect(() => open('', `<button ${attributes}onPress={() => setN(2)} />`), attributes).toThrow();
  });
});
