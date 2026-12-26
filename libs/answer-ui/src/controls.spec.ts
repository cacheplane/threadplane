import { beforeAll, test, expect } from 'vitest';
import { createCompiler, compileAnswerUi, type Program } from './compiler-api';
import { createRuntime } from './runtime';
import { readAnswerUiStream } from './index';
import source from '../demo/controls.txt?raw';
import { controlModes, printSource } from '../e2e/local-workloads';
let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
test('benchmark variants agree on frames, early edits, patches, and checkpoints', () => {
  const results = controlModes.map((mode) => {
    const ps = compileAnswerUi(printSource(mode));
    const a = engine.open();
    try {
      const frames = ps.map((p, i) => {
        const f = a.install(p);
        return i < 3 ? a.input(i + 1, i, [40, 1, 1][i]) : f;
      });
      const edits = [
        [1, 0],
        [2, 0],
        [0, 60],
        [5, 1],
      ].map(([index, value]) => a.inputMessage(6, index, value));
      return { frames, edits, state: a.checkpoint() };
    } finally {
      a.dispose();
    }
  });
  expect(results[1]).toEqual(results[0]);
  expect(results[2]).toEqual(results[0]);
});
test('an early boolean drives a functional setter and a later clock on replay', () => {
  const ps = compileAnswerUi(`:::hooks
function useTimer(){
  const [running,setRunning]=useControl({label:"Run",value:false})
  const [seconds,setSeconds]=useState(0)
  useEffect(()=>{if(!running)return;return clock.every(1000,()=>setSeconds(s=>s+1))},[running])
  function toggle(){setRunning(r=>!r)}
  return {seconds,toggle}
}
const {seconds,toggle}=useTimer()
:::
<stack>
<metric label="Seconds" value={String(seconds)} />
<button label="Switch" onPress={toggle} />
</stack>`);
  const a = engine.open(),
    b = engine.open();
  try {
    a.install(ps[0]);
    a.input(1, 0, 1);
    expect(a.clocks()).toEqual([]);
    ps.slice(1).forEach((p) => a.install(p));
    expect(a.clocks()).toMatchObject([{ id: 1, ms: 1000 }]);
    a.tick(3, 1);
    b.restore(a.checkpoint(), ps);
    expect(b.clocks()).toMatchObject([{ id: 1, ms: 1000 }]);
    b.input(3, 2, 1);
    expect(b.clocks()).toEqual([]);
    expect(b.checkpoint().state).toEqual([false, 1]);
  } finally {
    a.dispose();
    b.dispose();
  }
});
test('each control works before the next declaration, then preserves typed values and identity', async () => {
  const ps: Program[] = [];
  const lines = source.split('\n');
  const c = createCompiler((p) => ps.push(p));
  const a = engine.open(),
    b = engine.open(),
    d = engine.open();
  try {
    c.push(lines.slice(0, 2).join('\n') + '\n');
    for (let i = 0; i < 3; i++) {
      for (const ch of lines[i + 2]) c.push(ch);
      expect(ps).toHaveLength(i);
      c.push('\n');
      expect(ps).toHaveLength(i + 1);
      const node = a.install(ps[i]).nodes[i];
      expect(node.type).toBe(['slider', 'select', 'toggle'][i]);
      a.input(i + 1, i, [40, 1, 1][i]);
      expect(a.checkpoint().state).toEqual([40, 'Gloss', true].slice(0, i + 1));
      expect(a.clocks()).toEqual([]);
      expect(a.memoryUsage()).toBe(0);
      expect(a.trace()).toMatchObject({ preview: true, slots: i + 1 });
    }
    const prefix = b.restore(a.checkpoint(), ps);
    expect(prefix.nodes.map((n) => 'value' in n && n.value)).toEqual([
      40, 1, 1,
    ]);
    c.push(lines.slice(5).join('\n'));
    c.finish();
    expect(ps).toEqual(compileAnswerUi(source));
    const body = new Response(
      [
        ...ps.map((program) => ({ type: 'program', program })),
        { type: 'done', revision: 6 },
      ]
        .map((e) => JSON.stringify(e) + '\n')
        .join('')
    ).body;
    if (!body) throw Error('No stream');
    const received: Program[] = [];
    await readAnswerUiStream(body, (e) => {
      if (e.type === 'program') received.push(e.program);
    });
    expect(received).toEqual(ps);
    const full = received
      .slice(3)
      .map((p) => b.install(p))
      .at(-1);
    expect(b.memoryUsage()).toBeGreaterThan(0);
    prefix.nodes.forEach((n, i) => expect(full?.nodes[i]).toBe(n));
    expect(full?.nodes[3]).toMatchObject({ value: '$178' });
    expect(b.inputMessage(6, 2, 0)).toMatchObject({ indices: [2, 3, 4] });
    expect(b.trace()).toMatchObject({ derived: 2, formulas: 3 });
    expect(b.checkpoint().state).toEqual([40, 'Gloss', false]);
    expect(d.restore(b.checkpoint(), ps).nodes[3]).toMatchObject({
      value: '$160',
    });
    expect(d.input(6, 1, 0).nodes[3]).toMatchObject({ value: '$120' });
    d.input(6, 2, 1);
    expect(d.input(6, 5, 1).nodes[3]).toMatchObject({ value: '$30' });
    expect(d.checkpoint().state).toEqual([10, 'Matte', false]);
  } finally {
    a.dispose();
    b.dispose();
    d.dispose();
  }
});
test('rejects invalid domains, expressions and controls after calculation starts', () => {
  for (const options of [
    'value: 2',
    'value: true, min: 0, max: 1',
    'value: "A", options: ["B","C"]',
    'value: "A", options: ["A","A"]',
    'value: "A", options: ["A", evil()]',
    'value: Math.round(1)',
    'value: false, type:"toggle"',
    'value:true, value:false',
  ]) {
    expect(() =>
      compileAnswerUi(source.replace('value: 10, min: 1, max: 100', options))
    ).toThrow();
  }
  expect(() =>
    compileAnswerUi(
      source.replace('  const [paper', '  const x = 1\n  const [paper')
    )
  ).toThrow();
});
test('rejects a missing control, changed control or invalid checkpoint before accepting the full guest', () => {
  const ps = compileAnswerUi(source);
  const a = engine.open(),
    b = engine.open();
  try {
    a.install(ps[0]);
    a.input(1, 0, 20);
    expect(() => a.install({ ...ps[3], revision: 2 })).toThrow();
    a.install(ps[1]);
    expect(() =>
      b.restore({ ...a.checkpoint(), state: [20, 'bogus'] }, ps.slice(0, 2))
    ).toThrow();
    a.install(ps[2]);
    expect(() =>
      a.install({
        ...ps[3],
        continuation: ps[3].continuation?.replace('Copies', 'Wrong'),
      })
    ).toThrow();
    expect(a.input(3, 1, 1).nodes[1]).toMatchObject({ value: 1 });
    expect(a.install(ps[3]).nodes[3]).toMatchObject({ value: '$80' });
  } finally {
    a.dispose();
    b.dispose();
  }
});
