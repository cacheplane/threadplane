import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

// Post-link specialization for the pinned @jitl release. Never rewrite node_modules.
// Refuse an unreviewed layout, even if the same byte pattern appears in another build.
const input = new URL(
  import.meta.resolve('@jitl/quickjs-wasmfile-release-sync/wasm')
);
const bytes = await readFile(input);
assert.equal(
  createHash('sha256').update(bytes).digest('hex'),
  '105c3bed22d457e43e3d1c3c1c6959fda62a8fe06f0fc8a985303c3a2be72232',
  'Review the QuickJS memory import before updating the release'
);
// The last import is a.a, kind memory, limits with maximum. ULEB128
// 80 02 = 256 pages. 80 01 = 128 pages. Both have the same encoded width.
// Leave the maximum (32768 pages), stack, data and executable sections intact.
const original = Buffer.from('0161016102018002808002', 'hex');
const reduced = Buffer.from('0161016102018001808002', 'hex');
const offset = bytes.indexOf(original);
assert.ok(
  offset >= 0 && bytes.lastIndexOf(original) === offset,
  'Unexpected memory import'
);
reduced.copy(bytes, offset);
assert.ok(
  WebAssembly.validate(new Uint8Array(bytes)),
  'Invalid QuickJS variant'
);
const directory = new URL('./dist/', import.meta.url);
await mkdir(directory, { recursive: true });
// Another process may be reading the same file.
const file = new URL('quickjs-8m.wasm', directory);
const partial = new URL(`quickjs-8m.${process.pid}.wasm`, directory);
await writeFile(partial, bytes);
await rename(partial, file);
console.log('Built QuickJS 8 MiB variant', bytes.length, 'bytes');
