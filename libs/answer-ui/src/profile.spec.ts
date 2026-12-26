import { expect, test } from 'vitest';
import { profile, example } from '../server/profile';
import { measure } from '../e2e/experiment-score';
import { createRuntime } from './runtime';
import { compileAnswerUi } from './compiler-api';
import { outputWarning } from './output-review';
import { mathConstants, mathMethods } from './js-math';

test('every Math name the compiler takes resolves in the installed Wasm guest', async () => {
  const expressions = [
    ...mathConstants.map((name) => 'Math.' + name),
    ...mathMethods.map((name) => 'Math.' + name + '(0.5,1)'),
  ];
  const guest = (await createRuntime()).open();
  try {
    expect(profile).toContain('Every Math constant and function, with its Math. prefix, but no Math.random.');
    const [program] = compileAnswerUi(
      wrap(
        '<text>{[' +
          expressions.join(',') +
          '].map(x=>String(x)).join(",")}</text>'
      )
    );
    const frame = guest.install(program);
    const node = frame.nodes[0];
    if (node.type !== 'view') throw Error('Expected JSX');
    const values = node.items[0].text?.split(',');
    expect(values).toHaveLength(expressions.length);
    expect(values).not.toContain('undefined');
  } finally {
    guest.dispose();
  }
});

test('warn about nonfinite numbers and literal expressions without changing the output', async () => {
  const engine = await createRuntime();
  for (const text of [
    'NaN per year',
    'Factor: " + (people/4).toFixed(2) + "',
    '25% more',
  ]) {
    const guest = engine.open();
    try {
      const frame = guest.install(
        compileAnswerUi(wrap('<text>' + text + '</text>'))[0]
      );
      expect(!!outputWarning(frame)).toBe(text !== '25% more');
    } finally {
      guest.dispose();
    }
  }
});

test('the limit probe catches problems missed by a small step', async () => {
  const engine = await createRuntime();
  const sample = {
    expanded: true,
    completed: true,
    deltas: [
      `function Answer(){
 const [x,setX]=useState(1)
 return <stack>
 <input label="Value" type="range" min={0} max={10} value={x} onChange={setX}/>
 <svg width={5} height={5} label="Dial"><circle cx={x*900} cy={1} r={1} fill="ink"/></svg>
 </stack>}`,
    ],
  };
  expect(measure(engine, sample).failure).toBeNull();
  expect(measure(engine, sample, true, true).failure).toBe('interaction');
});

test('the advertised file streams, runs and responds in QuickJS', async () => {
  expect(profile).toContain(example);
  expect(
    measure(await createRuntime(), {
      completed: true,
      expanded: true,
      deltas: [...example],
    })
  ).toMatchObject({ failure: null, tested: 8 });
});

const wrap = (body: string) =>
  ':::jsx\nfunction Answer(){return <stack>\n' + body + '\n</stack>}\n:::';
test('file helpers work across component, Answer and appended JSX scopes', async () => {
  const engine = await createRuntime();
  const file = `function format(n){return n.toLocaleString()}
function double(n){return n*2}
function Caption({value}){return <text>{format(double(value))}</text>}
function Answer(){
 const [n,setN]=useState(2)
 const amount=double(n)
 return <stack>
 <button onPress={()=>setN(n+1)}>Add</button>
 <Caption value={amount}/>
 <text>{format(amount)}</text>
 </stack>
}`;
  const result = measure(engine, {
    completed: true,
    expanded: true,
    deltas: [...file],
  });
  expect(result.failure).toBeNull();
  expect(result.changes?.[0].frame.nodes.slice(1)).toMatchObject([
    { items: [{ text: '12' }] },
    { items: [{ text: '6' }] },
  ]);
  for (const invalid of [
    'useState(1)',
    'globalThis',
    'n.constructor()',
    'Math.random()',
  ]) {
    expect(() =>
      compileAnswerUi(':::jsx\n' + file.replace('n*2', invalid) + '\n:::')
    ).toThrow();
  }
});
test('deterministic ES2020 math, including logarithms, runs inside the guest', async () => {
  const guest = (await createRuntime()).open();
  try {
    const [p] = compileAnswerUi(
      wrap('<text>{Math.log2(8)+Math.log(Math.E)+Math.hypot(3,4)}</text>')
    );
    expect(guest.install(p).nodes[0]).toMatchObject({ items: [{ text: '9' }] });
  } finally {
    guest.dispose();
  }
});
test('reports unsupported calls and invisible buttons at the JSX line', () => {
  expect(() => compileAnswerUi(wrap('<text>{Math.random()}</text>'))).toThrow(
    /random.*line 2/
  );
  expect(() =>
    compileAnswerUi(wrap('<button onPress={()=>1}/>'))
  ).toThrow(/visible.*line 2/);
});
