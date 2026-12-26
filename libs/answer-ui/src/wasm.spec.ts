import { readFile } from 'node:fs/promises';
import { afterEach, expect, test, vi } from 'vitest';
import { createCompiler } from './compiler';
import { emptyModule } from './empty-module';
import type { Program } from './protocol';
import { createRuntime } from './runtime';
import { loadEngine, moduleCache, postStartup } from './wasm';
import studio from '../demo/studio.txt?raw';

const assets = vi.hoisted(() => ({ engineBytes: vi.fn() }));
vi.mock('./assets', () => assets);
afterEach(() => vi.unstubAllGlobals());

test('one compilation serves concurrent starts and restores and failures can retry', async () => {
  const module = await WebAssembly.compile(emptyModule);
  const compile = vi
    .fn()
    .mockRejectedValueOnce(Error('network'))
    .mockResolvedValue(module);
  const get = moduleCache(compile);
  await expect(get()).rejects.toThrow('network');
  expect(await Promise.all([get(), get()])).toEqual([module, module]);
  expect(await get()).toBe(module);
  expect(compile).toHaveBeenCalledTimes(2);
});

test('a shared module creates independent instances, state and lifetimes', async () => {
  const bytes = await readFile(
    new URL(import.meta.resolve('@jitl/quickjs-wasmfile-release-sync/wasm'))
  );
  const module = await WebAssembly.compile(new Uint8Array(bytes));
  const programs: Program[] = [];
  const compiler = createCompiler((p) => programs.push(p), 'live');
  compiler.push(studio);
  compiler.finish();
  const [a, b] = await Promise.all([
    createRuntime(module),
    createRuntime(structuredClone(module)),
  ]);
  const one = a.open(),
    two = b.open();
  try {
    for (const p of programs) {
      one.install(p);
      two.install(p);
    }
    one.input(programs.length, 0, 80);
    expect(one.checkpoint().state[0]).toBe(80);
    expect(two.checkpoint().state[0]).toBe(30);
    one.dispose();
    expect(two.input(programs.length, 0, 50).nodes[4]).toMatchObject({
      value: '$130',
    });
  } finally {
    one.dispose();
    two.dispose();
  }
});

test('a late compilation never posts into a disposed worker', async () => {
  const postMessage = vi.fn();
  const worker = { postMessage } as unknown as Worker;
  let current = true;
  const module = await WebAssembly.compile(emptyModule);
  const pending = postStartup(
    worker,
    { type: 'install' },
    () => current,
    'shared',
    () => Promise.resolve(module)
  );
  current = false;
  await pending;
  expect(postMessage).not.toHaveBeenCalled();
});

test('a page that may not compile, or not send what it compiled, sends the bytes', async () => {
  assets.engineBytes.mockResolvedValue(emptyModule);
  expect(await loadEngine()).toBeInstanceOf(WebAssembly.Module);
  vi.stubGlobal('structuredClone', () => {
    throw new DOMException('unsupported', 'DataCloneError');
  });
  expect(await loadEngine()).toBe(emptyModule);
  vi.unstubAllGlobals();
  vi.stubGlobal('WebAssembly', {
    compile: () => Promise.reject(new WebAssembly.CompileError('Refused')),
  });
  expect(await loadEngine(true)).toBe(emptyModule);
  expect(assets.engineBytes.mock.calls).toEqual([[false], [false], [true]]);
});

test('an engine that does not arrive is not a page that may not compile', async () => {
  const reason = Error('network');
  assets.engineBytes.mockRejectedValue(reason);
  await expect(loadEngine()).rejects.toBe(reason);
});
