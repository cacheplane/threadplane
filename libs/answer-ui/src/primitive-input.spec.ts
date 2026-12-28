import { test, expect } from 'vitest';
import { compileAnswerUi, createCompiler, type Program } from './compiler-api';
import { createRuntime } from './runtime';
import { viewChange } from './primitives';
import { validateFrame, acceptsInput } from './protocol';
import { createFrameDelivery } from './delivery';

const source = `:::jsx
function Controls({ x, setX, show, setShow }) {
  return <grid columns={2}>
    <input type="range" label="X" min={-10} max={10} step={2} value={x} onChange={setX} />
    <input type="checkbox" label="Fill" checked={show} onChange={setShow} />
  </grid>
}
function Answer() {
  const [x, setX] = useState(0)
  const [show, setShow] = useState(false)
  return <stack>
    <Controls x={x} setX={setX} show={show} setShow={setShow} />
    <svg label="Shape" width={100} height={80}>
      {show && <polygon points={[[0,0],[50+x,20],[90,60]]} fill="signal" />}
      <polyline points={[[0,0],[50+x,20]]} stroke="ink" />
    </svg>
    <text>Constant</text>
  </stack>
}
:::`;
test('a field that needs finer units reports the smallest step without rounding it away', async () => {
  const engine = await createRuntime();
  for (const step of [0.0001, 0.001]) {
    const guest = engine.open();
    try {
      const program = compileAnswerUi(source.replace('step={2}', 'step={' + step + '}'))[0];
      if (step < 0.001)
        expect(() => guest.install(program)).toThrow(/step.*0\.001.*smaller unit/);
      else
        expect(guest.install(program).nodes[0]).toMatchObject({
          items: [{ tag: 'grid' }, { tag: 'input', step }, { tag: 'input' }],
        });
    } finally {
      guest.dispose();
    }
  }
});

test('changes route to separate items before completion and after restore', async () => {
  const ps: Program[] = [];
  const c = createCompiler((p) => ps.push(p));
  const split = source.indexOf('    <svg');
  c.push(source.slice(0, split));
  expect(ps).toHaveLength(1);
  const engine = await createRuntime(),
    a = engine.open(),
    b = engine.open();
  try {
    const f = a.install(ps[0]);
    expect(acceptsInput(f.nodes[0], 2)).toBe(false);
    expect(acceptsInput(f.nodes[0], viewChange(1, -5))).toBe(false);
    expect(acceptsInput(f.nodes[0], viewChange(1, 12))).toBe(false);
    expect(acceptsInput(f.nodes[0], viewChange(2, 3))).toBe(false);
    a.input(1, 0, viewChange(1, -6));
    a.input(1, 0, viewChange(2, true));
    expect(a.checkpoint().state).toEqual([-6, true]);
    c.push(source.slice(split));
    c.finish();
    a.install(ps[1]);
    const final = a.install(ps[2]);
    expect(final.nodes[1]).toMatchObject({
      items: [
        { tag: 'svg' },
        {
          tag: 'polygon',
          points: [
            [0, 0],
            [44, 20],
            [90, 60],
          ],
        },
        { tag: 'polyline' },
      ],
    });
    expect(b.restore(a.checkpoint(), ps)).toEqual(final);
    expect(b.inputMessage(3, 0, viewChange(1, 8))).toMatchObject({
      indices: [0, 1],
    });
    expect(b.trace()?.evaluated).toEqual([0, 1]);
    b.input(3, 0, viewChange(2, false));
    expect(b.checkpoint().state).toEqual([8, false]);
  } finally {
    a.dispose();
    b.dispose();
  }
});

test('only adjacent changes on one range coalesce, stale changes are rejected', async () => {
  const session = (await createRuntime()).open();
  const errors: unknown[] = [];
  const delivery = createFrameDelivery(
    () => undefined,
    (r) => errors.push(r)
  );
  try {
    const frame = session.install(compileAnswerUi(source)[0]);
    delivery.publish(frame);
    for (const n of [2, 4]) delivery.enqueue(0, viewChange(1, n));
    delivery.enqueue(0, viewChange(2, true));
    delivery.enqueue(0, viewChange(1, 6));
    expect(delivery.take()).toEqual([0, viewChange(1, 4)]);
    expect(delivery.take()).toEqual([0, viewChange(2, true)]);
    const updated = validateFrame(
      JSON.parse(JSON.stringify(frame).replace('"X"', '"Y"'))
    );
    delivery.publish(delivery.reconcile(updated, true));
    expect(delivery.take()).toBeUndefined();
    expect(errors).toHaveLength(1);
  } finally {
    session.dispose();
    delivery.dispose();
  }
});
test('a handler that keeps its old value resets the native draft without redrawing siblings', async () => {
  const session = (await createRuntime()).open();
  const delivery = createFrameDelivery(() => undefined);
  try {
    const parts = compileAnswerUi(
      source.replace('onChange={setX}', 'onChange={n => setX(n > 0 ? 0 : n)}')
    );
    const frames = parts.map((p) => session.install(p));
    const frame = frames[2];
    delivery.publish(frame);
    expect(delivery.enqueue(0, viewChange(1, 4))).toBe(true);
    const edit = delivery.take();
    if (!edit) throw Error('missing change');
    expect(session.inputMessage(3, ...edit)).toMatchObject({ indices: [] });
    const next = delivery.reconcile(frame, true);
    expect(next.nodes[0]).not.toBe(frame.nodes[0]);
    expect(next.nodes[1]).toBe(frame.nodes[1]);
  } finally {
    session.dispose();
    delivery.dispose();
  }
});
test('a time in milliseconds and a count of bytes are values like any other', async () => {
  const session = (await createRuntime()).open();
  try {
    const parts = compileAnswerUi(`:::jsx
function Answer() {
  const [at, setAt] = useState(1700000000000)
  const [size, setSize] = useState(2.5)
  return <stack>
    <input type="number" label="At" value={at} step={0.5} onChange={setAt} />
    <input type="range" label="Size" min={0} max={5000000000000000} value={size} onChange={setSize} />
    <text>{at + 1} {size}</text>
  </stack>
}
:::`);
    let frame = parts.map((p) => session.install(p)).at(-1);
    // Each child of the stack is a node of its own.
    const item = (node: number) => (frame?.nodes[node] as unknown as { items: Record<string, unknown>[] }).items[0];
    const send = (node: number, value: number) => (frame = session.input(frame?.revision ?? 0, node, viewChange(0, value)));
    // A limit past the largest value is that value.
    expect(item(0)).toMatchObject({ min: -3e13, max: 3e13, value: 1.7e12 });
    expect(item(1)).toMatchObject({ min: 0, max: 3e13, value: 2.5 });
    const size = frame?.nodes[1] as Parameters<typeof acceptsInput>[0];
    expect(acceptsInput(size, viewChange(0, 3e13))).toBe(true);
    expect(acceptsInput(size, viewChange(0, -1))).toBe(false);
    send(0, 1800000000001);
    send(1, 2 ** 40);
    expect(item(2).text).toBe('1800000000002 1099511627776');
    // Thousandths still travel where they did.
    send(0, -0.5);
    expect(item(2).text).toBe('0.5 1099511627776');
  } finally {
    session.dispose();
  }
});
test('wide grids are reserved for display tiles', () => {
  const frame = (columns: number, tile: object = {}) => validateFrame({
    revision: 1,
    nodes: [{
      type: 'view',
      items: [
        { tag: 'grid', columns, depth: 0 },
        { tag: 'box', depth: 1, ...tile },
        { tag: 'text', depth: 2, text: '●' },
      ],
    }],
  });
  expect(() => frame(12)).not.toThrow();
  expect(() => frame(13)).toThrow();
  expect(() => frame(9, { press: true, label: 'A' })).toThrow();
  expect(() => frame(8, { press: true, label: 'A' })).not.toThrow();
});

test('invalid input, layout and geometry are rejected', () => {
  expect(() => viewChange(128, 1)).toThrow();
  expect(() => viewChange(0, NaN)).toThrow();
  expect(() => viewChange(0, 3e13 + 1)).toThrow();
  const bad = [
    { tag: 'grid', columns: 0 },
    { tag: 'input', type: 'checkbox', checked: 1, label: 'Hi', change: true },
    {
      tag: 'input',
      type: 'range',
      min: 1,
      max: 9,
      value: 10,
      label: 'Range',
      change: true,
    },
    {
      tag: 'input',
      type: 'range',
      min: 1,
      max: 9,
      value: 4,
      step: 0,
      label: 'Range',
      change: true,
    },
    { tag: 'input', type: 'range', min: 1, max: 9, value: 4, label: 'Range' },
  ];
  for (const item of bad)
    expect(() =>
      validateFrame({
        revision: 1,
        nodes: [{ type: 'view', items: [{ depth: 0, ...item }] }],
      })
    ).toThrow();
  for (const points of [
    '0,0 1,2',
    [
      [0, 0],
      [2, 1],
    ],
    [
      [0, 0],
      [1, 1],
      [2, 9999],
    ],
    Array(129).fill([1, 1]),
  ])
    expect(() =>
      validateFrame({
        revision: 1,
        nodes: [
          {
            type: 'view',
            items: [
              { tag: 'svg', width: 10, height: 10, label: 'Test', depth: 0 },
              { tag: 'polygon', depth: 1, points },
            ],
          },
        ],
      })
    ).toThrow();
});
