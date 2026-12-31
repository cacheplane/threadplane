import { execFileSync, spawnSync } from 'node:child_process';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { delimiter, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { createProjectGraphAsync } from '@nx/devkit';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as scopePolicy from './ci-scope.mjs';
import {
  classifyFromAffected,
  emptyScope,
  fullScope,
  hasGlobalCiFileChange,
  isAngularCompatibilityChange,
  SCOPE_KEYS,
} from './ci-scope.mjs';

// A Node test process exits only once its event loop is empty. On a developer
// machine createProjectGraphAsync() asks the Nx daemon for the graph and the
// daemon connection stays open afterwards, so this spec passes and then never
// exits. CI never sees that because CI=true already disables the daemon: build
// the graph in-process here too. Nx reads this lazily, on the first graph call.
process.env.NX_DAEMON = 'false';

it('preserves affected order, resolved tags and untagged projects and rejects incomplete metadata', () => {
  const graph = { nodes: {
    website: { name: 'website', data: { tags: ['scope:website', 'scope:website-e2e'] } },
    root: { name: 'root', data: {} },
    other: { name: 'other', data: { tags: ['scope:library'] } },
  } };
  const projects = scopePolicy.projectsFromGraph(['root', 'website'], graph);
  assert.deepEqual(projects, [
    { name: 'root', tags: [] },
    { name: 'website', tags: ['scope:website', 'scope:website-e2e'] },
  ]);
  assert.equal(classifyFromAffected(['apps/website/project.json'], projects).website_e2e, true);
  for (const key of ['missing', '__proto__', 'toString'])
    assert.throws(() => scopePolicy.projectsFromGraph([key], graph), /Invalid Nx/);
  graph.nodes.website.data.tags = 'scope:website';
  assert.throws(() => scopePolicy.projectsFromGraph(['website'], graph), /Invalid Nx/);
});

describe('reviewed Scripts test-only changes', () => {
  const reviewed = 'scripts/generate-shared-deployment-config.spec.ts';
  const consumers = SCOPE_KEYS.map(name => ({ name, tags: [`scope:${name.replaceAll('_', '-')}`] }));
  const scriptsOnly = { ...emptyScope(), scripts_tests: true };

  it('selects only the executing owner for an exclusively reviewed spec diff', () => {
    for (const file of [reviewed, `./${reviewed}`]) {
      assert.deepEqual(classifyFromAffected([file], consumers), scriptsOnly);
    }
  });

  it('preserves normal classification for empty, unknown, renamed, and mixed diffs', () => {
    for (const file of [
      'scripts/other.spec.ts', `${reviewed}.backup`,
      'scripts/renamed-generate-shared-deployment-config.spec.ts',
      'scripts/generate-shared-deployment-config.ts',
      'scripts/react-cockpit/serve.mjs', 'scripts/vite.config.mts',
      'cockpit/chat/a2ui/python/src/graph.py', 'deployment-urls.json',
    ]) {
      assert.deepEqual(classifyFromAffected([file], consumers), fullScope(), file);
      assert.deepEqual(classifyFromAffected([reviewed, file], consumers), fullScope(), file);
    }
    assert.deepEqual(classifyFromAffected([], consumers), fullScope());
    assert.deepEqual(classifyFromAffected([reviewed, 'nx.json'], []), fullScope());
  });

  it('requires full CI for the scope policy and its regression checks', () => {
    for (const file of ['scripts/ci-scope.mjs', 'scripts/ci-scope.spec.mjs']) {
      assert.deepEqual(classifyFromAffected([file], []), fullScope(), file);
    }
  });

  it('keeps every reviewed path collected by the actual Scripts test target', async () => {
    assert.ok(scopePolicy.SCRIPTS_TEST_ONLY_FILES?.length > 0);
    const project = JSON.parse(await readFile('scripts/project.json', 'utf8'));
    const target = project.targets.test;
    assert.equal(target.executor, '@nx/vitest:test');
    const options = { ...target.options, ...target.configurations?.[target.defaultConfiguration] };
    for (const filter of ['testFiles', 'testFile', 'testNamePattern']) assert.equal(options[filter], undefined);
    const tests = JSON.parse(execFileSync(process.execPath, [
      'node_modules/vitest/vitest.mjs', 'list', '--config', join(process.cwd(), options.configFile),
      '--root', join(process.cwd(), 'scripts'), '--json',
    ], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }));
    for (const file of scopePolicy.SCRIPTS_TEST_ONLY_FILES) {
      assert.ok(tests.some(test => test.file === join(process.cwd(), file)), `${file} has collected cases`);
    }
  });

  it('preserves the complete real Nx scope for generator source and mixed inputs', async () => {
    const graph = await createProjectGraphAsync();
    const owners = files => {
      const names = nxAffectedFiles(files);
      const actual = scopePolicy.projectsFromGraph(names, graph);
      assert.deepEqual(actual, names.map(name => ({ name, tags: graph.nodes[name].data.tags ?? [] })));
      return actual;
    };
    const specOwners = owners(reviewed);
    assert.ok(specOwners.some(project => project.tags.includes('scope:scripts-tests')));
    assert.deepEqual(classifyFromAffected([reviewed], specOwners), scriptsOnly);
    for (const file of ['scripts/generate-shared-deployment-config.ts', 'scripts/react-cockpit/serve.mjs']) {
      const affected = owners(`${reviewed},${file}`);
      const normal = classifyFromAffected([file], affected);
      assert.equal(normal.scripts_tests, true);
      assert.equal(normal.website_e2e, true);
      assert.deepEqual(classifyFromAffected([reviewed, file], affected), normal, file);
    }
  });

  it('bypasses Nx only for reviewed-only diffs and fails closed for unknown or mixed inputs', async t => {
    const root = await mkdtemp(join(tmpdir(), 'scripts-ci-scope-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    const bin = join(root, 'bin');
    await mkdir(bin);
    const marker = join(root, 'nx-called');
    await writeFile(join(bin, 'npx'), '#!/bin/sh\nprintf called > "$NX_SCOPE_SENTINEL"\nexit 71\n');
    await chmod(join(bin, 'npx'), 0o755);
    const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
      PATH: `${bin}${delimiter}${process.env.PATH}`, NX_SCOPE_SENTINEL: marker };
    const git = args => execFileSync('git', ['-c', 'user.name=CI fixture', '-c', 'user.email=ci@example.invalid',
      '-c', 'commit.gpgsign=false', '-c', `core.hooksPath=${bin}`, ...args], { cwd: root, env, encoding: 'utf8' }).trim();
    git(['init', '--quiet']);
    git(['commit', '--allow-empty', '--quiet', '-m', 'base']);
    let base = git(['rev-parse', 'HEAD']);
    const selector = join(process.cwd(), 'scripts/ci-scope.mjs');
    for (const [index, files] of [[reviewed], ['scripts/other.spec.ts'], [reviewed, 'scripts/generate-shared-deployment-config.ts']].entries()) {
      for (const file of files) {
        await mkdir(dirname(join(root, file)), { recursive: true });
        await writeFile(join(root, file), `fixture ${index}\n`);
      }
      git(['add', 'scripts']);
      git(['commit', '--quiet', '-m', `change ${index}`]);
      const head = git(['rev-parse', 'HEAD']);
      const output = join(root, `outputs-${index}`);
      await rm(marker, { force: true });
      const run = spawnSync(process.execPath, [selector, '--event', 'pull_request', '--base', base,
        '--head', head, '--output', output], { cwd: root, env, encoding: 'utf8', timeout: 10000 });
      assert.equal(run.status, index === 0 ? 0 : 1, run.stderr);
      if (index === 0) {
        assert.equal(await readFile(output, 'utf8'), SCOPE_KEYS.map(key => `${key}=${scriptsOnly[key]}\n`).join(''));
        await assert.rejects(readFile(marker), { code: 'ENOENT' });
      } else {
        assert.equal(await readFile(marker, 'utf8'), 'called');
        await assert.rejects(readFile(output), { code: 'ENOENT' });
      }
      base = head;
    }
    const output = join(root, 'push-outputs');
    const push = spawnSync(process.execPath, [selector, '--event', 'push', '--output', output], { cwd: root, env, encoding: 'utf8' });
    assert.equal(push.status, 0, push.stderr);
    assert.equal(await readFile(output, 'utf8'), SCOPE_KEYS.map(key => `${key}=true\n`).join(''));

    // Git's rename detection can otherwise hide an unreviewed source path.
    git(['rm', reviewed]);
    git(['commit', '--quiet', '-m', 'remove reviewed fixture']);
    base = git(['rev-parse', 'HEAD']);
    git(['mv', 'scripts/other.spec.ts', reviewed]);
    git(['commit', '--quiet', '-m', 'rename unknown input into reviewed path']);
    const renamedOutput = join(root, 'rename-outputs');
    await rm(marker, { force: true });
    const renamed = spawnSync(process.execPath, [selector, '--event', 'pull_request', '--base', base,
      '--head', git(['rev-parse', 'HEAD']), '--output', renamedOutput], { cwd: root, env, encoding: 'utf8', timeout: 10000 });
    assert.equal(renamed.status, 1, renamed.stderr);
    assert.equal(await readFile(marker, 'utf8'), 'called');
    await assert.rejects(readFile(renamedOutput), { code: 'ENOENT' });
  });
});

it('requires full CI when shared frontend preparation or its task graph changes', () => {
  for (const path of [
    'scripts/react-cockpit/build.mjs',
    'scripts/react-cockpit/consumer-preparation.mjs',
    'scripts/react-cockpit/prepare-consumer.mjs',
    'tools/website-runtime-preparation/project.json',
  ]) assert.equal(hasGlobalCiFileChange([path]), true, path);
});

it('requires CI validation when Angular startup or its lifecycle checks change', () => {
  for (const path of [
    'scripts/website-angular-startup.mjs',
    'scripts/website-angular-startup.spec.mjs',
    'scripts/website-angular-static.mjs',
  ]) assert.equal(hasGlobalCiFileChange([path]), true, path);
});

it('requires CI validation when Agents startup or its lifecycle checks change', () => {
  for (const path of ['scripts/website-agents-startup.mjs', 'scripts/website-agents-startup.spec.mjs'])
    assert.equal(hasGlobalCiFileChange([path]), true, path);
});

it('requires CI validation when the shared script entry guard changes', () => {
  for (const path of ['scripts/entry-point.mjs', 'scripts/entry-point.spec.mjs'])
    assert.equal(hasGlobalCiFileChange([path]), true, path);
});

function selectedLibraryLane(workflow, lane) {
  const job = workflow.split('\n  library:\n')[1].split(/^ {2}[A-Za-z0-9_-]+:\s*$/m)[0];
  const [header, ...steps] = job.split(/(?=^ {6}- )/m);
  return header + steps.filter(step => {
    const guard = /^ {8}if: (.+)$/m.exec(step)?.[1];
    return !guard || guard.includes(`'${lane}'`) || guard.includes(`"${lane}"`);
  }).map(step => step.replace(/^ {8}if: always\(\) && \(matrix\.lane == .+\)$/m, '        if: always()')
    .replace(/^ {8}if: .*matrix\.lane.*\n/m, '')).join('');
}

it('pins CI runners to the installed browser recipe and canonical Python baseline', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  // GitHub's Ubuntu 24.04 image supplies Python 3.12 for the closed fixture.
  const runner = 'ubuntu-24.04';
  const runners = [...workflow.matchAll(/^    runs-on: (.+)$/gm)].map(match => match[1]);
  assert.ok(runners.length > 0, 'CI jobs declare their runner');
  assert.deepEqual([...new Set(runners)], [runner], 'all CI jobs use the explicit supported image');
  const drift = await readFile('.github/workflows/aimock-drift.yml', 'utf8');
  const driftRunners = [...drift.matchAll(/^    runs-on: (.+)$/gm)].map(match => match[1]);
  assert.deepEqual([...new Set(driftRunners)], [runner], 'the drift check installs the same browser recipe');

  const require = createRequire(import.meta.url);
  const installed = require('playwright-core/package.json');
  const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
  assert.equal(installed.version, lock.packages['node_modules/playwright-core'].version, 'check the locked installed browser');
  const { deps } = require(join(dirname(require.resolve('playwright-core/package.json')), 'lib/server/registry/nativeDeps.js'));
  const recipe = deps[`${runner.replace('ubuntu-', 'ubuntu')}-x64`];
  assert.ok(recipe, `locked Playwright ${installed.version} supports ${runner}`);
  for (const browser of ['chromium', 'firefox', 'webkit']) {
    assert.ok(recipe[browser]?.length > 0, `${browser} has native dependencies on ${runner}`);
  }

  const library = workflow.split('\n  library:\n')[1].split('\n  angular-compatibility:')[0];
  const setup = library.split('uses: astral-sh/setup-uv@')[1]?.split('      - name:')[0];
  assert.match(setup ?? '', /python-version: '3\.12'/);
  const provider = await readFile('cockpit/chat/a2ui/python/pyproject.toml', 'utf8');
  assert.match(provider, /requires-python = ">=3\.12"/);
  const proof = library.split('      - name: Verify canonical A2UI native graph')[1]?.split('\n      - name:')[0];
  assert.match(proof ?? '', /python find --no-project --no-config --no-python-downloads 3\.12/);
  assert.match(proof ?? '', /env -i HOME=/);
  assert.doesNotMatch(proof ?? '', /UV_PYTHON_INSTALL_DIR=/);
});

const PUBLISHABLE_LIB_TAGS = [
  'scope:angular-compatibility',
  'scope:library',
  'scope:website',
  'scope:website-e2e',
  'scope:cockpit',
  'scope:cockpit-examples',
  'scope:cockpit-smoke',
  'scope:cockpit-e2e',
  'scope:examples-chat',
];
const COCKPIT_CAP_ANGULAR_TAGS = [
  'scope:cockpit-examples',
  'scope:cockpit-e2e',
];
const COCKPIT_CAP_PYTHON_TAGS = [
  'scope:cockpit-examples',
  'scope:cockpit-e2e',
  'scope:cockpit-smoke',
];
const WEBSITE_TAGS = ['scope:website', 'scope:website-e2e'];

describe('Debug actual CI owners', () => {
  for (const [file, projectPath, expected] of [
    ['cockpit/chat/debug/react/src/app.tsx', 'cockpit/chat/debug/react/project.json', ['cockpit_examples', 'cockpit_e2e']],
    ['cockpit/chat/debug/python/src/graph.py', 'cockpit/chat/debug/python/project.json', ['cockpit_examples', 'cockpit_e2e', 'cockpit_smoke']],
    ['apps/website/src/components/docs/ReactChatDebugPreview.tsx', 'apps/website/project.json', ['website', 'website_e2e']],
  ]) it(`attributes ${file} through actual source tags`, async () => {
    const project = JSON.parse(await readFile(projectPath, 'utf8'));
    const scope = classifyFromAffected([file], [project]);
    for (const key of expected) assert.equal(scope[key], true, key);
  });

  it('runs the real Python test before its uncached export smoke', async () => {
    const project = JSON.parse(await readFile('cockpit/chat/debug/python/project.json', 'utf8'));
    assert.equal(project.targets.test.options.command, 'uv run --frozen --python 3.12 python -E -B -m unittest discover -s tests');
    const smoke = project.targets.smoke;
    assert.ok(smoke, 'Debug Python smoke target');
    assert.equal(smoke.cache, false);
    assert.deepEqual(smoke.dependsOn, ['test']);
    assert.equal(smoke.options.cwd, 'cockpit/chat/debug/python');
    assert.match(smoke.options.command, /chatDebugPythonModule/);
    assert.match(smoke.options.command, /chat-debug-python/);
    assert.match(smoke.options.command, /Chat Debug \(Python\)/);
  });

  it('splits Node-only static preflight from the Python-equipped full Debug proof', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const scope = workflow.split('\n  ci-guards:')[1].split('\n  scripts-tests:')[0];
    assert.match(scope, /node --test --test-name-pattern='\^debug ' scripts\/react-cockpit\/chat-debug-configuration.spec.mjs/);
    const debugPreflight = scope.split('\n').filter(line => line.includes('chat-debug-configuration.spec.mjs'));
    assert.equal(debugPreflight.length, 1, 'Exactly one filtered Debug static preflight');
    assert.doesNotMatch(scope, /setup-uv|chat-debug-fixture.spec.mjs/);
    const cockpit = workflow.split('  cockpit-e2e:')[1].split('\n  website-e2e:')[0];
    assert.match(cockpit, /^      COCKPIT_DEBUG_PROOF: 'true'$/m);
    assert.match(cockpit, /npx nx run-many -t e2e --projects="\$\{\{ matrix.shard.caps \}\}".*--skip-nx-cache/);
    assert.doesNotMatch(cockpit, /nx run cockpit-chat-debug-python:test|nx build core|--excludeTaskDependencies/);
    const { targets } = JSON.parse(await readFile('cockpit/chat/debug/react/project.json', 'utf8'));
    assert.ok(targets.e2e.dependsOn.includes('native-proof'));
    const proof = targets['native-proof'];
    assert.equal(proof.cache, false);
    assert.deepEqual(proof.dependsOn, [
      { target: 'test', projects: ['cockpit-chat-debug-python'] },
      { target: 'build', projects: ['core'] },
    ]);
    assert.equal(proof.options.command, 'node cockpit/chat/debug/react/ci-proof.mjs');
    const script = await readFile('cockpit/chat/debug/react/ci-proof.mjs', 'utf8');
    assert.match(script, /if \(process.env.COCKPIT_DEBUG_PROOF === 'true'\)/);
    assert.match(script, /'--test',\s+'--test-concurrency=1',\s+'scripts\/react-cockpit\/chat-debug-configuration.spec.mjs'/);
    assert.ok(script.indexOf('chat-debug-native-session-probe.mjs') > script.indexOf('chat-debug-configuration.spec.mjs'));
    assert.match(cockpit, /python-version: '3.12'/);
    assert.match(cockpit, /output\/playwright\/chat-debug-react\//);
    const smoke = workflow.split('  cockpit-smoke:')[1].split('\n  cockpit-examples:')[0];
    assert.match(smoke, /--projects=[^\n]*cockpit-chat-debug-python/);
  });

  it('retains Website discovery, Debug build prerequisites, and private package gates', async () => {
    const website = JSON.parse(await readFile('apps/website/project.json', 'utf8'));
    const prerequisites = website.targets.e2e.dependsOn;
    assert.ok(prerequisites.some(item => item.target === 'build' && item.projects.includes('cockpit-chat-debug-react')));
    assert.ok(prerequisites.some(item => item.target === 'test' && item.projects.includes('cockpit-chat-debug-python')));
    const config = await readFile('apps/website/playwright.config.ts', 'utf8');
    assert.match(config, /testDir: '\.\/e2e'/);
    assert.match(config, /node scripts\/react-cockpit\/serve.mjs chat-debug/);
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const quality = selectedLibraryLane(workflow, 'quality');
    for (const command of [
      'node --test scripts/react-parity/*.spec.mjs',
      'node scripts/react-parity/verify-boundaries.mjs',
    ]) assert.ok(quality.includes(command), command);
    assert.ok(selectedLibraryLane(workflow, 'foundations').includes('npx nx run-many -t lint test type-tests build --projects=$FOUNDATIONS'));
    const packages = selectedLibraryLane(workflow, 'packages');
    for (const command of [
      'npx nx run-many -t build --projects=$FOUNDATIONS',
      'node scripts/react-parity/verify-boundaries.mjs --built',
      'node scripts/react-parity/verify-packages.mjs',
    ]) assert.ok(packages.includes(command), command);
  });
});

describe('Theming actual project CI owners', () => {
  for (const [file, projectPath, expected] of [
    ['cockpit/chat/theming/react/src/styles.css', 'cockpit/chat/theming/react/project.json', ['cockpit_examples', 'cockpit_e2e']],
    ['cockpit/chat/theming/python/src/graph.py', 'cockpit/chat/theming/python/project.json', ['cockpit_examples', 'cockpit_e2e', 'cockpit_smoke']],
    ['apps/website/src/components/docs/ReactChatThemingPreview.tsx', 'apps/website/project.json', ['website', 'website_e2e']],
  ]) it(`attributes ${file} through actual source tags`, async () => {
    const project = JSON.parse(await readFile(projectPath, 'utf8'));
    const scope = classifyFromAffected([file], [project]);
    for (const key of expected) assert.equal(scope[key], true, key);
  });
});
const EXAMPLES_CHAT_TAGS = [
  'scope:angular-compatibility',
  'scope:examples-chat',
];
const POSTHOG_TAGS = ['scope:posthog'];
const GROWTH_LIFECYCLE_TAGS = ['scope:growth-lifecycle'];

describe('initial-load size gate', () => {
  for (const file of ['scripts/footprint/initial-load.mjs', 'scripts/footprint/budgets.json'])
    it(`requires library for ${file}`, () => {
      assert.deepEqual(classifyFromAffected([file], []), {
        ...emptyScope(),
        library: true,
      });
    });
});

describe('decisions compatibility gate', () => {
  for (const file of [
    'fixtures/decisions/systemone/decisions/placeholder.json',
    'fixtures/generative-ui/turns.json',
    'examples/answer-ui-integration/probe.ts',
    'examples/answer-ui-integration/native/server.py',
    'examples/answer-ui-starters/turns.json',
    'examples/answer-ui-starters/verify_trajectory.py',
    'examples/ag-ui/python/src/streaming/edit_forking_agent.py',
    'examples/ag-ui/python/pyproject.toml',
    'examples/ag-ui/python/uv.lock',
    'libs/answer-ui/src/runtime.ts',
    'packages/threadplane-middleware/uv.lock',
  ])
    it(`requires library for ${file}`, () => {
      assert.deepEqual(classifyFromAffected([file], []), {
        ...emptyScope(),
        library: true,
      });
    });
});

describe('native canonical provider inputs', () => {
  const inputs = [
    'examples/chat/python/src/graph.py',
    'examples/chat/python/src/nested/helper.py',
    'examples/chat/python/pyproject.toml',
    'examples/chat/python/uv.lock',
    'examples/chat/python/langgraph.json',
    'examples/chat/native/tooling/fixtures/approval.json',
    'libs/e2e-harness/src/aimock-runner.ts',
    'examples/chat/native/tooling/fixtures/trip-summary.json',
    'examples/chat/native/tooling/canonical-provider.ts',
    'examples/chat/native/tooling/canonical-provider-observer.ts',
    'examples/chat/native/tooling/trip-summary-provider.ts',
    'examples/chat/native/tooling/trip-summary-provider-consumer.ts',
    'examples/chat/native/tooling/fixtures/backup-effect.json',
    'examples/chat/native/tooling/backup-provider.ts',
    'examples/chat/native/tooling/backup-provider-consumer.ts',
    'examples/chat/native/tooling/backup-provider-contract.ts',
  ];
  for (const file of inputs) {
    for (const projects of [[], [{ name: 'root', tags: [] }]])
      it(`requires library for ${file} with ${projects.length} untagged owners`, () => {
        assert.deepEqual(classifyFromAffected([file], projects), {
          ...emptyScope(),
          library: true,
        });
      });
    it(`preserves existing chat tags for ${file}`, () => {
      assert.deepEqual(
        classifyFromAffected(
          [file],
          [{ name: 'examples-chat-angular', tags: EXAMPLES_CHAT_TAGS }]
        ),
        {
          ...emptyScope(),
          library: true,
          angular_compatibility: true,
          examples_chat: true,
        }
      );
    });
  }
  for (const file of [
    'examples/chat/python/README.md',
    'examples/chat/python/tests/test_graph.py',
    'examples/chat/python-other/src/graph.py',
    'examples/chat/python/src-other/graph.py',
    'examples/chat/angular/e2e/fixtures/other.json',
    'cockpit/langgraph/interrupts/python/src/graph.py',
  ])
    it(`does not broaden library ownership to ${file}`, () => {
      assert.equal(classifyFromAffected([file], []).library, false);
    });
});

describe('canonical A2UI native regression CI ownership', () => {
  const inputs = [
    'scripts/react-cockpit/chat-a2ui-native-probe.mjs',
    'scripts/react-cockpit/chat-a2ui-native-probe.spec.mjs',
    'scripts/react-cockpit/aimock-backend.mjs',
    'scripts/react-cockpit/langgraph-proxy.mjs',
    'cockpit/chat/a2ui/angular/e2e/fixtures/c-a2ui.json',
    'cockpit/chat/a2ui/python/src/graph.py',
    'cockpit/chat/a2ui/python/src/nested/helper.py',
    'cockpit/chat/a2ui/python/tests/test_booking_form.py',
    'cockpit/chat/a2ui/python/tests/test_graph.py',
    'cockpit/chat/a2ui/python/tests/nested/test_graph.py',
    'cockpit/ag-ui/a2ui/python/src/graph.py',
    'cockpit/chat/a2ui/python/uv.lock',
    'cockpit/chat/a2ui/python/pyproject.toml',
  ];
  for (const file of inputs) {
    it(`selects Library independently for ${file} and preserves actual owner scopes`, async () => {
      const projectPath = file.startsWith('scripts/')
        ? 'scripts/project.json'
        : file.startsWith('cockpit/ag-ui/')
        ? 'cockpit/ag-ui/a2ui/python/project.json'
        : 'cockpit/chat/a2ui/python/project.json';
      const project = JSON.parse(await readFile(projectPath, 'utf8'));
      assert.equal(hasGlobalCiFileChange([file]), false);
      for (const projects of [[], [project]]) {
        const expected = emptyScope();
        for (const tag of project.tags.filter(tag => tag.startsWith('scope:'))) {
          const key = tag.slice(6).replaceAll('-', '_');
          if (projects.length && SCOPE_KEYS.includes(key)) expected[key] = true;
        }
        expected.library = true;
        assert.deepEqual(classifyFromAffected([file], projects), expected);
      }
    });
  }
  for (const file of [
    'scripts/react-cockpit/chat-a2ui-native-probe.spec.mjs/extra',
    'scripts/react-cockpit/chat-a2ui-native-probe.mjs.bak',
    'scripts/react-cockpit/aimock-backend.mjs.bak',
    'scripts/react-cockpit/chat-debug-native-session-probe.mjs',
    'cockpit/chat/a2ui/angular/e2e/fixtures/other.json',
    'other/scripts/react-cockpit/chat-a2ui-native-probe.mjs',
    'cockpit/chat/a2ui/python-other/src/graph.py',
    'cockpit/chat/a2ui/python/src-other/graph.py',
    'cockpit/chat/a2ui/python/uv.lock.bak',
    'cockpit/chat/a2ui/python/pyproject.toml/extra',
    'cockpit/chat/a2ui/python/project.json',
    'cockpit/chat/a2ui/python/tests-other/test_booking_form.py',
    'cockpit/chat/a2ui/python/tests.py',
    'other/cockpit/chat/a2ui/python/tests/test_booking_form.py',
    'cockpit/ag-ui/a2ui/python/src/graph.py.bak',
    'cockpit/ag-ui/a2ui/python/src/graph.py/extra',
    'cockpit/ag-ui/a2ui/python/src/helper.py',
    'cockpit/ag-ui/a2ui/python/tests/test_booking_form.py',
    'cockpit/ag-ui/a2ui/python-other/src/graph.py',
    'cockpit/chat/other/python/src/graph.py',
  ]) it(`keeps unrelated input outside Library: ${file}`, () => {
    assert.deepEqual(classifyFromAffected([file], []), emptyScope());
  });

  it('runs the frozen closed-environment regression in the PR Library lane after its build prerequisites', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const library = selectedLibraryLane(workflow, 'packages');
    assert.match(library, /if: needs\.ci-scope\.outputs\.queue_verified != 'true' && \(github\.event_name == 'push' \|\| needs\.ci-scope\.outputs\.library == 'true'/);
    const setup = library.indexOf('uses: astral-sh/setup-uv@cec208311dfd045dd5311c1add060b2062131d57');
    assert.ok(setup >= 0);
    assert.match(library.slice(setup).split('      - name:')[0], /python-version: '3.12'/);
    const foundations = library.indexOf('npx nx run-many -t build --projects=$FOUNDATIONS');
    assert.ok(foundations >= 0, 'foundation build prerequisite is present');
    assert.match(library, /FOUNDATIONS: core,content,angular,react/);
    assert.match(library, /LIBS: langgraph,ag-ui,a2ui,telemetry,middleware/);
    const builds = library.indexOf('npx nx run-many -t build --projects=$FOUNDATIONS,answer-ui,$LIBS --configuration=production');
    assert.ok(builds >= 0, 'all-library production build prerequisite is present');
    const marker = '      - name: Verify canonical A2UI native graph';
    const position = library.indexOf(marker);
    assert.ok(position > setup && position > foundations && position > builds, 'A2UI regression follows Python and all required builds');
    const proof = library.slice(position).split('\n      - name:')[0];
    assert.match(proof, /timeout-minutes: 15/);
    assert.doesNotMatch(proof, /continue-on-error|\|\| true|\bsecrets\.|\n        if:/);
    assert.match(proof, /A2UI_FIXTURE_ENV: \$\{\{ runner.temp \}\}\/threadplane-a2ui-environment/);
    assert.match(proof, /A2UI_FIXTURE_CACHE: \$\{\{ runner.temp \}\}\/threadplane-a2ui-cache/);
    assert.match(proof, /uv_path="\$\(command -v uv\)"/);
    assert.match(proof, /python_path="\$\("\$uv_path" python find --no-project --no-config --no-python-downloads 3.12\)"/);
    assert.equal((proof.match(/env -i /g) ?? []).length, 3, 'preparation, unit tests and native fixtures each close inherited environment');
    const prepare = proof.indexOf('"$uv_path" run --frozen --python "$python_path" --no-env-file --no-config --no-python-downloads');
    const unit = proof.indexOf('"$A2UI_FIXTURE_ENV/bin/python" -E -B -m unittest discover -s cockpit/chat/a2ui/python/tests -p test_booking_form.py');
    const execute = proof.indexOf('"$node_path" --test --test-concurrency=1 --test-force-exit scripts/react-cockpit/chat-a2ui-configuration.spec.mjs scripts/react-cockpit/chat-a2ui-native-probe.spec.mjs');
    assert.ok(prepare >= 0 && unit > prepare && execute > unit, 'frozen preparation precedes exact unit discovery and then the maintained native regression');
    const unitBlock = proof.slice(proof.lastIndexOf('env -i ', unit), unit);
    assert.match(unitBlock, /^env -i HOME="\$fixture_home" PATH="\$fixture_path" LANG=C.UTF-8 \\\n/);
    assert.match(unitBlock, /PYTHONDONTWRITEBYTECODE=1 LANGSMITH_TRACING=false LANGCHAIN_TRACING_V2=false \\\n/);
    assert.doesNotMatch(unitBlock, /\b(?:OPENAI|ANTHROPIC|LANGSMITH_API|LANGCHAIN_API)[A-Z_]*=/);
    assert.match(proof, /--project cockpit\/chat\/a2ui\/python python -E -B -c 'import langgraph'/);
    // The native probe runs aimock + `langgraph dev` from the frozen cache and
    // interpreter the preparation step used, with no provider credentials.
    for (const configuration of [
      'UV_CACHE_DIR="$A2UI_FIXTURE_CACHE"',
      'UV_PYTHON="$python_path"',
    ]) assert.ok(proof.includes(configuration), configuration);
    const executeBlock = proof.slice(proof.lastIndexOf('env -i ', execute), execute);
    assert.doesNotMatch(executeBlock, /\b(?:OPENAI|ANTHROPIC|LANGSMITH_API|LANGCHAIN_API)[A-Z_]*=/);
  });
});

describe('native AG-UI A2UI proof CI ownership', () => {
  for (const file of [
    'scripts/react-parity/verify-ag-ui-a2ui.mjs',
    'scripts/react-parity/ag-ui-a2ui-proof-policy.mjs',
    'fixtures/react-parity/native-ag-ui-a2ui/compiled_worker.py',
    'fixtures/react-parity/native-ag-ui-a2ui/README.md',
    'cockpit/ag-ui/a2ui/python/src/graph.py',
    'cockpit/ag-ui/a2ui/python/src/__init__.py',
    'cockpit/ag-ui/a2ui/python/src/server.py',
    'cockpit/ag-ui/a2ui/python/pyproject.toml',
    'cockpit/ag-ui/a2ui/python/uv.lock',
  ])
    it(`selects only Library without Nx owners for ${file}`, () => {
      assert.deepEqual(classifyFromAffected([file], []), {
        ...emptyScope(),
        library: true,
      });
    });

  for (const file of [
    'cockpit/ag-ui/a2ui/python/src/helper.py',
    'cockpit/ag-ui/a2ui/python/src/server.py.bak',
    'cockpit/ag-ui/a2ui/python/src/__init__.py/extra',
    'cockpit/ag-ui/a2ui/python/uv.lock.bak',
    'cockpit/ag-ui/a2ui/python/pyproject.toml/extra',
    'cockpit/ag-ui/a2ui/python/project.json',
    'cockpit/ag-ui/a2ui/python/tests/test_graph.py',
    'cockpit/ag-ui/other/python/src/server.py',
  ])
    it(`preserves unrelated scopes for ${file}`, () => {
      assert.deepEqual(classifyFromAffected([file], []), emptyScope());
    });

  it('runs a separate closed locked proof after prerequisites and retains complete owned evidence', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const library = selectedLibraryLane(workflow, 'installed');
    const steps = library.split(/\n      - /);
    const proof = steps.find((step) =>
      step.startsWith('name: Verify installed native AG-UI A2UI')
    );
    assert.ok(proof, 'dedicated AG-UI A2UI proof step');
    const position = library.indexOf(proof);
    for (const prerequisite of [
      "python-version: '3.12'",
      'npx nx run-many -t build --projects=$FOUNDATIONS',
      'node scripts/react-parity/verify-ag-ui-package.mjs',
    ])
      assert.ok(
        library.indexOf(prerequisite) >= 0 &&
          library.indexOf(prerequisite) < position,
        prerequisite
      );
    assert.match(proof, /timeout-minutes: (?:[1-9]|1[0-5])\b/);
    assert.doesNotMatch(
      proof,
      /continue-on-error|\|\| true|\bsecrets\.|\n        if:/
    );
    assert.match(
      proof,
      /AG_UI_A2UI_ROOT: \$\{\{ runner.temp \}\}\/threadplane-agui-a2ui/
    );
    for (const owned of ['environment', 'home', 'cache', 'tmp', 'proof']) {
      assert.ok(proof.includes(`$AG_UI_A2UI_ROOT/${owned}`), `owned ${owned}`);
    }
    // Inspect shell commands rather than requiring a particular multiline layout.
    const commands = proof
      .replace(/\\\n\s*/g, ' ')
      .split('\n')
      .map((line) => line.trim());
    const closed = commands.filter((line) => line.startsWith('env -i '));
    const find = closed.find((line) => line.includes('python find '));
    const sync = closed.find((line) => line.includes(' sync '));
    const unit = closed.find((line) => line.includes(' --test '));
    const verify = closed.find(
      (line) =>
        line.includes('node_path') && line.includes('verify-ag-ui-a2ui.mjs')
    );
    assert.equal(
      closed.length,
      4,
      'Python discovery, sync, unit and installed proof close inheritance'
    );
    for (const command of closed) {
      assert.ok(command.includes('HOME="$fixture_home"'));
      assert.ok(command.includes('TMPDIR="$fixture_tmp"'));
      assert.ok(command.includes('PATH="$fixture_path"'));
      assert.doesNotMatch(
        command,
        /NODE_OPTIONS=|(?:OPENAI|ANTHROPIC|LANGSMITH_API|LANGCHAIN_API)[A-Z_]*=/
      );
    }
    for (const flag of [
      '--no-project',
      '--no-config',
      '--no-python-downloads',
      '3.12',
    ])
      assert.ok(find?.includes(flag), flag);
    for (const flag of [
      '--frozen',
      '--no-install-project',
      '--no-config',
      '--no-python-downloads',
      '--python "$python_path"',
      '--project cockpit/ag-ui/a2ui/python',
    ])
      assert.ok(sync?.includes(flag), flag);
    assert.doesNotMatch(sync, /--(?:no-)?env-file\b/);
    assert.ok(sync.includes('UV_PROJECT_ENVIRONMENT="$fixture_environment"'));
    assert.ok(sync.includes('UV_CACHE_DIR="$fixture_cache/uv"'));
    assert.ok(
      unit?.includes('fixtures/react-parity/native-ag-ui-a2ui/server.spec.mjs')
    );
    for (const flag of [
      '--retain "$AG_UI_A2UI_ROOT/proof"',
      '--python "$fixture_environment/bin/python"',
      '--environment "$fixture_environment"',
      '--home "$fixture_home"',
      '--tmpdir "$fixture_tmp"',
      'NX_LOAD_DOT_ENV_FILES=false',
      'npm_config_userconfig="$fixture_home/npm-user"',
      'npm_config_globalconfig="$fixture_home/npm-global"',
      'npm_config_cache="$fixture_cache/npm"',
    ])
      assert.ok(verify?.includes(flag), flag);
    assert.ok(
      commands.indexOf(sync) < commands.indexOf(unit) &&
        commands.indexOf(unit) < commands.indexOf(verify)
    );
    assert.match(
      library,
      /UV_PROJECT_ENVIRONMENT="\$THREADPLANE_AG_UI_FIXTURE_ENVIRONMENT" uv sync --frozen --no-install-project --project cockpit\/ag-ui\/client-tools\/python/
    );
    const upload = steps.find((step) =>
      step.startsWith('name: Upload native AG-UI A2UI proof')
    );
    assert.ok(upload);
    assert.match(upload, /if: always\(\)/);
    assert.match(
      upload,
      /uses: actions\/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02/
    );
    assert.match(
      upload,
      /path: \$\{\{ runner.temp \}\}\/threadplane-agui-a2ui\/proof\s*\n/
    );
    assert.match(upload, /include-hidden-files: true/);
    assert.doesNotMatch(upload, /\/environment|\/home|\/cache/);
  });
});

describe('React migration baseline scope', () => {
  for (const file of [
    'examples/chat/native/react/src/app.tsx',
    'examples/chat/native/angular/src/main.ts',
    'examples/chat/native/angular/src/app.component.ts',
    'examples/chat/native/angular/project.json',
    'examples/chat/native/angular/angular.json',
    'examples/chat/native/angular/tsconfig.json',
    'examples/chat/native/angular/tsconfig.app.json',
    'examples/chat/native/angular/playwright.config.ts',
    'examples/chat/native/angular/development.spec.ts',
    'examples/chat/native/shared/application.ts',
    'examples/chat/native/shared/styles.css',
    'examples/chat/native/tooling/angular-build.mjs',
    'examples/chat/native/tooling/view-entry.angular.ts',
    'examples/chat/native/tooling/view-owner.ts',
    'examples/chat/native/tooling/verification-checks.mjs',
    'examples/chat/native/tooling/verify.mjs',
    'examples/chat/native/react/project.json',
    'examples/chat/native/react/vite.config.mts',
    'examples/chat/native/shared/browser-config.json',
    'examples/chat/native/e2e/playwright.config.ts',
    'examples/chat/native/tsconfig.test.json',
    'examples/chat/native/README.md',
  ]) {
    it(`requires library gates for ${file} even when Nx finds no tagged owner`, () => {
      for (const affected of [[], [{ name: 'root', tags: [] }]]) {
        assert.deepEqual(classifyFromAffected([file], affected), {
          ...emptyScope(),
          library: true,
        });
      }
    });
  }
  it('selects required library checks for the middleware project through its actual tags', async () => {
    const project = JSON.parse(await readFile('libs/middleware/project.json', 'utf8'));
    const scope = classifyFromAffected(['libs/middleware/src/langgraph/index.ts'], [{ name: project.name, tags: project.tags }]);
    assert.equal(scope.library, true);
  });
  for (const file of [
    'deployments/ag-ui-mastra/server.mjs',
    'deployments/ag-ui-mastra/agents.mjs',
    'deployments/ag-ui-mastra/package-lock.json',
    'deployments/ag-ui-mastra/test/scripted-service.mjs',
    'scripts/react-parity/verify-native-mastra.ts',
    'scripts/react-parity/native-mastra-runner.ts',
    'scripts/react-parity/ag-ui-package.mjs',
    'scripts/react-parity/verify-ag-ui-package.mjs',
    'scripts/react-parity/verify-markdown.mjs',
    'fixtures/react-parity/markdown/browser.tsx',
    'fixtures/react-parity/markdown/installed-types.ts',
    'libs/content/src/markdown/create-markdown.ts',
    'libs/ag-ui/src/public-api.ts',
    'fixtures/react-parity/ag-ui-package/backend-binding.ts',
    'fixtures/react-parity/ag-ui-package/installed-types.ts',
    'fixtures/react-parity/native-ag-ui/backend-binding.ts',
    'fixtures/react-parity/native-ag-ui/mastra-backend.ts',
    'libs/ag-ui/src/runtime/apply-patch.ts',
    'scripts/react-parity/inventory.mjs',
    'scripts/react-parity/langgraph-package.mjs',
    'scripts/react-parity/verify-langgraph-package.mjs',
    'fixtures/react-parity/langgraph-package/runtime-entry.ts',
    'fixtures/react-parity/langgraph-package/installed-types.ts',
    'fixtures/react-parity/runtime/tools.ts',
    'libs/langgraph/src/runtime/create-langgraph-client.ts',
    'libs/langgraph/src/runtime/fetch-stream.transport.ts',
    'libs/langgraph/src/runtime/transport.types.ts',
    'scripts/react-parity/review-native-ag-ui.mjs',
    'scripts/react-parity/native-ag-ui-browser.mjs',
    'fixtures/react-parity/native-ag-ui/server.mjs',
    'fixtures/react-parity/native-ag-ui/browser.tsx',
    'scripts/react-parity/verify-middleware-package.mjs',
    'fixtures/react-parity/consumers/middleware/contracts.ts',
    'fixtures/react-parity/traces/ag-ui-text-state.sse',
    'fixtures/react-parity/runtime/scenarios.ts',
    'fixtures/react-parity/runtime/vite.config.mts',
    'libs/langgraph/vite.runtime.config.mts',
    'libs/langgraph/tsconfig.runtime-tests.json',
    'libs/langgraph/src/runtime/testing/controlled-transport.ts',
    'libs/ag-ui/vite.runtime.config.mts',
    'libs/ag-ui/tsconfig.runtime-tests.json',
    'libs/ag-ui/src/runtime/create-http-request.ts',
    'libs/ag-ui/src/runtime/create-http-request.spec.ts',
    'libs/core/src/index.ts',
    'libs/angular/src/public-api.ts',
    'libs/react/src/index.ts',
    'scripts/react-parity/package-policy.mjs',
    'fixtures/react-parity/consumers/angular/src/main.ts',
    'fixtures/react-parity/consumers/plain/package.json',
    'libs/ui-react/src/button.tsx',
    'apps/website/content/docs/angular/chat/api/example.mdx',
    'cockpit/chat/messages/angular/src/index.ts',
    'cockpit/chat/new-topic/angular/project.json',
    'scripts/verify-release-versions.mjs',
    'deployments/ag-ui-maf/README.md',
  ]) {
    it(`runs library gates for ${file} even without Nx ownership`, () => {
      assert.equal(classifyFromAffected([file], []).library, true);
    });
  }

  it('does not send unrelated marketing or backend changes to library gates', () => {
    for (const file of [
      'apps/website/content/blog/post.mdx',
      'cockpit/chat/messages/python/src/graph.py',
      'deployments/ag-ui-mastra-other/server.mjs',
      'deployments/ag-ui-mastra.mjs',
    ]) assert.equal(classifyFromAffected([file], []).library, false);
  });
});

function nxAffectedFiles(file) {
  return JSON.parse(
    execFileSync(
      'npx',
      ['nx', 'show', 'projects', '--affected', `--files=${file}`, '--json'],
      { encoding: 'utf8' }
    )
  );
}

function listedOperatorCliTestFiles() {
  return execFileSync(
    'npx',
    [
      'vitest',
      'list',
      '--config',
      'libs/growth/vite.operator-cli.config.mts',
      '--filesOnly',
    ],
    { encoding: 'utf8' }
  )
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((file) => file.replace(`${process.cwd()}/`, ''))
    .sort();
}

describe('Angular compatibility project tags', () => {
  for (const projectFile of [
    'libs/angular/project.json',
    'libs/langgraph/project.json',
    'libs/ag-ui/project.json',
    'libs/a2ui/project.json',
    'libs/telemetry/project.json',
    'examples/chat/angular/project.json',
    'examples/chat/smoke/project.json',
  ]) {
    it(`${projectFile} owns the Angular compatibility scope`, async () => {
      const project = JSON.parse(await readFile(projectFile, 'utf8'));

      assert.ok(project.tags?.includes('scope:angular-compatibility'));
    });
  }
});

describe('classifyFromAffected — short-circuit', () => {
  it('detects global CI files before affected project lookup is needed', () => {
    assert.equal(hasGlobalCiFileChange(['nx.json']), true);
    assert.equal(hasGlobalCiFileChange(['libs/angular/chat/src/foo.ts']), false);
  });

  it('returns full scope when a global CI file changes', () => {
    const scope = classifyFromAffected(['.github/workflows/ci.yml'], []);
    assert.deepEqual(scope, fullScope());
  });

  it('full scope on package.json change', () => {
    assert.deepEqual(classifyFromAffected(['package.json'], []), fullScope());
  });

  it('empty scope when no global file + no affected projects', () => {
    assert.deepEqual(
      classifyFromAffected(['docs/some-readme.md'], []),
      emptyScope()
    );
  });
});

describe('preview build ownership', () => {
  for (const file of ['scripts/build-example-shard.ts', 'scripts/example-build-artifacts.ts']) {
    it(`requires preview and script checks for ${file} without relying on Nx tags`, () => {
      assert.deepEqual(classifyFromAffected([file], []), {
        ...emptyScope(), scripts_tests: true, website_e2e: true,
      });
    });
  }
  it('keeps unrelated script changes scoped to their own tests', () => {
    assert.deepEqual(classifyFromAffected(['scripts/unrelated.ts'], [{ name: 'scripts', tags: ['scope:scripts-tests'] }]), {
      ...emptyScope(), scripts_tests: true,
    });
  });
});

describe('classifyFromAffected — lint-only files', () => {
  it('runs scripts contracts for the rootless LangGraph deployment workflow', () => {
    assert.equal(
      classifyFromAffected(['.github/workflows/deploy-langgraph.yml'], [])
        .scripts_tests,
      true
    );
  });
  it('eslint.config.mjs flips only lint-running scopes, NOT e2e/smoke/deploy', () => {
    const scope = classifyFromAffected(['eslint.config.mjs'], []);
    // Lint-running scopes: true
    assert.equal(scope.library, true);
    assert.equal(scope.cockpit, true);
    assert.equal(scope.website, true);
    assert.equal(scope.examples_chat, true);
    assert.equal(scope.growth_lifecycle, true);
    assert.equal(scope.growth_research, true);
    assert.equal(scope.scripts_tests, true);
    // E2e / smoke / deploy / posthog scopes: false
    assert.equal(scope.website_e2e, false);
    assert.equal(scope.cockpit_e2e, false);
    assert.equal(scope.cockpit_smoke, false);
    assert.equal(scope.cockpit_examples, false);
    assert.equal(scope.posthog, false);
  });

  it('eslint.config.mjs alongside an affected project still ORs in the project scopes', () => {
    const scope = classifyFromAffected(
      ['eslint.config.mjs', 'cockpit/chat/messages/python/src/graph.py'],
      [
        {
          name: 'cockpit-chat-messages-python',
          tags: [
            'scope:cockpit-e2e',
            'scope:cockpit-examples',
            'scope:cockpit-smoke',
          ],
        },
      ]
    );
    assert.equal(scope.library, true);
    assert.equal(scope.cockpit_e2e, true);
    assert.equal(scope.cockpit_examples, true);
    assert.equal(scope.cockpit_smoke, true);
  });
});

describe('growth research project ownership', () => {
  it('maps the actual Growth Research project tag to its own CI lane', async () => {
    const project = JSON.parse(
      await readFile('apps/growth-research/project.json', 'utf8')
    );
    const scope = classifyFromAffected(
      ['apps/growth-research/src/company/context.ts'],
      [{ name: project.name, tags: project.tags }]
    );
    assert.deepEqual(scope, { ...emptyScope(), growth_research: true });
  });

  it('Nx selects Growth Research for a pilot source change', () => {
    assert.ok(
      nxAffectedFiles('apps/growth-research/src/company/context.ts').includes(
        'growth-research'
      )
    );
  });

  it('leaves Growth Research out of unrelated website-only scopes', () => {
    const scope = classifyFromAffected(
      ['apps/website/src/app/page.tsx'],
      [{ name: 'website', tags: WEBSITE_TAGS }]
    );
    assert.equal(scope.growth_research, false);
  });
});

describe('growth lifecycle project ownership', () => {
  for (const projectFile of [
    'libs/growth/project.json',
    'apps/lifecycle/project.json',
  ]) {
    it(`${projectFile} owns the growth lifecycle scope`, async () => {
      const project = JSON.parse(await readFile(projectFile, 'utf8'));
      assert.ok(project.tags?.includes('scope:growth-lifecycle'));
    });
  }

  for (const [file, owner] of [
    ['libs/growth/src/lib/jobs.ts', 'growth'],
    ['apps/lifecycle/src/dispatcher.ts', 'lifecycle'],
    ['libs/growth/src/lib/inbox-recovery.ts', 'growth'],
    ['scripts/resend-receiving.mts', 'growth'],
    ['scripts/apply-migrations.mts', 'growth'],
    ['scripts/growth-control.mts', 'growth'],
    ['scripts/growth-observability.mts', 'growth'],
    ['scripts/growth-linkedin.mts', 'growth'],
    ['scripts/growth-linkedin-eml.mts', 'growth'],
    ['scripts/import-resend-lifecycle.mts', 'growth'],
    ['migrations/0001_rate_limit_events.sql', 'growth'],
    ['migrations/0002_growth_control_plane.sql', 'growth'],
    ['migrations/0003_growth_reporting_views.sql', 'growth'],
    ['migrations/9999_future_growth_feature.sql', 'growth'],
  ]) {
    it(`Nx selects ${owner} when ${file} changes`, () => {
      assert.ok(nxAffectedFiles(file).includes(owner));
    });
  }

  it('runs the database/operator CLI suites in its dedicated target', async () => {
    const project = JSON.parse(
      await readFile('libs/growth/project.json', 'utf8')
    );

    assert.equal(
      project.targets?.['test-operator-cli']?.options?.configFile,
      'libs/growth/vite.operator-cli.config.mts'
    );
    assert.deepEqual(listedOperatorCliTestFiles(), [
      'scripts/apply-migrations.spec.ts',
      'scripts/cancel-resend-lifecycle.spec.ts',
      'scripts/growth-control.spec.ts',
      'scripts/growth-linkedin-eml.spec.ts',
      'scripts/growth-linkedin.spec.ts',
      'scripts/growth-observability.spec.ts',
      'scripts/import-resend-lifecycle.spec.ts',
    ]);
  });

  it('maps an affected growth-lifecycle project to the CI lane', () => {
    const scope = classifyFromAffected(
      ['libs/growth/src/lib/jobs.ts'],
      [{ name: 'growth', tags: GROWTH_LIFECYCLE_TAGS }]
    );

    assert.equal(scope.growth_lifecycle, true);
    assert.equal(scope.website, false);
  });
});

describe('classifyFromAffected — rootless cockpit specs', () => {
  // These specs live at cockpit/<product>/ — outside every project root — so
  // `nx affected` reports only the untagged `root` project for them. Without
  // the path rule they produced an empty scope and skipped the cockpit job
  // that actually runs them.
  for (const file of [
    'cockpit/deep-agents/footprint.spec.ts',
    'cockpit/chat/footprint.spec.ts',
    'cockpit/render/footprint.spec.ts',
    'cockpit/chat/matrix.spec.ts',
    'cockpit/langgraph/matrix.spec.ts',
  ]) {
    it(`${file} flips the cockpit scope even when nx reports only \`root\``, () => {
      const scope = classifyFromAffected(
        [file],
        [{ name: 'root', tags: ['npm:private'] }]
      );
      assert.equal(scope.cockpit, true);
    });
  }

  it('does not flip cockpit for specs that already live inside a project root', () => {
    const scope = classifyFromAffected(
      ['cockpit/chat/messages/angular/e2e/c-messages.spec.ts'],
      [{ name: 'root', tags: ['npm:private'] }]
    );
    assert.equal(scope.cockpit, false);
  });

  it('leaves the e2e / smoke / deploy scopes alone', () => {
    const scope = classifyFromAffected(
      ['cockpit/deep-agents/footprint.spec.ts'],
      [{ name: 'root', tags: ['npm:private'] }]
    );
    assert.equal(scope.cockpit_e2e, false);
    assert.equal(scope.cockpit_smoke, false);
    assert.equal(scope.cockpit_examples, false);
  });
});

describe('classifyFromAffected — publishable lib broadcast', () => {
  it('publishable lib triggers its existing scopes plus angular compatibility', () => {
    const scope = classifyFromAffected(
      ['libs/angular/chat/src/foo.ts'],
      [{ name: 'chat', tags: PUBLISHABLE_LIB_TAGS }]
    );
    assert.equal(scope.library, true);
    assert.equal(scope.website, true);
    assert.equal(scope.website_e2e, true);
    assert.equal(scope.cockpit, true);
    assert.equal(scope.cockpit_examples, true);
    assert.equal(scope.cockpit_smoke, true);
    assert.equal(scope.cockpit_e2e, true);
    assert.equal(scope.examples_chat, true);
    assert.equal(scope.angular_compatibility, true);
    assert.equal(scope.posthog, false);
  });
});

describe('classifyFromAffected — cockpit runtime bridge', () => {
  it('selects Cockpit, examples, and browser coverage through existing scopes', async () => {
    const project = JSON.parse(
      await readFile('libs/cockpit-runtime-bridge/project.json', 'utf8')
    );
    const scope = classifyFromAffected(
      ['libs/cockpit-runtime-bridge/src/index.ts'],
      [{ name: project.name, tags: project.tags }]
    );

    assert.equal(scope.cockpit, true);
    assert.equal(scope.cockpit_examples, true);
    assert.equal(scope.cockpit_e2e, true);
  });
});

describe('classifyFromAffected — Angular compatibility', () => {
  for (const projectName of ['examples-chat-angular', 'examples-chat-smoke']) {
    it(`${projectName} triggers Angular compatibility without unrelated scopes`, () => {
      const scope = classifyFromAffected(
        [
          `examples/chat/${
            projectName === 'examples-chat-angular'
              ? 'angular/src/app/app.ts'
              : 'smoke/cli.mjs'
          }`,
        ],
        [{ name: projectName, tags: EXAMPLES_CHAT_TAGS }]
      );

      assert.equal(scope.angular_compatibility, true);
      assert.equal(scope.examples_chat, true);
      for (const key of SCOPE_KEYS) {
        if (key === 'angular_compatibility' || key === 'examples_chat')
          continue;
        assert.equal(scope[key], false, `${key} should remain false`);
      }
    });
  }

  it('website-only and PostHog changes leave Angular compatibility false', () => {
    const websiteScope = classifyFromAffected(
      ['apps/website/src/app/page.tsx'],
      [{ name: 'website', tags: WEBSITE_TAGS }]
    );
    const posthogScope = classifyFromAffected(
      ['tools/posthog/src/dashboards.ts'],
      [{ name: 'posthog-tools', tags: POSTHOG_TAGS }]
    );

    assert.equal(websiteScope.angular_compatibility, false);
    assert.equal(posthogScope.angular_compatibility, false);
  });

  it('global CI files include Angular compatibility in full scope', () => {
    assert.equal(
      classifyFromAffected(['.github/workflows/ci.yml'], [])
        .angular_compatibility,
      true
    );
  });
});

describe('isAngularCompatibilityChange', () => {
  const exactFiles = [
    'scripts/verify-angular-support.mjs',
    'scripts/verify-angular-support.spec.mjs',
    'libs/angular/package.json',
    'libs/langgraph/package.json',
    'libs/ag-ui/package.json',
    'libs/telemetry/package.json',
    'libs/cockpit-telemetry/package.json',
    'libs/example-layouts/package.json',
    'apps/website/src/components/pricing/angular-support.mjs',
    'apps/website/src/components/pricing/CompatibilityMatrix.tsx',
    'apps/website/src/components/pricing/PricingDetails.tsx',
    'README.md',
    'libs/angular/chat/README.md',
    'libs/langgraph/README.md',
    'libs/ag-ui/README.md',
    'libs/angular/render/README.md',
    'libs/telemetry/README.md',
    'apps/website/content/docs/angular/chat/getting-started/installation.mdx',
    'apps/website/content/docs/angular/langgraph/getting-started/installation.mdx',
    'apps/website/content/docs/angular/ag-ui/getting-started/installation.mdx',
    'apps/website/content/docs/angular/render/getting-started/installation.mdx',
  ];

  for (const file of exactFiles) {
    it(`directly selects Angular compatibility for ${file}`, () => {
      assert.equal(isAngularCompatibilityChange([file]), true);
      assert.equal(
        classifyFromAffected([file], []).angular_compatibility,
        true
      );
    });
  }

  for (const file of [
    'examples/chat/smoke/template/package.json',
    'examples/chat/angular/src/app/app.ts',
  ]) {
    it(`selects Angular compatibility for files below ${file}`, () => {
      assert.equal(isAngularCompatibilityChange([file]), true);
      assert.equal(
        classifyFromAffected([file], []).angular_compatibility,
        true
      );
    });
  }

  it('does not select unrelated files', () => {
    assert.equal(
      isAngularCompatibilityChange(['apps/website/src/app/page.tsx']),
      false
    );
  });
});

describe('classifyFromAffected — cockpit cap projects', () => {
  it('cockpit cap python triggers cockpit_e2e + cockpit_examples + cockpit_smoke', () => {
    const scope = classifyFromAffected(
      ['cockpit/chat/messages/python/src/graph.py'],
      [{ name: 'cockpit-chat-messages-python', tags: COCKPIT_CAP_PYTHON_TAGS }]
    );
    assert.equal(scope.cockpit_e2e, true);
    assert.equal(scope.cockpit_examples, true);
    assert.equal(scope.cockpit_smoke, true);
    assert.equal(scope.cockpit, false);
    assert.equal(scope.library, false);
  });

  it('cockpit cap angular triggers cockpit_e2e + cockpit_examples only', () => {
    const scope = classifyFromAffected(
      ['cockpit/chat/messages/angular/src/main.ts'],
      [
        {
          name: 'cockpit-chat-messages-angular',
          tags: COCKPIT_CAP_ANGULAR_TAGS,
        },
      ]
    );
    assert.equal(scope.cockpit_e2e, true);
    assert.equal(scope.cockpit_examples, true);
    assert.equal(scope.cockpit_smoke, false);
  });
});

describe('classifyFromAffected — apps + fallback paths via namedInputs', () => {
  it('vercel.json change marks apps/website affected → website + website_e2e', () => {
    const scope = classifyFromAffected(
      ['vercel.json'],
      [{ name: 'website', tags: WEBSITE_TAGS }]
    );
    assert.equal(scope.website, true);
    assert.equal(scope.website_e2e, true);
    assert.equal(scope.cockpit, false);
  });

  it('capability-registry.ts change marks cockpit-registry affected → cockpit scopes', () => {
    const scope = classifyFromAffected(
      ['libs/cockpit-registry/src/lib/capability-registry.ts'],
      [
        {
          name: 'cockpit-registry',
          tags: [
            'scope:cockpit',
            'scope:cockpit-e2e',
            'scope:cockpit-examples',
          ],
        },
      ]
    );
    assert.equal(scope.cockpit, true);
    assert.equal(scope.cockpit_examples, true);
    assert.equal(scope.cockpit_e2e, true);
  });

  it('the Website-owned platform smoke selects Website browser coverage', () => {
    const scope = classifyFromAffected(
      ['apps/website/e2e/platform-production-smoke.spec.ts'],
      [{ name: 'website', tags: WEBSITE_TAGS }]
    );

    assert.equal(scope.website, true);
    assert.equal(scope.website_e2e, true);
    assert.equal(scope.cockpit_e2e, false);
  });

  it('examples/chat change → examples_chat only', () => {
    const scope = classifyFromAffected(
      ['examples/chat/angular/src/main.ts'],
      [{ name: 'examples-chat-angular', tags: EXAMPLES_CHAT_TAGS }]
    );
    assert.equal(scope.examples_chat, true);
    assert.equal(scope.cockpit, false);
  });

  it('tools/posthog change → posthog only', () => {
    const scope = classifyFromAffected(
      ['tools/posthog/src/dashboards.ts'],
      [{ name: 'posthog-tools', tags: POSTHOG_TAGS }]
    );
    assert.equal(scope.posthog, true);
    assert.equal(scope.library, false);
  });
});

describe('classifyFromAffected — tag isolation', () => {
  it('marketing operator changes select the job that runs their boundary checks', async () => {
    for (const name of ['assets', 'channels']) {
      const project = JSON.parse(await readFile(`marketing/${name}/project.json`, 'utf8'));
      const scope = classifyFromAffected(
        [`marketing/${name}/src/index.ts`],
        [{ name: project.name, tags: project.tags }]
      );
      assert.equal(scope.scripts_tests, true);
      assert.equal(scope.growth_lifecycle, false);
    }
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const job = workflow.split('  scripts-tests:')[1].split('\n  library:')[0];
    assert.match(job, /nx run-many -t lint test --projects=marketing-assets,marketing-channels/);
  });
  it('tags not prefixed with "scope:" are ignored', () => {
    const scope = classifyFromAffected(
      ['some.ts'],
      [{ name: 'x', tags: ['type:app', 'rotation:weekly'] }]
    );
    assert.deepEqual(scope, emptyScope());
  });

  it('unknown scope tags are ignored (no key collision)', () => {
    const scope = classifyFromAffected(
      ['some.ts'],
      [{ name: 'x', tags: ['scope:not-a-real-scope'] }]
    );
    assert.deepEqual(scope, emptyScope());
  });
});

describe('classifyFromAffected — examples/ag-ui', () => {
  // examples/ag-ui/{,angular/}project.json already carried
  // `scope:examples-ag-ui`, but `examples_ag_ui` was missing from SCOPE_KEYS,
  // so classifyFromAffected read the tag and dropped it on the floor. The
  // examples-ag-ui-e2e job therefore had no scope to gate on and ran on every
  // PR — a 35-minute-timeout Playwright job on docs-only changes.
  it('an affected examples/ag-ui project selects examples_ag_ui only', async () => {
    const project = JSON.parse(
      await readFile('examples/ag-ui/angular/project.json', 'utf8')
    );
    const scope = classifyFromAffected(
      ['examples/ag-ui/angular/src/app/app.ts'],
      [{ name: project.name, tags: project.tags }]
    );

    assert.equal(scope.examples_ag_ui, true);
    assert.equal(scope.examples_chat, false);
    assert.equal(scope.cockpit_e2e, false);
    assert.equal(scope.website, false);
  });

  it('the python backend the e2e job uv-syncs owns the scope too', async () => {
    // The examples-ag-ui-e2e job runs `uv sync` in examples/ag-ui/python and
    // then drives the Angular app against it. An untagged backend would mean
    // a python-only change silently skips the suite — scoping that buys speed
    // by dropping coverage.
    const project = JSON.parse(
      await readFile('examples/ag-ui/python/project.json', 'utf8')
    );

    assert.ok(
      project.tags?.includes('scope:examples-ag-ui'),
      'examples/ag-ui/python must select the ag-ui e2e suite'
    );

    const scope = classifyFromAffected(
      ['examples/ag-ui/python/src/agent.py'],
      [{ name: project.name, tags: project.tags }]
    );
    assert.equal(scope.examples_ag_ui, true);
  });

  it('a website-only change leaves examples_ag_ui false', () => {
    const scope = classifyFromAffected(
      ['apps/website/src/app/layout.tsx'],
      [{ name: 'website', tags: WEBSITE_TAGS }]
    );
    assert.equal(scope.examples_ag_ui, false);
  });
});

describe('SCOPE_KEYS export', () => {
  it('contains the 15 documented scope keys', () => {
    assert.deepEqual(SCOPE_KEYS, [
      'library',
      'angular_compatibility',
      'website',
      'website_e2e',
      'cockpit',
      'cockpit_examples',
      'cockpit_smoke',
      'cockpit_e2e',
      'examples_chat',
      'examples_ag_ui',
      'posthog',
      'scripts_tests',
      'growth_lifecycle',
      'growth_research',
      'answer_ui',
    ]);
  });
});

describe('generative UI engine browsers', () => {
  const readProject = async (path) =>
    JSON.parse(await readFile(path, 'utf8'));

  it('an affected engine selects its browser suites', async () => {
    const project = await readProject('libs/answer-ui/project.json');
    // This proves only that the engine's tag selects the job, whichever file
    // changed. That a change in libs/content affects the engine is up to Nx:
    // npx nx show projects --affected --files=libs/content/src/index.ts
    for (const file of [
      'libs/answer-ui/src/view/dom.ts',
      'libs/content/src/index.ts',
    ])
      assert.equal(
        classifyFromAffected([file], [project]).answer_ui,
        true,
        file
      );
  });

  it('nothing else does', async () => {
    const website = await readProject('apps/website/project.json');
    assert.equal(
      classifyFromAffected(['apps/website/src/app/layout.tsx'], [website])
        .answer_ui,
      false
    );
    // Recorded answers feed the unit suites of the library job only.
    assert.equal(
      classifyFromAffected(['fixtures/generative-ui/turns.json'], [])
        .answer_ui,
      false
    );
  });
});

describe('classifyFromAffected — cockpit e2e matrix stays scoped to its own caps', () => {
  // The cockpit-e2e matrix dispatches `nx e2e` for the standalone Angular cap
  // apps under cockpit/**. A website-only change must not incidentally flip
  // cockpit_e2e just because some sibling cockpit library is also nx-affected
  // (PR #932 regressed this when a now-retired app statically imported from
  // the Website, so a website-only PR ran the whole cap matrix).
  it('a website-only change leaves cockpit_e2e false', async () => {
    const cockpitRegistry = JSON.parse(
      await readFile('libs/cockpit-registry/project.json', 'utf8')
    );
    const website = JSON.parse(
      await readFile('apps/website/project.json', 'utf8')
    );

    // libs/cockpit-registry is not affected by a website-only change, so it
    // must not appear in the affected set here — only `website` does.
    const scope = classifyFromAffected(
      [
        'apps/website/src/app/layout.tsx',
        'apps/website/src/components/shared/SiteFooter.tsx',
      ],
      [{ name: 'website', tags: website.tags }]
    );

    assert.equal(scope.cockpit_e2e, false);
    assert.equal(scope.website, true);
    // cockpit-registry legitimately owns cockpit-e2e when it IS affected —
    // this just confirms it was not swept in here.
    assert.ok(cockpitRegistry.tags.includes('scope:cockpit-e2e'));
  });

  it('a registry change does flip cockpit_e2e, so the negative case above is not vacuous', async () => {
    const cockpitRegistry = JSON.parse(
      await readFile('libs/cockpit-registry/project.json', 'utf8')
    );
    const website = JSON.parse(
      await readFile('apps/website/project.json', 'utf8')
    );

    const scope = classifyFromAffected(
      ['libs/cockpit-registry/src/lib/manifest.ts'],
      [
        { name: 'website', tags: website.tags },
        { name: 'cockpit-registry', tags: cockpitRegistry.tags },
      ]
    );

    assert.equal(scope.cockpit_e2e, true);
  });
});

// This package-less private project owns all three CI surfaces and propagates
// to the Chat consumer through its explicit Nx dependency.
describe('shared private aviation presentation scope', () => {
  it('selects cockpit, examples and e2e from actual shared project tags', async () => {
    const project = JSON.parse(await readFile('libs/cockpit-a2ui-react/project.json', 'utf8'));
    const scope = classifyFromAffected(['libs/cockpit-a2ui-react/src/surface.ts'], [project]);
    for (const key of ['cockpit','cockpit_examples','cockpit_e2e']) assert.equal(scope[key], true, key);
    assert.equal(project.projectType, 'library');
    const workflow = await readFile('.github/workflows/ci.yml','utf8');
    const cockpit = workflow.split('\n  cockpit:\n')[1].split('\n  cockpit-examples-build:')[0];
    assert.match(cockpit, /npx nx lint cockpit-a2ui-react/);
    assert.match(cockpit, /npx nx test cockpit-a2ui-react --skip-nx-cache/);
  });
  it('affects the real Chat consumer for shared source changes', () => {
    assert.ok(nxAffectedFiles('libs/cockpit-a2ui-react/src/surface.ts').includes('cockpit-chat-a2ui-react'));
  });
});
