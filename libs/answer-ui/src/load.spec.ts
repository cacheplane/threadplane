import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createAnswerUiStore } from './binding';
import { limits } from './clock';
import type { AnswerUiHandleOptions, Program } from './index';
import { createPartFeed, fromAgentMessage } from './messages';
import { recordedBlocks, recordedTurns } from './testing/recorded-turns';
import { blockState } from './view/dom';

// The browser's side of an import: what came of the download.
const compiler = vi.hoisted(() => ({
  load: undefined as undefined | (() => Promise<object>),
}));
vi.mock('./page-compiler', async (original) => {
  const real = { ...(await original<typeof import('./page-compiler')>()) };
  // `await import()` resolves with this module, and so with what `then` gives.
  return Object.defineProperty(real as object, 'then', {
    enumerable: true,
    get: () =>
      compiler.load &&
      ((done: (value: object) => void, fail: (error: unknown) => void) =>
        void compiler.load?.().then(done, fail)),
  });
});
const never = () => new Promise<never>(() => undefined);
const missing = () =>
  Promise.reject(TypeError('Failed to fetch dynamically imported module'));

const turn = recordedTurns.find((t) => t.name === 'authorized mixed answer');
if (!turn) throw Error('Missing turn');
const { message, blocks } = recordedBlocks(turn);
const [part] = blocks;
const runtime = {
  readAnswerUiStream: async (
    body: ReadableStream<Uint8Array>,
    receive: (event: never) => void
  ) => {
    for (const line of (await new Response(body).text()).trim().split('\n'))
      receive(JSON.parse(line) as never);
  },
  createAnswerUi: ({ onFrame }: AnswerUiHandleOptions) => ({
    install: ({ revision }: Program) =>
      onFrame({ revision, nodes: [{ type: 'text', value: 'Hi' }] }),
    whenFrame: () => Promise.resolve(),
    input: vi.fn(),
    dispose: vi.fn(),
  }),
};
function block(loadRuntime: () => Promise<typeof runtime>, headless = false) {
  const feed = createPartFeed();
  feed.update(part);
  const session = {
    getSnapshot: () => ({ messages: [message] }),
    subscribe: () => () => undefined,
  };
  return createAnswerUiStore(
    headless
      ? fromAgentMessage(session, { id: message.id, index: 0 })
      : feed.source,
    { loadRuntime }
  );
}
/** The compiler is real, and a busy computer needs more than the usual second. */
const settles = (check: () => void) => vi.waitFor(check, 20_000);
const shows = (store: ReturnType<typeof block>) =>
  blockState(store.getSnapshot(), 'complete').shows;

beforeEach(() => {
  vi.useFakeTimers();
  compiler.load = undefined;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test('a runtime or a compiler that failed to load needs a new page, however it is read', async () => {
  for (const [load, loadRuntime, headless] of [
    [undefined, missing, false],
    [missing, async () => runtime, false],
    [missing, async () => runtime, true],
  ] as const) {
    compiler.load = load;
    const store = block(loadRuntime, headless);
    const stop = store.start();
    await settles(() => expect(store.getSnapshot().status).toBe('error'));
    expect(store.getSnapshot().error?.code).toBe('runtime-unavailable');
    expect(shows(store)).toBe('unloaded');
    stop();
  }
});

test.each([
  ['runtime', false],
  ['compiler', false],
  ['compiler', true],
] as const)(
  'a %s that never arrives is a wait that ends, and Retry has it once it does',
  async (file, headless) => {
    let arrive!: () => void;
    const arrival = new Promise<void>((done) => (arrive = done));
    if (file === 'compiler') {
      const rest: Partial<typeof import('./page-compiler')> = {
        ...(await import('./page-compiler')),
      };
      delete rest.compileAnswerUi;
      compiler.load = () =>
        arrival.then(() => ((compiler.load = undefined), rest));
    }
    const store = block(async () => {
      if (file === 'runtime') await arrival;
      return runtime;
    }, headless);
    const stop = store.start();
    await vi.advanceTimersByTimeAsync(limits.loadMs - 1);
    expect(store.getSnapshot().status).toBe('loading');
    await vi.advanceTimersByTimeAsync(1);
    // The import is still under way, so this is no reason for a new page.
    expect(store.getSnapshot().error?.code).toBe('timeout');
    expect(shows(store)).toBe('failed');
    arrive();
    store.retry();
    await settles(() => expect(store.getSnapshot().status).toBe('ready'));
    expect(vi.getTimerCount()).toBe(0);
    stop();
  }
);

test('leaving while a file loads tells nobody', async () => {
  const store = block(never);
  const changed = vi.fn();
  store.start()();
  store.subscribe(changed);
  await vi.advanceTimersByTimeAsync(limits.loadMs);
  expect(changed).not.toHaveBeenCalled();
});

const refused = 'function Answer() { return 1 }';
test('a finished block the compiler refuses has its own code and no Retry', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const feed = createPartFeed();
  feed.update({ ...part, source: refused });
  const store = createAnswerUiStore(feed.source, {
    loadRuntime: async () => runtime,
  });
  const stop = store.start();
  await settles(() =>
    expect(store.getSnapshot().error?.code).toBe('source-refused')
  );
  expect(shows(store)).toBe('refused');
  stop();
});

test('a refused block read from its message keeps Retry, which finds a corrected one', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const fenced = (source: string) => ({
    ...message,
    content: '```answer-ui-v1\n' + source + '\n```\n',
  });
  let current = fenced(refused);
  const session = {
    getSnapshot: () => ({ messages: [current] }),
    subscribe: () => () => undefined,
  };
  const store = createAnswerUiStore(
    fromAgentMessage(session, { id: message.id, index: 0 }),
    { loadRuntime: async () => runtime }
  );
  const stop = store.start();
  await settles(() =>
    expect(store.getSnapshot().error?.code).toBe('source-failed')
  );
  expect(shows(store)).toBe('failed');
  current = fenced(part.source);
  store.retry();
  await settles(() => expect(store.getSnapshot().status).toBe('ready'));
  stop();
});
