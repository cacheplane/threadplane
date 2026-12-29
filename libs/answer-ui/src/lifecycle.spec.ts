import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { limits } from './clock';
import { connect, startAnswerUi } from './client';
import { createCompiler } from './compiler';
import { createRuntime } from './runtime';
import type { Program } from './protocol';
import studio from '../demo/studio.txt?raw';
import recipe from '../demo/recipe.txt?raw';

// These workers run at once. `start-worker.spec.ts` has the ones that do not.
vi.mock('./spawn', () => ({ spawnWorker: () => new Worker('') }));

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
    vi.advanceTimersByTime(limits.firstReplyMs);
    client.resume();
    expect(failed).toHaveBeenCalledOnce();
    expect(workers).toHaveLength(2);
    for (const worker of workers)
      expect(worker.terminate).toHaveBeenCalledOnce();
  } finally {
    vi.useRealTimers();
  }
});

test('a long transcript starts only visible guests and releases every worker and clock', async () => {
  vi.useFakeTimers();
  const show: ((visible: boolean) => void)[] = [];
  const disconnect = vi.fn();
  const terminate = vi.fn();
  const failed = vi.fn();
  const create = vi.fn(function () {
    const worker = {
      terminate,
      postMessage: ({ type }: { type: string }) => {
        const data = type === 'checkpoint' ? mark : {
          clocks: [{ id: 1, ms: 1000, place: 'timer' }], reply: frame,
        };
        void Promise.resolve().then(() => worker.onmessage?.call(worker, { data } as MessageEvent));
      },
    } as unknown as Worker;
    return worker;
  });
  vi.stubGlobal('Worker', create);
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('IntersectionObserver', class {
    observe = vi.fn();
    disconnect = disconnect;
    constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
      show.push(isIntersecting => report([{ isIntersecting }]));
    }
  });
  const answers: ReturnType<typeof startAnswerUi>[] = [];
  try {
    for (let i = 0; i < 40; i++) {
      const answer = startAnswerUi(vi.fn(), failed, { target: {} as Element, mode: 'inline', draw: false });
      answers.push(answer);
      answer.install({ ...initial, hooks: true });
      show[i](false);
    }
    expect(create).not.toHaveBeenCalled();
    for (const i of [0, 1, 39, 0]) {
      show[i](true);
      await vi.advanceTimersByTimeAsync(0);
      expect(create.mock.calls.length - terminate.mock.calls.length).toBe(1);
      show[i](false);
      await vi.advanceTimersByTimeAsync(401);
      expect(terminate).toHaveBeenCalledTimes(create.mock.calls.length);
    }
    show[10](true);
    await vi.advanceTimersByTimeAsync(0);
    for (const answer of answers) answer.dispose();
    expect(disconnect).toHaveBeenCalledTimes(40);
    expect(terminate).toHaveBeenCalledTimes(5);
    expect(vi.getTimerCount()).toBe(0);
    expect(failed).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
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
    const answer = startAnswerUi(vi.fn(), vi.fn(), {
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
    const answer = startAnswerUi(changed, failed, {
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
      frame,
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
/** A block whose guest runs one clock, told to draw off screen or not. */
async function ticking(ms: number, draw = true) {
  let worker: Worker | undefined;
  let intersect!: (visible: boolean) => void;
  const drawn = vi.fn();
  const failed = vi.fn();
  const listed = [{ id: 1, ms, place: 'a' }];
  const patch = { revision: 1, indices: [0], nodes: frame.nodes };
  const postMessage = vi.fn(async ({ type }: { type: string }) => {
    const reply = ['tick', 'input'].includes(type) ? patch : frame;
    const data = type === 'checkpoint' ? mark : { clocks: listed, reply };
    await Promise.resolve();
    worker?.onmessage?.call(worker, { data } as MessageEvent);
  });
  const create = vi.fn(function () {
    return (worker = { postMessage, terminate } as unknown as Worker);
  });
  const terminate = vi.fn();
  vi.stubGlobal('document', new EventTarget());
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
  const answer = startAnswerUi(drawn, failed, {
    target: {} as Element,
    mode: 'inline',
    draw,
  });
  intersect(true);
  answer.install({ ...initial, hooks: true });
  await vi.advanceTimersByTimeAsync(0);
  expect(drawn).toHaveBeenCalledOnce();
  return { answer, create, terminate, postMessage, drawn, failed, intersect };
}
describe('a clock', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  test.each([100, 400, 1000])(
    'of %i ms does not keep the worker of a block off screen',
    async (ms) => {
      const { answer, create, terminate, drawn, failed, intersect } =
        await ticking(ms);
      await vi.advanceTimersByTimeAsync(2000);
      expect(drawn).toHaveBeenCalledTimes(1 + 2000 / ms);
      // Every time it leaves, not just the first.
      for (const times of [1, 2]) {
        intersect(false);
        await vi.advanceTimersByTimeAsync(399);
        expect(terminate).toHaveBeenCalledTimes(times - 1);
        await vi.advanceTimersByTimeAsync(1);
        expect(terminate).toHaveBeenCalledTimes(times);
        const seen = drawn.mock.calls.length;
        await vi.advanceTimersByTimeAsync(5000);
        expect(drawn).toHaveBeenCalledTimes(seen);
        intersect(true);
        expect(create).toHaveBeenCalledTimes(times + 1);
        await vi.advanceTimersByTimeAsync(ms);
        expect(drawn).toHaveBeenCalledTimes(seen + 1);
      }
      expect(failed).not.toHaveBeenCalled();
      answer.dispose();
      expect(vi.getTimerCount()).toBe(0);
    }
  );
  test('goes on in a block that is back on screen in time', async () => {
    const { answer, terminate, drawn, postMessage, intersect } = await ticking(
      100
    );
    for (let i = 0; i < 3; i++) {
      intersect(false);
      await vi.advanceTimersByTimeAsync(300);
      intersect(true);
      await vi.advanceTimersByTimeAsync(300);
    }
    expect(drawn).toHaveBeenCalledTimes(1 + 18);
    expect(postMessage).not.toHaveBeenCalledWith({ type: 'checkpoint' });
    expect(terminate).not.toHaveBeenCalled();
    answer.dispose();
  });
  test('edits off screen share one worker, which is released after the last', async () => {
    const { answer, create, terminate, failed, intersect } = await ticking(
      1000,
      false
    );
    intersect(false);
    await vi.advanceTimersByTimeAsync(400);
    expect(terminate).toHaveBeenCalledOnce();
    for (let value = 1; value <= 9; value++) {
      answer.input(0, value);
      await vi.advanceTimersByTimeAsync(130);
    }
    expect(create).toHaveBeenCalledTimes(2);
    expect(terminate).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(400);
    expect(terminate).toHaveBeenCalledTimes(2);
    expect(failed).not.toHaveBeenCalled();
    answer.dispose();
  });
  test('stops at once in a block that is paused or disposed off screen', async () => {
    for (const stop of ['setPaused', 'dispose'] as const) {
      const { answer, terminate, postMessage, intersect } = await ticking(100);
      intersect(false);
      await vi.advanceTimersByTimeAsync(250);
      answer[stop](true);
      await vi.advanceTimersByTimeAsync(0);
      expect(terminate).toHaveBeenCalledOnce();
      const sent = postMessage.mock.calls.length;
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(1000);
      expect(postMessage).toHaveBeenCalledTimes(sent);
      answer.dispose();
    }
  });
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
    frame,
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
