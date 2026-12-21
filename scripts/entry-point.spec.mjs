import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { isEntryPoint } from './entry-point.mjs';

const helperUrl = new URL('./entry-point.mjs', import.meta.url).href;

// `legacy` is the comparison the scripts used before the helper existed. It is
// reported next to the helper's answer so each case shows which one is wrong.
const probeSource = `
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isEntryPoint } from ${JSON.stringify(helperUrl)};
console.log(JSON.stringify({
  entry: isEntryPoint(import.meta.url),
  legacy: Boolean(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url),
}));
`;

async function fixture(t) {
  // The temporary directory is itself behind a symlink on macOS; start from its
  // real path so `real/` is reached without one and only `link/` adds one.
  const root = await realpath(await mkdtemp(join(tmpdir(), 'entry-point-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  const real = join(root, 'real');
  const link = join(root, 'link');
  await mkdir(real);
  await writeFile(join(real, 'probe.mjs'), probeSource);
  await writeFile(join(real, 'importer.mjs'), "import './probe.mjs';\n");
  await symlink(real, link, 'dir');
  return { root, real, link };
}

function runProbe(args, options = {}) {
  const result = spawnSync(process.execPath, args, { encoding: 'utf8', ...options });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('is the entry point when the script is run directly', async (t) => {
  const { real } = await fixture(t);

  assert.deepEqual(runProbe([join(real, 'probe.mjs')]), { entry: true, legacy: true });
  assert.deepEqual(runProbe(['probe.mjs'], { cwd: real }), { entry: true, legacy: true });
});

test('is the entry point when the script is run through a symlinked directory', async (t) => {
  const { link } = await fixture(t);

  // Node keeps the symlink in argv[1] and resolves it in import.meta.url, so
  // the legacy comparison reports "imported" and the script does nothing.
  assert.deepEqual(runProbe([join(link, 'probe.mjs')]), { entry: true, legacy: false });
});

test('is the entry point when the script file itself is a symlink', async (t) => {
  const { root, real } = await fixture(t);
  const alias = join(root, 'alias.mjs');
  await symlink(join(real, 'probe.mjs'), alias, 'file');

  assert.deepEqual(runProbe([alias]), { entry: true, legacy: false });
});

test('is not the entry point when the script is imported', async (t) => {
  const { real, link } = await fixture(t);

  assert.deepEqual(runProbe([join(real, 'importer.mjs')]), { entry: false, legacy: false });
  assert.deepEqual(runProbe([join(link, 'importer.mjs')]), { entry: false, legacy: false });
});

test('is not the entry point when Node was started without a script', async (t) => {
  const { real } = await fixture(t);
  const probeUrl = pathToFileURL(join(real, 'probe.mjs')).href;

  assert.deepEqual(
    runProbe(['--input-type=module', '-e', `await import(${JSON.stringify(probeUrl)})`]),
    { entry: false, legacy: false },
  );
  assert.equal(isEntryPoint(probeUrl, undefined), false);
  assert.equal(isEntryPoint(probeUrl, ''), false);
});

test('is not the entry point when argv[1] names a path that does not exist', async (t) => {
  const { real } = await fixture(t);
  const probeUrl = pathToFileURL(join(real, 'probe.mjs')).href;

  assert.equal(isEntryPoint(probeUrl, join(real, 'missing.mjs')), false);
  assert.equal(isEntryPoint(probeUrl, join(real, 'probe.mjs', 'nested.mjs')), false);
});

test('compares an explicit entry path the same way as argv[1]', async (t) => {
  const { real, link } = await fixture(t);
  const probeUrl = pathToFileURL(join(real, 'probe.mjs')).href;

  assert.equal(isEntryPoint(probeUrl, join(real, 'probe.mjs')), true);
  assert.equal(isEntryPoint(probeUrl, join(link, 'probe.mjs')), true);
  assert.equal(isEntryPoint(probeUrl, join(link, 'importer.mjs')), false);
});
