import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { deriveCockpitCaps, isCapAffected, selectCockpitCaps } from './cockpit-matrix.mjs';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { classifyFromAffected } from './ci-scope.mjs';
import * as matrixPolicy from './cockpit-matrix.mjs';

const nxBin = fileURLToPath(import.meta.resolve('nx/bin/nx.js'));

test('shared dependency setup changes qualify every existing cockpit browser target', () => {
  const caps = deriveCockpitCaps();
  assert.ok(caps.length > 0);
  const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
  const workspaceInputs = Object.values(lock.packages).filter(entry => entry.link)
    .flatMap(entry => ['package.json', 'install/postinstall.cjs', 'binding.gyp'].map(file => `${entry.resolved}/${file}`));
  for (const path of [
    '.github/workflows/ci.yml', 'package.json', 'package-lock.json', '.npmrc', 'binding.gyp',
    '.github/actions/setup-workspace/action.yml', 'scripts/cockpit-matrix.mjs', 'scripts/cockpit-matrix.spec.mjs',
    '.github/actions/runner-resources/action.yml', '.github/actions/runner-resources/measure.cjs',
    'scripts/runner-resources.spec.mjs',
    ...workspaceInputs,
  ]) {
    assert.equal(matrixPolicy.requiresFullCockpitFleet?.([path]), true, path);
    assert.equal(Object.values(classifyFromAffected([path], [])).every(Boolean), true, path);
    assert.deepEqual(selectCockpitCaps(caps, new Set([caps[0].angular]), {
      fullFleet: matrixPolicy.requiresFullCockpitFleet([path]),
    }), caps);
  }
  for (const paths of [[], ['cockpit/chat/messages/react/src/app.tsx'],
    ['fixtures/react-parity/native-ag-ui/package.json'], ['libs/angular/chat/src/package.json']]) {
    assert.equal(matrixPolicy.requiresFullCockpitFleet(paths), false);
  }
});

test('actual CLI expands shared setup diffs without Nx and keeps ordinary discovery fail-closed', t => {
  const root = mkdtempSync(join(tmpdir(), 'cockpit-setup-selection-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'npx'), '#!/bin/sh\nprintf called > "$NX_SETUP_SENTINEL"\nexit 71\n');
  chmodSync(join(bin, 'npx'), 0o755);
  const marker = join(root, 'nx-called');
  const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, NX_SETUP_SENTINEL: marker,
    GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const git = args => execFileSync('git', ['-c', 'user.name=CI fixture', '-c', 'user.email=ci@example.invalid',
    '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, env, encoding: 'utf8' }).trim();
  git(['init', '--quiet']);
  git(['commit', '--allow-empty', '--quiet', '-m', 'base']);
  const base = git(['rev-parse', 'HEAD']);
  mkdirSync(join(root, 'scripts'));
  writeFileSync(join(root, 'scripts/cockpit-matrix.mjs'), '// changed shared setup\n');
  git(['add', 'scripts']);
  git(['commit', '--quiet', '-m', 'shared setup']);
  const head = git(['rev-parse', 'HEAD']);
  const script = fileURLToPath(new URL('./cockpit-matrix.mjs', import.meta.url));
  const output = join(root, 'outputs');
  const run = args => spawnSync(process.execPath, [script, ...args], { cwd: root, env: { ...env, GITHUB_OUTPUT: output }, encoding: 'utf8', timeout: 10000 });
  const selected = run(['--base', base, '--head', head]);
  assert.equal(selected.status, 0, selected.stderr);
  const fleet = JSON.stringify(matrixPolicy.planCockpitShards(deriveCockpitCaps()));
  assert.equal(readFileSync(output, 'utf8'), `shards=${fleet}\n`);
  assert.equal(existsSync(marker), false);
  rmSync(output);
  writeFileSync(join(root, 'ordinary.txt'), 'ordinary diff');
  git(['add', 'ordinary.txt']);
  git(['commit', '--quiet', '-m', 'ordinary']);
  const ordinary = run(['--base', head, '--head', git(['rev-parse', 'HEAD'])]);
  assert.equal(ordinary.status, 1);
  assert.equal(existsSync(marker), true);
  assert.equal(existsSync(output), false);
  rmSync(marker);
  const beforeHook = git(['rev-parse', 'HEAD']);
  mkdirSync(join(root, 'libs/chat/install'), { recursive: true });
  writeFileSync(join(root, 'libs/chat/install/postinstall.cjs'), 'console.log("new lifecycle side effect");\n');
  git(['add', 'libs']);
  git(['commit', '--quiet', '-m', 'lifecycle input']);
  const hook = git(['rev-parse', 'HEAD']);
  const hookFleet = run(['--base', beforeHook, '--head', hook]);
  assert.equal(hookFleet.status, 0, hookFleet.stderr);
  assert.equal(readFileSync(output, 'utf8'), `shards=${fleet}\n`);
  assert.equal(existsSync(marker), false, 'lifecycle-only changes select the fleet before Nx');
});

describe('planCockpitShards', () => {
  const backend = name => name.replace(/-(?:angular|react)$/, '');
  const names = shards => shards.flatMap(({ caps }) => caps.split(','));

  test('runs every cap once and never puts two owners of one backend on a runner', () => {
    const caps = deriveCockpitCaps();
    const shards = matrixPolicy.planCockpitShards(caps);
    assert.deepEqual(names(shards).sort(), caps.map(cap => cap.angular).sort());
    for (const shard of shards) {
      const backends = shard.caps.split(',').map(backend);
      assert.equal(new Set(backends).size, backends.length, `shard ${shard.index} binds a backend port twice`);
      assert.deepEqual(shard.react.split(','), shard.caps.split(',').filter(name => name.endsWith('-react')));
      assert.equal(shard.python, caps.filter(cap => cap.python && shard.caps.split(',').includes(cap.angular))
        .map(cap => cap.python).sort((a, b) => shard.python.indexOf(a) - shard.python.indexOf(b)).join(' '));
    }
  });

  test('uses one runner for one cap, two for a pair that shares a backend, and none for nothing', () => {
    const cap = angular => ({ angular, python: 'cockpit/chat/x/python' });
    assert.deepEqual(matrixPolicy.planCockpitShards([]), []);
    assert.deepEqual(matrixPolicy.planCockpitShards([cap('cockpit-chat-x-angular')]),
      [{ index: 1, caps: 'cockpit-chat-x-angular', react: '', python: 'cockpit/chat/x/python' }]);
    assert.equal(matrixPolicy.planCockpitShards([cap('cockpit-chat-x-angular'), cap('cockpit-chat-x-react')]).length, 2);
  });
});

describe('runtime React e2e on shared aimock fixtures', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const caps = deriveCockpitCaps(root);
  // The React runtimes replay the Angular examples' fixtures into the real
  // servers; a fixture change must select the React lane without the fleet.
  for (const [fixture, project] of [
    ['cockpit/runtimes/aws-strands/angular/e2e/fixtures/aws-strands.json', 'cockpit-runtimes-aws-strands-react'],
    ['cockpit/runtimes/microsoft-agent-framework/angular/e2e/fixtures/microsoft-agent-framework.json', 'cockpit-runtimes-microsoft-agent-framework-react'],
    ['cockpit/runtimes/mastra/angular/e2e/fixtures/mastra.json', 'cockpit-runtimes-mastra-react'],
  ]) test(`${fixture} selects ${project}`, { timeout: 60000 }, () => {
    const affected = new Set(JSON.parse(execFileSync(process.execPath, [
      nxBin, 'show', 'projects', '--affected', `--files=${fixture}`, '--json',
    ], { cwd: root, encoding: 'utf8', timeout: 45000, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, NX_DAEMON: 'false', NX_ISOLATE_PLUGINS: 'false', NX_LOAD_DOT_ENV_FILES: 'false' } })));
    assert.ok(affected.has(project));
    const selected = selectCockpitCaps(caps, affected, { fullFleet: false });
    assert.equal(selected.filter(cap => cap.angular === project).length, 1);
    assert.ok(selected.length < caps.length);
  });
});

describe('native AG-UI A2UI actual Nx proof ownership', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const native = 'cockpit-ag-ui-a2ui-react';
  for (const file of [
    'fixtures/react-parity/native-ag-ui-a2ui/server.mjs',
    'fixtures/react-parity/native-ag-ui-a2ui/compiled_worker.py',
    'scripts/react-cockpit/ag-ui-proxy.mjs',
    'scripts/react-cockpit/prepare-ag-ui-a2ui-fixture.mjs',
    'scripts/react-cockpit/ag-ui-a2ui-native-probe.mjs',
    'libs/cockpit-a2ui-react/src/surface.ts',
  ]) test(`native A2UI selects its capability lane for ${file}`, () => {
    const affected = new Set(JSON.parse(execFileSync(process.execPath, [nxBin,'show','projects','--affected',`--files=${file}`,'--json'], { cwd: root, encoding: 'utf8', timeout: 45000, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, NX_DAEMON:'false', NX_ISOLATE_PLUGINS:'false' } })));
    assert.ok(affected.has(native), 'Native canonical proof owner must be attributed by actual Nx');
    const caps = deriveCockpitCaps(root), selected = selectCockpitCaps(caps, affected, { fullFleet:false });
    assert.equal(selected.filter(cap => cap.angular === native).length, 1);
    assert.ok(selected.length < caps.length, 'No full-fleet fallback');
    if (file.startsWith('libs/')) {
      assert.ok(affected.has('cockpit-chat-a2ui-react'));
      assert.equal(selected.filter(cap => cap.angular === 'cockpit-chat-a2ui-react').length, 1);
    }
    const project = JSON.parse(readFileSync(new URL('../cockpit/ag-ui/a2ui/react/project.json', import.meta.url), 'utf8'));
    const shared = JSON.parse(readFileSync(new URL('../libs/cockpit-a2ui-react/project.json', import.meta.url), 'utf8'));
    const scope = classifyFromAffected([file], file.startsWith('libs/') ? [project, shared] : [project]);
    assert.equal(scope.cockpit_examples,true); assert.equal(scope.cockpit_e2e,true);
    if (file.startsWith('libs/')) assert.equal(scope.cockpit,true);
  });
  for (const file of ['fixtures/react-parity/native-ag-ui-a2ui-other/server.mjs', 'scripts/react-cockpit/ag-ui-a2ui-fixture.mjs.bak']) test(`native A2UI near-prefix plus unrelated lane remains accurately attributed for ${file}`, () => {
    const files = `${file},cockpit/chat/messages/react/src/app.tsx`;
    const affected = new Set(JSON.parse(execFileSync(process.execPath,[nxBin,'show','projects','--affected',`--files=${files}`,'--json'], { cwd:root, encoding:'utf8', timeout:45000, maxBuffer:4*1024*1024, env:{...process.env,NX_DAEMON:'false',NX_ISOLATE_PLUGINS:'false'} })));
    const caps=deriveCockpitCaps(root), selected=selectCockpitCaps(caps,affected,{fullFleet:false});
    assert.equal(selected.filter(cap=>cap.angular===native).length,affected.has(native)?1:0);
    assert.equal(selected.filter(cap=>cap.angular==='cockpit-chat-messages-react').length,1);
    assert.ok(selected.length<caps.length);
  });
  test('native A2UI exact owned fixture and unrelated Messages select both lanes once', () => {
    const files='fixtures/react-parity/native-ag-ui-a2ui/server.mjs,cockpit/chat/messages/react/src/app.tsx';
    const affected=new Set(JSON.parse(execFileSync(process.execPath,[nxBin,'show','projects','--affected',`--files=${files}`,'--json'],{cwd:root,encoding:'utf8',timeout:45000,maxBuffer:4*1024*1024,env:{...process.env,NX_DAEMON:'false',NX_ISOLATE_PLUGINS:'false'}})));
    const caps=deriveCockpitCaps(root), selected=selectCockpitCaps(caps,affected,{fullFleet:false});
    for(const name of [native,'cockpit-chat-messages-react']) assert.equal(selected.filter(cap=>cap.angular===name).length,1);
    assert.ok(selected.length<caps.length);
  });
  test('native A2UI nearby canonical fixture directory alone is not its owner', () => {
    const file='fixtures/react-parity/native-ag-ui-a2ui-other/server.mjs';
    const affected=new Set(JSON.parse(execFileSync(process.execPath,[nxBin,'show','projects','--affected',`--files=${file}`,'--json'],{cwd:root,encoding:'utf8',timeout:45000,maxBuffer:4*1024*1024,env:{...process.env,NX_DAEMON:'false',NX_ISOLATE_PLUGINS:'false'}})));
    assert.equal(affected.has(native),false);
    assert.equal(selectCockpitCaps(deriveCockpitCaps(root),affected,{fullFleet:false}).filter(cap=>cap.angular===native).length,0);
  });
});

describe('Debug proof files through actual Nx attribution and classification', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const project = JSON.parse(readFileSync(new URL('../cockpit/chat/debug/react/project.json', import.meta.url), 'utf8'));
  for (const file of [
    'scripts/react-cockpit/chat-debug-configuration.spec.mjs',
    'scripts/react-cockpit/aimock-backend.mjs',
    'scripts/react-cockpit/langgraph-proxy.mjs',
    'cockpit/chat/debug/angular/e2e/fixtures/c-debug.json',
    'scripts/react-cockpit/configuration.mjs',
    'scripts/react-cockpit/serve.mjs',
    'scripts/react-cockpit/chat-debug-native-session-probe.mjs',
    'fixtures/react-parity/langgraph-package/chat-debug-native-session.mjs',
    'cockpit/chat/debug/python/src/graph.py',
    'cockpit/chat/debug/python/tests/providers.py',
    'cockpit/chat/debug/python/tests/test_streaming.py',
    'cockpit/chat/debug/python/uv.lock',
    'cockpit/chat/debug/react/e2e/playwright.config.ts',
  ]) test(`selects the full Debug job for ${file}`, () => {
    const affected = new Set(JSON.parse(execFileSync(process.execPath, [
      nxBin, 'show', 'projects', '--affected', `--files=${file}`, '--json',
    ], { cwd: root, encoding: 'utf8', timeout: 45000, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, NX_DAEMON: 'false', NX_ISOLATE_PLUGINS: 'false' } })));
    assert.ok(affected.has(project.name), `actual Nx owner for ${file}`);
    const scope = classifyFromAffected([file], [project]);
    assert.equal(scope.cockpit_e2e, true);
    const caps = deriveCockpitCaps(root);
    const selected = selectCockpitCaps(caps, affected, { fullFleet: false });
    assert.equal(selected.filter(cap => cap.angular === project.name).length, 1);
    if (file.includes('chat-debug')) assert.ok(selected.length < caps.length, 'Debug-only proof changes must not force the fleet');
  });
});

describe('Theming fixture files through actual Nx attribution', () => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const project = 'cockpit-chat-theming-react';
  for (const file of [
    'scripts/react-cockpit/langgraph-proxy.mjs',
    'scripts/cockpit-matrix.spec.mjs',
  ]) test(`attributes ${file} without forcing the fleet`, () => {
    const affected = new Set(JSON.parse(execFileSync(process.execPath, [
      nxBin, 'show', 'projects', '--affected', `--files=${file}`, '--json',
    ], { cwd: root, encoding: 'utf8', timeout: 45000, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, NX_DAEMON: 'false', NX_ISOLATE_PLUGINS: 'false' } })));
    const caps = deriveCockpitCaps(root);
    const fullFleet = !caps.some(cap => isCapAffected(cap, affected));
    assert.equal(fullFleet, false, 'Other actually affected cockpit owners prevent fleet fallback');
    const selected = selectCockpitCaps(caps, affected, { fullFleet });
    const expected = file.startsWith('scripts/react-cockpit/');
    assert.equal(affected.has(project), expected, `Nx attribution for ${file}`);
    assert.equal(selected.filter(cap => cap.angular === project).length, expected ? 1 : 0, `Native ownership lane for ${file}`);
    assert.ok(selected.length < caps.length, 'The fix must not force the full fleet');
  });
});

test('actual Theming source selects exactly its frontend and Python sibling lanes', () => {
  const caps = deriveCockpitCaps();
  const react = caps.filter(cap => cap.angular === 'cockpit-chat-theming-react');
  assert.deepEqual(react, [{ angular: 'cockpit-chat-theming-react', python: 'cockpit/chat/theming/python', pythonName: 'cockpit-chat-theming-python' }]);
  assert.deepEqual(selectCockpitCaps(caps, new Set(['cockpit-chat-theming-react']), { fullFleet: false }), react);
  assert.deepEqual(selectCockpitCaps(caps, new Set(['cockpit-chat-theming-python']), { fullFleet: false }).map(cap => cap.angular), ['cockpit-chat-theming-angular', 'cockpit-chat-theming-react']);
});

const ALL_CAPS = [
  {
    angular: 'cockpit-chat-messages-angular',
    python: 'cockpit/chat/messages/python',
    pythonName: 'cockpit-chat-messages-python',
  },
  {
    angular: 'cockpit-chat-input-angular',
    python: 'cockpit/chat/input/python',
    pythonName: 'cockpit-chat-input-python',
  },
  {
    angular: 'cockpit-langgraph-streaming-angular',
    python: 'cockpit/langgraph/streaming/python',
    pythonName: 'cockpit-langgraph-streaming-python',
  },
  // Node-hosted backend: no python sibling on disk.
  { angular: 'cockpit-runtimes-mastra-angular', python: '', pythonName: '' },
];

describe('selectCockpitCaps', () => {
  test('returns only affected caps when fullFleet=false', () => {
    const result = selectCockpitCaps(
      ALL_CAPS,
      new Set(['cockpit-chat-messages-angular']),
      { fullFleet: false },
    );
    assert.deepEqual(result, [ALL_CAPS[0]]);
  });

  test('returns multiple affected caps preserving input order', () => {
    const result = selectCockpitCaps(
      ALL_CAPS,
      new Set(['cockpit-langgraph-streaming-angular', 'cockpit-chat-messages-angular']),
      { fullFleet: false },
    );
    assert.deepEqual(result, [ALL_CAPS[0], ALL_CAPS[2]]);
  });

  test('returns all caps when fullFleet=true regardless of affected', () => {
    const result = selectCockpitCaps(ALL_CAPS, new Set(), { fullFleet: true });
    assert.deepEqual(result, ALL_CAPS);
  });

  test('returns all caps when fullFleet=true even with subset affected', () => {
    const result = selectCockpitCaps(
      ALL_CAPS,
      new Set(['cockpit-chat-input-angular']),
      { fullFleet: true },
    );
    assert.deepEqual(result, ALL_CAPS);
  });

  test('returns empty array when fullFleet=false and no affected caps', () => {
    const result = selectCockpitCaps(ALL_CAPS, new Set(), { fullFleet: false });
    assert.deepEqual(result, []);
  });

  test('ignores non-cockpit affected entries (no false matches)', () => {
    const result = selectCockpitCaps(
      ALL_CAPS,
      new Set(['chat', 'langgraph', 'examples-chat-angular']),
      { fullFleet: false },
    );
    assert.deepEqual(result, []);
  });

  test('output round-trips through JSON.stringify/parse', () => {
    const result = selectCockpitCaps(
      ALL_CAPS,
      new Set(['cockpit-chat-input-angular']),
      { fullFleet: false },
    );
    assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
  });
});

describe('selectCockpitCaps — python sibling attribution', () => {
  // A cap's python project is a separate nx project from its Angular app, and
  // the two are not linked in the project graph. Matching only on `cap.angular`
  // meant a python-only cap change produced an empty selection, which
  // cockpit-matrix's main() reads as "nx attributed nothing" and answers with
  // the full fleet — ~40 lanes to cover a one-cap change.
  test('selects the cap when only its python project is affected', () => {
    const result = selectCockpitCaps(
      ALL_CAPS,
      new Set(['cockpit-chat-messages-python']),
      { fullFleet: false },
    );
    assert.deepEqual(result, [ALL_CAPS[0]]);
  });

  test('does not double-select when both siblings are affected', () => {
    const result = selectCockpitCaps(
      ALL_CAPS,
      new Set(['cockpit-chat-messages-python', 'cockpit-chat-messages-angular']),
      { fullFleet: false },
    );
    assert.deepEqual(result, [ALL_CAPS[0]]);
  });

  test('mixes angular- and python-attributed caps', () => {
    const result = selectCockpitCaps(
      ALL_CAPS,
      new Set(['cockpit-langgraph-streaming-python', 'cockpit-chat-input-angular']),
      { fullFleet: false },
    );
    assert.deepEqual(result, [ALL_CAPS[1], ALL_CAPS[2]]);
  });
});

describe('isCapAffected', () => {
  test('matches on the angular project name', () => {
    assert.equal(
      isCapAffected(ALL_CAPS[0], new Set(['cockpit-chat-messages-angular'])),
      true,
    );
  });

  test('matches on the python project name', () => {
    assert.equal(
      isCapAffected(ALL_CAPS[0], new Set(['cockpit-chat-messages-python'])),
      true,
    );
  });

  test('an empty pythonName never matches an empty-string entry', () => {
    // cockpit-runtimes-mastra has no python sibling; a falsy pythonName must
    // not turn `affectedNames.has('')` into a match.
    assert.equal(isCapAffected(ALL_CAPS[3], new Set([''])), false);
  });

  test('unrelated affected names do not match', () => {
    assert.equal(isCapAffected(ALL_CAPS[0], new Set(['chat', 'website'])), false);
  });
});
