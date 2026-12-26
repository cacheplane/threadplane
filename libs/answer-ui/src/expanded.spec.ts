import { expect, test } from 'vitest';
import { compileAnswerUi } from './compiler-api';
import { createCompiler } from './compiler';
import { createRuntime } from './runtime';
import { viewChange } from './primitives';
import { measure } from '../e2e/experiment-score';
import { jsxInstructions } from '../server/openai';
function source(value: string) {
  return `:::jsx
function Answer() {
 const [n,setN] = useState(3)
 const [base] = useState(5)
 const values = ${value}
 return <stack>
   <input type="range" label="Count" min={0} max={512} value={n} onChange={setN} />
   <text>{values.length + base} / {values.reduce((a,b)=>a+b,0)}</text>
 </stack>
}
:::`;
}
test('same chunks isolate compiler acceptance from instruction style', async () => {
  const engine = await createRuntime();
  const deltas = source('Array.from({length:n},(_,i)=>i)')
    .split('\n')
    .slice(1, -1)
    .join('\n')
    .split('');
  const sample = { deltas, completed: true, expanded: true };
  expect(measure(engine, sample)).toMatchObject({
    failure: null,
    tested: 1,
    changes: [{ name: 'Count' }],
  });
  expect(measure(engine, sample, false)).toMatchObject({ failure: 'compile' });
  expect(measure(engine, { ...sample, completed: false })).toMatchObject({
    failure: 'provider',
  });
  for (const typed of [true, false]) {
    expect(jsxInstructions(typed, true)).toBe(
      jsxInstructions(typed, false) +
        jsxInstructions(false, true).slice(jsxInstructions(false, false).length)
    );
    expect(jsxInstructions(typed, false).includes('x={20} y={172}')).toBe(
      !typed
    );
  }
});
test('the harness detects both invalid frames and edits that invalidate a later frame', async () => {
  const engine = await createRuntime();
  const run = (max: string) =>
    measure(engine, {
      completed: true,
      expanded: true,
      deltas: [
        'function Answer(){const [n,setN]=useState(1); return <stack>\n',
        '<input type="range" label="Start" min={0} max={3} value={n} onChange={setN}/>\n',
        '<input type="range" min={0} max={' +
          max +
          (max.includes('label') ? '' : '} label={"Next"') +
          '} value={n} onChange={setN}/>\n',
        '</stack>}',
      ],
    });
  expect(run('2e9').failure).toBe('install');
  // A limit the value has passed is widened. An empty label cannot be drawn.
  expect(run('1').failure).toBeNull();
  expect(run('3} label={n > 1 ? "" : "Next"').failure).toBe('interaction');
});
test('bounded arrays and angles replay in QuickJS and follow state changes', async () => {
  const engine = await createRuntime();
  for (const expr of [
    'Array(n).fill(Math.sin(Math.PI/2))',
    'Array.from({length:n}, (_,i)=>Math.cos(0)+Math.tan(0)+Math.atan2(0,1))',
  ]) {
    const answer = engine.open(),
      restored = engine.open();
    try {
      const src = source(expr);
      expect(() =>
        createCompiler(() => undefined, 'live', 'original').push(src)
      ).toThrow();
      const programs = compileAnswerUi(src);
      const initial = programs.map((p) => answer.install(p)).at(-1);
      expect(JSON.stringify(initial)).toContain('8 / 3');
      const frame = answer.input(2, 0, viewChange(0, 512));
      expect(JSON.stringify(frame)).toContain('517 / 512');
      expect(restored.restore(answer.checkpoint(), programs)).toEqual(frame);
      expect(JSON.stringify(restored.input(2, 0, viewChange(0, 0)))).toContain(
        '5 / 0'
      );
    } finally {
      answer.dispose();
      restored.dispose();
    }
  }
});
test('only allocate bounded integer sequences with fresh storage', async () => {
  const engine = await createRuntime();
  for (const size of ['-1', '0.5', '513', '1/0', '"4"']) {
    for (const expr of [
      'Array(' + size + ').fill(1)',
      'Array.from({length:' + size + '},(_,i)=>i)',
    ]) {
      const answer = engine.open();
      try {
        const programs = compileAnswerUi(source(expr));
        expect(() => programs.forEach((p) => answer.install(p))).toThrow();
      } finally {
        answer.dispose();
      }
    }
  }
  for (const expr of [
    'Array(5)',
    '[1].fill(3)',
    'Array.from({length:3,other:1},i=>i)',
    'Array.from({length:3},Math.sin)',
    'Math.random()',
  ]) {
    expect(() => compileAnswerUi(source(expr))).toThrow();
  }
});
