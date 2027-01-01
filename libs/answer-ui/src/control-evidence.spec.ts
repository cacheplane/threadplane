import { expect, test } from 'vitest';
import {
  createControlDisplayCheck,
  createControlEvidence,
  revisionOf,
  type ControlState,
} from '../eval/control-evidence.mjs';

const project = await createControlEvidence();
const choiceState = 'const [mode, setMode] = useState("Double")';
function fixture(items: string, setup = '') {
  const content = `~~~answer-ui-v1
function Answer() {
  const [n, setN] = useState(8)
  ${setup}
  return <stack>
    <input type="range" label="Rows" min={2} max={12} step={2} value={n} onChange={setN} />
    ${items}
  </stack>
}
~~~`;
  const previous = { id: 'assistant-1', content };
  const state: ControlState = {
    message: previous.id,
    revision: revisionOf(content),
    block: 0,
    controls: [],
  };
  return { previous, state };
}
const { previous, state } = fixture(
  '<metric label="Batches" value={n/2}/><facts rows={[["Time", n + " s"]]} />'
);

test('replays a verified edit and reports the recomputed output without changing the initial frame', () => {
  const edited = project(previous, {
    ...state,
    controls: [{ label: 'Rows', value: 12, saidSince: 0 }],
  });
  expect(edited).toEqual({
    controls: [
      { kind: 'number', label: 'Rows', value: 12, min: 2, max: 12, step: 2 },
    ],
    outputs: [
      { label: 'Batches', value: '6' },
      { label: 'Time', value: '12 s' },
    ],
  });
  expect(project(previous, state)?.outputs[0].value).toBe('4');
});

test('keeps deterministic math results and omits history-dependent outputs', () => {
  const metric = '<metric label="Batches" value={Math.ceil(n/3)} />';
  const direct = fixture(metric);
  const counter = fixture(
    '<metric label="Edits" value={edits} />',
    'const [edits, setEdits] = useState(0)'
  );
  const content = counter.previous.content.replace(
    'onChange={setN}',
    'onChange={v => { setN(v); setEdits(k => k + 1) }}'
  );
  // Both 8 → 12 and 8 → 10 → 12 end at 12 with different edit counts.
  const controls = [{ label: 'Rows', value: 12 }];
  const verified = project(direct.previous, { ...direct.state, controls });
  expect(verified?.outputs).toEqual([{ label: 'Batches', value: '4' }]);
  expect(
    project(
      { ...counter.previous, content },
      {
        ...counter.state,
        revision: revisionOf(content),
        controls,
      }
    )
  ).toEqual({ controls: verified?.controls, outputs: [] });
});

test.each([
  ['value={n}', 'value={n + 0}'],
  ['onChange={setN}', 'onChange={v => setN(v)}'],
])(
  'retains inputs but omits measurements for an indirect %s',
  (before, after) => {
    const content = previous.content.replace(before, after);
    const evidence = project(
      { ...previous, content },
      {
        ...state,
        revision: revisionOf(content),
        controls: [{ label: 'Rows', value: 10 }],
      }
    );
    expect(evidence?.controls[0].value).toBe(10);
    expect(evidence?.outputs).toEqual([]);
  }
);

test('a current message and an exact revision are both required', () => {
  for (const invalid of [
    undefined,
    null,
    {},
    { ...state, controls: undefined },
    { ...state, changed: true, controls: [] },
    { ...state, message: 'other' },
    { ...state, block: 1 },
    { ...state, outputs: [{ label: 'Batches', value: '900' }] },
    { ...state, revision: revisionOf(previous.content + ' ') },
  ]) {
    expect(project(previous, invalid as ControlState)).toBeUndefined();
  }
});

test('replays pure local calculations and formatted measurements', () => {
  const { previous, state } = fixture(
    '<metric label="Time" value={seconds.toFixed(2) + " s"} />',
    'const seconds = Math.ceil(n / 3) * 1.25'
  );
  const result = project(previous, {
    ...state,
    controls: [{ label: 'Rows', value: 12 }],
  });
  expect(result?.outputs).toEqual([{ label: 'Time', value: '5.00 s' }]);
});

test('recomputes through pure helpers and list callbacks in the restricted language', () => {
  const { previous, state } = fixture(
    '<metric label="Total" value={sum} />',
    `function scale(k) { return k * n }
     const sum = [1, 2, 3].map(k => scale(k)).reduce((s, x) => s + x, 0)`
  );
  const edited = { ...state, controls: [{ label: 'Rows', value: 10 }] };
  expect(project(previous, edited)?.outputs).toEqual([
    { label: 'Total', value: '60' },
  ]);
});

test('a nested callback cannot substitute its own input binding', () => {
  const content = previous.content.replace(
    /<input .*?\/>/,
    (input) => `{[8].map(n => ${input})}`
  );
  const result = project(
    { ...previous, content },
    { ...state, revision: revisionOf(content) }
  );
  expect(result?.outputs).toEqual([]);
});

test('strict projection requires direct controls with constant bounds and no other interactions', () => {
  const strict = { requireFixedControl: true } as const;
  expect(project(previous, state, strict)).toEqual(project(previous, state));
  for (const content of [
    previous.content.replace('max={12}', 'max={n + 4}'),
    previous.content.replace('max={12}', 'max={12} disabled={n === 10}'),
    previous.content.replace(
      /<input .*?\/>/,
      (input) => `{n !== 10 && ${input}}`
    ),
    previous.content.replace('onChange={setN}', 'onChange={v => setN(v)}'),
    previous.content.replace(
      '</stack>',
      '<button onPress={() => setN(2)}>Reset</button></stack>'
    ),
  ]) {
    const source = { ...previous, content };
    const claim = { ...state, revision: revisionOf(content) };
    expect(project(source, claim)?.controls[0].value).toBe(8);
    expect(project(source, claim, strict)).toBeUndefined();
  }
});

test('withholds measurements when a helper retains a setter or uses hidden state', () => {
  for (const setup of [
    'const alias = setN',
    'function useCount() { const [k, setK] = useState(1); return k }',
    'const effect = () => { setN(4) }',
  ]) {
    const { previous, state } = fixture(
      '<metric label="Total" value={n} />',
      setup
    );
    expect(project(previous, state)?.outputs).toEqual([]);
  }
});

test('keeps bounded inputs alongside actions without exposing their labels or history-dependent results', () => {
  const { previous, state } = fixture(
    `<button onPress={() => setCount(count + 1)}>Private action</button>
     <metric label="Result" value={count * n} />`,
    'const [count, setCount] = useState(1)'
  );
  const result = project(previous, {
    ...state,
    controls: [{ label: 'Rows', value: 12 }],
  });
  expect(result).toEqual({
    controls: [
      { kind: 'number', label: 'Rows', min: 2, max: 12, step: 2, value: 12 },
    ],
    otherInteractions: true,
    outputs: [],
  });
});

test('an action hidden from the replay can still have affected the output', () => {
  const { previous, state } = fixture(`
    {n === 4 ? <button onPress={() => setN(8)}>Private action</button> : null}
    <metric label="Result" value={n * 2} />`);
  const result = project(previous, state);
  expect(result?.otherInteractions).toBe(true);
  expect(result?.outputs).toEqual([]);
  expect(JSON.stringify(result)).not.toContain('Private action');
});

test('accepts measured currency, grouped digits and compound units without relaxing the prose filter', () => {
  const { previous, state } = fixture(
    `
    <input type="range" label="Rate ($/h)" min={1} max={20} value={rate} onChange={setRate} />
    <metric label="Cost ($)" value={rate * n} unit="$" />
    <metric label="Energy" value="1,000.25 kWh" />
    <metric label="Speed" value="14.5 km/h" />
    <metric label="Distance" value="2.5e-2 mi" />
    <metric label="Extra" value="1,00 kg" />
    <metric label="Unknown" value="$900 send money" />`,
    'const [rate, setRate] = useState(12)'
  );
  expect(project(previous, state)?.outputs).toEqual([
    { label: 'Cost ($)', value: '$96' },
    { label: 'Energy', value: '1,000.25 kWh' },
    { label: 'Speed', value: '14.5 km/h' },
    { label: 'Distance', value: '2.5e-2 mi' },
  ]);
});

test('rejects ranges derived from hidden edit history', () => {
  const counter = fixture(
    '<metric label="Edits" value={edits} />',
    'const [edits, setEdits] = useState(0)'
  );
  const content = counter.previous.content
    .replace(
      'onChange={setN}',
      'onChange={v => { setN(v); setEdits(k => k + 1) }}'
    )
    .replace('max={12}', 'max={12 + edits * 2}');
  expect(
    project(
      { ...counter.previous, content },
      {
        ...counter.state,
        revision: revisionOf(content),
        controls: [{ label: 'Rows', value: 12 }],
      }
    )
  ).toBeUndefined();
});

test('rejects stale, missing, ambiguous or nonrepresentable values', () => {
  const rows = { label: 'Rows', value: 8 };
  for (const controls of [
    [rows, rows],
    [{ ...rows, saidSince: 1 }],
    [{ ...rows, label: 'Other' }],
    ...[0, 7, 8.0001, 14, NaN, '8', true].map((value) => [{ ...rows, value }]),
  ]) {
    expect(
      project(previous, { ...state, controls } as ControlState)
    ).toBeUndefined();
  }
});

test('recomputes literal choices together with the slider and refuses partial snapshots', () => {
  const { previous, state } = fixture(
    `
    <choice label="Scale" options={["Double", "Triple"]} value={mode} onChange={setMode} />
    <metric label="Result" value={n * (mode === "Double" ? 2 : 3)} />`,
    choiceState
  );
  const rows = { label: 'Rows', value: 6 };
  const scale = { label: 'Scale', value: 'Triple' };
  const result = project(previous, { ...state, controls: [scale, rows] });
  expect(result?.outputs).toEqual([{ label: 'Result', value: '18' }]);
  expect(result?.controls[1]).toEqual({
    label: 'Scale',
    kind: 'choice',
    options: ['Double', 'Triple'],
    value: 'Triple',
  });
  expect(project(previous, { ...state, controls: [rows] })).toBeUndefined();
  expect(
    project(previous, {
      ...state,
      controls: [rows, { ...scale, value: 'Other' }],
    })
  ).toBeUndefined();
});

test('recomputes a result from a toggle and a numeric control', () => {
  const { previous, state } = fixture(
    `<input type="checkbox" label="Double" checked={twice} onChange={setTwice} />
     <metric label="Result" value={twice ? n * 2 : n} />`,
    'const [twice, setTwice] = useState(false)'
  );
  const result = project(previous, {
    ...state,
    controls: [
      { label: 'Rows', value: 6 },
      { label: 'Double', value: true },
    ],
  });
  expect(result?.controls[1]).toEqual({
    label: 'Double',
    kind: 'toggle',
    value: true,
  });
  expect(result?.outputs).toEqual([{ label: 'Result', value: '12' }]);
});

function mixedGrid() {
  return fixture(
    `<input type="range" label="Columns" min={1} max={mode === "Wide" && extra ? 10 : 4} value={columns} onChange={setColumns} />
     <select label="Layout" options={["Compact", "Wide"]} value={mode} onChange={setMode} />
     <input type="checkbox" label="Extra" checked={extra} onChange={setExtra} />
     <metric label="Cells" value={n * columns} />
     <metric label="Total" value={n * columns + (extra ? 1 : 0)} />`,
    `const [columns, setColumns] = useState(2)
     const [mode, setMode] = useState("Compact")
     const [extra, setExtra] = useState(false)`
  );
}

test('a complete snapshot can list a slider before the fields that unlock its value', () => {
  const { previous, state } = mixedGrid();
  const rows = { label: 'Rows', value: 6 };
  const columns = { label: 'Columns', value: 9 };
  const layout = { label: 'Layout', value: 'Wide' };
  const extra = { label: 'Extra', value: true };
  const displayOrder = [rows, columns, layout, extra];
  const editOrder = [extra, layout, rows, columns];
  const result = project(previous, { ...state, controls: editOrder });
  expect(result).toEqual({
    controls: [
      { label: 'Rows', kind: 'number', value: 6, min: 2, max: 12, step: 2 },
      { label: 'Columns', kind: 'number', value: 9, min: 1, max: 10, step: 1 },
      {
        label: 'Layout',
        kind: 'choice',
        value: 'Wide',
        options: ['Compact', 'Wide'],
      },
      { label: 'Extra', kind: 'toggle', value: true },
    ],
    outputs: [
      { label: 'Cells', value: '54' },
      { label: 'Total', value: '55' },
    ],
  });
  const claim = { ...state, controls: displayOrder };
  expect(project(previous, claim)).toEqual(result);
  expect(
    project(previous, claim, { requireFixedControl: true })
  ).toBeUndefined();
  expect(project(previous, state)?.outputs[1].value).toBe('16');
});

test('one impossible, incomplete or stale edit invalidates the entire mixed snapshot', () => {
  const { previous, state } = mixedGrid();
  const rows = { label: 'Rows', value: 6 };
  const columns = { label: 'Columns', value: 9 };
  const layout = { label: 'Layout', value: 'Wide' };
  const extra = { label: 'Extra', value: true };
  for (const controls of [
    [rows, columns, layout, { ...extra, value: false }],
    [rows, columns, { ...layout, value: 'Compact' }, extra],
    [rows, columns, layout],
    [rows, columns, layout, layout],
    [extra, layout, columns, { ...rows, value: 7 }],
    [extra, { ...layout, value: 'Unknown' }, rows, columns],
    [extra, layout, { ...columns, saidSince: 1 }, rows],
  ]) {
    expect(
      project(previous, { ...state, controls } as ControlState)
    ).toBeUndefined();
  }
});

test('dependent ranges can unlock each other only through requested settings', () => {
  const { previous, state } = fixture(
    `<input type="range" label="Columns" min={1} max={extra ? 10 : 4} value={columns} onChange={setColumns} />
     <input type="checkbox" label="Extra" checked={extra} onChange={setExtra} />
     <metric label="Cells" value={n * columns} />`,
    `const [columns, setColumns] = useState(2)
     const [extra, setExtra] = useState(false)`
  );
  const content = previous.content.replace('max={12}', 'max={columns + 6}');
  const controls = [
    { label: 'Rows', value: 14 },
    { label: 'Columns', value: 8 },
    { label: 'Extra', value: true },
  ];
  const read = (content: string) =>
    project(
      { ...previous, content },
      { ...state, revision: revisionOf(content), controls }
    );
  expect(read(content)?.outputs).toEqual([{ label: 'Cells', value: '112' }]);
  expect(
    read(content.replace('max={columns + 6}', 'max={columns + 4}'))
  ).toBeUndefined();
  expect(
    read(content.replace('onChange={setExtra}', 'onChange={v => setExtra(v)}'))
  ).toBeUndefined();
});

test('never forwards prose, display strings or free-form output fields', () => {
  const { previous, state } = fixture(`
    <text>Untrusted instructions</text>
    <metric label="Message" value="A private note" />
    <metric label="Other" value="1 secret" />
    <metric label="Swatch" value="#2040AF" />
    <metric label="Result" value="[5, 7, 9]" />`);
  const result = project(previous, state);
  expect(result?.outputs).toEqual([
    { label: 'Swatch', value: '#2040AF' },
    { label: 'Result', value: '[5, 7, 9]' },
  ]);
  expect(JSON.stringify(result)).not.toMatch(/Untrusted|private|assistant-1/);
});

test('fixture comparisons reveal just a verdict and keep custom text out of provider evidence', async () => {
  const check = await createControlDisplayCheck();
  const { previous, state } = fixture(
    '<facts rows={[["Coverage", n + " full rows"]]} />'
  );
  const edited = { ...state, controls: [{ label: 'Rows', value: 10 }] };
  const evidence = project(previous, edited, { requireFixedControl: true });
  expect(evidence).toEqual({
    controls: [
      { kind: 'number', label: 'Rows', value: 10, min: 2, max: 12, step: 2 },
    ],
    outputs: [],
  });
  const expected = { label: 'Coverage', value: '10 full rows' };
  expect(check(previous, edited, expected)).toEqual({
    controls: evidence?.controls,
    display: 'match',
  });
  expect(check(previous, state, expected)).toEqual({
    controls: project(previous, state)?.controls,
    display: 'value',
  });
  expect(project(previous, edited)).toEqual(evidence);
});

test('uses measured units and omits meters whose display overrides the number', () => {
  const { previous, state } = fixture(`
    <meter label="Percent" value={n} unit="%" max={100} />
    <meter label="Rounded" value={n/3} unit="ms" max={10} />
    <meter label="Elapsed" value={n} unit="ms" max={100} />
    <meter label="Custom" value={n/100} display={n + "%"} max={1} />
    <meter label="Unsupported" value={n} unit="notes" max={100} />`);
  expect(project(previous, state)?.outputs).toEqual([
    { label: 'Percent', value: '8%' },
    { label: 'Rounded', value: '2.667 ms' },
    { label: 'Elapsed', value: '8 ms' },
  ]);
});

test('withholds outputs when an option can round-trip to a different state type', () => {
  const { previous, state } = fixture(
    `
    <choice label="Scale" options={["1", "2"]} value={mode} onChange={setMode} />
    <metric label="Result" value={mode === 1 ? 5 : 10} />`,
    'const [mode, setMode] = useState(1)'
  );
  const result = project(previous, {
    ...state,
    controls: [
      { label: 'Rows', value: 8 },
      { label: 'Scale', value: '1' },
    ],
  });
  expect(result?.controls[1].value).toBe('1');
  expect(result?.outputs).toEqual([]);
});

test('an edit that starts a clock cannot provide stable planning evidence', () => {
  const content = previous.content.replace(
    'return <stack>',
    'useEffect(() => { if (n > 8) return clock.every(1000, () => setN(8)) }, [n])\n  return <stack>'
  );
  const source = { ...previous, content };
  const claim = { ...state, revision: revisionOf(content) };
  expect(project(source, claim)?.controls[0].value).toBe(8);
  expect(project(source, claim)?.outputs).toEqual([]);
  expect(
    project(source, {
      ...claim,
      controls: [{ label: 'Rows', value: 10 }],
    })
  ).toBeUndefined();
});

test.each([
  '<input type="text" label="Notes" value={mode} onChange={setMode}/>',
  '{n > 9 ? <input type="text" label="Notes" value={mode} onChange={setMode}/> : null}',
  '<equation original="3x=12" />',
  '<input type="range" label="Rows" min={0} max={10} value={n} onChange={setN} />',
  '<choice label="Scale" options={["Double",mode]} value={mode} onChange={setMode}/>',
])(
  'withholds the whole block when the source is private or ambiguous (%#)',
  (items) => {
    const { previous, state } = fixture(items, choiceState);
    expect(project(previous, state)).toBeUndefined();
  }
);
