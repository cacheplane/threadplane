import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { AnswerUiPart } from './part-feed';

const log = vi.fn();
beforeEach(() => {
  vi.resetModules();
  log.mockClear();
  vi.spyOn(console, 'error').mockImplementation(log);
});
afterEach(() => {
  vi.doUnmock('./page-compiler');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const block = {
  kind: 'init',
  selective: true,
  revision: 1,
  source: 'x',
} as const;

test('a runtime module that does not load is named once for the page', async () => {
  const { createAnswerUiStore } = await import('./binding');
  const reason = Error('Failed to fetch dynamically imported module');
  for (let i = 0; i < 2; i++) {
    const store = createAnswerUiStore([block], {
      loadRuntime: () => Promise.reject(reason),
    });
    const stop = store.start();
    await vi.waitFor(() =>
      expect(store.getSnapshot().error?.code).toBe('runtime-unavailable')
    );
    stop();
  }
  expect(log).toHaveBeenCalledOnce();
  const [text, cause] = log.mock.calls[0];
  expect(text).toContain('runtime module (index.js)');
  expect(text).toContain('Content Security Policy');
  expect(text).toContain('loadRuntime');
  expect(cause).toBe(reason);
});

test('a block that is gone before its runtime failed says nothing', async () => {
  const { createAnswerUiStore } = await import('./binding');
  let fail: (reason: Error) => void = () => undefined;
  const store = createAnswerUiStore([block], {
    loadRuntime: () => new Promise((_, reject) => (fail = reject)),
  });
  const stop = store.start();
  await Promise.resolve();
  stop();
  fail(Error('Aborted'));
  await new Promise((done) => setTimeout(done));
  expect(log).not.toHaveBeenCalled();
});

/** `ready` is a worker that runs, and `refused` one that the browser will not make. */
function workers(answer: 'ready' | 'missing' | 'refused') {
  const made: string[] = [];
  vi.stubGlobal(
    'Worker',
    class {
      onmessage?: (event: object) => void;
      onerror?: (event: object) => void;
      terminate = () => undefined;
      constructor(url: string | URL) {
        if (answer === 'refused') throw Error('SecurityError');
        made.push(String(url));
        setTimeout(() =>
          answer === 'ready'
            ? this.onmessage?.({ data: 'ready' })
            : this.onerror?.({ message: '' })
        );
      }
    }
  );
  vi.stubGlobal('URL', class extends URL {
    static override createObjectURL = () => 'blob:' + made.length;
    static override revokeObjectURL = () => undefined;
  });
  return made;
}

test('a worker that no way can start is named once, and its files are asked for only where they can help', async () => {
  const text = vi.fn(() => ({ text: '' }));
  vi.doMock('../package/chunks/worker-text.js', text);
  for (const answer of ['missing', 'refused'] as const) {
    vi.resetModules();
    log.mockClear();
    workers(answer);
    const { spawnWorker } = await import('../package/assets');
    for (let i = 0; i < 2; i++) {
      const port = spawnWorker();
      port.onerror = vi.fn();
      await vi.waitFor(() => expect(port.onerror).toHaveBeenCalledOnce());
      // The browser refused. A new page would refuse again.
      expect(vi.mocked(port.onerror).mock.calls[0][0].error).toBeUndefined();
    }
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0][0]).toContain('the worker (worker.js) did not load');
    // This module has a path on this computer, which is not where a browser
    // looked for the worker.
    expect(log.mock.calls[0][0]).not.toContain('file:');
    expect(String(log.mock.calls[0][1])).toContain(
      answer === 'missing' ? 'worker-src blob:' : 'SecurityError'
    );
  }
  expect(text).not.toHaveBeenCalled();
  vi.doUnmock('../package/chunks/worker-text.js');
});

test('a page that runs a worker made from text asks once, and loads the text once', async () => {
  vi.doMock('../package/chunks/worker-text.js', () => ({ text: 'work()' }));
  const made = workers('ready');
  const { prepareWorker, spawnWorker } = await import('../package/assets');
  prepareWorker();
  for (let i = 0; i < 2; i++) {
    const port = spawnWorker();
    port.onmessage = vi.fn();
    port.onerror = vi.fn();
  }
  await vi.waitFor(() => expect(made).toHaveLength(3));
  expect(new Set(made)).toEqual(new Set(['blob:0', 'blob:1']));
  expect(log).not.toHaveBeenCalled();
  vi.doUnmock('../package/chunks/worker-text.js');
});

const install = vi.fn();
const runtime = async () => ({
  readAnswerUiStream: async () => undefined,
  createAnswerUi: () => ({
    install,
    whenFrame: () => Promise.resolve(),
    input: () => undefined,
    dispose: () => undefined,
  }),
});
const text = (source: string, phase: AnswerUiPart['phase'] = 'complete') =>
  ({
    type: 'answer-ui',
    key: '0:0',
    index: 0,
    position: 0,
    epoch: 0,
    source,
    phase,
  } as AnswerUiPart);
/** Mount a block, wait until it failed, and take it away. */
async function mount(first: AnswerUiPart, next?: AnswerUiPart) {
  const { createAnswerUiStore } = await import('./binding');
  const { createPartFeed } = await import('./messages');
  const feed = createPartFeed();
  const store = createAnswerUiStore(feed.source, { loadRuntime: runtime });
  install.mockClear();
  feed.update(first);
  const stop = store.start();
  if (next) {
    // The compiler has to have read the first one.
    await vi.waitFor(() => expect(install).toHaveBeenCalled(), 20_000);
    feed.update(next);
  }
  const failed = () =>
    vi.waitFor(
      () => expect(store.getSnapshot().status).toBe('error'),
      20_000
    );
  await failed();
  return { store, failed, stop };
}

test('a compiler that does not load is named once, and not as a part of the runtime', async () => {
  vi.doMock('./page-compiler', () => {
    throw TypeError('Failed to fetch dynamically imported module');
  });
  for (let i = 0; i < 2; i++) {
    const { store, stop } = await mount(text('x'));
    expect(store.getSnapshot().error?.code).toBe('runtime-unavailable');
    stop();
  }
  expect(log).toHaveBeenCalledOnce();
  const [said, cause] = log.mock.calls[0];
  expect(said).toContain('the compiler (page-compiler.js) did not load');
  expect(said).not.toContain('loadRuntime');
  expect(cause).toBeInstanceOf(Error);
});

const program = (body: string) =>
  `function Answer() {\n  return (\n    <stack>\n${body}\n    </stack>\n  )\n}`;
test('a refused block logs its reason once, however often it is tried or mounted', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const source = program('      <text>{missing}</text>\n      <text>Hi</text>');
  // Refused while it arrives, tried again, and mounted again whole.
  const lines = source.split('\n');
  const early = text(lines.slice(0, 4).join('\n') + '\n', 'streaming');
  const first = await mount(early);
  first.store.retry();
  await first.failed();
  first.stop();
  (await mount(text(source))).stop();
  expect(warn).toHaveBeenCalledOnce();
  expect(warn.mock.calls[0]).toHaveLength(1);
  expect(warn.mock.calls[0][0]).toContain('@threadplane/answer-ui');
  expect(warn.mock.calls[0][0]).toContain('Unbound name missing');
  // Another block has a reason of its own.
  (await mount(text(program('      <text>{other}</text>')))).stop();
  expect(warn).toHaveBeenCalledTimes(2);
  // So has a complete one that another begins with.
  (await mount(text(lines[0]))).stop();
  expect(warn).toHaveBeenCalledTimes(3);
});

test('the logged reason is short, on one line, and a console that throws changes nothing', async () => {
  const { reportRefusal } = await import('./runtime-report');
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {
    throw Error('No console');
  });
  const error = Object.assign(
    Error('a\u001b[31m\nb\u202ec\u2028d' + 'x'.repeat(5000)),
    { refused: 'source' }
  );
  expect(reportRefusal(error)).toBe(true);
  const [said] = warn.mock.calls[0];
  expect(said).toContain('a [31m b c d');
  expect(said).not.toMatch(/[\p{C}\p{Zl}\p{Zp}]/u);
  expect(said.length).toBeLessThan(400);
  expect(reportRefusal(Error('Unavailable response'))).toBe(false);
  expect(reportRefusal(undefined)).toBe(false);
});

test('a block that is cut off or replaced is no news for the console', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const lines = program('      <text>Hi</text>').split('\n');
  const begun = text(lines.slice(0, 4).join('\n') + '\n', 'streaming');
  for (const end of [
    { ...begun, phase: 'incomplete', reason: 'unclosed' } as AnswerUiPart,
    text('function Other() {'),
  ]) {
    const { store, stop } = await mount(begun, end);
    expect(store.getSnapshot().error?.code).toBe('source-failed');
    stop();
  }
  expect(warn).not.toHaveBeenCalled();
  expect(log).not.toHaveBeenCalled();
});

/** A runtime whose block stops at a step, once it was given everything. */
function stopping(code: string, revision = 0) {
  const starts: (() => void)[] = [];
  return {
    starts,
    loadRuntime: async () => ({
      readAnswerUiStream: async () => undefined,
      createAnswerUi: ({ onError }: { onError(error: unknown): void }) => {
        const wait = new Promise<void>(() => undefined);
        starts.push(() => onError({ code, revision }));
        return {
          install: () => undefined,
          whenFrame: () => wait,
          input: () => undefined,
          dispose: () => undefined,
        };
      },
    }),
  };
}
const programs = (source: string) => [
  { kind: 'init', selective: true, revision: 1, source } as const,
  { kind: 'append', selective: true, revision: 2, source: 'more' } as const,
];
async function stop(source: string, code: string, revision?: number) {
  const { createAnswerUiStore } = await import('./binding');
  const runtime = stopping(code, revision);
  const store = createAnswerUiStore(programs(source) as never, {
    loadRuntime: runtime.loadRuntime as never,
  });
  const end = store.start();
  const fail = async (time: number) => {
    await vi.waitFor(() => expect(runtime.starts).toHaveLength(time));
    await Promise.resolve();
    runtime.starts[time - 1]();
    expect(store.getSnapshot().error?.code).toBe(code);
  };
  await fail(1);
  return { store, fail, end, runtime };
}

test('a block that compiles and then stops says at which step, once, however often it is tried or mounted', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const first = await stop('secret words', 'guest-failed');
  for (const time of [2, 3]) {
    first.store.retry();
    await first.fail(time);
  }
  first.end();
  (await stop('secret words', 'guest-failed')).end();
  expect(warn).toHaveBeenCalledOnce();
  expect(warn.mock.calls[0]).toHaveLength(1);
  const [said] = warn.mock.calls[0];
  expect(said).toContain('@threadplane/answer-ui');
  expect(said).toContain('guest-failed');
  expect(said).toContain('check-message');
  // Nothing the answer said, and one short line.
  expect(said).not.toContain('secret');
  expect(said).not.toMatch(/\n/);
  expect(said.length).toBeLessThan(400);
  // Another block has a reason of its own.
  (await stop('other words', 'invalid-reply')).end();
  expect(warn).toHaveBeenCalledTimes(2);
  expect(log).not.toHaveBeenCalled();
});

test('a worker that never answers is told once for the page, and not as a fault of the blocks', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  (await stop('one', 'timeout')).end();
  (await stop('two', 'timeout')).end();
  expect(warn).toHaveBeenCalledOnce();
  const [said] = warn.mock.calls[0];
  expect(said).toContain('every file of your app arrives');
  expect(said).not.toContain('check-message');
  // One that has drawn has a worker that runs.
  (await stop('one', 'timeout', 1)).end();
  (await stop('two', 'timeout', 1)).end();
  expect(warn).toHaveBeenCalledTimes(3);
  expect(warn.mock.calls[1][0]).toContain('check-message');
});

test('a lost worker and a block that is gone are no news about the block', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  (await stop('lost', 'worker-failed')).end();
  const { createAnswerUiStore } = await import('./binding');
  const runtime = stopping('guest-failed');
  const store = createAnswerUiStore(programs('gone') as never, {
    loadRuntime: runtime.loadRuntime as never,
  });
  const end = store.start();
  await vi.waitFor(() => expect(runtime.starts).toHaveLength(1));
  end();
  runtime.starts[0]();
  expect(warn).not.toHaveBeenCalled();
});

test('a console that throws does not change what a stopped block shows', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {
    throw Error('No console');
  });
  (await stop('x', 'timeout')).end();
});
