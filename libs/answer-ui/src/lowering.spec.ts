import { beforeAll, expect, test } from 'vitest';
import { createRuntime } from './runtime';
import { compileAnswerUi, createCompiler, type Program } from './compiler-api';
import projection from '../demo/projection.txt?raw';
import score from '../demo/score.txt?raw';
import savings from '../demo/savings.txt?raw';
import stopwatch from '../demo/stopwatch.txt?raw';
import { localPrograms, localModes } from '../e2e/local-workloads';

let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});

test.each(['projection', 'score', 'samples'] as const)(
  '%s profile has equivalent outputs, patches and checkpoints',
  (example) => {
    const results = localModes.map((mode) => {
      const programs = localPrograms(example, mode);
      const a = engine.open();
      try {
        const init = programs.map((p) => a.install(p)).at(-1);
        expect(a.trace()?.formulas).toBe(
          mode === 'eager' ? 0 : example === 'projection' ? 2 : 3
        );
        const edits =
          example === 'score'
            ? [
                [0, 1],
                [0, 1],
                [1, 1],
                [4, 1],
              ]
            : example === 'projection'
            ? [
                [0, 45],
                [1, 1],
                [0, 70],
                [1, 0],
              ]
            : [
                [0, 45],
                [0, 70],
              ];
        return {
          init,
          edits: edits.map(([i, v]) => a.inputMessage(programs.length, i, v)),
          state: a.checkpoint(),
        };
      } finally {
        a.dispose();
      }
    });
    expect(results[1]).toEqual(results[0]);
    expect(results[2]).toEqual(results[0]);
  }
);
test('playground hooks need no deferred code region', () => {
  for (const s of [projection, score, savings, stopwatch])
    expect(s).not.toContain(':::logic');
});

test('equal intermediate values stop propagation across local and deferred formulas', () => {
  const ps = compileAnswerUi(`:::hooks
const [n,setN]=useState(1)
const tens=Math.floor(n/10)
const base=tens*10
:::
<stack>
<slider label="N" min={1} max={50} value={n} onChange={setN} />
:::logic
const upper=base+9
:::
<metric label="Range" value={base+"-"+upper} />
</stack>`);
  const a = engine.open();
  try {
    ps.forEach((p) => a.install(p));
    expect(a.inputMessage(2, 0, 9)).toMatchObject({ indices: [0] });
    expect(a.trace()).toMatchObject({ formulas: 3, derived: 1 });
    expect(a.input(2, 0, 10).nodes[1]).toMatchObject({ value: '10-19' });
    expect(a.trace()).toMatchObject({ formulas: 3, derived: 3 });
  } finally {
    a.dispose();
  }
});

test('arrow hooks lower locals but escaping callbacks and fresh effect dependencies preserve snapshots', () => {
  const ps = compileAnswerUi(`:::hooks
const useDemo = () => {
  const [n,setN]=useState(1)
  const [show,setShow]=useState(1)
  const [items,setItems]=useState([1])
  const copy=items.slice(0)
  const twice=n*2
  const label=show ? () => twice : () => 0
  useEffect(()=>clock.every(100,()=>setShow(1)),[copy])
  return {n,setN,label}
}
const {n,setN,label}=useDemo()
:::
<stack>
<slider label="N" min={1} max={5} value={n} onChange={setN} />
<metric label="Twice" value={String(label())} />
</stack>`);
  const a = engine.open();
  try {
    ps.forEach((p) => a.install(p));
    expect(a.input(2, 0, 3).nodes[1]).toMatchObject({ value: '6' });
    expect(a.clocks()[0].id).toBe(2);
    expect(a.trace()?.formulas).toBe(1);
  } finally {
    a.dispose();
  }
});
const source = `:::hooks
function useSavings() {
  const [monthly,setMonthly] = useState(10)
  const [years,setYears] = useState(3)
  const [preview,setPreview] = useState(0)
  const annual = monthly * 12
  const total = preview ? annual * years : 0
  const [captured,setCaptured] = useState(0)
  function save(){ const value = total + 1; setCaptured(value) }
  return {monthly, setMonthly, years, setYears, preview, setPreview, annual, total, captured, save}
}
const {monthly, setMonthly, years, setYears, preview, setPreview, annual, total, captured, save} = useSavings()
const twice = total * 2
:::
<stack>
<slider label="Monthly" min={1} max={50} value={monthly} onChange={setMonthly} />
<slider label="Years" min={1} max={50} value={years} onChange={setYears} />
<toggle label="Preview" value={preview} onChange={setPreview} />
<metric label="Annual" value={String(annual)} />
<metric label="Twice" value={String(twice)} />
<button label="Save" onPress={save} />
<metric label="Captured" value={String(captured)} />
</stack>`;
test('lowers local chains, including branches and values captured by handlers, from fragmented source', () => {
  const parts: Program[] = [];
  const compiler = createCompiler((p) => parts.push(p));
  const a = engine.open(),
    b = engine.open();
  try {
    const [head, tail] = source.split('<slider label="Years"');
    for (const ch of head) compiler.push(ch);
    expect(parts).toHaveLength(1);
    a.install(parts[0]);
    expect(a.trace()).toMatchObject({ formulas: 3, derived: 3 });
    a.input(1, 0, 15);
    expect(a.trace()?.derived).toBe(1);
    compiler.push('<slider label="Years"' + tail);
    compiler.finish();
    parts.slice(1).forEach((p) => a.install(p));
    expect(a.inputMessage(7, 1, 4)).toMatchObject({ indices: [1] });
    expect(a.trace()?.derived).toBe(0);
    expect(a.input(7, 2, 1).nodes[4]).toMatchObject({ value: '1440' });
    expect(a.trace()?.derived).toBe(2);
    expect(a.input(7, 5, 1).nodes[6]).toMatchObject({ value: '721' });
    expect(a.trace()?.derived).toBe(0);
    b.restore(a.checkpoint(), parts);
    expect(b.input(7, 1, 2).nodes[4]).toMatchObject({ value: '720' });
    expect(b.trace()?.derived).toBe(2);
    b.input(7, 2, 0);
    b.input(7, 1, 5);
    expect(b.trace()?.derived).toBe(0);
  } finally {
    a.dispose();
    b.dispose();
  }
});
test('separates repeated custom hook instances and respects shadowed callback parameters', () => {
  const ps = compileAnswerUi(`:::hooks
function useScale(factor) {
  const [n,set] = useState(2)
  const score = [1,2,3].filter(n=>n>1).length * n * factor
  return {n,set,score}
}
const {n,set,score} = useScale(2)
const {n:m,set:change,score:other} = useScale(5)
:::
<stack>
<slider label="One" min={1} max={5} value={n} onChange={set} />
<slider label="Two" min={1} max={5} value={m} onChange={change} />
<metric label="A" value={String(score)} />
<metric label="B" value={String(other)} />
</stack>`);
  const a = engine.open();
  try {
    ps.forEach((p) => a.install(p));
    expect(a.trace()?.formulas).toBe(2);
    expect(a.input(4, 1, 4).nodes.slice(2)).toMatchObject([
      { value: '8' },
      { value: '40' },
    ]);
    expect(a.trace()?.derived).toBe(1);
    expect(a.input(4, 0, 3).nodes.slice(2)).toMatchObject([
      { value: '12' },
      { value: '40' },
    ]);
    expect(a.trace()?.derived).toBe(1);
  } finally {
    a.dispose();
  }
});
test('distinguishes repeated stateless hooks and preserves fresh reducer outputs', () => {
  const ps = compileAnswerUi(`:::hooks
function useDouble(n) {
  const result=n*2
  return result
}
const [n,setN]=useState(1)
const [xs,setXs]=useState([1,2])
const first=useDouble(n)
const second=useDouble(8)
const copy=xs.reduce((prev,x)=>prev.concat(x),[])
useEffect(()=>clock.every(100,()=>setN(1)),[copy])
:::
<stack>
<slider label="N" min={1} max={5} value={n} onChange={setN} />
<metric label="Total" value={String(first+second)} />
</stack>`);
  const a = engine.open();
  try {
    ps.forEach((p) => a.install(p));
    expect(a.input(2, 0, 2).nodes[1]).toMatchObject({ value: '20' });
    expect(a.clocks()[0].id).toBe(2);
    expect(a.trace()).toMatchObject({ formulas: 2, derived: 1 });
  } finally {
    a.dispose();
  }
});
test('a derived effect dependency keeps closure snapshots and cleanup semantics', () => {
  const ps = compileAnswerUi(`:::hooks
const [count,setCount]=useState(0)
const [step,setStep]=useState(2)
const inc=step*2
useEffect(()=>clock.every(100,()=>setCount(c=>c+inc)), [inc])
:::
<stack>
<slider label="Step" min={1} max={5} value={step} onChange={setStep} />
<metric label="Total" value={String(count)} />
</stack>`);
  const a = engine.open();
  try {
    ps.forEach((p) => a.install(p));
    expect(a.trace()?.formulas).toBe(1);
    expect(a.tick(2, 1)).toMatchObject({ nodes: [{ value: '4' }] });
    expect(a.trace()?.derived).toBe(0);
    a.input(2, 0, 4);
    expect(a.clocks()).toMatchObject([{ id: 2, ms: 100 }]);
    expect(a.tick(2, 2)).toMatchObject({ nodes: [{ value: '12' }] });
  } finally {
    a.dispose();
  }
});
