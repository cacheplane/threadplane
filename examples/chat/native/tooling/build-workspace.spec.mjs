import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { selectedBuildInputRoots } from './build-workspace.mjs';
import { inputFingerprint } from './consumer.mjs';
import { frozenInputFingerprint } from './source-mirror.mjs';
import { excludedSourcePath } from './source-policy.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'native-inputs-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const path of [
    'libs/core/src/index.ts',
    'libs/a2ui/src/index.ts',
    'libs/telemetry/project.json',
    'fixtures/react-parity/traces/langgraph-text-state.sse',
  ]) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), path);
  }
  return root;
}

// The build workspace runs scripts/react-parity from a copy, so anything those
// scripts import from outside their own directory must be copied with them.
test('every sibling a staged packaging helper imports is staged too', () => {
  const root = fileURLToPath(new URL('../../../../', import.meta.url));
  for (const framework of ['react', 'angular']) {
    const roots = selectedBuildInputRoots(root, framework);
    const staged = (path) =>
      roots.some((local) => path === local || path.startsWith(local + '/'));
    for (const name of readdirSync(join(root, 'scripts/react-parity'))) {
      if (!name.endsWith('.mjs') || name.endsWith('.spec.mjs')) continue;
      const source = readFileSync(join(root, 'scripts/react-parity', name), 'utf8');
      for (const [, specifier] of source.matchAll(/from '(\.\.\/[^']+)'/g)) {
        const target = posix.join('scripts/react-parity', specifier);
        // Fixture imports belong to verify-* checks that the build does not
        // import from the copy; only scripts/ siblings are its concern.
        if (!target.startsWith('scripts/')) continue;
        assert.ok(staged(target), `${framework}: scripts/react-parity/${name} imports ${target}, which is not staged`);
      }
    }
  }
});

test('selected input hashes exclude private, generated and unrelated files', (t) => {
  const root = fixture(t);
  for (const path of [
    'libs/core/.env.local',
    'libs/core/src/private.key',
    'libs/core/dist/stale.js',
    'libs/core/.cache/stale',
    'libs/core/node_modules/stale.js',
    'libs/core/.install-collector/stale.mjs',
    'libs/a2ui/.env.local',
    'libs/a2ui/src/private.key',
    'libs/a2ui/dist/stale.js',
    'libs/unrelated/src/index.ts',
  ]) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), 'must never copy');
  }
  assert.deepEqual(Object.keys(inputFingerprint(root)).sort(), [
    'fixtures/react-parity/traces/langgraph-text-state.sse',
    'libs/a2ui/src/index.ts',
    'libs/core/src/index.ts',
    'libs/telemetry/project.json',
  ]);
});

test('the telemetry environment reader is an input and env files are not', () => {
  assert.equal(excludedSourcePath('libs/telemetry/src/shared/env.ts'), false);
  for (const path of ['libs/telemetry/.env', 'libs/telemetry/src/shared/.env.local', 'libs/core/src/env.ts', 'libs/telemetry/src/shared/env.js'])
    assert.equal(excludedSourcePath(path), true, path);
});

test('a backend install-bridge stub is an input and the rest of its collector is not', (t) => {
  const root = fixture(t);
  const stubs = [
    'libs/langgraph/.install-collector/development-install.mjs',
    'libs/langgraph/.install-collector/development-install.d.ts',
    'libs/langgraph/.install-collector/development-install.d.mts',
  ];
  const generated = [
    'libs/langgraph/.install-collector/collector.cjs',
    'libs/langgraph/.install-collector/git-context.cjs',
    'libs/langgraph/.install-collector/bridge.cjs',
    'libs/core/.install-collector/development-install.mjs.bak',
  ];
  for (const path of [...stubs, ...generated]) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), path);
  }
  const inputs = Object.keys(inputFingerprint(root));
  for (const path of stubs) assert.ok(inputs.includes(path), path);
  for (const path of generated) assert.ok(!inputs.includes(path), path);
});

for (const local of [
  'libs/a2ui/src/index.ts',
  'libs/telemetry/project.json',
  'fixtures/react-parity/traces/langgraph-text-state.sse',
])
  test(`auxiliary input is frozen: ${local}`, (t) => {
    const root = fixture(t);
    mkdirSync(dirname(join(root, local)), { recursive: true });
    writeFileSync(join(root, local), 'original');
    const before = frozenInputFingerprint(root);
    writeFileSync(
      join(root, local),
      readFileSync(join(root, local)) + 'changed'
    );
    assert.notDeepEqual(frozenInputFingerprint(root), before);
  });

for (const local of [
  'libs/core/src/index.ts',
  'libs/a2ui/src/index.ts',
  'libs/a2ui',
  'libs',
  'fixtures/react-parity',
])
  test(`selected input rejects source or ancestor symlinks: ${local}`, (t) => {
    const root = fixture(t);
    const target = join(root, 'external');
    renameSync(join(root, local), target);
    symlinkSync(target, join(root, local));
    assert.throws(() => inputFingerprint(root), /source links/i);
  });
