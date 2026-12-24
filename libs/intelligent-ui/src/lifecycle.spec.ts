import { expect, test, vi } from 'vitest';
import { connect, startAnswer } from './client';
import { createCompiler } from './compiler';
import { createRuntime } from './runtime';
import type { Program } from './protocol';
import studio from '../demo/studio.txt?raw';
import recipe from '../demo/recipe.txt?raw';

test.each([
  ['live', studio],
  ['recording', recipe],
] as const)(
  'a new %s guest restores edits, handlers and future revisions',
  async (mode, source) => {
    const programs: Program[] = [];
    const c = createCompiler((p) => programs.push(p), mode);
    c.push(source);
    c.finish();
    const engine = await createRuntime();
    const a = engine.open(),
      b = engine.open();
    try {
      const prefix = programs.slice(0, -1);
      for (const p of prefix) a.install(p);
      const last = a.input(prefix.length, 0, mode === 'live' ? 85 : 7);
      const mark = a.checkpoint();
      expect(b.restore(mark, prefix)).toEqual(last);
      const tail = programs[programs.length - 1];
      expect(b.install(tail)).toEqual(a.install(tail));
      expect(b.input(programs.length, 0, 10)).toEqual(
        a.input(programs.length, 0, 10)
      );
      expect(() => b.restore(mark, prefix)).toThrow();
    } finally {
      a.dispose();
      b.dispose();
    }
  }
);

const frame = {
  revision: 1,
  nodes: [{ type: 'slider', label: 'People', min: 1, max: 10, value: 3 }],
};
const initial = {
  kind: 'init',
  selective: true,
  revision: 1,
  source: 'initial',
};
const mark = { version: 1, revision: 1, state: [3] };
test('the guest rejects incomplete replay and missing state slots', async () => {
  const programs: Program[] = [];
  const compiler = createCompiler((p) => programs.push(p), 'live');
  compiler.push(studio);
  compiler.finish();
  const guest = (await createRuntime()).open();
  try {
    expect(() => guest.restore(mark, [])).toThrow('Incomplete replay');
    expect(() =>
      guest.restore({ ...mark, state: [] }, programs.slice(0, 1))
    ).toThrow('State changed during replay');
    expect(() => guest.checkpoint()).toThrow('Missing frame');
  } finally {
    guest.dispose();
  }
});

test('a restore timeout releases the replacement worker exactly once', () => {
  vi.useFakeTimers();
  try {
    const { workers, client, reply, failed } = fake();
    client.suspend();
    reply(mark);
    client.resume();
    vi.advanceTimersByTime(10001);
    client.resume();
    expect(failed).toHaveBeenCalledOnce();
    expect(workers).toHaveLength(2);
    for (const worker of workers)
      expect(worker.terminate).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

test('an idle answer stays lazy and short visibility changes do not restart it', () => {
  vi.useFakeTimers();
  const worker = {
    postMessage: vi.fn(),
    terminate: vi.fn(),
  } as unknown as Worker;
  const create = vi.fn(function () {
    return worker;
  });
  const doc = new EventTarget();
  const disconnect = vi.fn();
  let intersect: (visible: boolean) => void = () => {
    throw Error('No observer');
  };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('Worker', create);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe = vi.fn();
      disconnect = disconnect;
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        intersect = (isIntersecting) => callback([{ isIntersecting }]);
      }
    }
  );
  try {
    const answer = startAnswer(vi.fn(), vi.fn(), {
      target: {} as Element,
      mode: 'inline',
    });
    answer.install(initial);
    intersect(false);
    vi.advanceTimersByTime(1000);
    expect(create).not.toHaveBeenCalled();
    intersect(true);
    worker.onmessage?.call(worker, { data: frame } as MessageEvent);
    intersect(false);
    vi.advanceTimersByTime(300);
    intersect(true);
    vi.advanceTimersByTime(200);
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
    Object.assign(doc, { hidden: true });
    doc.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(500);
    expect(worker.postMessage).toHaveBeenLastCalledWith({ type: 'checkpoint' });
    worker.onmessage?.call(worker, { data: mark } as MessageEvent);
    expect(worker.terminate).toHaveBeenCalledOnce();
    answer.dispose();
    Object.assign(doc, { hidden: false });
    doc.dispatchEvent(new Event('visibilitychange'));
    intersect(true);
    expect(create).toHaveBeenCalledOnce();
    expect(disconnect).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
test('an answer told to draw off screen starts unseen, suspends once it has drawn, and wakes for a later revision', () => {
  vi.useFakeTimers();
  const worker = {
    postMessage: vi.fn(),
    terminate: vi.fn(),
  } as unknown as Worker;
  const create = vi.fn(function () {
    return worker;
  });
  const doc = new EventTarget();
  let intersect: (visible: boolean) => void = () => {
    throw Error('No observer');
  };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('Worker', create);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        intersect = (isIntersecting) => callback([{ isIntersecting }]);
      }
    }
  );
  const reply = (data: unknown) =>
    worker.onmessage?.call(worker, { data } as MessageEvent);
  try {
    const changed = vi.fn(),
      failed = vi.fn();
    const answer = startAnswer(changed, failed, {
      target: {} as Element,
      mode: 'inline',
      draw: true,
    });
    intersect(false);
    // Nothing to draw yet: no worker for an empty answer.
    vi.advanceTimersByTime(1000);
    expect(create).not.toHaveBeenCalled();
    answer.install(initial);
    expect(create).toHaveBeenCalledOnce();
    expect(worker.postMessage).toHaveBeenLastCalledWith({
      type: 'install',
      program: initial,
    });
    reply(frame);
    expect(changed).toHaveBeenCalledOnce();
    // Drawn and still unseen: its state is saved and the worker released.
    vi.advanceTimersByTime(399);
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2);
    expect(worker.postMessage).toHaveBeenLastCalledWith({ type: 'checkpoint' });
    reply(mark);
    expect(worker.terminate).toHaveBeenCalledOnce();
    // More of the answer arrives while it is still off screen.
    const next = { kind: 'append', revision: 2, source: 'second' };
    answer.install(next);
    expect(create).toHaveBeenCalledTimes(2);
    expect(worker.postMessage).toHaveBeenLastCalledWith({
      type: 'restore',
      checkpoint: mark,
      programs: [initial],
    });
    reply(frame);
    expect(worker.postMessage).toHaveBeenLastCalledWith({
      type: 'install',
      program: next,
    });
    reply({ revision: 2, node: { type: 'text', value: 'More' } });
    expect(changed).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(401);
    expect(worker.postMessage).toHaveBeenLastCalledWith({ type: 'checkpoint' });
    reply({ ...mark, revision: 2 });
    expect(worker.terminate).toHaveBeenCalledTimes(2);
    // On screen it is restored and stays.
    intersect(true);
    expect(create).toHaveBeenCalledTimes(3);
    expect(failed).not.toHaveBeenCalled();
    answer.dispose();
  } finally {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
function fake() {
  const workers: Worker[] = [];
  const make = () => {
    const w = { postMessage: vi.fn(), terminate: vi.fn() } as unknown as Worker;
    workers.push(w);
    return w;
  };
  const failed = vi.fn(),
    changed = vi.fn();
  const client = connect(make, changed, failed);
  function reply(data: unknown) {
    const w = workers[workers.length - 1];
    w.onmessage?.call(w, { data } as MessageEvent);
  }
  client.install(initial);
  reply(frame);
  return { workers, client, reply, failed, changed };
}
test('a hidden answer queues appends, ignores stale replies and coalesces edits during restore', () => {
  const { workers, client, reply, failed, changed } = fake();
  const old = workers[0].onmessage;
  client.suspend();
  expect(workers[0].postMessage).toHaveBeenLastCalledWith({
    type: 'checkpoint',
  });
  reply(mark);
  expect(workers[0].terminate).toHaveBeenCalledOnce();
  const next = { kind: 'append', revision: 2, source: 'second' };
  client.install(next);
  expect(workers).toHaveLength(1);
  client.resume();
  client.resume();
  client.input(0, 5);
  client.input(0, 7);
  expect(workers).toHaveLength(2);
  expect(workers[1].postMessage).toHaveBeenCalledWith({
    type: 'restore',
    checkpoint: mark,
    programs: [initial],
  });
  old?.call(workers[0], { data: null } as MessageEvent);
  reply(frame);
  expect(changed).toHaveBeenCalledTimes(1);
  expect(workers[1].postMessage).toHaveBeenLastCalledWith({
    type: 'input',
    revision: 1,
    index: 0,
    value: 7,
  });
  reply({
    revision: 1,
    indices: [0],
    nodes: [{ ...frame.nodes[0], value: 7 }],
  });
  expect(workers[1].postMessage).toHaveBeenLastCalledWith({
    type: 'install',
    program: next,
  });
  reply({ revision: 2, node: { type: 'text', value: 'seven' } });
  expect(changed.mock.calls.at(-1)?.[0].nodes[0].value).toBe(7);
  expect(failed).not.toHaveBeenCalled();
  client.dispose();
});
test('waits for in-flight edits, cancels a pending suspension and releases on disposal', () => {
  const { workers, client, reply, failed } = fake();
  client.input(0, 6);
  client.suspend();
  expect(workers[0].postMessage).toHaveBeenCalledTimes(2);
  reply({
    revision: 1,
    indices: [0],
    nodes: [{ ...frame.nodes[0], value: 6 }],
  });
  expect(workers[0].postMessage).toHaveBeenLastCalledWith({
    type: 'checkpoint',
  });
  client.resume();
  reply({ ...mark, state: [6] });
  expect(workers[0].terminate).not.toHaveBeenCalled();
  client.suspend();
  reply({ ...mark, state: [6] });
  client.dispose();
  client.resume();
  client.input(0, 3);
  expect(workers).toHaveLength(1);
  expect(failed).not.toHaveBeenCalled();
});
test.each([
  { ...mark, version: 2 },
  { ...mark, revision: 2 },
  { ...mark, state: [NaN] },
  { ...mark, state: Array(17).fill(0) },
])('rejects an invalid checkpoint %#', (invalid) => {
  const { client, reply, failed } = fake();
  client.suspend();
  reply(invalid);
  expect(failed).toHaveBeenCalledOnce();
});
test('accepts input as a wake signal and rejects divergent restorations', () => {
  const { client, workers, reply, failed } = fake();
  client.suspend();
  reply(mark);
  client.input(0, 5);
  expect(workers).toHaveLength(2);
  reply({ ...frame, nodes: [{ ...frame.nodes[0], value: 4 }] });
  expect(failed).toHaveBeenCalledOnce();
  expect(workers[1].terminate).toHaveBeenCalledOnce();
});
