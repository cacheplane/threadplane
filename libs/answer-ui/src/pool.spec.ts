import { afterEach, expect, test, vi } from 'vitest';
import { limits } from './clock';
import { createWorkerPool } from './pool';
import { connect } from './client';
import { createGuests } from './guests';
import { createRuntime } from './runtime';
import { Unavailable } from './unavailable';
import { compile } from '../e2e/workloads';
import studio from '../demo/studio.txt?raw';

test('guest globals, edits, interrupts and heap failures stay within one runtime', async () => {
  const guests = createGuests(await createRuntime());
  const programs = compile(studio, 'live');
  for (const id of [1, 2])
    for (const program of programs)
      guests.run(id, { type: 'install', program });
  guests.run(1, { type: 'input', index: 0, value: 88, revision: 7 });
  expect(guests.run(1, { type: 'checkpoint' })).toMatchObject({
    state: [88, 2, 0, 0],
  });
  expect(guests.run(2, { type: 'checkpoint' })).toMatchObject({
    state: [30, 2, 0, 0],
  });
  const full = (id: number, source: string) =>
    guests.run(id, {
      type: 'install',
      program: { kind: 'full', revision: 1, source },
    });
  const read =
    'return ()=>JSON.stringify({state:[],nodes:[{type:"text",value:String(globalThis.marker)}]})';
  full(3, '()=>{globalThis.marker="private";' + read + '}');
  expect(full(4, '()=>{' + read + '}')).toMatchObject({
    nodes: [{ value: 'undefined' }],
  });
  for (const source of [
    '()=>{while(true){}}',
    '()=>new ArrayBuffer(5*1024*1024)',
    '()=>{throw Error("private")}',
  ]) {
    expect(full(5, source)).toBeNull();
    expect(guests.run(2, { type: 'checkpoint' })).toMatchObject({
      state: [30, 2, 0, 0],
    });
  }
  guests.run(1, { type: 'close' });
  expect(
    guests.run(1, { type: 'input', index: 0, value: 44, revision: 7 })
  ).toBeNull();
  expect(
    guests.run(2, { type: 'input', index: 0, value: 45, revision: 7 })
  ).toMatchObject({ revision: 7 });
  for (const id of [2, 3, 4]) guests.run(id, { type: 'close' });
  expect(guests.size).toBe(0);
});

function setup(size = 2) {
  vi.useFakeTimers();
  const workers: Worker[] = [];
  const pool = createWorkerPool({
    size,
    mode: 'inline',
    create: () => {
      const w = {
        postMessage: vi.fn(),
        terminate: vi.fn(),
      } as unknown as Worker;
      workers.push(w);
      return w;
    },
  });
  const acquire = () => {
    const reply = vi.fn(),
      fail = vi.fn();
    const lease = pool.acquire({ reply, fail });
    lease.postMessage({ type: 'install' });
    return { lease, fail, reply };
  };
  function last(i: number) {
    return vi.mocked(workers[i].postMessage).mock.calls.at(-1)?.[0];
  }
  function reply(i: number, value: unknown) {
    const w = workers[i],
      { id, seq } = last(i);
    w.onmessage?.call(w, { data: { id, seq, reply: value } } as MessageEvent);
  }
  return { workers, pool, acquire, reply, last };
}
afterEach(() => vi.useRealTimers());

test('disposing during startup leaves no worker or late frame', () => {
  const { workers, pool } = setup(1);
  const render = vi.fn(),
    failed = vi.fn();
  const session = connect(vi.fn(), render, failed, {
    pool,
    onPhase(phase) {
      if (phase === 'starting') session.dispose();
    },
  });
  session.install(compile(studio, 'live')[0]);
  expect(workers).toHaveLength(0);
  expect(failed).not.toHaveBeenCalled();
  expect(render).not.toHaveBeenCalled();
  pool.dispose();
});

test('an inconsistent pooled checkpoint ends only that session', () => {
  const { pool, reply, workers } = setup(1);
  const failed = vi.fn(),
    render = vi.fn();
  const answer = connect(vi.fn(), render, failed, { pool });
  answer.install(compile(studio, 'live')[0]);
  reply(0, {
    ack: {
      revision: 1,
      nodes: [
        { type: 'slider', label: 'Copies', min: 10, max: 100, value: 30 },
      ],
    },
    checkpoint: { version: 1, revision: 2, state: [30] },
  });
  expect(render).not.toHaveBeenCalled();
  expect(failed).toHaveBeenCalledOnce();
  expect(workers[0].terminate).not.toHaveBeenCalled();
  pool.dispose();
});

test('no answer is moved to another worker when the files of a worker do not arrive', () => {
  const { pool, workers } = setup(1);
  const failed = [vi.fn(), vi.fn()];
  for (const fail of failed)
    connect(vi.fn(), vi.fn(), fail, { pool }).install(
      compile(studio, 'live')[0]
    );
  workers[0].onerror?.call(workers[0], {
    error: new Unavailable('Missing'),
  } as ErrorEvent);
  for (const fail of failed)
    expect(fail).toHaveBeenCalledExactlyOnceWith({
      code: 'runtime-unavailable',
      revision: 0,
    });
  expect(workers).toHaveLength(1);
  pool.dispose();
});

test('a second worker loss during recovery is terminal', () => {
  const { pool, workers, reply } = setup(1);
  const failed = vi.fn(),
    render = vi.fn();
  const answer = connect(vi.fn(), render, failed, { pool });
  answer.install(compile(studio, 'live')[0]);
  reply(0, {
    ack: {
      revision: 1,
      nodes: [
        { type: 'slider', label: 'Copies', min: 10, max: 100, value: 30 },
      ],
    },
    checkpoint: { version: 1, revision: 1, state: [30, 2, 0, 0] },
  });
  for (const i of [0, 1])
    workers[i].onerror?.call(workers[i], {} as ErrorEvent);
  expect(workers).toHaveLength(2);
  expect(render).toHaveBeenCalledOnce();
  expect(failed).toHaveBeenCalledOnce();
  pool.dispose();
});

test('an interrupted sibling restores the last committed frame, then applies the latest queued edit', () => {
  const { workers, pool, reply, last } = setup(1);
  const first = compile(studio, 'live')[0];
  const failed = vi.fn(),
    changed = vi.fn(),
    neighborFailed = vi.fn();
  const a = connect(vi.fn(), vi.fn(), failed, { pool });
  const b = connect(vi.fn(), changed, neighborFailed, { pool });
  const node = {
    type: 'slider',
    label: 'Copies',
    min: 10,
    max: 100,
    value: 30,
  };
  const mark = (n: number) => ({
    version: 1,
    revision: 1,
    state: [n, 2, 0, 0],
  });
  const frame = (n: number) => ({
    revision: 1,
    nodes: [{ ...node, value: n }],
  });
  for (const answer of [a, b]) {
    answer.install(first);
    reply(0, { ack: frame(30), checkpoint: mark(30) });
  }
  b.input(0, 40);
  reply(0, { ack: { ...frame(40), indices: [0] }, checkpoint: mark(40) });
  a.input(0, 50);
  b.input(0, 60);
  b.input(0, 70);
  vi.advanceTimersByTime(limits.shared.replyMs);
  expect(failed).toHaveBeenCalledOnce();
  expect(workers).toHaveLength(2);
  expect(last(1).request).toEqual({
    type: 'restore',
    programs: [first],
    checkpoint: mark(40),
    frame: frame(40),
  });
  reply(1, { ack: frame(40), checkpoint: mark(40) });
  expect(last(1).request).toMatchObject({ type: 'input', value: 70 });
  reply(1, { ack: { ...frame(70), indices: [0] }, checkpoint: mark(70) });
  expect(changed).toHaveBeenCalledTimes(3);
  expect(changed).toHaveBeenLastCalledWith(frame(70));
  expect(neighborFailed).not.toHaveBeenCalled();
  pool.dispose();
  expect(neighborFailed).toHaveBeenCalledOnce();
  expect(workers).toHaveLength(2);
});

test('one outstanding request per worker, FIFO, stale releases and idle eviction', () => {
  const { workers, acquire, pool, reply, last } = setup(1);
  const a = acquire(),
    b = acquire();
  expect(workers).toHaveLength(1);
  expect(workers[0].postMessage).toHaveBeenCalledTimes(1);
  const first = last(0).id;
  a.lease.terminate();
  reply(0, 'late');
  expect(a.reply).not.toHaveBeenCalled();
  expect(last(0).id).not.toBe(first);
  reply(0, 'second');
  expect(b.reply).toHaveBeenCalledWith('second');
  expect(last(0)).toMatchObject({ id: first, request: { type: 'close' } });
  reply(0, null);
  b.lease.terminate();
  reply(0, null);
  vi.advanceTimersByTime(9000);
  const c = acquire();
  reply(0, 'third');
  expect(workers).toHaveLength(1);
  vi.advanceTimersByTime(2000);
  expect(pool.size).toBe(1);
  c.lease.terminate();
  reply(0, null);
  vi.advanceTimersByTime(10001);
  expect(pool.size).toBe(0);
  expect(workers[0].terminate).toHaveBeenCalledOnce();
  pool.dispose();
  expect(acquire).toThrow();
});
test('only an answer alone on its worker gets the long wait', () => {
  const { acquire, pool, reply, last } = setup(1);
  const a = acquire();
  reply(0, 'ready');
  a.lease.postMessage({ type: 'input' });
  // The worker hears of it too, to undo a failed edit in that time.
  expect(last(0).wait).toBe(limits.replyMs);
  vi.advanceTimersByTime(limits.replyMs - 1);
  expect(a.fail).not.toHaveBeenCalled();
  reply(0, 'slow');
  const b = acquire();
  reply(0, 'ready');
  // The worker dies as one answer leaves it. The other must not wait for that.
  a.lease.terminate();
  expect(last(0).wait).toBe(limits.shared.replyMs);
  vi.advanceTimersByTime(limits.shared.replyMs);
  expect(b.fail).toHaveBeenCalledOnce();
  pool.dispose();
});
test.each(['timeout', 'crash', 'wrong id', 'wrong sequence'])(
  '%s retires just one worker and fails its co-tenants once',
  (kind) => {
    const { workers, acquire, reply, pool, last } = setup();
    const a = acquire(),
      b = acquire(),
      c = acquire();
    expect(workers).toHaveLength(2);
    reply(1, 'ok');
    const w = workers[0],
      stale = w.onmessage;
    if (kind === 'timeout') vi.advanceTimersByTime(limits.firstReplyMs);
    else if (kind === 'crash') w.onerror?.call(w, {} as ErrorEvent);
    else
      w.onmessage?.call(w, {
        data: {
          ...last(0),
          [kind === 'wrong id' ? 'id' : 'seq']: 999,
          reply: 1,
        },
      } as MessageEvent);
    expect(a.fail).toHaveBeenCalledOnce();
    expect(a.fail).toHaveBeenCalledWith(
      kind === 'timeout'
        ? 'timeout'
        : kind === 'crash'
        ? 'worker-failed'
        : 'invalid-reply'
    );
    expect(c.fail).toHaveBeenCalledOnce();
    expect(c.fail).toHaveBeenCalledWith('worker-failed');
    expect(w.terminate).toHaveBeenCalledOnce();
    expect(b.fail).not.toHaveBeenCalled();
    b.lease.postMessage({ type: 'input' });
    reply(1, 'survived');
    expect(b.reply).toHaveBeenLastCalledWith('survived');
    const d = acquire();
    expect(workers).toHaveLength(3);
    stale?.call(w, { data: null } as MessageEvent);
    reply(2, 'new');
    expect(d.reply).toHaveBeenCalledWith('new');
    pool.dispose();
    expect(pool.size).toBe(0);
  }
);
