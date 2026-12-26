import { beforeAll, expect, test } from 'vitest';
import { createRuntime } from './runtime';
import { compileAnswerUi } from './compiler-api';
import savings from '../demo/savings.txt?raw';
import stopwatch from '../demo/stopwatch.txt?raw';
import projection from '../demo/projection.txt?raw';
import score from '../demo/score.txt?raw';
import { program } from './protocol';

let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});

const preview = savings
  .replace(
    'function useSavingsTracker()',
    'const [preview,setPreview] = useState(0)\nfunction useSavingsTracker()'
  )
  .replace(
    '<chart',
    `<toggle label="Preview" value={preview} onChange={setPreview} />
:::logic
const projected = saved + (preview ? deposit : 0)
const doubled = projected * 2
:::
<chart`
  )
  .replace('["Saved",saved]', '["Saved",doubled]');

test('compiler selects Atom only for hook initializations and rejects mixed wire formats', () => {
  for (const source of [savings, stopwatch]) {
    const [first, second] = compileAnswerUi(source);
    expect(first).toMatchObject({ kind: 'init', hooks: true, atoms: true });
    expect(program.safeParse({ ...first, hooks: undefined }).success).toBe(
      false
    );
    expect(program.safeParse({ ...second, atoms: true }).success).toBe(false);
  }
  expect(
    compileAnswerUi('<stack>\n<text value="Hi" />\n</stack>')[0]
  ).not.toHaveProperty('atoms');
});

test('a streamed branch changes the actual Atom read set and drops unused dependencies', () => {
  const a = engine.open();
  try {
    const ps = compileAnswerUi(preview);
    ps.forEach((p) => a.install(p));
    const n = ps.length;
    expect(a.inputMessage(n, 1, 35)).toMatchObject({ indices: [1] });
    expect(a.trace()).toMatchObject({
      evaluated: [1],
      derived: 0,
      formulas: 2,
      slots: 3,
    });
    expect(a.inputMessage(n, 0, 1)).toMatchObject({ indices: [2, 4] });
    expect(a.inputMessage(n, 3, 1)).toMatchObject({ indices: [3, 4] });
    expect(a.inputMessage(n, 1, 50)).toMatchObject({
      indices: [1, 4],
      nodes: [
        { value: 50 },
        {
          points: [
            ['Saved', 170],
            ['Goal', 500],
          ],
        },
      ],
    });
    expect(a.inputMessage(n, 3, 0)).toMatchObject({ indices: [3, 4] });
    expect(a.trace()?.derived).toBe(2);
    expect(a.inputMessage(n, 1, 40)).toMatchObject({ indices: [1] });
    expect(a.trace()?.derived).toBe(0);
    expect(a.inputMessage(n, 5, 1)).toMatchObject({ indices: [1, 2, 4] });
    expect(a.checkpoint().state).toEqual([0, 10, 0]);
  } finally {
    a.dispose();
  }
});
test('equal formatted results keep their reference on an Atom update', () => {
  const a = engine.open();
  try {
    const ps = compileAnswerUi(
      savings.replace('String(saved)', 'String(Math.floor(saved/100))')
    );
    for (const p of ps) a.install(p);
    expect(a.inputMessage(6, 0, 1)).toMatchObject({ indices: [3] });
    expect(a.trace()?.evaluated.sort()).toEqual([2, 3]);
  } finally {
    a.dispose();
  }
});

test('a rejected change discards the candidate registry and restores the previous control domains', () => {
  const programs = compileAnswerUi(`:::hooks
const [limit,setLimit] = useState(10)
const [qty,setQty] = useState(7)
:::
<stack>
<slider label="Limit" min={2} max={20} value={limit} onChange={setLimit} />
<slider label="Quantity" min={1} max={limit} value={qty} onChange={setQty} />
<metric label="Total" value={String(qty * limit)} />
</stack>`);
  const a = engine.open();
  try {
    programs.forEach((p) => a.install(p));
    const before = a.checkpoint();
    expect(a.inputMessage(3, 0, 4)).toMatchObject({
      type: 'rejected',
      conflictIndex: 1,
    });
    expect(a.checkpoint()).toEqual(before);
    expect(a.input(3, 1, 3).nodes[2]).toMatchObject({ value: '30' });
    expect(a.input(3, 0, 4).nodes[2]).toMatchObject({ value: '12' });
  } finally {
    a.dispose();
  }
});

test.each([
  {
    name: 'Savings',
    source: savings,
    actions: [
      [1, 35],
      [0, 1],
      [1, 15],
      [0, 1],
      [4, 1],
    ],
  },
  {
    name: 'Stopwatch',
    source: stopwatch,
    actions: [
      [0, 1],
      [-1, 1],
      [2, 1],
      [-1, 1],
      [0, 1],
      [3, 1],
    ],
  },
  {
    name: 'Projection',
    source: projection,
    actions: [
      [0, 47],
      [1, 1],
      [0, 48],
      [1, 0],
      [0, 1],
    ],
  },
  {
    name: 'Scoreboard',
    source: score,
    actions: [
      [0, 1],
      [0, 1],
      [1, 1],
      [4, 1],
      [5, 1],
    ],
  },
])(
  '$name matches the previous engine through edits and replay',
  ({ source, actions }) => {
    const current = compileAnswerUi(source);
    const old = structuredClone(current);
    if (old[0].kind === 'init') delete old[0].atoms;
    const a = engine.open(),
      b = engine.open(),
      replay = engine.open();
    try {
      current.forEach((p, i) =>
        expect(a.install(p)).toEqual(b.install(old[i]))
      );
      for (const [index, value] of actions) {
        const rev = current.length;
        if (index === -1)
          expect(a.tick(rev, value)).toEqual(b.tick(rev, value));
        else
          expect(a.input(rev, index, value)).toEqual(
            b.input(rev, index, value)
          );
        expect(a.checkpoint()).toEqual(b.checkpoint());
        expect(a.clocks()).toEqual(b.clocks());
      }
      replay.restore(a.checkpoint(), current);
      expect(replay.checkpoint()).toEqual(b.checkpoint());
      expect(a.trace()).toBeDefined();
      expect(b.trace()).toBeUndefined();
    } finally {
      a.dispose();
      b.dispose();
      replay.dispose();
    }
  }
);
