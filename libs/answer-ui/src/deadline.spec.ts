import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import { clock, countdown, limits } from './clock';
import { createCompiler } from './compiler';
import { createGuests } from './guests';
import { createRuntime } from './runtime';
import { compileAnswerUi } from './compiler-api';
import { viewChange } from './primitives';

let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
const frozen = clock.now;
const { steps, ms } = limits.event;
afterEach(() => {
  clock.now = frozen;
  Object.assign(limits.event, { steps, ms });
  vi.useRealTimers();
});

/** Statements of the guest's own language, run while it starts. */
function start(work: string) {
  const answer = engine.open();
  const compiler = createCompiler((program) => answer.install(program), 'recording');
  try {
    compiler.push(
      [
        ':::logic',
        `const [n, setN] = useState((()=>{${work}return 3})())`,
        ':::',
        '<stack>',
        '<slider label="Servings" min={1} max={12} value={n} onChange={v => setN(v)} />',
        '</stack>\n',
      ].join('\n')
    );
  } finally {
    answer.dispose();
  }
}
/** An answer whose text is drawn from n, which its slider sets. */
function open(logic: string, text: string) {
  const guest = engine.open();
  const programs = compileAnswerUi(
    `:::jsx\nfunction Answer() {\nconst [n, setN] = useState(0);\n${logic}\nreturn <stack>\n<input type="range" label="N" min={0} max={9} value={n} onChange={setN}/>\n<text>{${text}}</text>\n</stack>\n}\n:::`
  );
  let frame;
  for (const p of programs) frame = guest.install(p);
  const last = frame?.nodes[1];
  return {
    guest,
    text: last?.type === 'view' ? last.items[0].text : undefined,
    move: (n: number) => guest.inputMessage(2, 0, viewChange(0, n)),
  };
}
const undone = { type: 'rejected', revision: 2, index: 0 };

test('an endless loop is stopped by its work, whatever the time', () => {
  expect(() => start('for(let i=0;i<100000000;i++){}')).toThrow(
    'QuickJS work limit exceeded'
  );
});

test('a guest is not refused for time it spent waiting for the processor', () => {
  // Each reading is 300 ms after the last, as on a computer with too much
  // to do. The loop is long enough to be checked twice.
  let now = 0;
  let reads = 0;
  clock.now = () => (reads++, (now += 300));
  start('for(let i=0;i<20000;i++){}');
  expect(reads).toBeGreaterThan(2);
});

test('a guest whose steps are slow is stopped by the time', () => {
  let now = 0;
  clock.now = () => (now += limits.start.ms);
  expect(() => start('for(let i=0;i<20000;i++){}')).toThrow(
    'QuickJS deadline exceeded'
  );
});

test('an edit that never ends is undone and the next one works', () => {
  const grid = 'Array.from({length:512},()=>0)';
  const { guest, move } = open(
    '',
    `n===3 ? ${grid}.map(()=>${grid}.map(()=>${grid}.map(x=>x))).length : n`
  );
  const before = guest.checkpoint();
  expect(move(3)).toEqual(undone);
  expect(guest.checkpoint()).toEqual(before);
  expect(move(2)).toMatchObject({ indices: [0, 1] });
  guest.dispose();
});

// One native call each, or a few, over a list of 32,768 or a text of 16,384.
const list = 'Array(64).fill(Array(512).fill(1.5)).flat()';
const text = '"ab".repeat(8192)';
test.each([
  ['flat', 'Array(512).fill(Array(512).fill([])).flat(9).length'],
  ['slice', `Array(512).fill(${list}).map(x=>x.slice().length).length`],
  ['concat', `Array(512).fill(${list}).map(x=>x.concat(1).length).length`],
  ['spread', `Array(512).fill(${list}).map(x=>[...x].length).length`],
  ['arguments', `Array(512).fill(${list}).map(x=>Math.max(...x)).length`],
  ['indexOf', `Array(512).fill(${list}.slice(0, 16384)).map(x=>x.indexOf(2)).length`],
  ['join', `Array(512).fill(Array(512).fill(1.5)).map(x=>x.join("")).length`],
  ['list to text', `Array(512).fill(Array(512).fill(1.5)).map(x=>String(x)).length`],
  ['sort', `Array(64).fill(Array.from({length:512},(_, i)=>i * 7919 % 513)).flat().sort().length`],
  ['upper case', `Array(512).fill(0).map(()=>${text}.toUpperCase().length).length`],
  ['search', `Array(512).fill(${text}).map(x=>x.includes("${'ab'.repeat(20)}c")).length`],
  ['search from the end', `Array(512).fill(${text}).map(x=>x.lastIndexOf("${'ba'.repeat(20)}c")).length`],
  ['last place', `Array(512).fill(${list}.slice(0, 16384)).map(x=>x.lastIndexOf(2)).length`],
  ['part', `Array(512).fill(${text}).map(x=>x.substring(1).length).length`],
  ['trim', `Array(512).fill(${text}).map(x=>x.trimStart().length + x.trimEnd().length).length`],
  ['replace', `Array(512).fill(${text}).map(x=>x.replaceAll("a", "c").length).length`],
])('a long native %s takes steps in proportion', (_, work) => {
  limits.event.steps = 200_000;
  const { guest, move } = open('', `n===3 ? ${work} : n`);
  expect(move(3)).toEqual(undone);
  expect(move(2)).toMatchObject({ indices: [0, 1] });
  guest.dispose();
});

// Ordinary work, a few milliseconds of it.
const codes = (from: number) =>
  `Array.from({length:512}, (_, i)=>\`Product code number \${${from} + i}\`)`;
test.each([
  ['names without the repeated ones', 512, 'a.filter((x, i, all)=>all.indexOf(x)===i).length'],
  ['what two lists share', 512, 'a.filter(x=>b.includes(x)).length + b.filter(x=>!a.includes(x)).length'],
  ['two lists compared by hand', 12, 'a.filter(x=>b.some(y=>y===x)).length'],
  ['two turns of a grid', 236, 'next(next(cells.filter((_, i)=>i % 5 < 2).map(([r, c])=>r + "," + c))).length'],
  ['a sum for each entry', 512, 'a.map((_, i)=>a.reduce((t, _, k)=>t + k * i, 0)).length'],
])('%s is allowed', (_, result, work) => {
  const { guest, move } = open(
    `const a = ${codes(1000)};
const b = ${codes(1500)};
const cells = Array.from({length:512}, (_, i)=>[Math.floor(i / 23), i % 23]);
const around = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const next = alive => cells.filter(([r, c])=>{
const near = around.filter(([y, x])=>alive.includes((r + y) + "," + (c + x))).length;
return near===3 || (near===2 && alive.includes(r + "," + c));
}).map(([r, c])=>r + "," + c);`,
    `n===3 ? ${work} : n`
  );
  expect(move(3)).toMatchObject({
    nodes: [{}, { items: [{ text: String(result) }] }],
  });
  guest.dispose();
});

// Nothing is called between these, and each reads 16,384 characters.
test.each(['a===b', 'a!==b', 'a<b', 'a>=b', 'a<1', 'a*1', '-a', 'Number(a)', 'parseFloat(a)', 'isNaN(a)', 'Math.ceil(a)', 'Object.is(a, b)', 'Math.max(a, 1)', 'Math.max(...[a, b])'])(
  '%s takes steps in proportion to the text',
  (compare) => {
    const { guest, move } = open(
      'const a = "12".repeat(8192);\nconst b = "12".repeat(8192);',
      `n===3 ? Array(512).fill(0).map(()=>[${Array(300).fill(compare)}].length).length : n`
    );
    expect(move(3)).toEqual(undone);
    expect(move(2)).toMatchObject({ indices: [0, 1] });
    guest.dispose();
  }
);

// Here the runtime itself reads what the program wrote.
const many = (work: string) =>
  `<text>{Array(512).fill(0).map(()=>[${Array(8).fill(work)}].length).length}</text>`;
const drawn = (part: string) =>
  `<box>{Array(20).fill(0).map(() => ${part})}</box>`;
const grid = 'Array(512).fill(Array(512).fill(0))';
const empty = `({${Array.from({ length: 500 }, (_, i) => `f${i}: undefined`)}})`;
test.each([
  ['the name of a field', many('({x: 1})[a]')],
  // The engine itself counts the pattern for more digits than this.
  ['a place in a list', many('[0][digits]')],
  ['a text formatted as a number', many('a.toLocaleString("en-US", {style: "percent"})')],
  ['the digits after a point', many('(1).toFixed(zeros)')],
  ['the length to fill up to', many('"x".padStart(zeros)')],
  ['a place in a text', many('"x".at(zeros)')],
  ['the levels of a list', many('[1].flat(zeros)')],
  ['the digits of a number', many('n.toLocaleString("en-US", {maximumFractionDigits: a})')],
  ['the choices of a select', drawn('<select label="S" options={Array(512).fill(a)} value={0} onChange={setN} />')],
  ['the choice of a select', drawn('<select label="S" options={Array(512).fill(a)} value={b} onChange={setN} />')],
  ['the limits of a shape', '<svg width={90} height={90} label="B">{Array(20).fill(0).map(() => <circle cx={1} cy={1} r={1} label="H" dragX={Array.from({length: 512}, (_, i)=>texts[i % 16])} onDrag={setN} />)}</svg>'],
  ['a list no prop takes', `<text fill={Array(512).fill(${grid})}>x</text>`],
  ['the empty fields of a record', `<text fill={Array(100).fill(Array(512).fill(${empty}))}>x</text>`],
])('%s takes steps in proportion', (_, part) => {
  // Only the work may stop it here, not the time it took.
  limits.event.ms = 60_000;
  const guest = engine.open();
  const programs = compileAnswerUi(
    `:::jsx\nfunction Answer() {\nconst [n, setN] = useState(0);
const a = "12".repeat(8192); const b = "21".repeat(8192); const zeros = "0".repeat(16384);
const digits = "1".repeat(9000);
const texts = Array.from({length:16}, (_, i)=>"12".repeat(8000) + i);
return <stack>\n${part}\n</stack>\n}\n:::`
  );
  expect(() => programs.forEach((p) => guest.install(p))).toThrow(
    'QuickJS work limit exceeded'
  );
  guest.dispose();
});

test.each([
  ['adding', '(t, i)=>t + t'],
  ['a template', '(t, i)=>`${t}${t}`'],
  ['joining', '(t, i)=>[t, t].join("")'],
  ['a list', '(t, i)=>String([t, t])'],
  ['a short text', '(t, i)=>Array(512).fill(0).reduce(u=>u + "-", t)', 33],
  ['a short text in front', '(t, i)=>Array(512).fill(0).reduce(u=>"-" + u, t)', 33],
])('text cannot grow without end by %s', (_, step, turns = 16) => {
  const { guest, move } = open(
    '',
    `n===3 ? Array(${turns}).fill(0).reduce(${step}, "x").length : n`
  );
  expect(move(3)).toEqual(undone);
  guest.dispose();
});

test('counted native calls give the usual results', () => {
  const cases: [string, unknown][] = [
    ['[10, 9, 1, "b", "B", undefined, true].sort()', [10, 9, 1, 'b', 'B', undefined, true].sort()],
    ['[3, 1, 2].sort((a, b) => b - a)', [3, 2, 1]],
    ['[1, [2, [3, [4]]]].flat().length', 3],
    ['[1, [2, [3, [4]]]].flat(2)', [1, 2, 3, [4]]],
    ['[1, [2]].flat(0).length', 2],
    ['[1, 2].flatMap((x, i) => [x, [i]])', [1, [0], 2, [1]]],
    ['[1, [2, [3]], null, "x"].join("/")', '1/2,3//x'],
    ['[1, 2].concat([3, [4]], 5)', [1, 2, 3, [4], 5]],
    ['[1, 2, 3].slice(-2).reverse()', [3, 2]],
    ['[1, 2, 3].slice(1, 2)', [2]],
    ['["a", "b"].includes("b")', true],
    ['["a", "b"].indexOf("b")', 1],
    ['"a-b-c".split("-", 2)', ['a', 'b']],
    ['"abc".split("")', ['a', 'b', 'c']],
    ['"7".padStart(3, "0") + "7".padEnd(3)', '0077  '],
    ['" Ab ".trim().toUpperCase() + "Ab".toLowerCase()', 'ABab'],
    ['"abcabc".indexOf("c", 3)', 5],
    ['[1, [2, [3]]].flat("1")', [1, 2, [3]]],
    ['[1, 2].at(-1) + "abc".at(-1)', '2c'],
    ['"abc".startsWith("b", 1) && "abc".endsWith("b", 2)', true],
    ['(1.005).toFixed(1) + (5).toString(2) + (5).toString()', '1.01015'],
    ['Math.max(...[1, 5, 3]) + [...[1, 2], 3].length', 8],
    ['`${1}${"a"}` + n + null + true', '1a0nulltrue'],
  ];
  const { guest, text } = open(
    `const all = [${cases.map(([code]) => code).join(', ')}]`,
    'all.map(x => String(x)).join("; ")'
  );
  expect(text).toBe(cases.map(([, value]) => String(value)).join('; '));
  guest.dispose();
});

test('a page that was busy hears a reply before it stops waiting', () => {
  let fire = () => undefined as unknown;
  const real = globalThis.setInterval;
  globalThis.setInterval = ((fn: () => void) => ((fire = fn), 0)) as never;
  try {
    const expired = vi.fn();
    countdown(5000, expired);
    // However long the page was blocked, its timer runs once afterwards.
    fire();
    expect(expired).not.toHaveBeenCalled();
    for (let i = 0; i < 4; i++) fire();
    expect(expired).toHaveBeenCalledOnce();
  } finally {
    globalThis.setInterval = real;
  }
});

test('the wait for a reply is as long as it says and can be ended', () => {
  vi.useFakeTimers();
  const expired = vi.fn();
  const stop = countdown(1000, expired);
  vi.advanceTimersByTime(999);
  stop();
  vi.advanceTimersByTime(5000);
  expect(expired).not.toHaveBeenCalled();
  countdown(1000, expired);
  vi.advanceTimersByTime(1000);
  expect(expired).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(5000);
  expect(expired).toHaveBeenCalledOnce();
});

// Parts that do not use n, and one that never ends once n is 3.
const work = (turns: number) =>
  `Array(${turns}).fill(0).map(()=>Array(512).fill(0).map(x=>x).length).length`;
/** Edit a block on a slow computer. Says what came back, and after how long. */
function editSlowly(parts: number, turns: number, wait: number) {
  const guests = createGuests(engine);
  const programs = compileAnswerUi(
    `:::jsx\nfunction Answer() {\nconst [n, setN] = useState(0);\nreturn <stack>\n<input type="range" label="N" min={0} max={9} value={n} onChange={setN}/>\n` +
      `<text>{${work(turns)}}</text>\n`.repeat(parts) +
      `<text>{n===3 ? ${work(512)} + ${work(512)} + ${work(512)} + ${work(512)} : n}</text>\n</stack>\n}\n:::`
  );
  for (const program of programs) guests.run(1, { type: 'install', program });
  let now = 0;
  // Each 10,000 steps take 10 ms, so that the edit runs out of time.
  clock.now = () => (now += 10);
  const reply = guests.run(
    1,
    { type: 'input', revision: programs.length, index: 0, value: viewChange(0, 3) },
    false,
    wait
  );
  clock.now = frozen;
  guests.run(1, { type: 'close' });
  return { reply, now };
}
test.each([
  ['a worker of its own', limits.replyMs],
  ['a shared worker', limits.shared.replyMs],
])('on %s an edit and its undoing end before the page stops waiting', (_, wait) => {
  // A replay of all of these takes longer than any page waits.
  const long = editSlowly(29, 400, wait);
  expect(long.reply).toBeNull();
  expect(long.now).toBeGreaterThan(limits.event.ms);
  expect(long.now).toBeLessThan(wait);
  const short = editSlowly(3, 1, wait);
  expect(short.reply).toMatchObject({
    reply: { type: 'rejected', revision: 5, index: 0 },
  });
  expect(short.now).toBeLessThan(wait);
});
