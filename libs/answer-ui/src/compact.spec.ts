import { readFile } from 'node:fs/promises';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { expect, test } from 'vitest';
import { compile, scenario } from '../e2e/workloads';
import { engineBytes } from '../package/engine';
import { inlineVariant } from '../package/inline';
import { createRuntime } from './runtime';
import studio from '../demo/studio.txt?raw';

const stock = await readFile(
  new URL(import.meta.resolve('@jitl/quickjs-wasmfile-release-sync/wasm'))
);
const compact = await readFile(
  new URL('../dist/quickjs-8m.wasm', import.meta.url)
);
const module = await WebAssembly.compile(new Uint8Array(compact));
const MiB = 1024 * 1024;

test('only the imported linear memory minimum changes in the linked variant', () => {
  const index = stock.indexOf(Buffer.from('0161016102018002808002', 'hex'));
  expect(index).toBeGreaterThan(0);
  const expected = Buffer.from(stock);
  expected[index + 7] = 1;
  expect(compact.equals(expected)).toBe(true);
});

test('the package unpacks both variants from one text, and starts the command line with it', async () => {
  expect(stock.equals(await engineBytes())).toBe(true);
  expect(compact.equals(await engineBytes(true))).toBe(true);
  const engine = await newQuickJSWASMModuleFromVariant(inlineVariant());
  expect(engine.evalCode('6 * 7')).toBe(42);
});

test.each([
  ['studio', studio],
  ['32 components', scenario(28)],
])('%s fits in 8 MiB, including replay and edits', async (_, source) => {
  const programs = compile(source, 'live');
  const [base, small, fresh] = await Promise.all([
    createRuntime(await WebAssembly.compile(new Uint8Array(stock))),
    createRuntime(module, true),
    createRuntime(structuredClone(module), true),
  ]);
  expect(base.wasmBytes()).toBe(16 * MiB);
  expect(small.wasmBytes()).toBe(8 * MiB);
  const a = base.open(),
    b = small.open(),
    c = fresh.open();
  try {
    for (const p of programs) expect(b.install(p)).toEqual(a.install(p));
    for (const value of [52, 88, 40])
      expect(b.input(programs.length, 0, value)).toEqual(
        a.input(programs.length, 0, value)
      );
    expect(c.restore(b.checkpoint(), programs)).toEqual(
      a.input(programs.length, 0, 40)
    );
    expect(c.input(programs.length, 0, 80)).toEqual(
      a.input(programs.length, 0, 80)
    );
    expect(b.checkpoint().state[0]).toBe(40);
    expect(small.wasmBytes()).toBe(8 * MiB);
    expect(fresh.wasmBytes()).toBe(8 * MiB);
  } finally {
    a.dispose();
    b.dispose();
    c.dispose();
  }
});

test('growth is private and the guest heap limit still applies', async () => {
  const engine = await createRuntime(module, true);
  const other = await createRuntime(module, true);
  const guest = engine.open();
  const allocation = (size: number) => ({
    kind: 'full' as const,
    revision: 1,
    source: `(state)=>{const data=new ArrayBuffer(${size});return ()=>JSON.stringify({state,nodes:[{type:"text",value:String(data.byteLength)}]})}`,
  });
  try {
    expect(guest.install(allocation(3 * MiB)).nodes[0]).toMatchObject({
      value: String(3 * MiB),
    });
    expect(engine.wasmBytes()).toBeGreaterThan(8 * MiB);
    expect(other.wasmBytes()).toBe(8 * MiB);
  } finally {
    guest.dispose();
  }
  const limited = other.open();
  try {
    expect(() => limited.install(allocation(5 * MiB))).toThrow(
      'Program evaluation failed'
    );
  } finally {
    limited.dispose();
  }
});
