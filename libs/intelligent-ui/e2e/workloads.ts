import { createCompiler } from '../src/compiler';
import type { Program } from '../src/protocol';

export const workloads = [1, 7, 28] as const;
export type Mode = 'live' | 'live-all' | 'live-full';

// Keep the shapes and total point count fixed. Only the first N charts
// depend on the edited slider. All other controls remain interactive.
export function scenario(count: number) {
  const charts = Array.from({ length: 28 }, (_, i) => {
    const key = i < count ? 'total' : 'other';
    const points = Array.from(
      { length: 24 },
      (_, j) => `["P${j + 1}", ${key} * ${j + 1} + ${i}]`
    );
    return `<chart kind="${i % 2 ? 'line' : 'bar'}" title="Series ${
      i + 1
    }" unit="units" points={[${points.join(',')}]} />`;
  });
  return `:::logic
const [a,setA] = useState(10)
const [b,setB] = useState(5)
const [c,setC] = useState(1)
const [d,setD] = useState(1)
const total = a*b + c + d
const other = 10*b + c + d
:::
<stack>
<slider label="A" min={1} max={100} value={a} onChange={setA} />
<slider label="B" min={1} max={5} value={b} onChange={setB} />
<select label="C" options={["A","B"]} value={c} onChange={setC} />
<toggle label="D" value={d} onChange={setD} />
${charts.join('\n')}
</stack>`;
}

export function compile(source: string, mode: Mode) {
  const programs: Program[] = [];
  const compiler = createCompiler((p) => programs.push(p), mode);
  for (let i = 0; i < source.length; i += 7)
    compiler.push(source.slice(i, i + 7));
  compiler.finish();
  return programs;
}

export function stats(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b);
  return {
    medianMs: +sorted[Math.floor(sorted.length / 2)].toFixed(3),
    p95Ms: +sorted[Math.ceil(sorted.length * 0.95) - 1].toFixed(3),
  };
}
