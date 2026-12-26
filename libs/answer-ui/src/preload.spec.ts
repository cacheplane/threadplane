import { afterEach, expect, test, vi } from 'vitest';
import { chatOptions, CHAT_WORKERS, createPreload } from './preload';

const compiler = vi.hoisted(() => ({ loads: 0 }));
vi.mock('./part-feed.js', () => ({
  preloadCompiler: () => {
    compiler.loads++;
    return Promise.resolve();
  },
}));
afterEach(() => {
  vi.unstubAllGlobals();
  compiler.loads = 0;
});

test('starts the compiler, the runtime and the engine together, once, and only in a browser', async () => {
  const prepareAnswerUi = vi.fn();
  const loadRuntime = vi.fn(async () => ({ prepareAnswerUi }) as never);
  const preload = createPreload({ loadRuntime, compact: true });
  // Creating it loads nothing, and neither does a server render.
  preload();
  expect(loadRuntime).not.toHaveBeenCalled();
  expect(compiler.loads).toBe(0);

  vi.stubGlobal('window', {});
  preload();
  // Both have started before either has arrived.
  expect(loadRuntime).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(compiler.loads).toBe(1));
  await vi.waitFor(() =>
    expect(prepareAnswerUi).toHaveBeenCalledWith({ compact: true })
  );
  preload();
  preload();
  expect(loadRuntime).toHaveBeenCalledOnce();
  expect(compiler.loads).toBe(1);
  expect(prepareAnswerUi).toHaveBeenCalledOnce();
});

test('a loader that fails, or a runtime without the engine hook, is left to the block', async () => {
  vi.stubGlobal('window', {});
  const failing = vi.fn(async () => {
    throw Error('offline');
  });
  createPreload({ loadRuntime: failing })();
  // The compiler still loads beside a runtime that did not.
  await vi.waitFor(() => expect(compiler.loads).toBe(1));
  const bare = vi.fn(async () => ({}) as never);
  createPreload({ loadRuntime: bare })();
  await vi.waitFor(() => expect(compiler.loads).toBe(2));
  expect(failing).toHaveBeenCalledOnce();
  expect(bare).toHaveBeenCalledOnce();
});

test('a chat registration is managed unless the application chose a policy or a pool', () => {
  expect(CHAT_WORKERS).toBe('managed');
  expect(chatOptions(undefined)).toEqual({ workers: 'managed' });
  const loadRuntime = async () => ({}) as never;
  expect(chatOptions({ loadRuntime, compact: true })).toEqual({
    loadRuntime,
    compact: true,
    workers: 'managed',
  });
  const always = { workers: 'always' as const };
  expect(chatOptions(always)).toBe(always);
  const pooled = { pool: { size: 0, dispose: () => undefined } };
  expect(chatOptions(pooled)).toBe(pooled);
});
