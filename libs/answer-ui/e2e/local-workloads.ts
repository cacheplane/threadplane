import { readFileSync } from 'node:fs';
import { createCompiler } from '../src/compiler';
import type { Program } from '../src/protocol';

export const localModes = ['eager', 'deferred', 'lowered'] as const;
export type LocalMode = (typeof localModes)[number];
export type Workload =
  | 'pad'
  | 'trim'
  | 'triangle'
  | 'curve'
  | 'rhythm'
  | 'kite'
  | 'stepper'
  | 'bars'
  | 'bounce'
  | 'savings'
  | 'stopwatch'
  | 'projection'
  | 'score'
  | 'quote'
  | 'controls'
  | 'samples';

export const controlModes = ['useState', 'useSlider', 'useControl'] as const;
export function printSource(mode: (typeof controlModes)[number]) {
  const source = readFileSync(
    new URL('../demo/controls.txt', import.meta.url),
    'utf8'
  );
  if (mode === 'useControl') return source;
  const plain = mode === 'useState';
  const names =
    (plain ? 'copies, setCopies, ' : '') + 'paper, setPaper, rush, setRush, ';
  const nodes = [
    ...(plain
      ? [
          '<slider label="Copies" min={1} max={100} value={copies} onChange={setCopies} />',
        ]
      : []),
    '<select label="Paper" options={["Matte","Gloss"]} value={paper==="Gloss"?1:0} onChange={i=>setPaper(i===1?"Gloss":"Matte")} />',
    '<toggle label="Rush" value={rush?1:0} onChange={n=>setRush(n===1)} />',
  ];
  return source
    .replace(/useControl\(.*\)/, (s) =>
      plain ? 'useState(10)' : s.replace('useControl', 'useSlider')
    )
    .replace(/useControl\(.*"Matte".*\)/, 'useState("Matte")')
    .replace(/useControl\(.*false.*\)/, 'useState(false)')
    .replaceAll('{printCost,', '{' + names + 'printCost,')
    .replace('<stack>', ['<stack>', ...nodes].join('\n'));
}

export function quoteSource(early: boolean) {
  const source = readFileSync(
    new URL('../demo/early.txt', import.meta.url),
    'utf8'
  );
  if (early) return source;
  return source
    .replace(/useSlider\(.*\)/, 'useState(10)')
    .replaceAll('{rush, setRush,', '{copies, setCopies, rush, setRush,')
    .replace(
      '<stack>',
      '<stack>\n<slider label="Copies" min={1} max={100} value={copies} onChange={setCopies} />'
    );
}

// Stress case. A threshold edit changes just the final count. Computing the
// distribution still costs three full passes when all locals run eagerly.
const samples = `:::hooks
const [threshold,setThreshold]=useState(20)
const [series,setSeries]=useState([${Array.from(
  { length: 200 },
  (_, i) => i % 100
)}])
const mean=series.reduce((sum,x)=>sum+x,0)/series.length
const variance=series.reduce((sum,x)=>sum+(x-mean)*(x-mean),0)/series.length
const above=series.filter(x=>x>threshold).length
:::
<stack>
<slider label="Threshold" min={1} max={99} value={threshold} onChange={setThreshold} />
<metric label="Mean" value={String(mean)} />
<metric label="Variance" value={String(variance)} />
<metric label="Above" value={String(above)} />
</stack>`;

// Recreate the separate formula blocks from the exact same expressions.
// Keep the old hook's state and handlers and move the calculations after
// the controls. These transformations are limited to the three fixtures.
function deferred(example: Workload, source: string) {
  const names =
    example === 'projection'
      ? ['quarter', 'year']
      : example === 'score'
      ? ['home', 'away', 'lead']
      : ['mean', 'variance', 'above'];
  const lines = source.split('\n');
  const formulas = lines.filter((l) =>
    names.some(
      (n) =>
        l.trim().startsWith('const ' + n + ' ') ||
        l.trim().startsWith('const ' + n + '=')
    )
  );
  if (formulas.length !== names.length) throw Error('Fixture formulas changed');
  const before = lines
    .filter((l) => !formulas.includes(l))
    .join('\n')
    .replaceAll(', ' + names.join(', ') + '}', '}');
  return before.replace(
    '<metric',
    ':::logic\n' + formulas.join('\n') + '\n:::\n<metric'
  );
}
export function localPrograms(example: Workload, mode: LocalMode) {
  const source =
    example === 'samples'
      ? samples
      : readFileSync(
          new URL('../demo/' + example + '.txt', import.meta.url),
          'utf8'
        );
  const programs: Program[] = [];
  const compiler = createCompiler(
    (p) => programs.push(p),
    mode === 'eager' ? 'live-eager' : 'live'
  );
  compiler.push(mode === 'deferred' ? deferred(example, source) : source);
  compiler.finish();
  return programs;
}
