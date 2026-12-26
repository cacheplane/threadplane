import { test, expect, vi, expectTypeOf } from 'vitest';
import {
  createAnswerUi,
  createWorkerPool,
  readAnswerUiStream,
  type Frame,
  type Program,
} from './index';
import { createCompiler, compileAnswerUi } from './compiler-api';
import type { Frame as SchemaFrame } from './protocol';
import * as entry from './index';
import api from './api.ts?raw';
import reference from '../REFERENCE.md?raw';
import studio from '../demo/studio.txt?raw';

test('public declarations match validated nodes and the compiler always uses the selective policy', () => {
  expectTypeOf<Frame>().toEqualTypeOf<SchemaFrame>();
  const result: Program[] = [];
  const c = createCompiler((program) => result.push(program));
  for (const char of studio) c.push(char);
  c.finish();
  expect(result).toEqual(compileAnswerUi(studio));
  expect(result[0]).toMatchObject({ kind: 'init', selective: true });
  expect(() =>
    compileAnswerUi('<stack>\n<text value={globalThis.name} />\n</stack>')
  ).toThrow();
});
test('every encoder that the types of a view and the reference name is one the package has', () => {
  for (const [file, text] of Object.entries({ api, reference })) {
    const named = new Set(Array.from(text.matchAll(/\b(view[A-Z]\w*)\(/g), ([, name]) => name));
    expect(named.size, file).toBeGreaterThan(0);
    for (const name of named) expect(entry, file + ' ' + name).toHaveProperty(name);
  }
});
test('a public stream rejects legacy programs and truncation', async () => {
  const receive = vi.fn();
  for (const input of [
    { type: 'program', program: { kind: 'full', revision: 1, source: 'x' } },
    { type: 'program', program: compileAnswerUi(studio)[0] },
  ]) {
    const { body } = new Response(JSON.stringify(input) + '\n');
    if (!body) throw Error('Missing test response');
    await expect(readAnswerUiStream(body, receive)).rejects.toThrow();
  }
  expect(receive).toHaveBeenCalledOnce();
});
test('a disposed public pool cannot be reused', () => {
  const pool = createWorkerPool();
  pool.dispose();
  expect(() =>
    createAnswerUi({ pool, onFrame: vi.fn(), onError: vi.fn() })
  ).toThrow('disposed');
});
