import { beforeAll, expect, test } from 'vitest';
import { createCompiler } from './compiler';
import { createRuntime } from './runtime';
import type { Program, Frame } from './protocol';
import rooms from '../demo/rooms.txt?raw';

const source = `:::logic
const [copies,setCopies] = useState(10)
const [price,setPrice] = useState(2)
const [rush,setRush] = useState(0)
const base = copies * price
const band = Math.floor(copies / 10)
:::
<stack>
<slider label="Copies" min={1} max={100} value={copies} onChange={setCopies} />
<slider label="Price" min={1} max={10} value={price} onChange={setPrice} />
<toggle label="Rush" value={rush} onChange={setRush} />
:::logic
const charge = rush ? price : 0
const total = base + charge
:::
<text value={"Band " + band} />
<metric label="Total" value={"$" + total} />
<chart kind="line" title="Costs" unit="$" points={[["10",10*price],["20",20*price]]} />
<text value={rush ? "Extra " + price : "Standard"} />
<text value="Static" />
<text value={"Fee " + charge} />
</stack>`;
function compile(mode: 'live' | 'live-all', input = source) {
  const programs: Program[] = [];
  const compiler = createCompiler((p) => programs.push(p), mode);
  compiler.push(input);
  compiler.finish();
  return programs;
}
let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
test('a dependent control conflict rolls back slots and subscriptions before further edits and replay', () => {
  const session = engine.open();
  const restored = engine.open();
  try {
    const programs = compile('live', rooms);
    const revision = programs.length;
    programs.forEach((p) => session.install(p));
    const before = session.checkpoint();
    expect(session.inputMessage(revision, 1, 2)).toEqual({
      type: 'rejected',
      revision,
      index: 1,
      conflictIndex: 0,
    });
    expect(session.checkpoint()).toEqual(before);
    expect(restored.restore(before, programs).nodes[1]).toMatchObject({
      value: 4,
    });
    session.input(revision, 0, 2);
    const result = session.input(revision, 1, 2);
    expect(result.nodes[4]).toMatchObject({ type: 'resource', args: [2, 2] });
    expect(result.nodes.slice(0, 3)).toMatchObject([
      { max: 2, value: 2 },
      { value: 2 },
      { value: '$200' },
    ]);
    restored.input(revision, 0, 2);
    expect(restored.input(revision, 1, 2)).toEqual(result);
  } finally {
    session.dispose();
    restored.dispose();
  }
});
test('removing a selected option is recoverable, and so is an invalid component shape', () => {
  const session = engine.open();
  try {
    const programs = compile(
      'live',
      `:::logic
const [short,setShort] = useState(0)
const [choice,setChoice] = useState(2)
:::
<stack>
<toggle label="Local" value={short} onChange={setShort} />
<select label="Route" options={short ? ["A","B"] : ["A","B","C"]} value={choice} onChange={setChoice} />
</stack>`
    );
    programs.forEach((p) => session.install(p));
    expect(session.inputMessage(2, 0, 1)).toMatchObject({
      type: 'rejected',
      conflictIndex: 1,
    });
    session.input(2, 1, 0);
    expect(session.input(2, 0, 1).nodes[1]).toMatchObject({
      value: 0,
      options: ['A', 'B'],
    });
  } finally {
    session.dispose();
  }
  const broken = engine.open();
  try {
    compile('live', rooms.replace('max={people}', 'max={people - 1}')).forEach(
      (p) => broken.install(p)
    );
    const before = broken.checkpoint();
    expect(broken.inputMessage(7, 1, 2)).toEqual({
      type: 'rejected',
      revision: 7,
      index: 1,
    });
    expect(broken.checkpoint()).toEqual(before);
  } finally {
    broken.dispose();
  }
});
function changed(before: Frame, after: Frame) {
  return before.nodes.flatMap((node, i) =>
    node === after.nodes[i] ? [] : [i]
  );
}
test('edits track actual reads, propagate through deferred values, and stop at unchanged results', () => {
  const session = engine.open();
  try {
    const frames = compile('live').map((p) => session.install(p));
    let frame = frames[8];
    function edit(index: number, value: number, expected: number[]) {
      const next = session.input(9, index, value);
      expect(changed(frame, next)).toEqual(expected);
      frame = next;
    }
    edit(0, 11, [0, 4]);
    edit(0, 11, []);
    edit(0, 20, [0, 3, 4]);
    edit(1, 4, [1, 4, 5]);
    edit(2, 1, [2, 4, 6, 8]);
    edit(1, 5, [1, 4, 5, 6, 8]);
    expect(frame.nodes[4]).toMatchObject({ value: '$105' });
    edit(2, 0, [2, 4, 6, 8]);
    edit(1, 6, [1, 4, 5]);
  } finally {
    session.dispose();
  }
});
test('every edit matches the prior incremental runtime, including edits during appends', () => {
  const baseline = engine.open(),
    next = engine.open();
  try {
    const prior = compile('live-all');
    for (const [i, p] of compile('live').entries()) {
      expect(next.install(p)).toEqual(baseline.install(prior[i]));
      for (let j = 0; j < 24; j++) {
        const index = j % Math.min(3, i + 1);
        const value = index === 2 ? j % 2 : 1 + ((j + i) % 10);
        expect(next.input(i + 1, index, value)).toEqual(
          baseline.input(i + 1, index, value)
        );
      }
    }
  } finally {
    baseline.dispose();
    next.dispose();
  }
});
test('multiple controls sharing a state slot update together and seeds run only once', () => {
  const session = engine.open();
  try {
    const p = compile(
      'live',
      `:::logic
const [n,setN] = useState(3)
const [m,setM] = useState(n+2)
:::
<stack>
<slider label="A" min={0} max={10} value={n} onChange={setN} />
<slider label="B" min={0} max={10} value={n} onChange={setN} />
<slider label="C" min={0} max={10} value={m} onChange={setM} />
</stack>`
    );
    const before = p.map((q) => session.install(q))[2];
    const after = session.input(3, 1, 8);
    expect(changed(before, after)).toEqual([0, 1]);
    expect(after.nodes).toMatchObject([
      { value: 8 },
      { value: 8 },
      { value: 5 },
    ]);
  } finally {
    session.dispose();
  }
});
test('patches count retained components against the frame limit', () => {
  const session = engine.open();
  const rows = JSON.stringify(
    Array(64).fill(['a'.repeat(120), 'b'.repeat(120)])
  );
  const programs = compile(
    'live',
    [
      ':::logic',
      'const [n,setN] = useState(0)',
      `const rows = ${rows}`,
      ':::',
      '<stack>',
      '<toggle label="More" value={n} onChange={setN} />',
      ...Array(4).fill('<table rows={rows} />'),
      '<table rows={n ? rows : [["A","B"]]} />',
      '</stack>',
    ].join('\n')
  );
  try {
    programs.forEach((p) => session.install(p));
    expect(session.inputMessage(6, 0, 1)).toMatchObject({ type: 'rejected' });
    expect(session.input(6, 0, 0).nodes[0]).toMatchObject({ value: 0 });
  } finally {
    session.dispose();
  }
});
