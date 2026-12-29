import { expect, test, vi } from 'vitest';
import { createAnswerUiStore, watchOwn } from './binding';
import { readAnswerUiStream, type AnswerUiEvent, type AnswerUiHandleOptions, type Program } from './index';

const program: Program = {
  kind: 'init',
  selective: true,
  revision: 1,
  source: 'fixture',
};
const frame = {
  revision: 1,
  nodes: [{ type: 'toggle' as const, label: 'Fast', value: 0 as const }],
};
function harness() {
  const sessions: AnswerUiHandleOptions[] = [];
  const dispose = vi.fn(),
    input = vi.fn(),
    install = vi.fn();
  let deliver: () => void;
  const loadRuntime = async () => ({
    readAnswerUiStream,
    createAnswerUi(options: AnswerUiHandleOptions) {
      sessions.push(options);
      options.onPhase?.('starting');
      return {
        input,
        dispose,
        install,
        whenFrame: () =>
          new Promise<void>((done) => {
            deliver = () => {
              options.onFrame(frame);
              done();
            };
          }),
      };
    },
  });
  return {
    sessions,
    dispose,
    input,
    install,
    loadRuntime,
    deliver: () => deliver(),
  };
}
test('waits for the final frame, clears a rejection on edit, keeps a disabled snapshot on failure', async () => {
  const h = harness();
  const store = createAnswerUiStore([program], { loadRuntime: h.loadRuntime });
  const stop = store.start();
  await vi.waitFor(() => expect(h.install).toHaveBeenCalledWith(program));
  expect(store.getSnapshot().status).not.toBe('ready');
  h.deliver();
  await vi.waitFor(() => expect(store.getSnapshot().status).toBe('ready'));
  const session = h.sessions[0];
  session.onInputRejected?.({ code: 'stale-input', index: 0, revision: 1 });
  expect(store.getSnapshot().rejection?.index).toBe(0);
  // A tick of a clock, or more of the answer.
  session.onFrame(frame);
  expect(store.getSnapshot().rejection?.index).toBe(0);
  store.input(0, 1);
  expect(store.getSnapshot().rejection?.index).toBe(0);
  session.onFrame(frame);
  expect(store.getSnapshot().rejection).toBeNull();
  session.onError({ code: 'timeout', revision: 1 });
  expect(store.getSnapshot()).toMatchObject({
    status: 'error',
    frame,
    error: { code: 'timeout' },
  });
  expect(store.getSnapshot().frame?.nodes[0]).not.toBe(frame.nodes[0]);
  store.input(0, 1);
  expect(h.input).toHaveBeenCalledOnce();
  stop();
});
test('lifecycle events are bounded and failures in observers never affect disposal or retries', async () => {
  const h = harness();
  const events: AnswerUiEvent[] = [];
  const store = createAnswerUiStore([program], {
    loadRuntime: h.loadRuntime,
    onEvent(event) {
      events.push(event);
      throw Error('observer unavailable');
    },
  });
  const stop = store.start();
  await vi.waitFor(() => expect(h.install).toHaveBeenCalledOnce());
  h.deliver();
  await vi.waitFor(() => expect(store.getSnapshot().status).toBe('ready'));
  const worker = h.sessions[0];
  worker.onFrame(frame);
  worker.onPhase?.('suspended');
  worker.onPhase?.('restoring');
  worker.onError({ code: 'private contents' as 'worker-failed', revision: 731 });
  store.retry();
  worker.onPhase?.('restoring');
  await vi.waitFor(() => expect(h.install).toHaveBeenCalledTimes(2));
  h.sessions[1].onError({ code: 'worker-failed', revision: 731 });
  stop();
  await Promise.resolve();
  expect(h.dispose).toHaveBeenCalledTimes(2);
  expect(events.map(({ elapsedMs, ...event }) => {
    expect(elapsedMs).toBeGreaterThanOrEqual(0);
    return event;
  })).toEqual([
    { type: 'start' }, { type: 'first-frame' }, { type: 'ready' },
    { type: 'suspended' }, { type: 'restoring' },
    { type: 'error', code: 'host-failed' }, { type: 'disposed' },
    { type: 'start' }, { type: 'error', code: 'worker-failed' }, { type: 'disposed' },
  ]);
});

test('retry cancels a pending reader and ignores late events from its worker', async () => {
  const h = harness();
  const cancel = vi.fn();
  const signals: AbortSignal[] = [];
  const store = createAnswerUiStore(
    (signal) => {
      signals.push(signal);
      return new Response(new ReadableStream({ cancel }));
    },
    { loadRuntime: h.loadRuntime }
  );
  const stop = store.start();
  await vi.waitFor(() => expect(signals).toHaveLength(1));
  store.retry();
  await vi.waitFor(() => expect(signals).toHaveLength(2));
  expect(signals[0].aborted).toBe(true);
  expect(cancel).toHaveBeenCalledOnce();
  expect(h.dispose).toHaveBeenCalledOnce();
  h.sessions[0].onFrame(frame);
  h.sessions[0].onError({ code: 'timeout', revision: 0 });
  expect(store.getSnapshot()).toMatchObject({ frame: null, error: null });
  stop();
  store.retry();
  expect(h.dispose).toHaveBeenCalledTimes(2);
  expect(cancel).toHaveBeenCalledTimes(2);
});
test('a late refusal from a closed worker cannot cancel an edit after retry', async () => {
  const h = harness();
  const store = createAnswerUiStore([program], { loadRuntime: h.loadRuntime });
  const stop = store.start();
  await vi.waitFor(() => expect(h.install).toHaveBeenCalledOnce());
  store.retry();
  await vi.waitFor(() => expect(h.install).toHaveBeenCalledTimes(2));
  h.deliver();
  await vi.waitFor(() => expect(store.getSnapshot().status).toBe('ready'));
  const [old, active] = h.sessions;
  const refusal = { code: 'constraint' as const, index: 0, revision: 1 };
  active.onInputRejected?.(refusal);
  store.input(0, 1);
  old.onInputRejected?.(refusal);
  active.onFrame(frame);
  expect(store.getSnapshot().rejection).toBeNull();
  expect(store.getSnapshot().frame).not.toBe(frame);
  stop();
});
test('an invalid response closes the worker and exposes a safe error code', async () => {
  const h = harness();
  const store = createAnswerUiStore(() => new Response('incomplete'), {
    loadRuntime: h.loadRuntime,
  });
  const stop = store.start();
  await vi.waitFor(() =>
    expect(store.getSnapshot().error?.code).toBe('source-failed')
  );
  expect(h.dispose).toHaveBeenCalledOnce();
  stop();
});
test('an unresolved runtime cannot start a request after teardown', async () => {
  const h = harness();
  let resume!: (runtime: Awaited<ReturnType<typeof h.loadRuntime>>) => void;
  const pending = new Promise<Awaited<ReturnType<typeof h.loadRuntime>>>(
    (resolve) => {
      resume = resolve;
    }
  );
  const request = vi.fn(() => new Response(''));
  const loadRuntime = vi.fn(() => pending);
  const store = createAnswerUiStore(request, { loadRuntime });
  const stop = store.start();
  await vi.waitFor(() => expect(loadRuntime).toHaveBeenCalledOnce());
  stop();
  resume(await h.loadRuntime());
  await pending;
  expect(request).not.toHaveBeenCalled();
  expect(h.sessions).toHaveLength(0);
});
test('cancelling between two events in the same chunk stops delivery and releases the reader', async () => {
  const controller = new AbortController();
  const receive = vi.fn(() => controller.abort());
  const stream = new Response(
    '{"type":"delta","text":"abc"}\n{"type":"delta","text":"def"}\n'
  ).body;
  if (!stream) throw Error('Expected stream');
  await expect(
    readAnswerUiStream(stream, receive, controller.signal)
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(receive).toHaveBeenCalledOnce();
  expect(stream.locked).toBe(false);
});
test('a feed source installs programs as objects and reaches ready after done', async () => {
  const h = harness();
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  let finish!: () => void;
  const signals: AbortSignal[] = [];
  const store = createAnswerUiStore(
    {
      open(receive, signal) {
        signals.push(signal);
        receive({ type: 'program', program });
        return new Promise<void>((done) => {
          finish = () => {
            receive({ type: 'done', revision: 1 });
            done();
          };
        });
      },
    },
    { loadRuntime: h.loadRuntime }
  );
  try {
    const stop = store.start();
    await vi.waitFor(() => expect(h.install).toHaveBeenCalledOnce());
    // The same object, never a serialized copy.
    expect(h.install.mock.calls[0][0]).toBe(program);
    expect(store.getSnapshot().status).toBe('loading');
    finish();
    await vi.waitFor(() => expect(signals).toHaveLength(1));
    await new Promise((done) => setTimeout(done));
    h.deliver();
    await vi.waitFor(() => expect(store.getSnapshot().status).toBe('ready'));
    expect(request).not.toHaveBeenCalled();
    stop();
    expect(signals[0].aborted).toBe(true);
    expect(h.dispose).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});
test('a feed that fails, reports an error or ends without done is a source failure, and retry opens it again', async () => {
  for (const mode of ['reject', 'error', 'empty'] as const) {
    const h = harness();
    let opens = 0;
    const store = createAnswerUiStore(
      {
        async open(receive) {
          opens++;
          if (mode === 'reject') throw Error('Interactive block incomplete');
          if (mode === 'error') receive({ type: 'error', message: 'failed' });
        },
      },
      { loadRuntime: h.loadRuntime }
    );
    const stop = store.start();
    await vi.waitFor(() =>
      expect(store.getSnapshot().error?.code).toBe('source-failed')
    );
    expect(h.dispose).toHaveBeenCalledOnce();
    store.retry();
    await vi.waitFor(() => expect(opens).toBe(2));
    await vi.waitFor(() =>
      expect(store.getSnapshot().error?.code).toBe('source-failed')
    );
    stop();
  }
});

// What a store hands the runtime under each worker policy.
async function started(options: Parameters<typeof createAnswerUiStore>[1]) {
  const h = harness();
  const pools: object[] = [];
  const createWorkerPool = vi.fn((given: object) => {
    const pool = { size: 0, dispose: vi.fn(), given };
    pools.push(pool);
    return pool;
  });
  const runtime = { ...(await h.loadRuntime()), createWorkerPool };
  const loadRuntime = async () => runtime;
  const open = async (extra: object = {}) => {
    const count = h.sessions.length;
    const store = createAnswerUiStore([program], {
      loadRuntime,
      ...options,
      ...extra,
    } as Parameters<typeof createAnswerUiStore>[1]);
    const stop = store.start();
    await vi.waitFor(() => expect(h.sessions).toHaveLength(count + 1));
    stop();
    return h.sessions[count];
  };
  return { open, pools, createWorkerPool };
}
test('a block with no policy is resident without a target and follows one it is given', async () => {
  const target = {} as Element;
  const none = await started({});
  expect(await none.open()).toMatchObject({ target: undefined });
  expect((await none.open()).pool).toBeUndefined();
  const given = await started({ target });
  expect((await given.open()).target).toBe(target);
  expect(none.createWorkerPool).not.toHaveBeenCalled();
});
test("'always' ignores a target, 'managed' reads it when the block starts", async () => {
  const target = {} as Element;
  const always = await started({ workers: 'always', target });
  expect((await always.open()).target).toBeUndefined();
  let current: Element | null = null;
  const managed = await started({ workers: 'managed', target: () => current });
  // Not mounted yet: nothing to watch, so the block is resident.
  expect((await managed.open()).target).toBeUndefined();
  current = target;
  const session = await managed.open();
  expect(session.target).toBe(target);
  expect(session.pool).toBeUndefined();
  // Managed and pooled draw on mount. Visible and a bare target defer.
  expect(session.drawOffscreen).toBe(true);
  expect((await always.open()).drawOffscreen).toBe(false);
  const visible = await (await started({ workers: 'visible', target })).open();
  expect(visible.target).toBe(target);
  expect(visible.drawOffscreen).toBe(false);
  expect((await (await started({ target })).open()).drawOffscreen).toBe(false);
  expect((await (await started({ workers: 'pooled' })).open()).drawOffscreen).toBe(true);
  expect(managed.createWorkerPool).not.toHaveBeenCalled();
});
test("'pooled' shares one pool for a runtime and a memory mode, and an explicit pool wins", async () => {
  const target = {} as Element;
  const pooled = await started({ workers: 'pooled', target });
  const first = await pooled.open();
  const second = await pooled.open();
  expect(pooled.createWorkerPool).toHaveBeenCalledOnce();
  expect(pooled.createWorkerPool).toHaveBeenCalledWith({ compact: false });
  expect(first.pool).toBe(pooled.pools[0]);
  expect(second.pool).toBe(first.pool);
  expect(first.target).toBe(target);
  expect('compact' in first).toBe(false);
  const compact = await pooled.open({ compact: true });
  expect(pooled.createWorkerPool).toHaveBeenLastCalledWith({ compact: true });
  expect(compact.pool).toBe(pooled.pools[1]);
  const own = { size: 0, dispose: vi.fn() };
  expect((await pooled.open({ pool: own })).pool).toBe(own);
  expect(pooled.createWorkerPool).toHaveBeenCalledTimes(2);
});
test("'pooled' falls back to a dedicated worker when the runtime has no pool", async () => {
  const h = harness();
  const store = createAnswerUiStore([program], {
    workers: 'pooled',
    loadRuntime: h.loadRuntime,
  });
  const stop = store.start();
  await vi.waitFor(() => expect(h.sessions).toHaveLength(1));
  expect(h.sessions[0].pool).toBeUndefined();
  stop();
});
test('a ready-made block watches its own element only under a policy that follows visibility', () => {
  const own = () => null;
  const other = {} as Element;
  expect(watchOwn(undefined, own)).toBeUndefined();
  const plain = { compact: true };
  expect(watchOwn(plain, own)).toBe(plain);
  const always = { workers: 'always' as const };
  expect(watchOwn(always, own)).toBe(always);
  expect(watchOwn({ workers: 'managed' }, own)).toEqual({ workers: 'managed', target: own });
  expect(watchOwn({ workers: 'pooled' }, own)).toEqual({ workers: 'pooled', target: own });
  const named = { workers: 'managed' as const, target: other };
  expect(watchOwn(named, own)).toBe(named);
});

test('a wrong pool is no file that did not load, and the console has the mistake', async () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const mistake = Error('Invalid or disposed worker pool');
  const store = createAnswerUiStore([program], {
    loadRuntime: async () => ({
      readAnswerUiStream,
      createAnswerUi() {
        throw mistake;
      },
    }),
  });
  const stop = store.start();
  await vi.waitFor(() =>
    expect(store.getSnapshot().error?.code).toBe('worker-failed')
  );
  expect(said.mock.calls).toEqual([['@threadplane/answer-ui:', mistake]]);
  stop();
  said.mockRestore();
});
