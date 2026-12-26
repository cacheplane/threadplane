import { beforeAll, expect, test, vi } from 'vitest';
import { createCompiler, compileAnswerUi, type Program } from './compiler-api';
import { createRuntime } from './runtime';
import { createGuests } from './guests';
import { createFrameDelivery } from './delivery';
import watch from '../demo/stopwatch.txt?raw';
import { connect } from './client';

test('suspension releases the host timer and restoration schedules exactly one replacement', () => {
  vi.useFakeTimers();
  const post = vi.fn(),
    failed = vi.fn();
  const worker = {
    postMessage: post,
    terminate: vi.fn(),
    onmessage: null,
  } as unknown as Worker;
  const s = connect(() => worker, vi.fn(), failed);
  const reply = (data: unknown) =>
    worker.onmessage?.(new MessageEvent('message', { data }));
  const started = {
    clocks: [{ id: 1, ms: 100, place: '2.0' }],
    reply: {
      revision: 1,
      nodes: [{ type: 'button', label: 'Pause', disabled: false }],
    },
  };
  const mark = { version: 1, revision: 1, state: [true, 1, []] };
  try {
    s.install(compileAnswerUi(watch)[0]);
    reply(started);
    vi.advanceTimersByTime(100);
    expect(post).toHaveBeenLastCalledWith({ type: 'tick', revision: 1, id: 1 });
    s.suspend();
    reply({ ...started, reply: { revision: 1, indices: [], nodes: [] } });
    reply(mark);
    expect(vi.getTimerCount()).toBe(0);
    s.resume();
    reply(started);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(100);
    expect(post).toHaveBeenLastCalledWith({ type: 'tick', revision: 1, id: 1 });
    expect(failed).not.toHaveBeenCalled();
    s.dispose();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    s.dispose();
    vi.useRealTimers();
  }
});
let engine: Awaited<ReturnType<typeof createRuntime>>;
beforeAll(async () => {
  engine = await createRuntime();
});
test('hook button works during streaming, timer updates only the elapsed metric, replay restores handlers and arrays', () => {
  const programs: Program[] = [];
  const c = createCompiler((p) => programs.push(p));
  const [head, tail] = watch.split('<metric');
  for (const ch of head) c.push(ch);
  expect(programs).toHaveLength(1);
  const a = engine.open(),
    b = engine.open();
  try {
    a.install(programs[0]);
    expect(a.clocks()).toEqual([]);
    expect(a.input(1, 0, 1).nodes[0]).toMatchObject({ label: 'Pause' });
    const [timer] = a.clocks();
    expect(timer.ms).toBe(100);
    a.tick(1, timer.id);
    c.push('<metric' + tail);
    c.finish();
    for (const p of programs.slice(1)) a.install(p);
    expect(a.tick(5, timer.id)).toMatchObject({
      indices: [1],
      nodes: [{ value: '0.2 s' }],
    });
    expect(a.clocks()).toEqual([timer]);
    const afterLap = a.input(5, 2, 1);
    expect(afterLap.nodes[4]).toMatchObject({ value: 'Laps · 0.2 s' });
    const saved = a.checkpoint();
    expect(saved.state).toEqual([true, 2, [2]]);
    a.dispose();
    expect(b.restore(saved, programs)).toEqual(afterLap);
    expect(b.clocks()).toHaveLength(1);
    expect(b.tick(5, b.clocks()[0].id)).toMatchObject({
      indices: [1],
      nodes: [{ value: '0.3 s' }],
    });
    b.input(5, 0, 1);
    expect(b.clocks()).toEqual([]);
    expect(() => b.input(5, 2, 1)).toThrow();
    b.input(5, 3, 1);
    expect(b.checkpoint().state).toEqual([false, 0, []]);
  } finally {
    a.dispose();
    b.dispose();
  }
});
test('effect invalidation releases even a clock whose cleanup was omitted', () => {
  const a = engine.open();
  try {
    a.install(
      compileAnswerUi(watch.replace('return clock.every', 'clock.every'))[0]
    );
    a.input(1, 0, 1);
    expect(a.clocks()).toHaveLength(1);
    a.input(1, 0, 1);
    expect(a.clocks()).toEqual([]);
  } finally {
    a.dispose();
  }
});
test('a conditional handler from the live model uses the latest render without updating a static button', () => {
  const programs = compileAnswerUi(`:::hooks
const [running,setRunning] = useState(false)
function start(){ setRunning(true) }
function pause(){ setRunning(false) }
:::
<stack>
<button label="Toggle" onPress={running ? pause : start} />
:::logic
const status = running ? "Running" : "Stopped"
:::
<text value={status} />
</stack>`);
  const a = engine.open();
  try {
    a.install(programs[0]);
    const initial = a.install(programs[1]);
    const next = a.input(2, 0, 1);
    expect(next.nodes[0]).toBe(initial.nodes[0]);
    expect(next.nodes[1]).toMatchObject({ value: 'Running' });
    expect(a.input(2, 0, 1).nodes[1]).toMatchObject({ value: 'Stopped' });
  } finally {
    a.dispose();
  }
});
test('pooled clock callbacks are isolated and canceled by closing a lease', () => {
  const g = createGuests(engine);
  const [program] = compileAnswerUi(watch);
  for (const i of [1, 2]) g.run(i, { type: 'install', program }, true);
  const first = g.run(
    1,
    { type: 'input', revision: 1, index: 0, value: 1 },
    true
  );
  expect(first).toMatchObject({
    ack: { clocks: [{ ms: 100 }] },
    checkpoint: { state: [true, 0, []] },
  });
  g.run(1, { type: 'close' });
  expect(g.run(1, { type: 'tick', revision: 1, id: 1 }, true)).toBe(null);
  expect(g.run(2, { type: 'checkpoint' }, true)).toMatchObject({
    checkpoint: { state: [false, 0, []] },
  });
  g.run(2, { type: 'close' });
});
test('button presses are ordered, not coalesced', () => {
  const d = createFrameDelivery(vi.fn());
  d.publish({
    revision: 1,
    nodes: [{ type: 'button', label: 'Add', disabled: false }],
  });
  d.enqueue(0, 1);
  d.enqueue(0, 1);
  expect(d.take()).toEqual([0, 1]);
  expect(d.take()).toEqual([0, 1]);
});
test('pool recovery retries a slider edit before a pending press observes its value', () => {
  const d = createFrameDelivery(vi.fn());
  d.publish({
    revision: 2,
    nodes: [
      { type: 'slider', label: 'Step', value: 1, min: 1, max: 10 },
      { type: 'button', label: 'Add', disabled: false },
    ],
  });
  d.enqueue(1, 1);
  d.enqueue(0, 4);
  d.retry([0, 2]);
  expect([d.take(), d.take(), d.take()]).toEqual([
    [0, 2],
    [1, 1],
    [0, 4],
  ]);
});
test.each([
  'fetch("x")',
  'globalThis',
  'new Date()',
  'x => x.constructor',
  'clock.every(1, () => 1)',
  '() => { while (true) {} }',
])('rejects unsupported hooks code %s', (code) => {
  expect(() =>
    compileAnswerUi(watch.replace('useState(false)', 'useState(' + code + ')'))
  ).toThrow();
});
