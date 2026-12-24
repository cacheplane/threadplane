import { readFile } from 'node:fs/promises';
import { expect, test, vi } from 'vitest';
import { createCompiler } from './compiler';
import type { Program } from './protocol';
import { createRuntime } from './runtime';
import { moduleCache, postStartup } from './wasm';
import studio from '../demo/studio.txt?raw';

test('one compilation serves concurrent starts and restores and failures can retry', async () => {
  const module = await WebAssembly.compile(
    new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])
  );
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
  const module = await WebAssembly.compile(
    new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])
  );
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

test('an unsupported module clone falls back to an inline startup', async () => {
  const postMessage = vi.fn().mockImplementationOnce(() => {
    throw new DOMException('unsupported', 'DataCloneError');
  });
  const worker = { postMessage } as unknown as Worker;
  const module = await WebAssembly.compile(
    new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])
  );
  expect(
    await postStartup(
      worker,
      { type: 'restore' },
      () => true,
      'shared',
      () => Promise.resolve(module)
    )
  ).toBe('inline');
  expect(postMessage).toHaveBeenNthCalledWith(1, {
    type: 'restore',
    wasm: module,
  });
  expect(postMessage).toHaveBeenNthCalledWith(2, { type: 'restore' });
});
