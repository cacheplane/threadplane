import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { foundationProjects } from './react-parity/package-policy.mjs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { deriveCockpitCaps } from './cockpit-matrix.mjs';
import { classifyFromAffected } from './ci-scope.mjs';
import { parse as parseYaml } from 'yaml';

// Every workflow installs Playwright browsers through one composite action, which
// restores cached browsers and host packages before touching an apt mirror.
const BROWSER_INSTALL_ACTION = 'uses: ./.github/actions/install-playwright-browser';
const CHROMIUM_INSTALL = `${BROWSER_INSTALL_ACTION}\n        with:\n          browser: chromium`;
const browserInstallPattern = (browser) => new RegExp(`uses: \\./\\.github/actions/install-playwright-browser\\n\\s+with:\\n\\s+browser: ${browser}\\n`);
const CHROMIUM_INSTALL_PATTERN = browserInstallPattern('chromium');

it('reuses only same-run dependencies while preserving every isolated Cockpit proof step', async () => {
  const workflow = parseYaml(await readFile('.github/workflows/ci.yml', 'utf8'));
  const producer = workflow.jobs['cockpit-e2e-dispatcher'];
  const consumer = workflow.jobs['cockpit-e2e'];
  const pack = producer.steps.find(step => step.name === 'Package verified Cockpit dependencies');
  const upload = producer.steps.find(step => step.name === 'Upload same-run Cockpit dependencies');
  const download = consumer.steps.find(step => step.name === 'Download same-run Cockpit dependencies');
  const restore = consumer.steps.find(step => step.name === 'Prepare isolated Cockpit dependencies');
  const recipe = producer.steps.find(step => step.id === 'recipe');
  assert.ok(pack && upload && download && restore, 'all dependency ownership steps are required');
  assert.ok(producer.steps.indexOf(pack) > producer.steps.findIndex(step => step.run === 'npm ci'));
  assert.ok(producer.steps.indexOf(pack) < producer.steps.findIndex(step => step.name === 'Emit cap matrix'));
  assert.equal(upload.with.name, '${{ steps.dependencies.outputs.artifact }}');
  assert.equal(upload.with['if-no-files-found'], 'error');
  assert.equal(upload.with['retention-days'], 1);
  assert.equal(upload.with['compression-level'], 1);
  assert.equal(producer.outputs.dependency_artifact, '${{ steps.dependencies.outputs.artifact }}');
  assert.equal(producer.outputs.dependency_attempt, '${{ steps.dependencies.outputs.attempt }}');
  assert.equal(producer.outputs.dependency_node, '${{ steps.dependencies.outputs.node }}');
  assert.equal(producer.outputs.dependency_reuse, '${{ steps.recipe.outputs.dependency_reuse }}');
  assert.match(recipe.run, /--dependency-recipe/);
  assert.ok(producer.steps.indexOf(recipe) < producer.steps.indexOf(pack));
  assert.equal(pack.if, "steps.recipe.outputs.dependency_reuse == 'true'");
  assert.equal(upload.if, pack.if);
  assert.equal(download.if, "needs.cockpit-e2e-dispatcher.outputs.dependency_reuse == 'true'");
  assert.ok(pack.run.includes(`echo "node=$(node -p 'process.versions.node')" >> "$GITHUB_OUTPUT"`));
  const nodeSetup = consumer.steps.find(step => step.uses?.startsWith('actions/setup-node@'));
  assert.equal(nodeSetup.with['node-version'], "${{ needs.cockpit-e2e-dispatcher.outputs.dependency_node || '22' }}",
    'mixed runner images must install exactly the producer Node patch');
  assert.equal(download.with.name, '${{ needs.cockpit-e2e-dispatcher.outputs.dependency_artifact }}');
  assert.equal(restore.env.COCKPIT_DEPENDENCY_PRODUCER_ATTEMPT, '${{ needs.cockpit-e2e-dispatcher.outputs.dependency_attempt }}');
  assert.equal(restore.env.COCKPIT_DEPENDENCY_REUSE, '${{ needs.cockpit-e2e-dispatcher.outputs.dependency_reuse }}');
  assert.equal(restore.env.COCKPIT_DEPENDENCY_NODE, '${{ needs.cockpit-e2e-dispatcher.outputs.dependency_node }}');
  assert.equal(restore.if, undefined, 'a failed restore must prevent proofs from running');
  assert.equal(restore['continue-on-error'], undefined);
  assert.equal(consumer.strategy['max-parallel'], 12,
    'the fleet may hold at most 12 of the 20 hosted-runner slots; the rest of the run and sibling workflows need the other 8');
  assert.equal(consumer.strategy['fail-fast'], false);
  assert.equal(consumer.steps.some(step => step.run === 'npm ci'), false);
  const originalSteps = consumer.steps.filter(step => ![download, restore].includes(step))
    .map(step => step === nodeSetup ? { ...step, with: { ...step.with, 'node-version': 22 } } : step);
  assert.equal(createHash('sha256').update(JSON.stringify(originalSteps)).digest('hex'),
    '3651222de6f8c30595d37f54c28a98c0e84e16ab92d243d5c1245273189646b6',
    'all original setup, Python, source, fixture, browser and artifact steps remain identical except the verified Node patch pin');
});

it('preserves ordinary PR installs and never falls back after a requested reuse failure', async t => {
  const workflow = parseYaml(await readFile('.github/workflows/ci.yml', 'utf8'));
  const prepare = workflow.jobs['cockpit-e2e'].steps.find(step => step.name === 'Prepare isolated Cockpit dependencies');
  assert.ok(prepare);
  const root = await mkdtemp(join(tmpdir(), 'cockpit-dependency-recipe-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const bin = join(root, 'bin');
  await mkdir(bin);
  for (const [command, marker, failure] of [['node', 'RESTORE_MARKER', 'RESTORE_EXIT'], ['npm', 'INSTALL_MARKER', 'INSTALL_EXIT']]) {
    await writeFile(join(bin, command), `#!/bin/sh\nprintf '%s\\n' "$@" > "$${marker}"\nexit "\${${failure}:-0}"\n`);
    await chmod(join(bin, command), 0o755);
  }
  for (const [index, recipe] of [
    { reuse: 'true', node: '22.23.4', status: 0, restored: true },
    { reuse: 'false', status: 0, installed: true },
    { reuse: '', status: 1 },
    { reuse: 'unknown', status: 1 },
    { reuse: 'true', status: 1 },
    { reuse: 'true', node: '22.23.4', restoreExit: '71', status: 71, restored: true },
    { reuse: 'false', installExit: '73', status: 73, installed: true },
  ].entries()) {
    const restoreMarker = join(root, `restore-${index}`);
    const installMarker = join(root, `install-${index}`);
    const run = spawnSync('bash', ['-e', '-c', prepare.run], { encoding: 'utf8', env: {
      ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, RUNNER_TEMP: root,
      COCKPIT_DEPENDENCY_REUSE: recipe.reuse, COCKPIT_DEPENDENCY_NODE: recipe.node ?? '',
      RESTORE_MARKER: restoreMarker, INSTALL_MARKER: installMarker,
      RESTORE_EXIT: recipe.restoreExit ?? '0', INSTALL_EXIT: recipe.installExit ?? '0',
    } });
    assert.equal(run.status, recipe.status, JSON.stringify(recipe) + run.stdout + run.stderr);
    if (recipe.restored) assert.equal(await readFile(restoreMarker, 'utf8'), `scripts/cockpit-dependencies.mjs\nrestore\n${root}/cockpit-dependencies\n`);
    else await assert.rejects(readFile(restoreMarker), { code: 'ENOENT' });
    if (recipe.installed) assert.equal(await readFile(installMarker, 'utf8'), 'ci\n');
    else await assert.rejects(readFile(installMarker), { code: 'ENOENT' });
  }
});

it('requires the Scripts owner for reviewed test-only changes while allowing unrelated skips', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const step = readNamedStep(readJobBlock(workflow, 'required-pr-checks'), 'Verify scoped CI jobs');
  const environment = { ...process.env, PREVIEW_LANES_ELIGIBLE: 'true' };
  for (const [, key] of step.matchAll(/^ {10}((?:RESULT|SCOPE)_[A-Z0-9_]+):/gm)) {
    environment[key] = key.startsWith('RESULT_') ? 'skipped' : 'false';
  }
  const scope = classifyFromAffected(['scripts/generate-shared-deployment-config.spec.ts'], []);
  for (const [key, enabled] of Object.entries(scope)) environment[`SCOPE_${key.toUpperCase()}`] = String(enabled);
  environment.RESULT_CI_SCOPE = 'success';
  environment.RESULT_CI_GUARDS = 'success';
  for (const result of ['success', 'failure', 'cancelled', 'skipped']) {
    const run = spawnSync('bash', ['-c', readStepRunBlock(step)], {
      encoding: 'utf8', env: { ...environment, RESULT_SCRIPTS_TESTS: result },
    });
    assert.equal(run.status, result === 'success' ? 0 : 1, `${result}: ${run.stdout}\n${run.stderr}`);
  }
});

it('caches uv downloads only for Cockpit caps with action-owned Python dependencies', async () => {
  const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'cockpit-e2e');
  const setup = readNamedStep(job, 'Install uv');
  const cache = setup.match(/^ {10}enable-cache: \$\{\{ (.+) \}\}\s*$/m);
  assert.ok(cache, 'Node-only caps must not try saving an unpopulated uv cache');
  const enabled = Function('matrix', `return (${cache[1]});`);
  const caps = deriveCockpitCaps();
  const nodeOnly = caps.filter(cap => cap.python === '');
  assert.ok(nodeOnly.some(cap => cap.angular === 'cockpit-runtimes-mastra-angular'));
  assert.ok(nodeOnly.some(cap => cap.angular === 'cockpit-runtimes-mastra-react'));
  for (const cap of nodeOnly) assert.equal(enabled({ cap }), false, cap.angular);
  const isolated = caps.find(cap => cap.angular === 'cockpit-ag-ui-a2ui-react');
  assert.ok(isolated);
  assert.equal(enabled({ cap: isolated }), false, 'isolated A2UI preparation owns its own cache');
  const python = caps.filter(cap => cap.python !== '' && cap !== isolated);
  assert.ok(python.length > 0);
  for (const cap of python) assert.equal(enabled({ cap }), true, cap.angular);
  assert.match(setup, /python-version: ['"]3\.12['"]/);
  assert.doesNotMatch(setup, /if:|continue-on-error/);
});

it('binds immutable and public documentation audits to the actual build before recording deployment success', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const deploy = readJobBlock(workflow, 'deploy');
  const names = ['Deploy immutable Website preview', 'Verify Website preview runtime embedding policy', 'Verify immutable Website documentation', 'Check this commit is still the tip before Website promotion', 'Promote verified Website artifact unchanged', 'Verify production Website documentation', 'Verify deployed website'];
  const positions = names.map((name) => deploy.indexOf(`- name: ${name}\n`));
  assert.ok(positions.every((position, index) => position >= 0 && (!index || position > positions[index - 1])));
  assert.match(readNamedStep(deploy, names[0]), /THREADPLANE_DOCS_BUILD_REVISION: \$\{\{ github.sha \}\}/);
  for (const [name, phase] of [[names[2], 'immutable'], [names[5], 'production']]) {
    const step = readNamedStep(deploy, name);
    assert.match(step, /npx nx run website:verify-docs-deployment --skip-nx-cache/);
    assert.ok(step.includes(`DOCS_DEPLOYMENT_PHASE: ${phase}`));
    assert.match(step, /DOCS_DEPLOYMENT_REVISION: \$\{\{ github.sha \}\}/);
    assert.match(step, /DOCS_DEPLOYMENT_URL: \$\{\{ steps.deploy_website.outputs.preview_origin \}\}/);
    assert.doesNotMatch(step, /continue-on-error/);
  }
  const artifacts = readNamedStep(deploy, 'Upload deployed documentation diagnostics');
  assert.match(artifacts, /if: always\(\)/);
  assert.match(artifacts, /dist\/docs-audit\/immutable/);
  assert.match(artifacts, /dist\/docs-audit\/production/);
});

it('runs the local documentation audit on a production build and keeps remote targets uncached', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const production = readJobBlock(workflow, 'website-production-checks');
  assert.ok(production.indexOf('- name: Public copy boundary (production build)') < production.indexOf('- name: Documentation learning and accessibility audit'));
  assert.match(readNamedStep(production, 'Documentation learning and accessibility audit'), /website:docs-audit/);
  const project = JSON.parse(await readFile('apps/website/project.json', 'utf8'));
  for (const name of ['docs-audit', 'verify-docs-deployment']) {
    assert.equal(project.targets[name].cache, false);
    assert.deepEqual(project.targets[name].dependsOn, []);
  }
  assert.ok(project.targets.build.inputs.some((input) => input.env === 'THREADPLANE_DOCS_BUILD_REVISION'));
  assert.ok(project.targets.build.inputs.some((input) => input.runtime === 'git rev-parse HEAD'));
});

const supportingScopes = {
  'scripts-tests': 'scripts_tests',
  website: 'website',
  'growth-lifecycle': 'growth_lifecycle',
  lifecycle: 'growth_lifecycle',
  'growth-research': 'growth_research',
  cockpit: 'cockpit',
  'cockpit-examples-build': 'cockpit_examples',
  'cockpit-smoke': 'cockpit_smoke',
  'examples-chat-smoke': 'examples_chat',
  'examples-chat-e2e': 'examples_chat',
  'examples-ag-ui-e2e': 'examples_ag_ui',
  'cockpit-e2e-dispatcher': 'cockpit_e2e',
  'website-production-checks': 'website_e2e',
  'posthog-sync-plan': 'posthog',
};

it('starts long verification chains before supporting runner requests without a dependency cycle', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const names = [...workflow.split('\njobs:\n')[1].matchAll(/^ {2}([A-Za-z0-9_-]+):\s*$/gm)].map(match => match[1]);
  const jobs = new Map(names.map(name => [name, readJobBlock(workflow, name)]));
  const needs = new Map([...jobs].map(([name, job]) => [name, /^ {4}needs:/m.test(job) ? readJobNeeds(job) : []]));
  const ready = [...needs].filter(([, parents]) => parents.length === 1 && parents[0] === 'ci-scope').map(([name]) => name);
  assert.deepEqual(ready.sort(), ['library-package', 'library', 'native-conversation', 'website-e2e', 'website-preview-build', 'website-preview-deploy'].sort());
  const width = ready.reduce((total, name) => {
    const axes = [...jobs.get(name).matchAll(/^ {8}\w+: \[([^\]]+)\]/gm)];
    const included = [...jobs.get(name).matchAll(/^ {10}- \{/gm)].length;
    return total + axes.reduce((product, [, values]) => product * values.split(',').length, 1) + included;
  }, 0);
  assert.equal(width, 18, 'keep the first scheduling wave below the former33requests');
  const visited = new Set();
  function visit(name, path = new Set()) {
    assert.ok(needs.has(name), `unknown dependency ${name}`);
    assert.ok(!path.has(name), `dependency cycle at ${name}`);
    if (visited.has(name)) return;
    for (const parent of needs.get(name)) visit(parent, new Set([...path, name]));
    visited.add(name);
  }
  for (const name of names) visit(name);
});

it('delays supporting jobs without dropping coverage after an optional producer fails or skips', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  for (const [name, scope] of Object.entries(supportingScopes)) {
    const job = readJobBlock(workflow, name);
    assert.deepEqual(readJobNeeds(job), ['ci-scope', 'library-package'], name);
    const guard = readJobFieldBlock(job, 'if').replace(/^ {4}if:\s*(?:>-)?/, '').trim();
    assert.match(guard, /always\(\) && !cancelled\(\)/, name);
    const condition = guard.replace(/needs\.([a-z0-9-]+)\./g, (_, key) => `needs[${JSON.stringify(key)}].`);
    const evaluate = Function('github', 'needs', 'always', 'cancelled', `return (${condition});`);
    for (const producer of ['success', 'failure', 'skipped', 'cancelled']) {
      for (const result of ['success', 'failure', 'skipped', 'cancelled']) {
        for (const event of ['pull_request', 'merge_group', 'push', 'workflow_dispatch']) {
          for (const selected of [true, false]) for (const cancelled of [true, false]) {
            const actual = evaluate({ event_name: event }, {
              'ci-scope': { result, outputs: { [scope]: String(selected) } },
              'library-package': { result: producer },
            }, () => true, () => cancelled);
            assert.equal(actual, !cancelled && result === 'success' && (event === 'push' || selected), `${name}: ${[producer, result, event, selected, cancelled]}`);
          }
        }
      }
    }
  }
});

it('keeps the dispatched Cockpit matrix eligible after a skipped or failed scheduling ancestor', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const job = readJobBlock(workflow, 'cockpit-e2e');
  assert.deepEqual(readJobNeeds(job), ['ci-scope', 'cockpit-e2e-dispatcher']);
  const guard = readJobFieldBlock(job, 'if').replace(/^ {4}if:\s*(?:>-)?/, '').trim();
  assert.match(guard, /always\(\) && !cancelled\(\)/);
  const condition = guard.replace(/needs\.([a-z0-9-]+)\./g, (_, key) => `needs[${JSON.stringify(key)}].`);
  const evaluate = Function('github', 'needs', 'always', 'cancelled', `return (${condition});`);
  for (const producer of ['success', 'failure', 'skipped', 'cancelled']) {
    for (const dispatcher of ['success', 'failure', 'skipped', 'cancelled']) {
      for (const result of ['success', 'failure', 'skipped', 'cancelled']) {
        for (const event of ['pull_request', 'merge_group', 'push', 'workflow_dispatch']) {
          for (const selected of [true, false]) for (const cancelled of [true, false]) {
            assert.equal(evaluate({ event_name: event }, {
              'ci-scope': { result, outputs: { cockpit_e2e: String(selected) } },
              'library-package': { result: producer },
              'cockpit-e2e-dispatcher': { result: dispatcher },
            }, () => true, () => cancelled),
            !cancelled && result === 'success' && dispatcher === 'success' && (event === 'push' || selected));
          }
        }
      }
    }
  }
});

it('deploys the Website independently while verification waits for both same-run producers', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const producer = readJobBlock(workflow, 'website-preview-deploy');
  const builds = readJobBlock(workflow, 'website-preview-build');
  const verify = readJobBlock(workflow, 'website-preview-e2e');
  assert.deepEqual(readJobNeeds(producer), ['ci-scope']);
  assert.deepEqual(readJobNeeds(verify), ['ci-scope', 'website-preview-build', 'website-preview-deploy']);
  for (const job of [builds, verify]) assert.equal(readJobFieldBlock(producer, 'if'), readJobFieldBlock(job, 'if'));
  for (const name of ['Derive deterministic preview aliases', 'Require preview bypass secrets']) {
    assert.equal(readNamedStep(producer, name).trimEnd(), readNamedStep(verify, name).trimEnd());
  }
  assert.match(producer, /node-version: 22/);
  assert.match(producer, /- run: npm ci/);
  const deploy = readNamedStep(producer, 'Build, deploy, and alias the Website preview');
  assert.equal(createHash('sha256').update(deploy.trimEnd()).digest('hex'), '8d3102a733632600926220acb630adf34b46ee24188f9389aa7e68d9c0ca9f74', 'preserve the locked deployment command and environment');
  assert.ok(producer.indexOf('Require preview bypass secrets') < producer.indexOf(deploy));
  assert.doesNotMatch(verify, /vercel build|Build, deploy, and alias the Website preview/);
  assert.doesNotMatch(producer, /assemble-examples|download-artifact|playwright|website:deployed-e2e|continue-on-error/);
});

it('requires early Website deployment before preview success and preserves fork skips', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const gate = readJobBlock(workflow, 'required-pr-checks');
  const step = readNamedStep(gate, 'Verify scoped CI jobs');
  assert.ok(readJobNeeds(gate).includes('website-preview-deploy'));
  assert.match(step, /RESULT_WEBSITE_PREVIEW_DEPLOY: \$\{\{ needs.website-preview-deploy.result \}\}/);
  const script = readStepRunBlock(step);
  const environment = { ...process.env };
  for (const [, key] of step.matchAll(/^ {10}((?:RESULT|SCOPE)_[A-Z0-9_]+):/gm)) environment[key] = key.startsWith('RESULT_') ? 'skipped' : 'false';
  Object.assign(environment, { RESULT_CI_SCOPE: 'success', RESULT_CI_GUARDS: 'success', SCOPE_WEBSITE_E2E: 'true', RESULT_WEBSITE_E2E: 'success', RESULT_WEBSITE_PRODUCTION: 'success', RESULT_WEBSITE_PREVIEW_BUILD: 'success', RESULT_WEBSITE_PREVIEW_E2E: 'success' });
  for (const result of ['success', 'failure', 'cancelled', 'skipped']) {
    const run = spawnSync('bash', ['-c', script], { encoding: 'utf8', env: { ...environment, PREVIEW_LANES_ELIGIBLE: 'true', RESULT_WEBSITE_PREVIEW_DEPLOY: result } });
    assert.equal(run.status, result === 'success' ? 0 : 1, `${result}: ${run.stdout}\n${run.stderr}`);
  }
  const fork = spawnSync('bash', ['-c', script], { encoding: 'utf8', env: { ...environment, PREVIEW_LANES_ELIGIBLE: 'false', RESULT_WEBSITE_PREVIEW_BUILD: 'skipped', RESULT_WEBSITE_PREVIEW_DEPLOY: 'skipped', RESULT_WEBSITE_PREVIEW_E2E: 'skipped' } });
  assert.equal(fork.status, 0, fork.stdout + fork.stderr);
});

// The partition contract below checks exact lane ownership. Existing proof
// contracts still reject any conditional execution inside the selected lane.
function withoutLibraryLaneGuard(step) {
  assert.match(step, /^ {8}if: matrix\.lane == '(quality|native|packages)'(?: \|\| matrix\.lane == 'packages')?$/m);
  return step.replace(/^ {8}if: matrix\.lane == .+\n/m, '');
}

it('partitions every original Library step without changing its commands or dropping coverage', async () => {
  const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'library');
  assert.match(job, /lane: \[quality, native, packages\]/);
  assert.match(job, /fail-fast: false/);
  const fixture = JSON.parse(await readFile('scripts/fixtures/library-validation-steps.json', 'utf8'));
  const steps = job.split(/(?=^ {6}- )/m).slice(1);
  assert.equal(steps.length, fixture.steps.length + 2, 'only the foundation prerequisite and tarball verification are added');
  const packed = readNamedStep(job, 'Verify packed manifests and README install commands');
  assert.match(packed, /if: matrix\.lane == 'packages'/);
  assert.match(packed, /run: node scripts\/verify-release-versions\.mjs --packed$/m);
  const build = job.indexOf('npx nx run-many -t build --projects=$LIBS --configuration=production');
  assert.ok(build >= 0 && job.indexOf(packed) > build);
  for (const expected of fixture.steps) {
    const step = steps.find(step => step.trimStart().startsWith(expected.step + '\n'));
    assert.ok(step, expected.step);
    const guards = [...step.matchAll(/^ {8}if: (.+)$/gm)].map(match => match[1]);
    let normalized = step;
    if (expected.lanes.length < 3) {
      const condition = expected.lanes.map(lane => `matrix.lane == '${lane}'`).join(' || ');
      if (expected.step.includes('Upload native')) {
        assert.deepEqual(guards, [`always() && (${condition})`]);
        normalized = step.replace(`if: always() && (${condition})`, 'if: always()');
      } else {
        assert.deepEqual(guards, [condition], expected.step);
        normalized = step.replace(/^ {8}if: .+\n/m, '');
      }
    } else assert.equal(guards.length, 0, expected.step);
    assert.equal(createHash('sha256').update(normalized.trimEnd()).digest('hex'), expected.sha256, expected.step);
  }
  const prerequisite = readNamedStep(job, 'Build SDK packages for isolated validation');
  assert.match(prerequisite, /if: matrix.lane == 'native' \|\| matrix.lane == 'packages'/);
  assert.match(prerequisite, /run: npx nx run-many -t build --projects=\$FOUNDATIONS --parallel=2 --skip-nx-cache/);
  assert.ok(job.indexOf(prerequisite) < job.indexOf('Verify isolated backend runtimes and types'));
  assert.match(readNamedStep(job, 'Verify native owner with pinned Mastra service'), /if: matrix.lane == 'packages'/);
  assert.match(readNamedStep(job, 'Set up pinned Python for native approval proof'), /if: matrix.lane == 'native' \|\| matrix.lane == 'packages'/);
  assert.deepEqual(readJobNeeds(job), ['ci-scope']);
});

it('checks the packed release after building and before both npm publish paths', async () => {
  const { steps } = parseYaml(await readFile('.github/workflows/publish.yml', 'utf8')).jobs.publish;
  const build = steps.findIndex(step => step.run?.includes('nx run-many -t lint,test,build'));
  const check = steps.findIndex(step => step.run === 'node scripts/verify-release-versions.mjs --packed --tag "$RELEASE_TAG"');
  assert.ok(build >= 0 && check > build);
  assert.equal(steps[check].if, undefined);
  assert.equal(steps[check]['continue-on-error'], undefined);
  for (const name of ['Publish to npm', 'Publish to npm (dry run)']) {
    assert.ok(steps.findIndex(step => step.name === name) > check, name);
  }
});

it('runs the production copy gate through its minimal target while retaining the full Website suite', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const job = readJobBlock(workflow, 'website-production-checks');
  const step = readNamedStep(job, 'Public copy boundary (production build)');
  assert.match(step, /run: npx nx run website:public-copy --skip-nx-cache/);
  assert.doesNotMatch(step, /--grep|continue-on-error/);
  assert.match(step, /GROWTH_FORM_POLICY: growth_v1/);
  assert.match(readJobBlock(workflow, 'website-e2e'), /npx nx run website:e2e-\$\{\{ matrix.suite \}\} --skip-nx-cache/);
});

it('groups the complete Website suite by runtime dependencies and runs production checks independently', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const suite = readJobBlock(workflow, 'website-e2e');
  assert.match(suite, /suite: \[agents, ag-ui, chat, render\]/);
  // control-plane is split across shards; the divisor in the job name and the
  // run step must equal the number of shard entries, or tests go unrun.
  const shards = [...suite.matchAll(/^ {10}- \{ suite: control-plane, shard: (\d+) \}$/gm)].map(match => Number(match[1]));
  assert.deepEqual(shards, [1, 2, 3]);
  assert.equal([...suite.matchAll(/^ {10}- \{/gm)].length, shards.length, 'only control-plane is sharded');
  assert.ok(suite.includes(`format(' {0}/${shards.length}', matrix.shard)`));
  assert.ok(suite.includes(`--skip-nx-cache\${{ matrix.shard && format(' -- --shard={0}/${shards.length}', matrix.shard) || '' }}\n`));
  assert.match(suite, /fail-fast: false/);
  assert.match(suite, /npx nx run website:e2e-\$\{\{ matrix.suite \}\} --skip-nx-cache/);
  assert.doesNotMatch(suite, /Public copy boundary|Stage scroll verification|--grep/);
  const production = readJobBlock(workflow, 'website-production-checks');
  assert.deepEqual(readJobNeeds(production), ['ci-scope', 'library-package']);
  assert.match(readJobFieldBlock(production, 'if'), /needs\.ci-scope\.outputs\.website_e2e == 'true'/);
  assert.doesNotMatch(production, /setup-uv|prepare-.*fixture|nx e2e website/);
  assert.match(production, CHROMIUM_INSTALL_PATTERN);
});

it('delegates local public coverage only when its required deployed preview is eligible', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const local = readJobBlock(workflow, 'website-e2e');
  const flag = local.match(/WEBSITE_E2E_DEPLOYED_OWNER: \$\{\{ (.+) \}\}/);
  assert.ok(flag, 'local selection must explicitly identify its deployed owner');
  const preview = readJobFieldBlock(readJobBlock(workflow, 'website-preview-e2e'), 'if')
    .replace(/^ {4}if:\s*(?:>-)?/, '').trim();
  const evaluate = expression => Function('github', 'needs', `return (${expression.replace(/needs\.([a-z0-9-]+)\./g, (_, key) => `needs[${JSON.stringify(key)}].`)});`);
  for (const event of ['pull_request', 'merge_group', 'push', 'workflow_dispatch']) {
    for (const trusted of [true, false]) {
      for (const selected of [true, false]) {
        const github = {
          event_name: event, repository: 'owner/repo',
          event: event === 'pull_request' ? { pull_request: { head: { repo: { full_name: trusted ? 'owner/repo' : 'fork/repo' } } } } : {},
        };
        const needs = { 'ci-scope': { outputs: { website_e2e: String(selected) } } };
        // Merge-queue candidates keep complete local coverage: no preview runs there.
        const expected = selected && event === 'pull_request' && trusted;
        assert.equal(evaluate(flag[1])(github, needs), expected, `${event}/${trusted}/${selected}`);
        assert.equal(evaluate(preview)(github, needs), expected, 'local ownership and preview eligibility must agree');
      }
    }
  }
});

it('requires reusable consumer isolation checks and owns preparation for the complete local run', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  assert.match(readNamedStep(readJobBlock(workflow, 'ci-guards'), 'Test CI scope classifier'), /scripts\/react-cockpit\/consumer-preparation\.spec\.mjs/);
  const step = readNamedStep(readJobBlock(workflow, 'website-e2e'), 'Run local Website suite');
  assert.match(step, /preparation=\$\(mktemp -d\)/);
  assert.match(step, /trap 'kill "\$sampler" 2>\/dev\/null; rm -rf "\$preparation"' EXIT/);
  assert.match(step, /export WEBSITE_RUNTIME_PREPARATION="\$preparation"/);
  assert.match(step, /npx nx run website:e2e-\$\{\{ matrix.suite \}\} --skip-nx-cache/);
});

it('samples Website runner resources during the local suite and always reports them', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const job = readJobBlock(workflow, 'website-e2e');
  const step = readNamedStep(job, 'Run local Website suite');
  assert.match(step, /scripts\/website-e2e-resources\.sh sample "\$RUNNER_TEMP\/website-e2e-resources\.log" &\n\s+sampler=\$!/);
  assert.ok(step.indexOf('sampler=$!') < step.indexOf('npx nx run website:e2e-'), 'sampling starts before the suite');
  const report = readNamedStep(job, 'Report Website runner resources');
  assert.match(report, /if: always\(\)/);
  assert.match(report, /scripts\/website-e2e-resources\.sh report "\$RUNNER_TEMP\/website-e2e-resources\.log"/);
  assert.ok(job.indexOf('Run local Website suite') < job.indexOf('Report Website runner resources'));
});

it('summarises Website runner resource samples without failing the job', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'website-resources-'));
  try {
    const log = join(directory, 'resources.log');
    await writeFile(log, [
      '=== 2026-11-15T07:30:20Z',
      'mem total_mb=15984 avail_mb=4000 swap_used_mb=10 psi_some10=0.00 psi_full10=0.00 load="3 3 3" website="200 0.010s"',
      'ps 4100 4000 Sl 5120MB 80.0% 300s next-server (v16.2.12)',
      '=== 2026-11-15T07:30:35Z',
      'mem total_mb=15984 avail_mb=300 swap_used_mb=3900 psi_some10=40.00 psi_full10=22.50 load="9 5 3" website="000 5.001s"',
      'ps 4100 4000 Rl 9120MB 99.0% 315s next-server (v16.2.12)',
      'stuck website probe status=000',
      'stuck State: R (running)',
      '',
    ].join('\n'));
    const run = spawnSync('bash', ['scripts/website-e2e-resources.sh', 'report', log], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /\(2 samples\)/);
    assert.match(run.stdout, /lowest MemAvailable: 300 MB of 15984 MB at 2026-11-15T07:30:35Z/);
    assert.match(run.stdout, /highest swap used: 3900 MB/);
    assert.match(run.stdout, /highest memory pressure \(full avg10\): 22\.5/);
    assert.match(run.stdout, /website probe failures: 1, first at 2026-11-15T07:30:35Z/);
    assert.match(run.stdout, /9120 MB at 2026-11-15T07:30:35Z: next-server \(v16\.2\.12\)/);
    assert.match(run.stdout, /stuck State: R \(running\)/);
    const empty = spawnSync('bash', ['scripts/website-e2e-resources.sh', 'report', join(directory, 'missing.log')], { encoding: 'utf8' });
    assert.equal(empty.status, 0, empty.stderr);
    assert.match(empty.stdout, /No resource samples were recorded/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

it('bounds Angular startup only in Website control-plane CI and exercises lifecycle cleanup', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  assert.match(readNamedStep(readJobBlock(workflow, 'ci-guards'), 'Test CI scope classifier'), /scripts\/website-angular-startup\.spec\.mjs/);
  assert.match(await readFile('scripts/vite.config.mts', 'utf8'), /'website-angular-startup\.spec\.mjs'/);
  const step = readNamedStep(readJobBlock(workflow, 'website-e2e'), 'Run local Website suite');
  assert.match(step, /WEBSITE_ANGULAR_STARTUP: \$\{\{ matrix\.suite == 'control-plane' && '2' \|\| '' \}\}/);
});

it('runs the PostHog tool specs on every CI run and treats their own files as PostHog changes', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  // The specs read the website, the cockpit and the libraries, so they run
  // in the job no scope can skip.
  const guards = readJobBlock(workflow, 'ci-guards');
  assert.doesNotMatch(guards, /^    if:/m);
  assert.match(
    readNamedStep(guards, 'Test PostHog taxonomy and telemetry contracts'),
    /npx nx run posthog-tools:test/
  );
  const filter = readNamedStep(
    readJobBlock(workflow, 'posthog-sync-plan'),
    'Detect PostHog-relevant changes'
  ).match(/grep -E '([^']+)'/)?.[1];
  assert.ok(filter);
  const relevant = new RegExp(filter);
  for (const file of [
    'tools/posthog/sync.ts',
    'tools/posthog/dashboards/activation.json',
    'docs/gtm/taxonomy.md',
    'package.json',
  ])
    assert.match(file, relevant);
  for (const file of ['libs/x/tools/posthog/sync.ts', 'apps/website/package.json'])
    assert.doesNotMatch(file, relevant);
});

it('bounds Agents startup in its own CI lane with explicit Node test registration and runner capacity', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  assert.match(readNamedStep(readJobBlock(workflow, 'ci-guards'), 'Test CI scope classifier'), /scripts\/website-agents-startup\.spec\.mjs/);
  assert.match(await readFile('scripts/vite.config.mts', 'utf8'), /'website-agents-startup\.spec\.mjs'/);
  const job = readJobBlock(workflow, 'website-e2e');
  assert.match(readNamedStep(job, 'Run local Website suite'), /WEBSITE_AGENTS_STARTUP: \$\{\{ matrix\.suite == 'agents' && '2' \|\| '' \}\}/);
  const capacity = readNamedStep(job, 'Record Website runner capacity');
  for (const api of ['availableParallelism', 'cpus', 'totalmem', 'process.version']) assert.ok(capacity.includes(api), api);
  assert.ok(job.indexOf('Record Website runner capacity') < job.indexOf('- run: npm ci'));
});

it('uses the explicit Chromium installation for every CI Nx browser invocation', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const invocations = [...workflow.matchAll(/^.*\bnpx nx e2e .+$/gm)];
  assert.ok(invocations.length > 0);
  for (const [line] of invocations) assert.match(line, /--skipInstall\b/);
});

it('requires all parallel native and Website production proofs before PR success or deployment', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const gate = readJobBlock(workflow, 'required-pr-checks');
  const step = readNamedStep(gate, 'Verify scoped CI jobs');
  const script = readStepRunBlock(step);
  const environment = { ...process.env, PREVIEW_LANES_ELIGIBLE: 'false' };
  for (const [, key] of step.matchAll(/^ {10}((?:RESULT|SCOPE)_[A-Z0-9_]+):/gm)) {
    environment[key] = key.startsWith('RESULT_') ? 'skipped' : 'false';
  }
  environment.RESULT_CI_SCOPE = 'success';
  environment.RESULT_CI_GUARDS = 'success';
  for (const [job, resultKey, scopeKey, otherResults] of [
    ['native-conversation', 'RESULT_NATIVE_CONVERSATION', 'SCOPE_LIBRARY', { RESULT_LIBRARY: 'success' }],
    ['native-conversation', 'RESULT_NATIVE_CONVERSATION', 'SCOPE_ANGULAR_COMPATIBILITY', { RESULT_LIBRARY: 'success', RESULT_LIBRARY_PACKAGE: 'success', RESULT_ANGULAR_COMPATIBILITY: 'success' }],
    ['website-production-checks', 'RESULT_WEBSITE_PRODUCTION', 'SCOPE_WEBSITE_E2E', { RESULT_WEBSITE_E2E: 'success' }],
  ]) {
    for (const owner of ['required-pr-checks', 'deploy']) assert.ok(readJobNeeds(readJobBlock(workflow, owner)).includes(job), `${owner} requires ${job}`);
    assert.match(step, new RegExp(`${resultKey}: \\$\\{\\{ needs\\.${job}\\.result \\}\\}`));
    for (const result of ['success', 'failure', 'cancelled', 'skipped']) {
      const run = spawnSync('bash', ['-c', script], { encoding: 'utf8', env: { ...environment, ...otherResults, [scopeKey]: 'true', [resultKey]: result } });
      assert.equal(run.status, result === 'success' ? 0 : 1, `${job}: ${result}\n${run.stderr}\n${run.stdout}`);
    }
  }
});

it('requires Library validation and its independent package producer for compatibility-only changes', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const step = readNamedStep(readJobBlock(workflow, 'required-pr-checks'), 'Verify scoped CI jobs');
  const environment = { ...process.env, PREVIEW_LANES_ELIGIBLE: 'false' };
  for (const [, key] of step.matchAll(/^ {10}((?:RESULT|SCOPE)_[A-Z0-9_]+):/gm)) {
    environment[key] = key.startsWith('RESULT_') ? 'skipped' : 'false';
  }
  Object.assign(environment, {
    RESULT_CI_SCOPE: 'success', RESULT_CI_GUARDS: 'success', SCOPE_ANGULAR_COMPATIBILITY: 'true',
    RESULT_LIBRARY: 'success', RESULT_LIBRARY_PACKAGE: 'success',
    RESULT_NATIVE_CONVERSATION: 'success', RESULT_ANGULAR_COMPATIBILITY: 'success',
  });
  const script = readStepRunBlock(step);
  for (const key of ['RESULT_LIBRARY', 'RESULT_LIBRARY_PACKAGE', 'RESULT_ANGULAR_COMPATIBILITY']) {
    for (const result of ['success', 'failure', 'cancelled', 'skipped']) {
      const run = spawnSync('bash', ['-c', script], { encoding: 'utf8', env: { ...environment, [key]: result } });
      assert.equal(run.status, result === 'success' ? 0 : 1, `${key}=${result}: ${run.stdout}\n${run.stderr}`);
    }
  }
  for (const owner of ['required-pr-checks', 'deploy']) {
    assert.ok(readJobNeeds(readJobBlock(workflow, owner)).includes('library-package'), owner);
  }
  assert.match(step, /RESULT_LIBRARY_PACKAGE: \$\{\{ needs.library-package.result \}\}/);
});

it('runs every Vercel invocation from the audited tool lock', async () => {
  const workflow = withoutYamlCommentLines(await readFile('.github/workflows/ci.yml', 'utf8'));
  const manifest = JSON.parse(await readFile('tools/cli/vercel/package.json', 'utf8'));
  assert.equal(manifest.dependencies.vercel, '64.2.0');
  assert.equal(manifest.dependencies['@types/estree'], '1.0.8');
  assert.doesNotMatch(workflow, /(?:npx|npm exec).*\bvercel\b/);
  let count = 0;
  for (const name of ['website-preview-deploy', 'website-preview-e2e', 'deploy', 'demo-deploy', 'ag-ui-demo-deploy']) {
    const job = readJobBlock(workflow, name);
    const commands = [...job.matchAll(/(?:^\s+|run: |\$\(|8m )vercel (?:pull|build|deploy|inspect|alias|promote)\b/gm)];
    const setup = job.indexOf('bash tools/cli/setup.sh vercel >> "$GITHUB_PATH"');
    assert.ok(setup >= 0 && setup < commands[0]?.index, name);
    count += commands.length;
  }
  assert.equal(count, 19);
});

it('partitions preview builds without weakening provenance or production assembly', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const build = readJobBlock(workflow, 'website-preview-build');
  const preview = readJobBlock(workflow, 'website-preview-e2e');
  assert.deepEqual(readJobNeeds(build), ['ci-scope']);
  assert.deepEqual(readJobNeeds(preview), ['ci-scope', 'website-preview-build', 'website-preview-deploy']);
  assert.equal(readJobFieldBlock(build, 'if'), readJobFieldBlock(preview, 'if'));
  assert.match(build, /shard: \[1, 2, 3, 4\]/);
  assert.match(build, /fail-fast: false/);
  for (const name of ['Derive deterministic preview aliases', 'Require preview bypass secrets']) {
    assert.equal(readNamedStep(build, name), readNamedStep(preview, name));
  }
  const compile = readNamedStep(build, 'Build preview example shard');
  assert.match(compile, /npx tsx scripts\/build-example-shard.ts \$\{\{ matrix.shard \}\}/);
  assert.match(compile, /RUNTIME_PARENT_PREVIEW_ORIGINS: https:\/\/\$\{\{ steps.aliases.outputs.website \}\}/);
  assert.ok(build.indexOf('Require preview bypass secrets') < build.indexOf('Build preview example shard'));
  assert.match(build, /python-version: '3.12'/);
  const upload = readNamedStep(build, 'Upload preview example shard');
  assert.match(upload, /name: website-preview-examples-\$\{\{ matrix.shard \}\}/);
  assert.match(upload, /overwrite: true/, 'reruns can replace their own same-run shard snapshot');
  assert.match(upload, /path: \|\s+dist\/cockpit\s+output\/website-preview-builds/);
  assert.match(upload, /include-hidden-files: true/);
  assert.match(upload, /if-no-files-found: error/);
  assert.doesNotMatch(build, /continue-on-error|if: always\(\)/);
  const download = readNamedStep(preview, 'Download preview example builds');
  assert.match(download, /pattern: website-preview-examples-\*/);
  assert.match(download, /path: output\/website-preview-downloads/);
  assert.match(download, /merge-multiple: false/);
  assert.doesNotMatch(download, /run-id:|repository:/);
  assert.match(readNamedStep(preview, 'Build and assemble Angular examples for the preview'), /npx tsx scripts\/assemble-examples.ts --skip-build --build-artifacts=output\/website-preview-downloads/);
  assert.doesNotMatch(readNamedStep(readJobBlock(workflow, 'deploy'), 'Build and assemble Angular examples'), /--skip-build|--build-artifacts/);
});

for (const jobName of ['deploy', 'ag-ui-demo-deploy', 'website-preview-e2e']) {
  it(`keeps Python setup without saving an empty uv cache in ${jobName}`, async () => {
    const { jobs } = parseYaml(await readFile('.github/workflows/ci.yml', 'utf8'));
    const setup = jobs[jobName].steps.find(step => step.uses?.startsWith('astral-sh/setup-uv@'));
    assert.equal(setup?.with?.['python-version'], '3.12');
    assert.equal(setup.with['enable-cache'], false);
  });
}

it('does not save an unused uv package cache for Website example build shards', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const job = readJobBlock(workflow, 'website-preview-build');
  const setups = job.split(/^ {6}- /m).filter((step) => /uses: astral-sh\/setup-uv@/.test(step));
  assert.equal(setups.length, 1, 'preserve Python setup for every build shard');
  const [setup] = setups;
  assert.match(setup, /uses: astral-sh\/setup-uv@cec208311dfd045dd5311c1add060b2062131d57/);
  assert.match(setup, /python-version: ['"]3\.12['"]/);
  assert.match(setup, /^ {10}enable-cache: false\s*$/m,
    'frontend build shards do not populate the setup-uv action package cache');
  assert.doesNotMatch(setup, /ignore-nothing-to-cache|continue-on-error/);
});

it('requires every preview build shard before scoped PR success and preserves fork skips', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const gate = readJobBlock(workflow, 'required-pr-checks');
  const step = readNamedStep(gate, 'Verify scoped CI jobs');
  const script = readStepRunBlock(step);
  const environment = { ...process.env };
  for (const [, key] of step.matchAll(/^ {10}((?:RESULT|SCOPE)_[A-Z0-9_]+):/gm)) environment[key] = key.startsWith('RESULT_') ? 'skipped' : 'false';
  Object.assign(environment, { RESULT_CI_SCOPE: 'success', RESULT_CI_GUARDS: 'success', SCOPE_WEBSITE_E2E: 'true', RESULT_WEBSITE_E2E: 'success', RESULT_WEBSITE_PRODUCTION: 'success', RESULT_WEBSITE_PREVIEW_DEPLOY: 'success', RESULT_WEBSITE_PREVIEW_E2E: 'success' });
  for (const key of ['RESULT_WEBSITE_PREVIEW_BUILD', 'RESULT_WEBSITE_PREVIEW_DEPLOY', 'RESULT_WEBSITE_PREVIEW_E2E']) {
    for (const result of ['success', 'failure', 'cancelled', 'skipped']) {
      const run = spawnSync('bash', ['-c', script], { encoding: 'utf8', env: { ...environment, RESULT_WEBSITE_PREVIEW_BUILD: 'success', PREVIEW_LANES_ELIGIBLE: 'true', [key]: result } });
      assert.equal(run.status, result === 'success' ? 0 : 1, `${key}/${result}: ${run.stdout}\n${run.stderr}`);
    }
  }
  const fork = spawnSync('bash', ['-c', script], { encoding: 'utf8', env: { ...environment, PREVIEW_LANES_ELIGIBLE: 'false', RESULT_WEBSITE_PREVIEW_BUILD: 'skipped', RESULT_WEBSITE_PREVIEW_DEPLOY: 'skipped', RESULT_WEBSITE_PREVIEW_E2E: 'skipped' } });
  assert.equal(fork.status, 0, fork.stdout + fork.stderr);
  assert.ok(readJobNeeds(gate).includes('website-preview-build'));
  assert.match(step, /RESULT_WEBSITE_PREVIEW_BUILD: \$\{\{ needs.website-preview-build.result \}\}/);
});

it('runs the MAF React e2e on aimock + the real server, with no fixture preparation step', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const scope = readNamedStep(readJobBlock(workflow, 'ci-guards'), 'Test CI scope classifier');
  assert.ok(scope.includes('scripts/react-cockpit/runtimes-microsoft-agent-framework-configuration.spec.mjs'));
  assert.doesNotMatch(workflow, /native-maf|cockpit-runtimes-microsoft-agent-framework-react:prepare-fixture/);
});

it('runs the Strands React e2e on aimock + the real server, with no fixture preparation step', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const scope = readNamedStep(readJobBlock(workflow, 'ci-guards'), 'Test CI scope classifier');
  assert.ok(scope.includes('scripts/react-cockpit/runtimes-aws-strands-configuration.spec.mjs'));
  assert.doesNotMatch(workflow, /native-strands|cockpit-runtimes-aws-strands-react:prepare-fixture/);
});

it('bounds the Website promotion budget without changing other deploy budgets', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  assert.match(readJobBlock(workflow, 'deploy'), /timeout-minutes: 45/);
});

it('installs pinned Python before local fixture preparation and preview assembly', async () => {
  const website = JSON.parse(await readFile('apps/website/project.json', 'utf8'));
  for (const name of ['cockpit-ag-ui-a2ui-react']) {
    assert.ok(website.targets.e2e.dependsOn.some((dependency) =>
      dependency.target === 'prepare-fixture' && dependency.projects.includes(name)
    ), `the legacy full local suite retains its native fixture proof for ${name}`);
  }

  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const websiteCallers = [
    ['deploy', 'Set up Python for Website fixture prerequisites', 'npx nx run website:deployed-e2e'],
    ['website-preview-e2e', 'Set up Python for Website fixture prerequisites', 'npx nx run website:deployed-e2e'],
    ['website-e2e', 'Prepare frozen dashboard browser producer', 'npx nx run website:e2e-'],
  ];
  const discoveredWebsiteCallers = [...withoutYamlCommentLines(workflow).matchAll(/^ {2}([A-Za-z0-9_-]+):\s*$/gm)]
    .map((match) => match[1])
    .filter((jobName) => /\bnpx\s+nx\s+run\s+website:(?:e2e-|deployed-e2e)/.test(readJobBlock(workflow, jobName)));
  assert.deepEqual(discoveredWebsiteCallers.sort(), websiteCallers.map(([jobName]) => jobName).sort(),
    'every Website Nx e2e caller must have pinned Python prerequisite coverage');

  for (const [jobName, setupName, command] of [
    ...websiteCallers,
    ['cockpit-e2e', 'Install uv', 'npx nx run cockpit-chat-debug-python:test'],
  ]) {
    const job = readJobBlock(workflow, jobName);
    assert.ok(job.includes(`- name: ${setupName}`), `${jobName} must install pinned Python with step ${setupName}`);
    const setup = readNamedStep(job, setupName);
    assert.match(setup, /uses: astral-sh\/setup-uv@cec208311dfd045dd5311c1add060b2062131d57(?:\s|$)/);
    assert.match(setup, /python-version: ['"]3\.12['"]/);
    assert.doesNotMatch(setup, /if:|continue-on-error/);
    const invocation = job.indexOf(command);
    assert.ok(invocation >= 0, `expected ${jobName} to invoke ${command}`);
    assert.ok(job.indexOf(setup) + setup.length <= invocation,
      `${jobName} must install uv and Python before Nx executes fixture prerequisites`);
    if (jobName === 'deploy') {
      const firstNpmOrNx = /\b(?:npm|npx\s+nx)\s/.exec(job);
      assert.ok(firstNpmOrNx && job.indexOf(setup) + setup.length <= firstNpmOrNx.index,
        'deploy must install uv and Python before any npm or Nx command');
    }
  }
});

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function withoutYamlCommentLines(text) {
  return text
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');
}

function readJobBlock(workflow, jobName) {
  const uncommented = withoutYamlCommentLines(workflow);
  const jobPattern = new RegExp(`^ {2}${escapeRegExp(jobName)}:\\s*$`, 'm');
  const jobMatch = jobPattern.exec(uncommented);

  assert.ok(jobMatch, `expected workflow job ${jobName}`);

  const jobStart = jobMatch.index;
  const afterHeader = jobStart + jobMatch[0].length;
  const remaining = uncommented.slice(afterHeader);
  const nextJob = /^ {2}[A-Za-z0-9_-]+:\s*$/m.exec(remaining);
  const jobEnd = nextJob ? afterHeader + nextJob.index : uncommented.length;

  return uncommented.slice(jobStart, jobEnd);
}

function readJobFieldBlock(job, fieldName) {
  const lines = withoutYamlCommentLines(job).split('\n');
  const fieldPattern = new RegExp(
    `^ {4}${escapeRegExp(fieldName)}:(?:\\s+.*)?$`
  );
  const fieldIndex = lines.findIndex((line) => fieldPattern.test(line));

  assert.notEqual(fieldIndex, -1, `expected job field ${fieldName}`);

  const fieldLines = [lines[fieldIndex]];
  for (const line of lines.slice(fieldIndex + 1)) {
    if (/^ {4}[A-Za-z0-9_-]+:/.test(line)) break;
    if (line.trim()) fieldLines.push(line);
  }
  return fieldLines.join('\n');
}

function readJobNeeds(job) {
  const needsBlock = readJobFieldBlock(job, 'needs');
  const [header, ...listLines] = needsBlock.split('\n');
  const inlineValue = header.replace(/^ {4}needs:\s*/, '').trim();

  if (inlineValue.startsWith('[') && inlineValue.endsWith(']')) {
    return inlineValue
      .slice(1, -1)
      .split(',')
      .map((value) => value.trim().replace(/^['"]|['"]$/g, ''))
      .filter(Boolean);
  }
  if (inlineValue) {
    return [inlineValue.replace(/\s+#.*$/, '').replace(/^['"]|['"]$/g, '')];
  }
  return listLines
    .map((line) => /^ {6}-\s+([^\s#]+)/.exec(line)?.[1])
    .filter(Boolean);
}

function readNamedStep(job, name) {
  const marker = `      - name: ${name}`;
  const start = job.indexOf(marker);
  assert.notEqual(start, -1, `expected workflow step ${name}`);
  const afterStart = job.slice(start + marker.length);
  const nextStep = /^ {6}- /m.exec(afterStart);
  const end = nextStep ? start + marker.length + nextStep.index : job.length;
  return job.slice(start, end);
}

it('pins each deployment base image by digest', async () => {
  const files = spawnSync('git', ['ls-files', '-z', '*Dockerfile*'], { encoding: 'utf8' });
  assert.equal(files.status, 0, files.stderr);
  assert.ok(files.stdout.includes('deployments/company-scraper/Dockerfile'));
  for (const file of files.stdout.split('\0').filter(Boolean)) {
    const stages = new Set();
    const dockerfile = await readFile(file, 'utf8');
    const from = /^[ \t]*FROM\s+(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+(\S+))?/gim;
    const bases = [...dockerfile.matchAll(from)];
    assert.ok(bases.length, file);
    for (const [, image, stage] of bases) {
      if (!stages.has(image)) assert.match(image, /@sha256:[0-9a-f]{64}$/, file);
      if (stage) stages.add(stage);
    }
  }
});

const pinnedPostgresImage =
  'public.ecr.aws/docker/library/postgres@sha256:e7642ac3e515e24afb33f63eb6a21f3326e4c0ae6110129f5ef206ee48502c93';
const pinnedPostgresMirror =
  'docker.io/library/postgres@sha256:e7642ac3e515e24afb33f63eb6a21f3326e4c0ae6110129f5ef206ee48502c93';

function readStepRunBlock(step) {
  const match = /^ {8}run: \|\n((?:(?: {10}[^\n]*|)\n?)+)/m.exec(step);
  assert.ok(match, 'expected a workflow shell run block');
  return match[1].replace(/^ {10}/gm, '').trimEnd();
}

function expectedPostgresBuild(image) {
  return ['build', '-t', 'postgres:16', '-',
    `FROM ${image}\nRUN apk upgrade --no-cache && rm /usr/local/bin/gosu\nUSER postgres\n`];
}

async function runPostgresPreparation(failingCommand, failedPullImages = []) {
  const script = 'scripts/prepare-postgres-image.sh';
  const directory = await mkdtemp(join(tmpdir(), 'ci-postgres-preparation-'));
  const log = join(directory, 'docker-arguments.jsonl');
  try {
    // Only the Docker command boundary is replaced; Bash executes the production block.
    const docker = join(directory, 'docker');
    await writeFile(docker, `#!${process.execPath}\n` +
      `const { appendFileSync } = require('node:fs');\n` +
      `const args = process.argv.slice(2);\n` +
      `if (args[0] === 'build') args.push(require('node:fs').readFileSync(0, 'utf8'));\n` +
      `appendFileSync(process.env.DOCKER_ARGUMENT_LOG, JSON.stringify(args) + '\\n');\n` +
      `if (args[0] === process.env.FAIL_DOCKER_COMMAND || (args[0] === 'pull' && JSON.parse(process.env.FAIL_DOCKER_PULL_IMAGES).includes(args[1]))) process.exit(args[0] === 'pull' ? 41 : 42);\n`);
    await chmod(docker, 0o755);
    const result = spawnSync('/bin/bash', [script], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: directory,
        DOCKER_ARGUMENT_LOG: log,
        FAIL_DOCKER_COMMAND: failingCommand ?? '',
        FAIL_DOCKER_PULL_IMAGES: JSON.stringify(failedPullImages),
      },
    });
    assert.ifError(result.error);
    const calls = (await readFile(log, 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
    return { result, calls };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

describe('CI workflow', () => {
  it('generates API docs through Nx instead of committing them', async () => {
    const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'website');
    assert.doesNotMatch(job, /commit-staged-via-api|content\/api|website:generate-api-docs/,
      'generated API docs churn in every PR and make queued PRs conflict');
    const project = JSON.parse(await readFile('apps/website/project.json', 'utf8'));
    for (const target of ['lint', 'test', 'dev', 'serve', 'package-content'])
      assert.ok(project.targets[target].dependsOn.includes('generate-api-docs'),
        `website:${target} must regenerate the API reference it reads`);
    assert.match(await readFile('.gitignore', 'utf8'), /^apps\/website\/content\/api\/$/m);
    const tracked = spawnSync('git', ['ls-files', 'apps/website/content/api'], { encoding: 'utf8' });
    assert.equal(tracked.stdout, '', 'generated API docs must not be committed');
  });

  it('reports react-parity baseline drift without failing the Library lane', async () => {
    const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'library');
    assert.match(job, /node scripts\/react-parity\/inventory\.mjs --check --drift warn\n/);
  });

  it('requires unconditional pinned PostgreSQL preparation immediately before the real durable tool verifier', async () => {
    const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'library');
    const prepare = readNamedStep(job, 'Prepare pinned PostgreSQL integration image');
    const verify = readNamedStep(job, 'Verify durable tool ownership and PostgreSQL migration');
    assert.equal((job.match(/- name: Prepare pinned PostgreSQL integration image/g) ?? []).length, 1);
    assert.equal(pinnedPostgresMirror.split('@')[1], pinnedPostgresImage.split('@')[1]);
    assert.equal(withoutLibraryLaneGuard(prepare).trimEnd(),
      '      - name: Prepare pinned PostgreSQL integration image\n' +
      '        run: bash scripts/prepare-postgres-image.sh');
    assert.equal(job.slice(job.indexOf(prepare) + prepare.length).trimStart().startsWith(verify.trimStart()), true,
      'the real verifier must be the next GitHub step after successful preparation');
    for (const step of [prepare, verify]) {
      assert.doesNotMatch(withoutLibraryLaneGuard(step), /if:|continue-on-error|\|\|\s*true|set\s+\+e|secrets\.|credentials|docker login/);
    }
    assert.equal(withoutLibraryLaneGuard(verify).trimEnd(), '      - name: Verify durable tool ownership and PostgreSQL migration\n' +
      '        run: node node_modules/tsx/dist/cli.mjs --tsconfig tsconfig.base.json scripts/react-parity/verify-tool-claims.ts');
    const source = await readFile('scripts/react-parity/verify-tool-claims.ts', 'utf8');
    assert.match(source, /'--network',\s*'none'/);
    assert.match(source, /'postgres:16'/);
    assert.match(source, /await migrationScenario\(\)/);
  });

  it('executes the production PostgreSQL preparation block with exactly the pinned pull and local build', async () => {
    const { result, calls } = await runPostgresPreparation();
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(calls, [['pull', pinnedPostgresImage], expectedPostgresBuild(pinnedPostgresImage)]);
  });

  it('uses the identical pinned mirror only after the primary pull fails', async () => {
    const { result, calls } = await runPostgresPreparation(undefined, [pinnedPostgresImage]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(calls, [
      ['pull', pinnedPostgresImage],
      ['pull', pinnedPostgresMirror],
      expectedPostgresBuild(pinnedPostgresMirror),
    ]);
  });

  it('stops before building when both pinned registry pulls fail', async () => {
    const { result, calls } = await runPostgresPreparation('pull');
    assert.equal(result.status, 41, result.stderr);
    assert.deepEqual(calls, [['pull', pinnedPostgresImage], ['pull', pinnedPostgresMirror]]);
  });

  it('fails without a mirror pull when building from the primary image fails', async () => {
    const { result, calls } = await runPostgresPreparation('build');
    assert.equal(result.status, 42, result.stderr);
    assert.deepEqual(calls, [['pull', pinnedPostgresImage], expectedPostgresBuild(pinnedPostgresImage)]);
  });

  it('fails without another pull when building from the fallback image fails', async () => {
    const { result, calls } = await runPostgresPreparation('build', [pinnedPostgresImage]);
    assert.equal(result.status, 42, result.stderr);
    assert.deepEqual(calls, [
      ['pull', pinnedPostgresImage],
      ['pull', pinnedPostgresMirror],
      expectedPostgresBuild(pinnedPostgresMirror),
    ]);
  });

  it('runs both graph streaming regressions with locked Python before cockpit smoke can pass', async () => {
    const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'cockpit-smoke');
    const setup = readNamedStep(job, 'Set up Python for graph streaming regressions');
    assert.match(setup, /uses: astral-sh\/setup-uv@cec208311dfd045dd5311c1add060b2062131d57/);
    assert.match(setup, /python-version: ['"]3\.12['"]/);
    assert.ok(job.indexOf(setup) < job.indexOf('npx nx run-many -t smoke'));
    assert.doesNotMatch(setup, /continue-on-error|\|\|\s*true|if:/);
    for (const topic of ['interrupts', 'memory']) {
      const project = JSON.parse(await readFile(`cockpit/langgraph/${topic}/python/project.json`, 'utf8'));
      const smoke = project.targets.smoke;
      assert.equal(smoke.cache, false);
      assert.equal(smoke.options.cwd, `cockpit/langgraph/${topic}/python`);
      assert.equal(smoke.options.parallel, false);
      assert.equal(smoke.options.commands.length, 2);
      assert.match(smoke.options.commands[0], /npx tsx -e/);
      assert.equal(smoke.options.commands[1], 'uv run --frozen --python 3.12 python -m unittest discover -s tests');
      assert.match(job, new RegExp(`cockpit-langgraph-${topic}-python`));
    }
  });
  it('requires one sequential native trip summary provider proof with the existing pinned Python setup', async () => {
    const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'library');
    const setup = readNamedStep(job, 'Set up pinned Python for native approval proof');
    const approval = readNamedStep(job, 'Verify native approval with canonical provider');
    const summary = readNamedStep(job, 'Verify native trip summary with canonical provider');
    assert.match(summary, /^ {8}timeout-minutes: 10\s*$/m);
    assert.match(summary, /run: npx nx run native-conversation-react:summary-provider-test\s*$/);
    assert.equal((job.match(/native-conversation-\w+:summary-provider-test/g) ?? []).length, 1);
    assert.equal((job.match(/uses: astral-sh\/setup-uv@/g) ?? []).length, 1);
    assert.ok(job.indexOf(summary) > job.indexOf(approval));
    assert.ok(job.indexOf(approval) > job.indexOf(setup));
    assert.ok(job.indexOf(setup) > job.indexOf('npx nx run ag-ui:runtime-type-tests'));
    assert.doesNotMatch(withoutLibraryLaneGuard(summary), /continue-on-error|\|\|\s*true|set\s+\+e|if:|--grep|--test-name-pattern|&\s*$/m);
  });
  it('requires one pinned Python canonical native approval proof after runtime prerequisites', async () => {
    const job = readJobBlock(
      await readFile('.github/workflows/ci.yml', 'utf8'),
      'library'
    );
    const setup = readNamedStep(
      job,
      'Set up pinned Python for native approval proof'
    );
    const proof = readNamedStep(
      job,
      'Verify native approval with canonical provider'
    );
    assert.match(
      setup,
      /uses: astral-sh\/setup-uv@cec208311dfd045dd5311c1add060b2062131d57/
    );
    assert.match(setup, /python-version: ['"]3\.12['"]/);
    assert.match(
      setup,
      /^ {10}enable-cache: false\s*$/m,
      'isolated provider children do not populate the setup-uv action cache'
    );
    assert.match(proof, /timeout-minutes: 10/);
    assert.match(
      proof,
      /run: npx nx run native-conversation-react:provider-test\s*$/
    );
    assert.equal(
      (job.match(/native-conversation-\w+:provider-test/g) ?? []).length,
      1
    );
    assert.ok(
      job.indexOf(setup) > job.indexOf('npx nx run ag-ui:runtime-type-tests')
    );
    assert.ok(job.indexOf(proof) > job.indexOf(setup));
    for (const step of [setup, proof])
      assert.doesNotMatch(withoutLibraryLaneGuard(step), /continue-on-error|\|\|\s*true|set\s+\+e|if:/);
  });
  it('runs import-safe native example tooling after installation and before foundation builds', async () => {
    const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'library');
    const step = readNamedStep(job, 'Verify native conversation tooling');
    assert.match(step, /run: npx nx run native-conversation-react:tooling-test\s*$/);
    assert.ok(job.indexOf(step) > job.indexOf('- run: npm ci'));
    assert.ok(job.indexOf(step) < job.indexOf('Build and validate Angular and React packages'));
    assert.doesNotMatch(withoutLibraryLaneGuard(step), /continue-on-error|\|\|\s*true|set\s+\+e|if:/);
    assert.equal((job.match(/npx nx run native-conversation-\w+:tooling-test/g) ?? []).length, 1, 'shared tooling runs once');
    for (const framework of ['react', 'angular']) {
      const project = JSON.parse(await readFile(`examples/chat/native/${framework}/project.json`, 'utf8'));
      assert.equal(project.targets['tooling-test'].options.command, 'node --import tsx --test --test-concurrency=2 examples/chat/native/tooling/*.spec.mjs');
    }
  });
  it('requires native example coverage with one actual production verification CLI after builds and Chromium', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const job = readJobBlock(workflow, 'native-conversation');
    const step = readNamedStep(job, 'Verify native conversation example');
    assert.deepEqual(readJobNeeds(job), ['ci-scope']);
    assert.match(job, /framework: \[react, angular\]/);
    assert.match(job, /fail-fast: false/);
    assert.match(step, /npx nx e2e "native-conversation-\$\{\{ matrix.framework \}\}" --skipInstall/);
    assert.doesNotMatch(step, /node examples\/chat\/native\/tooling\/verify\.mjs/, 'the production E2E case owns the full CLI verification');
    const production = await readFile('examples/chat/native/e2e/production.spec.ts', 'utf8');
    assert.match(production, /execFileSync\(process\.execPath,/);
    assert.match(production, /tooling\/verify\.mjs/);
    assert.match(production, /`--framework=\$\{framework\}`/);
    assert.match(production, /'--retain',\s*directory/);
    assert.match(production, /readVerification\(directory\)/);
    assert.doesNotMatch(production, /buildConsumer|captureVerification|runBrowserProofs/, 'the production case must not duplicate the CLI build or browser proofs');
    for (const prerequisite of [
      'run-many -t build --projects=core,content,angular,react,langgraph,ag-ui,a2ui,telemetry,middleware',
      CHROMIUM_INSTALL,
    ]) assert.ok(job.indexOf(prerequisite) >= 0 && job.indexOf(step) > job.indexOf(prerequisite));
    assert.doesNotMatch(step, /continue-on-error|\|\|\s*true|set\s+\+e|if:|--grep|--test-name-pattern/);
    assert.doesNotMatch(job, /continue-on-error/);
    assert.match(readJobFieldBlock(job, 'if'), /needs\.ci-scope\.outputs\.library == 'true'/);
    const config = await readFile('examples/chat/native/e2e/playwright.config.ts', 'utf8');
    for (const spec of ['development.spec.ts', 'conversation.spec.ts', 'production.spec.ts']) {
      assert.ok(config.includes(spec), `native e2e must include ${spec}`);
    }
    const angularConfig = await readFile('examples/chat/native/angular/playwright.config.ts', 'utf8');
    for (const spec of ['**/angular/development.spec.ts', '**/e2e/conversation.spec.ts', '**/e2e/production.spec.ts']) {
      assert.ok(angularConfig.includes(spec), `Angular e2e must include ${spec}`);
    }
    assert.match(angularConfig, /metadata:\s*\{\s*framework: 'angular'\s*\}/);
    const angularProject = JSON.parse(await readFile('examples/chat/native/angular/project.json', 'utf8'));
    assert.equal(angularProject.targets.e2e.options.config, 'examples/chat/native/angular/playwright.config.ts');
    // Existing runtime, provider, package and Markdown assertions below still apply.
    const canonical = readJobBlock(workflow, 'examples-chat-e2e');
    assert.match(canonical, /nx e2e examples-chat-angular --skip-nx-cache --skipInstall -- --shard=/);
  });
  it('requires exact-lock Mastra installation, service tests and native owner proof after isolated runtimes', async () => {
    const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'library');
    const runtime = job.indexOf('npx nx run ag-ui:runtime-type-tests');
    const install = job.indexOf('npm ci --prefix deployments/ag-ui-mastra --no-audit --no-fund');
    const tests = job.indexOf('npm test --prefix deployments/ag-ui-mastra');
    const proof = job.indexOf('node node_modules/tsx/dist/cli.mjs --tsconfig tsconfig.base.json scripts/react-parity/verify-native-mastra.ts');
    assert.ok(runtime >= 0 && install > runtime && tests > install && proof > tests, 'install, existing service tests and actual-owner proof must be required and ordered');
    const step = readNamedStep(job, 'Verify native owner with pinned Mastra service');
    assert.doesNotMatch(step, /continue-on-error|\|\|\s*true|set\s+\+e/);
    assert.match(step, /node node_modules\/typescript\/bin\/tsc -p scripts\/react-parity\/tsconfig.native-mastra.json/);
    assert.ok(job.indexOf('node --test scripts/react-parity/*.spec.mjs') < install, 'early Node suites remain service-install independent');
  });
  it('requires the native same-document review after foundations and Chromium, keeping early tests independent', async () => {
    const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'library');
    const early = job.indexOf('node --test scripts/react-parity/*.spec.mjs fixtures/react-parity/traces.spec.mjs');
    const build = job.indexOf('Build and validate Angular and React packages');
    const chromium = job.indexOf(CHROMIUM_INSTALL);
    const review = job.indexOf('node scripts/react-parity/review-native-ag-ui.mjs --verify');
    assert.ok(early >= 0 && early < build);
    assert.ok(review > build && review > chromium);
    assert.doesNotMatch(readNamedStep(job, 'Verify native same-document session bindings'), /continue-on-error/);
  });
  it('requires the installed LangGraph package proof after the library build and Chromium while preserving framework-only package gates', async () => {
    const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'library');
    const candidate = job.indexOf('node scripts/react-parity/verify-langgraph-package.mjs');
    assert.ok(candidate > job.indexOf('Build and validate Angular and React packages'));
    assert.ok(candidate > job.indexOf(CHROMIUM_INSTALL));
    // The proof packs dist/libs/langgraph, so the production library build comes first.
    assert.ok(candidate > job.indexOf('run-many -t build --projects=$LIBS --configuration=production'));
    assert.ok(job.match(/LIBS: ([^\n]+)/)?.[1].split(',').includes('langgraph'));
    const step = readNamedStep(job, 'Verify the installed LangGraph package');
    assert.doesNotMatch(withoutLibraryLaneGuard(step), /continue-on-error|\|\|\s*true|if:/);
    assert.match(step, /run: node scripts\/react-parity\/verify-langgraph-package\.mjs\s*$/);
    assert.match(job, /node scripts\/react-parity\/verify-packages\.mjs/);
    assert.match(job, /node scripts\/react-parity\/verify-angular-package\.mjs/);
    assert.ok(job.indexOf('node --test scripts/react-parity/*.spec.mjs') < candidate);
  });
  it('requires installed owned Markdown after foundations and Chromium without replacing existing proofs', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const job = readJobBlock(workflow, 'library');
    const step = readNamedStep(job, 'Verify installed owned Markdown');
    assert.match(step, /node scripts\/react-parity\/verify-markdown\.mjs/);
    assert.doesNotMatch(withoutLibraryLaneGuard(step), /continue-on-error|\|\|\s*true|if:/);
    assert.ok(job.indexOf('Build and validate Angular and React packages') < job.indexOf('Verify installed owned Markdown'));
    assert.ok(job.indexOf('Install Chromium for packed runtime consumers') < job.indexOf('Verify installed owned Markdown'));
    for (const command of ['verify-ag-ui-package.mjs', 'verify-langgraph-package.mjs', 'review-native-ag-ui.mjs --verify', 'verify-packages.mjs', 'verify-angular-package.mjs']) assert.ok(job.includes(command));
  });

  it('requires the installed AG-UI package proof after the library build, Chromium and service setup without replacing source proofs', async () => {
    const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'library');
    const candidate = job.indexOf('node scripts/react-parity/verify-ag-ui-package.mjs');
    for (const prerequisite of ['Build and validate Angular and React packages', CHROMIUM_INSTALL, 'npm ci --prefix deployments/ag-ui-mastra', 'npm test --prefix deployments/ag-ui-mastra']) assert.ok(candidate > job.indexOf(prerequisite));
    // The proof packs dist/libs/ag-ui, so the production library build comes first.
    assert.ok(candidate > job.indexOf('run-many -t build --projects=$LIBS --configuration=production'));
    assert.ok(job.match(/LIBS: ([^\n]+)/)?.[1].split(',').includes('ag-ui'));
    const step = readNamedStep(job, 'Verify the installed AG-UI package');
    assert.doesNotMatch(withoutLibraryLaneGuard(step), /continue-on-error|\|\|\s*true|if:/);
    assert.match(step, /run: node scripts\/react-parity\/verify-ag-ui-package\.mjs\s*$/);
    for (const command of ['review-native-ag-ui.mjs --verify', 'verify-native-mastra.ts', 'verify-langgraph-package.mjs', 'verify-packages.mjs', 'verify-angular-package.mjs']) assert.ok(job.includes(command));
    assert.ok(job.indexOf('node --test scripts/react-parity/*.spec.mjs') < candidate);
  });
  it('requires middleware lint, tests, build, and standalone package verification in the library job', async () => {
    const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'library');
    const libraries = job.match(/LIBS: ([^\n]+)/)?.[1].split(',');
    assert.ok(libraries?.includes('middleware'), 'middleware must join the lint/build library set');
    assert.match(job, /run-many -t lint --projects=\$LIBS/);
    const tests = job.match(/run-many -t test --projects=([^\s]+)/)?.[1].split(',');
    assert.ok(tests?.includes('middleware'), 'middleware needs the separately enumerated test gate');
    const build = job.indexOf('run-many -t build --projects=$LIBS');
    const verify = job.indexOf('node scripts/react-parity/verify-middleware-package.mjs');
    assert.ok(build >= 0 && verify > build, 'standalone middleware gate must run after build');
    const conformance = job.indexOf('node scripts/react-parity/verify-middleware-conformance.mjs');
    assert.ok(conformance > build && conformance !== verify, 'separate installed core/middleware conformance must run after build');
    assert.match(job, /scripts\/react-parity\/verify-tool-claims\.ts/);
    assert.doesNotMatch(job, /continue-on-error: true/);
  });
  it('verifies pull requests against any base while push and deployment stay main-only', async () => {
    const workflow = withoutYamlCommentLines(await readFile('.github/workflows/ci.yml', 'utf8'));
    const triggers = workflow.slice(workflow.indexOf('on:'), workflow.indexOf('\nconcurrency:'));
    assert.match(triggers, /push:\s*\n {4}branches: \[main\]/);
    const pullRequest = triggers.match(/^ {2}pull_request:[\s\S]*?(?=^ {2}\w|$(?![\s\S]))/m)?.[0];
    assert.ok(pullRequest, 'pull_request trigger must exist');
    assert.doesNotMatch(pullRequest, /branches(?:-ignore)?:/);
    for (const name of ['deploy', 'demo-deploy', 'ag-ui-demo-deploy', 'production-smoke']) {
      const guard = readJobFieldBlock(readJobBlock(workflow, name), 'if');
      assert.match(guard, /github\.ref == 'refs\/heads\/main'/);
      assert.match(guard, /\(github\.event_name == 'push' \|\| github\.event_name == 'workflow_dispatch'\)/);
      assert.match(guard, /needs\.ci-scope\.result == 'success' && needs\.ci-scope\.outputs\.main_run == 'true'/);
    }
    // The guard suites no longer run inside ci-scope. `deploy` skips when any
    // need fails; the two always() deploys must name the guards explicitly.
    assert.ok(readJobNeeds(readJobBlock(workflow, 'deploy')).includes('ci-guards'));
    for (const name of ['demo-deploy', 'ag-ui-demo-deploy']) {
      const job = readJobBlock(workflow, name);
      assert.ok(readJobNeeds(job).includes('ci-guards'), name);
      assert.match(readJobFieldBlock(job, 'if'), /needs\.ci-guards\.result == 'success'/, name);
    }
  });

  it('runs the isolated Node runtime gates and installs Chromium before packed browser checks', async () => {
    const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'library');
    assert.match(job, /npx nx run langgraph:runtime-quality/);
    assert.match(job, /npx nx run langgraph:runtime-type-tests/);
    assert.match(job, /npx nx run langgraph:type-tests/);
    assert.match(job, /npx nx run ag-ui:runtime-quality/);
    assert.match(job, /npx nx run ag-ui:runtime-type-tests/);
    assert.match(job, /npx nx run ag-ui:type-tests/);
    const install = job.indexOf(CHROMIUM_INSTALL);
    assert.ok(install >= 0, 'library browser checks need Chromium and OS dependencies');
    for (const script of ['verify-packages.mjs', 'verify-angular-package.mjs']) {
      assert.ok(install < job.indexOf(`node scripts/react-parity/${script}`));
    }
  });

  it('enforces React migration source, build, and packaged-consumer gates', async () => {
    const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'library');
    const source = readNamedStep(job, 'React migration baseline and boundaries');
    assert.match(source, /node --test scripts\/react-parity\/\*\.spec\.mjs fixtures\/react-parity\/traces\.spec\.mjs/);
    assert.match(source, /inventory\.mjs --check/);
    assert.match(source, /node scripts\/react-parity\/verify-boundaries\.mjs/);
    const build = readNamedStep(job, 'Build and validate Angular and React packages');
    assert.ok(job.includes(`FOUNDATIONS: ${foundationProjects.join(',')}`));
    assert.match(job, /LIBS: langgraph,ag-ui,a2ui,telemetry/);
    assert.match(build, /run-many -t lint test type-tests build --projects=\$FOUNDATIONS/);
    const packages = readNamedStep(job, 'Verify emitted boundaries and isolated packages');
    assert.match(packages, /verify-boundaries\.mjs --built/);
    assert.match(packages, /verify-packages\.mjs/);
    assert.match(packages, /verify-angular-package\.mjs/);
    assert.ok(job.indexOf(build) < job.indexOf(packages));
    assert.ok(job.indexOf('run-many -t build --projects=$LIBS') < job.indexOf(packages));
  });
  it('verifies the redesigned homepage against the existing production build', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const job = readJobBlock(workflow, 'website-production-checks');
    const step = readNamedStep(job, 'Homepage layout and interactions (production build)');
    assert.match(step, /nx serve website --configuration=production --port=4308/);
    assert.match(step, /BASE_URL=http:\/\/127\.0\.0\.1:4308/);
    for (const spec of ['home-hero', 'home-capabilities', 'home-airport', 'home-architecture', 'home-no-runtime', 'home-editorial', 'home-stage']) {
      assert.ok(step.includes(`${spec}.spec.ts`), `production homepage gate must run ${spec}`);
    }
    assert.ok(job.indexOf('Public copy boundary (production build)') < job.indexOf(step));
    assert.doesNotMatch(step, /nx build website|examples-chat-angular|STAGE_LIVE_FRAME|NEXT_PUBLIC_STAGE_DEMO_ORIGIN|scroll-craft|ffmpeg/);
    assert.match(job, /name: Upload homepage browser report/);
    assert.match(job, /path: dist\/homepage-report/);
  });
  it('scopes every vercel promote to the team that owns the deployment', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const promotes = workflow
      .split('\n')
      .filter((line) => line.includes('vercel promote'));

    assert.ok(promotes.length >= 1, 'expected the Website promotion');
    for (const line of promotes) {
      // `promote` takes a bare URL and cannot read .vercel/project.json, so
      // without --scope it uses the token's default team and fails.
      assert.match(line, /--scope=/, `unscoped vercel promote: ${line.trim()}`);
    }
  });


  it('runs in a merge queue and reports the required context there', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');

    assert.match(
      workflow,
      /^ {2}merge_group:\s*$/m,
      'ci.yml must trigger on merge_group or a merge queue blocks forever'
    );

    const required = readJobBlock(workflow, 'required-pr-checks');
    assert.match(
      required,
      /github\.event_name == 'merge_group'/,
      'CI — required is the only required context; it must report inside the queue'
    );
  });

  it('never lets a merge-queue candidate promote to production', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');

    // A queue candidate builds on refs/heads/gh-readonly-queue/*, so every job
    // that touches production must be pinned to refs/heads/main. Without this
    // the queue would deploy unmerged candidates.
    for (const job of [
      'deploy',
      'demo-deploy',
      'ag-ui-demo-deploy',
      'production-smoke',
    ]) {
      const block = readJobBlock(workflow, job);
      assert.match(
        block,
        /github\.ref == 'refs\/heads\/main'/,
        `${job} must be pinned to refs/heads/main so a queue ref cannot deploy`
      );
    }
  });

  it('scopes a merge-queue candidate from the merge group range', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const scope = readJobBlock(workflow, 'ci-scope');

    assert.match(scope, /github\.event\.merge_group\.base_sha/);
    assert.match(scope, /github\.event\.merge_group\.head_sha/);
  });


  async function readWorkflow() {
    return readFile('.github/workflows/ci.yml', 'utf8');
  }

  async function readDeployJob() {
    return readJobBlock(await readWorkflow(), 'deploy');
  }

  async function readCiScopeJob() {
    return readJobBlock(await readWorkflow(), 'ci-scope');
  }

  async function readCiGuardsJob() {
    return readJobBlock(await readWorkflow(), 'ci-guards');
  }

  async function readLibraryJob() {
    return readJobBlock(await readWorkflow(), 'library');
  }

  async function readAngularCompatibilityJob() {
    return readJobBlock(await readWorkflow(), 'angular-compatibility');
  }

  async function readCanonicalDemoJob() {
    return readJobBlock(await readWorkflow(), 'demo-deploy');
  }

  async function readAgUiDemoJob() {
    return readJobBlock(await readWorkflow(), 'ag-ui-demo-deploy');
  }

  // Exercise grep's ERE semantics with the selector read from the deploy step,
  // so these cases cannot pass against a separately maintained test regex.
  for (const [path, changed] of [
    ['libs/ag-ui/src/public-api.ts', true],
    ['libs/angular/chat/src/lib/compositions/chat/chat.component.ts', true],
    ['libs/angular/render/src/public-api.ts', true],
    ['libs/telemetry/src/browser/public-api.ts', true],
    ['libs/langgraph/src/public-api.ts', true],
    ['libs/core/src/index.ts', true],
    ['libs/a2ui/src/index.ts', true],
    ['libs/future-library/src/index.ts', true],
    ['package.json', true],
    ['package-lock.json', true],
    ['nx.json', true],
    ['tsconfig.base.json', true],
    ['.github/workflows/ci.yml', true],
    ['examples/ag-ui/angular/src/app/app.ts', true],
    ['examples/ag-ui/python/src/agent.py', true],
    ['scripts/ag-ui-demo-middleware.ts', true],
    ['scripts/assemble-ag-ui-demo.ts', true],
    ['scripts/demo-routes.ts', true],
    ['README.md', false],
    ['apps/website/content/docs/ag-ui.mdx', false],
    ['deployments/ag-ui-mastra/src/index.ts', false],
    ['examples/chat/python/src/agent.py', false],
    ['scripts/ci-workflow.spec.mjs', false],
    ['scripts/demo-routes.spec.ts', false],
    ['scripts/assemble-ag-ui-demo.spec.ts', false],
    ['library/ag-ui/src/index.ts', false],
    ['libs-extra/ag-ui/src/index.ts', false],
    ['nested/libs/ag-ui/src/public-api.ts', false],
    ['examples/ag-ui-extra/angular/src/app.ts', false],
    ['nested/examples/ag-ui/angular/src/app.ts', false],
    ['scripts/demo-routes.ts.bak', false],
    ['scripts/not-demo-routes.ts', false],
    ['nested/package.json', false],
    ['packageXjson', false],
    ['package-lockXjson', false],
    ['package.json.bak', false],
    ['nxXjson', false],
    ['tsconfigXbaseXjson', false],
    ['.github/workflows/ciXyml', false],
    ['.github/workflows/ci.yml.bak', false],
    ['.github/workflows/release.yml', false],
    ['', false],
  ]) {
    it(`AG-UI demo deployment ${changed ? 'includes' : 'excludes'} ${path || 'an empty change list'}`, async () => {
      const step = readNamedStep(await readAgUiDemoJob(), 'Check if AG-UI demo changed');
      const selectors = [...step.matchAll(/grep -E '([^']+)'/g)];
      assert.equal(selectors.length, 1, 'expected exactly one deployment path selector');
      const result = spawnSync('grep', ['-E', selectors[0][1]], {
        input: `${path}\n`,
        encoding: 'utf8',
      });
      assert.ifError(result.error);
      assert.equal(result.status, changed ? 0 : 1, `${path}: ${result.stderr}`);
    });
  }

  it('runs the deployment selector regressions on every pull request', async () => {
    const job = await readCiGuardsJob();
    const step = readNamedStep(job, 'Validate CI workflow guards');
    assert.match(step, /run: node --test scripts\/ci-workflow\.spec\.mjs\s*$/);
    assert.doesNotMatch(step, /if:|continue-on-error|\|\|\s*true|--test-name-pattern/);
    assert.doesNotMatch(job, /^ {4}if:/m);
  });

  it('keeps the guard suites out of the scope job and required for PR success', async () => {
    const scope = await readCiScopeJob();
    const guards = await readCiGuardsJob();
    // Every scoped job waits for ci-scope, so it must stay scope detection only.
    assert.doesNotMatch(scope, /node --test/);
    assert.doesNotMatch(guards, /^ {4}(?:if|needs):/m);
    assert.doesNotMatch(guards, /continue-on-error/);
    const required = await readRequiredPrChecksJob();
    assert.ok(readJobNeeds(required).includes('ci-guards'));
    assert.match(required, /RESULT_CI_GUARDS:\s*\$\{\{\s*needs\.ci-guards\.result\s*\}\}/);
    assert.match(required, /require_always "CI guards" "\$RESULT_CI_GUARDS"/);
  });

  async function readProductionSmokeJob() {
    return readJobBlock(await readWorkflow(), 'production-smoke');
  }

  async function readPostHogSyncPlanJob() {
    return readJobBlock(await readWorkflow(), 'posthog-sync-plan');
  }

  async function readCockpitE2eSummaryJob() {
    return readJobBlock(await readWorkflow(), 'cockpit-e2e-summary');
  }

  async function readRequiredPrChecksJob() {
    return readJobBlock(await readWorkflow(), 'required-pr-checks');
  }

  async function readGrowthLifecycleJob() {
    return readJobBlock(await readWorkflow(), 'growth-lifecycle');
  }

  async function readLifecycleJob() {
    return readJobBlock(await readWorkflow(), 'lifecycle');
  }

  async function readPostHogQualityWorkflow() {
    return readFile('.github/workflows/posthog-quality.yml', 'utf8');
  }

  async function readWorkflowFiles() {
    const names = await readdir('.github/workflows');
    return Promise.all(
      names
        .filter((name) => name.endsWith('.yml'))
        .map(async (name) => ({
          name,
          text: withoutYamlCommentLines(
            await readFile(`.github/workflows/${name}`, 'utf8')
          ),
        }))
    );
  }

  it('runs the Cockpit runtime bridge drift guard with the always-run scope tests', async () => {
    const ciGuardsJob = await readCiGuardsJob();

    assert.match(
      ciGuardsJob,
      /name:\s*Test CI scope classifier\s+run:\s*node --test[^\n]*scripts\/cockpit-runtime-bridge-coverage\.spec\.mjs/
    );
  });

  it('treats nested library files as deploy-relevant changes', async () => {
    const deployJob = await readDeployJob();

    const pattern = deployJob.match(/grep -E '([^']+)' >\/dev\/null/);

    assert.match(
      'libs/angular/chat/src/lib/styles/chat-sidenav.styles.ts',
      new RegExp(pattern?.[1] ?? '')
    );
  });

  it('redeploys examples when their HTML preparation changes', async () => {
    const deployJob = await readDeployJob();
    const path = 'scripts/prepare-example-html.ts';
    const preflight = deployJob.match(/grep -E '([^']+)' >\/dev\/null/);
    assert.match(path, new RegExp(preflight?.[1] ?? '(?!)'));
    const examplesDetection = deployJob.slice(
      deployJob.indexOf('Check if examples changed'),
      deployJob.indexOf('- uses: actions/setup-node')
    );
    assert.ok([...examplesDetection.matchAll(/grep -E '([^']+)'/g)]
      .some((match) => new RegExp(match[1]).test(path)));
  });

  it('isolates langgraph coverage before the remaining bounded library tests', async () => {
    const libraryJob = await readLibraryJob();

    assert.match(
      libraryJob,
      /npx nx test langgraph --coverage --maxWorkers=2 --reporter=default/
    );
    assert.match(
      libraryJob,
      /npx nx run-many -t test --projects=ag-ui,a2ui,telemetry,middleware --coverage --parallel=1 --maxWorkers=2/
    );
  });

  it('installs dependencies before assembling changed Angular examples', async () => {
    const deployJob = await readDeployJob();

    const dependencyInstall = deployJob.match(
      /-\s+if:\s*(.+)\n\s+run:\s+npm ci/
    );

    assert.match(
      dependencyInstall?.[1] ?? '',
      /steps\.examples_changed\.outputs\.changed == 'true'/
    );
  });

  it('treats the Cockpit runtime bridge as an Angular example deployment change', async () => {
    const deployJob = await readDeployJob();
    const examplesDetection = deployJob.slice(
      deployJob.indexOf('Check if examples changed'),
      deployJob.indexOf('- uses: actions/setup-node')
    );
    const patterns = [...examplesDetection.matchAll(/grep -E '([^']+)'/g)].map(
      (match) => new RegExp(match[1])
    );

    assert.ok(
      patterns.some((pattern) =>
        pattern.test('libs/cockpit-runtime-bridge/src/index.ts')
      )
    );
  });

  it('rebuilds examples for Website changes so the immutable preview origin reaches child policy', async () => {
    const deployJob = await readDeployJob();
    const examplesDetection = deployJob.slice(
      deployJob.indexOf('Check if examples changed'),
      deployJob.indexOf('- uses: actions/setup-node')
    );
    const patterns = [...examplesDetection.matchAll(/grep -E '([^']+)'/g)].map(
      (match) => new RegExp(match[1])
    );

    assert.ok(
      patterns.some((pattern) =>
        pattern.test('apps/website/src/components/workspace/WebsiteWorkspace.tsx')
      )
    );
    assert.ok(patterns.some((pattern) => pattern.test('vercel.json')));
  });

  it('smokes one immutable Website preview with its generated child policy before promoting it', async () => {
    const deployJob = await readDeployJob();
    const previewDeploy = deployJob.indexOf('Deploy immutable Website preview');
    const assembleExamples = deployJob.indexOf(
      'Build and assemble Angular examples'
    );
    const deployExamples = deployJob.indexOf(
      'Deploy Angular examples to Vercel (production)'
    );
    const previewSmoke = deployJob.indexOf(
      'Verify Website preview runtime embedding policy'
    );
    const promotionFreshness = deployJob.indexOf(
      'Check this commit is still the tip before Website promotion'
    );
    const promote = deployJob.indexOf(
      'Promote verified Website artifact unchanged'
    );

    for (const [label, position] of [
      ['Website preview deploy', previewDeploy],
      ['example assembly', assembleExamples],
      ['example deployment', deployExamples],
      ['Website preview smoke', previewSmoke],
      ['Website promotion freshness', promotionFreshness],
      ['Website promotion', promote],
    ]) {
      assert.notEqual(position, -1, `expected ${label} in the deploy job`);
    }
    assert.ok(
      previewDeploy < assembleExamples &&
        assembleExamples < deployExamples &&
        deployExamples < previewSmoke &&
        previewSmoke < promotionFreshness &&
        promotionFreshness < promote
    );

    const previewStep = readNamedStep(
      deployJob,
      'Deploy immutable Website preview'
    );
    const assemblyStep = readNamedStep(
      deployJob,
      'Build and assemble Angular examples'
    );
    const smokeStep = readNamedStep(
      deployJob,
      'Verify Website preview runtime embedding policy'
    );
    const freshnessStep = readNamedStep(
      deployJob,
      'Check this commit is still the tip before Website promotion'
    );
    const promoteStep = readNamedStep(
      deployJob,
      'Promote verified Website artifact unchanged'
    );

    assert.match(previewStep, /id:\s*deploy_website/);
    assert.match(
      previewStep,
      /vercel deploy[^\n]*--prebuilt[^\n]*--prod[^\n]*--skip-domain/
    );
    assert.match(previewStep, /new URL\(process\.argv\[1\]\)/);
    assert.match(previewStep, /process\.stdout\.write\(parsed\.origin\)/);
    assert.match(previewStep, /preview_origin=.*GITHUB_OUTPUT/);
    assert.match(
      assemblyStep,
      /RUNTIME_PARENT_PREVIEW_ORIGINS:\s*\$\{\{ steps\.deploy_website\.outputs\.preview_origin \}\}/
    );
    assert.match(
      smokeStep,
      /BASE_URL:\s*\$\{\{ steps\.deploy_website\.outputs\.preview_origin \}\}/
    );
    assert.match(
      smokeStep,
      /RUNTIME_PARENT_PREVIEW_ORIGINS:\s*\$\{\{ steps\.deploy_website\.outputs\.preview_origin \}\}/
    );
    assert.match(smokeStep, /unified runtime embedding policy/);
    assert.match(freshnessStep, /id:\s*website_promotion_freshness/);
    assert.match(freshnessStep, /git ls-remote origin refs\/heads\/main/);
    assert.match(freshnessStep, /fresh=false.*GITHUB_OUTPUT/);
    assert.match(freshnessStep, /fresh=true.*GITHUB_OUTPUT/);
    assert.match(
      promoteStep,
      /vercel promote "\$\{\{ steps\.deploy_website\.outputs\.deployment_url \}\}" --scope=\$\{\{ secrets\.VERCEL_ORG_ID \}\} --yes/
    );
    assert.match(
      promoteStep,
      /if:[^\n]*steps\.website_promotion_freshness\.outputs\.fresh\s*==\s*'true'/
    );
  });

  it('reassembles and deploys child policy whenever an indirect dependency rebuilds the Website preview', async () => {
    const job = await readDeployJob();
    const evaluate = (expression, values) => {
      const resolved = expression.replace(
        /steps\.(?:freshness|examples_changed|affected)\.outputs\.(?:stale|changed|website)/g,
        (token) => JSON.stringify(values[token])
      );
      assert.match(resolved, /^[\s()=!&|'"truefals]+$/);
      return Function(`return (${resolved});`)();
    };
    for (const name of ['Build and assemble Angular examples', 'Deploy Angular examples to Vercel (production)']) {
      const step = readNamedStep(job, name);
      const condition = step.match(/^ {8}if:\s*(.+)$/m)?.[1];
      assert.ok(condition, `${name} must have an explicit gate`);
      for (const stale of [false, true]) {
        for (const examplesChanged of [false, true]) {
          for (const websiteChanged of [false, true]) {
            const actual = evaluate(condition, {
              'steps.freshness.outputs.stale': String(stale),
              'steps.examples_changed.outputs.changed': String(examplesChanged),
              'steps.affected.outputs.website': String(websiteChanged),
            });
            assert.equal(actual, !stale && (examplesChanged || websiteChanged),
              `${name}: stale=${stale}, examples=${examplesChanged}, Website=${websiteChanged}`);
          }
        }
      }
    }
  });

  it('verifies every protected immutable preview with its own automation bypass', async () => {
    // Vercel deployment protection answers every path on an unaliased
    // deployment with 302 -> vercel.com/sso-api. A missing bypass secret must
    // fail with a message that says what to provision rather than as an
    // opaque "expected 308, received 302".
    const deployJob = await readDeployJob();
    const websiteStep = readNamedStep(
      deployJob,
      'Verify Website preview runtime embedding policy'
    );

    assert.match(
      websiteStep,
      /VERCEL_AUTOMATION_BYPASS_SECRET:\s*\$\{\{ secrets\.VERCEL_AUTOMATION_BYPASS_SECRET \}\}/
    );
    assert.match(websiteStep, /-z "\$\{VERCEL_AUTOMATION_BYPASS_SECRET\}"/);
  });

  it('runs the Website suite against a deterministic aliased preview with a matching examples preview', async () => {
    const workflow = await readWorkflow();
    const job = readJobBlock(workflow, 'website-preview-e2e');
    const ifBlock = readJobFieldBlock(job, 'if');

    assert.deepEqual(readJobNeeds(job), ['ci-scope', 'website-preview-build', 'website-preview-deploy']);
    assert.match(ifBlock, /github\.event_name == 'pull_request' &&/);
    assert.doesNotMatch(job, /merge_group/, 'a queued candidate must not wait on a preview deployment');
    assert.match(ifBlock, /needs\.ci-scope\.outputs\.website_e2e == 'true'/);
    assert.match(
      ifBlock,
      /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/
    );

    const aliases = readNamedStep(job, 'Derive deterministic preview aliases');
    const guard = readNamedStep(job, 'Require preview bypass secrets');
    const assemble = readNamedStep(job, 'Build and assemble Angular examples for the preview');
    const examples = readNamedStep(job, 'Deploy examples preview and alias it');
    const website = readNamedStep(readJobBlock(workflow, 'website-preview-deploy'), 'Build, deploy, and alias the Website preview');
    const suite = readNamedStep(job, 'Run the Website suite against the aliased preview');

    assert.match(aliases, /id:\s*aliases/);
    assert.match(aliases, /key="pr-\$\{\{ github\.event\.pull_request\.number \}\}"/);
    assert.match(aliases, /website=threadplane-\$\{key\}-cacheplane\.vercel\.app/);
    assert.match(aliases, /examples=threadplane-examples-\$\{key\}-cacheplane\.vercel\.app/);

    assert.match(guard, /-z "\$\{VERCEL_AUTOMATION_BYPASS_SECRET\}"/);
    assert.match(guard, /-z "\$\{VERCEL_EXAMPLES_AUTOMATION_BYPASS_SECRET\}"/);
    assert.match(guard, /VERCEL_AUTOMATION_BYPASS_SECRET:\s*\$\{\{ secrets\.VERCEL_AUTOMATION_BYPASS_SECRET \}\}/);
    assert.match(guard, /VERCEL_EXAMPLES_AUTOMATION_BYPASS_SECRET:\s*\$\{\{ secrets\.VERCEL_EXAMPLES_AUTOMATION_BYPASS_SECRET \}\}/);

    // The examples are assembled with the Website alias in their policy and
    // the Website is built with the examples alias as its runtime base.
    assert.match(
      assemble,
      /RUNTIME_PARENT_PREVIEW_ORIGINS:\s*https:\/\/\$\{\{ steps\.aliases\.outputs\.website \}\}/
    );
    assert.match(examples, /working-directory:\s*deploy\/examples/);
    assert.match(examples, /"projectName":"threadplane-examples"/);
    assert.match(examples, /vercel pull --yes --environment=preview/);
    assert.match(examples, /vercel deploy --prebuilt --yes/);
    assert.doesNotMatch(examples, /--prod/);
    assert.match(examples, /set -euo pipefail/);
    assert.match(examples, /new URL\(process\.argv\[1\]\)/);
    assert.match(
      examples,
      /vercel alias set "\$url" "\$\{\{ steps\.aliases\.outputs\.examples \}\}" --scope=\$\{\{ secrets\.VERCEL_ORG_ID \}\}/
    );

    assert.match(website, /"projectName":"threadplane"/);
    assert.match(website, /vercel pull --yes --environment=preview/);
    assert.match(
      website,
      /NEXT_PUBLIC_COCKPIT_RUNTIME_BASE_URL:\s*https:\/\/\$\{\{ steps\.aliases\.outputs\.examples \}\}/
    );
    assert.match(website, /GROWTH_FORM_POLICY:\s*growth_v1/);
    assert.match(website, /vercel build --token/);
    assert.match(website, /vercel deploy --prebuilt --archive=tgz --yes/);
    assert.doesNotMatch(website, /--skip-domain/);
    assert.doesNotMatch(website, /--prod/);
    assert.match(website, /set -euo pipefail/);
    assert.match(website, /new URL\(process\.argv\[1\]\)/);

    // `vercel deploy` has hung after Vercel reported the deployment Ready,
    // until the job limit cancelled the step. Each preview deploy is bounded,
    // and an overrun that already printed its URL is confirmed explicitly
    // instead of failing a deployment that succeeded.
    for (const step of [examples, website]) {
      assert.match(step, /timeout --kill-after=10s 8m vercel deploy --prebuilt[^\n]*> "\$deploy_log" \|\| deploy_status=\$\?/);
      assert.doesNotMatch(step, /vercel deploy[^\n]*\| tail/);
      assert.match(step, /\[ "\$deploy_status" -ne 124 \] \|\| \[ -z "\$url" \]/);
      assert.match(step, /vercel inspect "\$url" --wait --timeout 4m --scope=\$\{\{ secrets\.VERCEL_ORG_ID \}\}/);
    }
    assert.match(
      website,
      /vercel alias set "\$url" "\$\{\{ steps\.aliases\.outputs\.website \}\}" --scope=\$\{\{ secrets\.VERCEL_ORG_ID \}\}/
    );

    assert.match(suite, /BASE_URL:\s*https:\/\/\$\{\{ steps\.aliases\.outputs\.website \}\}/);
    assert.match(suite, /RUNTIME_BYPASS_ORIGIN:\s*https:\/\/\$\{\{ steps\.aliases\.outputs\.examples \}\}/);
    assert.match(suite, /VERCEL_AUTOMATION_BYPASS_SECRET:\s*\$\{\{ secrets\.VERCEL_AUTOMATION_BYPASS_SECRET \}\}/);
    assert.match(suite, /VERCEL_EXAMPLES_AUTOMATION_BYPASS_SECRET:\s*\$\{\{ secrets\.VERCEL_EXAMPLES_AUTOMATION_BYPASS_SECRET \}\}/);
    assert.match(suite, /npx nx run website:deployed-e2e --skip-nx-cache/);
    assert.doesNotMatch(job, /vercel(?:@[^\s]+)? promote/);
    assert.doesNotMatch(job, /vercel(?:@[^\s]+)? remove/);
  });

  it('requires the Website preview verification through the scoped gate', async () => {
    const required = await readRequiredPrChecksJob();
    const needs = readJobNeeds(required);

    assert.ok(needs.includes('website-preview-e2e'));
    assert.match(
      required,
      /RESULT_WEBSITE_PREVIEW_E2E:\s*\$\{\{ needs\.website-preview-e2e\.result \}\}/
    );
    assert.match(
      required,
      /PREVIEW_LANES_ELIGIBLE:\s*\$\{\{ github\.event_name == 'pull_request' && github\.event\.pull_request\.head\.repo\.full_name == github\.repository \}\}/
    );
    assert.match(required, /require_preview\(\) \{/);
    assert.match(
      required,
      /require_preview "website_e2e" "Website — e2e \(deployed preview\)" "\$RESULT_WEBSITE_PREVIEW_E2E" "\$SCOPE_WEBSITE_E2E"/
    );
    assert.match(required, /was eligible and in scope \$\{scope_key\} but was skipped/);
  });

  it('runs production smoke after every platform deployment job', async () => {
    const productionSmokeJob = await readProductionSmokeJob();
    const agUiDemoJob = await readAgUiDemoJob();

    assert.deepEqual(readJobNeeds(productionSmokeJob), [
      'ci-scope',
      'deploy',
      'demo-deploy',
      'ag-ui-demo-deploy',
    ]);
    assert.match(
      readJobFieldBlock(agUiDemoJob, 'if'),
      /always\(\).*?!cancelled\(\).*?refs\/heads\/main.*?push/
    );
  });

  it('verifies the shared backend before installing Playwright browsers', async () => {
    const productionSmokeJob = await readProductionSmokeJob();

    assert.ok(
      productionSmokeJob.indexOf('Verify shared LangGraph backend') <
        productionSmokeJob.indexOf(
          CHROMIUM_INSTALL
        )
    );
  });

  it('runs production smoke against Threadplane domains', async () => {
    const productionSmokeJob = await readProductionSmokeJob();

    assert.match(
      productionSmokeJob,
      /EXAMPLES_URL:\s*https:\/\/examples\.threadplane\.ai/
    );
    assert.match(
      productionSmokeJob,
      /RUNTIME_PARENT_PREVIEW_ORIGINS:\s*\$\{\{ needs\.deploy\.outputs\.runtime_parent_preview_origin \}\}/
    );
    assert.match(
      productionSmokeJob,
      /DEMO_URL:\s*https:\/\/demo\.threadplane\.ai/
    );
    assert.match(productionSmokeJob, /PRODUCTION_SMOKE:\s*'true'/);
    assert.match(productionSmokeJob, /BASE_URL:\s*https:\/\/threadplane\.ai/);
    assert.match(
      productionSmokeJob,
      /playwright test apps\/website\/e2e\/platform-production-smoke\.spec\.ts[^\n]*--config apps\/website\/playwright\.config\.ts/
    );
  });

  it('guards every production promotion against a superseded commit', async () => {
    // Pushes to main do not cancel in-progress runs, so a slower older run can
    // reach a deploy job after a newer commit shipped. Without this guard it
    // rebuilds --prod from its older checkout and overwrites production.
    const workflow = await readWorkflow();

    for (const job of [await readDeployJob(), await readCanonicalDemoJob()]) {
      assert.match(job, /id:\s*freshness/);
      assert.match(job, /git ls-remote origin refs\/heads\/main/);
    }

    // Each `vercel deploy --prod` must sit behind the freshness gate.
    const promotions = workflow
      .split(/^ {6}- /m)
      .filter((step) => /vercel deploy[^\n]*--prod/.test(step));

    assert.ok(
      promotions.length >= 4,
      `expected the 4 known promotions, found ${promotions.length}`
    );
    for (const step of promotions) {
      const name = step.split('\n')[0];
      assert.match(
        step,
        /if:[^\n]*steps\.freshness\.outputs\.stale\s*!=\s*'true'/,
        `production promotion is not guarded by the freshness check: ${name}`
      );
    }
  });

  it('binds Vercel deploys to the renamed Threadplane projects', async () => {
    const deployJob = await readDeployJob();
    const workflow = await readWorkflow();

    assert.match(deployJob, /"projectName":"threadplane"/);
    assert.match(deployJob, /"projectName":"threadplane-examples"/);
    assert.match(workflow, /"projectName":"threadplane-demo"/);
  });

  it('uses the read-only PostHog key for CI drift checks', async () => {
    const postHogSyncPlanJob = await readPostHogSyncPlanJob();

    assert.match(
      postHogSyncPlanJob,
      /POSTHOG_PERSONAL_API_KEY:\s*\$\{\{\s*secrets\.POSTHOG_PERSONAL_API_KEY_READONLY\s*\}\}/
    );
  });

  it('uses the read-only PostHog key for scheduled live quality checks', async () => {
    const postHogQualityWorkflow = await readPostHogQualityWorkflow();

    assert.match(
      postHogQualityWorkflow,
      /POSTHOG_PERSONAL_API_KEY:\s*\$\{\{\s*secrets\.POSTHOG_PERSONAL_API_KEY_READONLY\s*\}\}/
    );
  });

  it('explicitly disables install telemetry in workflows that install npm dependencies', async () => {
    const workflowsWithNpmInstall = (await readWorkflowFiles()).filter(
      ({ text }) => /\brun:\s*npm (?:ci|install)\b/.test(text)
    );

    assert.notEqual(workflowsWithNpmInstall.length, 0);

    for (const { name, text } of workflowsWithNpmInstall) {
      assert.match(
        text,
        /\nenv:\n(?: {2}[A-Z0-9_]+: .+\n)* {2}DO_NOT_TRACK: ['"]1['"]/,
        `${name} should set top-level DO_NOT_TRACK=1`
      );
    }
  });

  it('runs the cockpit sibling libraries that own vitest specs', async () => {
    // `nx test cockpit` does not walk `^test`, and the `library` job runs a
    // hardcoded LIBS list that excludes these projects. If they are dropped
    // from this run-many their specs stop executing silently.
    const cockpitJob = readJobBlock(await readWorkflow(), 'cockpit');
    const runMany = cockpitJob.match(
      /npx nx run-many -t test --projects=(\S+)/
    );

    assert.ok(runMany, 'cockpit job should run tests via nx run-many');

    const projects = runMany[1].split(',');
    for (const project of [
      'cockpit-registry',
      'cockpit-shell',
      'workspace-react',
    ]) {
      assert.ok(
        projects.includes(project),
        `cockpit job should run \`nx test ${project}\``
      );
    }
  });

  it('type-checks the public Theme union in the cockpit job', async () => {
    const cockpitJob = readJobBlock(await readWorkflow(), 'cockpit');
    assert.match(cockpitJob, /^\s*- run: npx nx run design-tokens:type-tests\s*$/m);
  });

  it('leaves interactive control-plane e2e ownership with the Website', async () => {
    // The Website now owns the interactive shell and its runtime server.
    // Cockpit is tested as an application here but must not reinstall a
    // browser or invoke the retired duplicate Playwright target.
    const workflow = await readWorkflow();
    const cockpitJob = readJobBlock(workflow, 'cockpit');
    const websiteE2eJob = readJobBlock(workflow, 'website-e2e');

    assert.match(
      websiteE2eJob,
      CHROMIUM_INSTALL_PATTERN,
      'Website e2e should install Chromium'
    );
    assert.match(
      websiteE2eJob,
      /npx nx run website:e2e-\$\{\{ matrix.suite \}\}/,
      'Website e2e should run the interactive shell suite'
    );

    assert.doesNotMatch(
      cockpitJob,
      /npx nx e2e cockpit\b/,
      'cockpit job should not run retired shell control-plane e2e'
    );
    assert.doesNotMatch(
      cockpitJob,
      /npx playwright install|install-playwright-browser/,
      'cockpit job should not install a browser for retired shell e2e'
    );
  });

  it('scope-gates the examples/ag-ui e2e job and requires it', async () => {
    // This job had no `if:` at all — it ran on every push and pull_request,
    // including docs-only ones, at a 35-minute timeout. It was also left out
    // of required-pr-checks, so an ag-ui e2e failure did not block a merge.
    // Both halves are fixed together: gating it without requiring it would
    // leave a suite that is skipped often and ignored when it fails.
    const workflow = await readWorkflow();
    const job = readJobBlock(workflow, 'examples-ag-ui-e2e');

    assert.match(job, /needs\.ci-scope\.outputs\.examples_ag_ui == 'true'/);

    const required = readJobBlock(workflow, 'required-pr-checks');
    assert.match(
      required,
      /require_scoped \\\n\s*"examples_ag_ui"/,
      'required-pr-checks should aggregate the ag-ui e2e result'
    );
    assert.ok(
      readJobNeeds(required).includes('examples-ag-ui-e2e'),
      'required-pr-checks should depend on examples-ag-ui-e2e'
    );
  });

  it('lets the cockpit e2e summary inspect CI scope outputs', async () => {
    const cockpitE2eSummaryJob = await readCockpitE2eSummaryJob();

    assert.match(cockpitE2eSummaryJob, /needs:\s*\[ci-scope,\s*cockpit-e2e\]/);
    assert.match(cockpitE2eSummaryJob, /needs\.ci-scope\.outputs\.cockpit_e2e/);
  });

  it('uploads one production library artifact for compatibility consumers', async () => {
    const workflow = await readWorkflow();
    const producer = readJobBlock(workflow, 'library-package');
    const libraryJob = await readLibraryJob();
    assert.deepEqual(readJobNeeds(producer), ['ci-scope']);
    assert.match(readJobFieldBlock(producer, 'if'), /github.event_name == 'push' \|\| needs.ci-scope.outputs.angular_compatibility == 'true'/);
    for (const key of ['LIBS', 'FOUNDATIONS']) {
      assert.equal(producer.match(new RegExp(`${key}: ([^\\n]+)`))?.[1], libraryJob.match(new RegExp(`${key}: ([^\\n]+)`))?.[1]);
    }
    assert.match(producer, /npx nx run-many -t build --projects=\$FOUNDATIONS,\$LIBS --configuration=production --parallel=2 --skip-nx-cache/);
    assert.ok(producer.indexOf('run-many -t build') < producer.indexOf('Upload production library artifact'));
    assert.doesNotMatch(producer, /continue-on-error|if: always\(\)/);
    assert.doesNotMatch(libraryJob, /name: threadplane-library-dist/);

    assert.match(
      producer,
      /uses:\s*actions\/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02/
    );
    assert.match(producer, /name:\s*threadplane-library-dist/);
    assert.match(producer, /path:\s*dist\/libs/);
    assert.match(producer, /if-no-files-found: error/);
    assert.equal((workflow.match(/name: threadplane-library-dist/g) ?? []).length, 2, 'one upload and one same-run download');
  });

  it('runs the packaged consumer matrix against the uploaded artifact', async () => {
    const job = await readAngularCompatibilityJob();

    assert.match(job, /needs:\s*\[ci-scope,\s*library-package\]/);
    assert.match(job, /angular:\s*\[20,\s*21,\s*22\]/);
    assert.match(job, /node-version:\s*22\.22\.3/);
    assert.match(
      job,
      /uses:\s*actions\/download-artifact@d3f86a106a0bac45b974a628896c90dbdf5c8093/
    );
    assert.match(job, /name:\s*threadplane-library-dist/);
    assert.match(job, /path:\s*dist\/libs/);
    assert.match(job, CHROMIUM_INSTALL_PATTERN);
    assert.match(
      job,
      /node examples\/chat\/smoke\/cli\.mjs[\s\S]*--install --build --runtime/
    );
    assert.doesNotMatch(job, /nx (?:run-many[^\n]*-t build|build)/);
  });

  it('keeps runtime diagnostics for each failed Angular lane', async () => {
    const job = await readAngularCompatibilityJob();

    assert.match(job, /if:\s*failure\(\)/);
    assert.match(
      job,
      /name:\s*angular-\$\{\{ matrix\.angular \}\}-compatibility-diagnostics/
    );
    assert.match(
      job,
      /threadplane-angular-\$\{\{ matrix\.angular \}\}\/runtime-smoke\.png/
    );
    assert.match(
      job,
      /threadplane-angular-\$\{\{ matrix\.angular \}\}\/runtime-smoke-trace\.zip/
    );
    assert.match(
      job,
      /threadplane-angular-\$\{\{ matrix\.angular \}\}\/package\.json/
    );
    assert.match(
      job,
      /threadplane-angular-\$\{\{ matrix\.angular \}\}\/package-lock\.json/
    );
  });

  it('runs the library producer for Angular compatibility-only changes', async () => {
    const libraryJob = await readLibraryJob();

    assert.match(
      libraryJob,
      /needs\.ci-scope\.outputs\.angular_compatibility == 'true'/
    );
  });

  it('runs the root scripts vitest suites when the scripts project is affected', async () => {
    const workflow = await readWorkflow();
    const scriptsTestsJob = readJobBlock(workflow, 'scripts-tests');

    assert.match(
      scriptsTestsJob,
      /github\.event_name == 'push' \|\| needs\.ci-scope\.outputs\.scripts_tests == 'true'/
    );
    assert.match(scriptsTestsJob, /npx nx test scripts/);

    const requiredPrChecksJob = await readRequiredPrChecksJob();
    assert.match(
      requiredPrChecksJob,
      /RESULT_SCRIPTS_TESTS:\s*\$\{\{\s*needs\.scripts-tests\.result\s*\}\}/
    );
    assert.match(
      requiredPrChecksJob,
      /SCOPE_SCRIPTS_TESTS:\s*\$\{\{\s*needs\.ci-scope\.outputs\.scripts_tests\s*\}\}/
    );
    assert.match(
      requiredPrChecksJob,
      /require_scoped "scripts_tests" "Scripts — generator \/ proxy vitest suites"/
    );
  });

  it('exports the growth lifecycle scope and runs its Node 22 lane', async () => {
    const workflow = await readWorkflow();
    const scopeJob = readJobBlock(workflow, 'ci-scope');
    const job = await readGrowthLifecycleJob();

    assert.match(
      scopeJob,
      /growth_lifecycle:\s*\$\{\{ steps\.scope\.outputs\.growth_lifecycle \}\}/
    );
    assert.match(job, /needs\.ci-scope\.outputs\.growth_lifecycle == 'true'/);
    assert.match(job, /node-version:\s*22(?:\s|$)/m);
    assert.match(job, /npx nx lint growth(?:\s|$)/m);
    assert.match(job, /npx nx test growth(?:\s|$)/m);
    assert.match(job, /npx nx run growth:test-operator-cli(?:\s|$)/m);
    assert.match(job, /npx nx build growth(?:\s|$)/m);
    assert.doesNotMatch(job, /google-mailbox-poller/);
    assert.doesNotMatch(job, /test-integration/);
  });

  it('runs lifecycle lint, test, check, and build under Node 24', async () => {
    const job = await readLifecycleJob();

    assert.match(job, /needs\.ci-scope\.outputs\.growth_lifecycle == 'true'/);
    assert.match(job, /node-version:\s*24(?:\s|$)/m);
    assert.match(job, /npx nx lint lifecycle(?:\s|$)/m);
    assert.match(job, /npx nx test lifecycle(?:\s|$)/m);
    assert.match(job, /npx nx run lifecycle:check(?:\s|$)/m);
    assert.match(job, /npx nx build lifecycle(?:\s|$)/m);
    assert.doesNotMatch(
      job,
      /vercel(?:@[^\s]+)? deploy|growth:import-resend|apply-migrations/
    );
  });

  it('exports Growth Research scope and verifies it under Node 24 without paid credentials', async () => {
    const workflow = await readWorkflow();
    const scope = readJobBlock(workflow, 'ci-scope');
    const job = readJobBlock(workflow, 'growth-research');
    assert.match(
      scope,
      /growth_research:\s*\$\{\{ steps\.scope\.outputs\.growth_research \}\}/
    );
    assert.deepEqual(readJobNeeds(job), ['ci-scope', 'library-package']);
    assert.match(
      job,
      /github\.event_name == 'push' \|\| needs\.ci-scope\.outputs\.growth_research == 'true'/
    );
    assert.match(job, /node-version:\s*24(?:\s|$)/m);
    assert.match(job, /run: npm ci --ignore-scripts(?:\s|$)/m);
    for (const target of ['lint', 'test', 'check', 'build']) {
      assert.match(
        job,
        new RegExp(`run: npx nx ${target} growth-research(?:\\s|$)`, 'm')
      );
    }
    assert.doesNotMatch(
      job,
      /secrets\.|research-pilot|smoke-langsmith|test-memory-integration/
    );
  });

  it('requires Growth Research success whenever it is in scope', async () => {
    const job = await readRequiredPrChecksJob();
    assert.ok(readJobNeeds(job).includes('growth-research'));
    assert.match(
      job,
      /RESULT_GROWTH_RESEARCH:\s*\$\{\{\s*needs\.growth-research\.result\s*\}\}/
    );
    assert.match(
      job,
      /SCOPE_GROWTH_RESEARCH:\s*\$\{\{\s*needs\.ci-scope\.outputs\.growth_research\s*\}\}/
    );
    const step = readNamedStep(job, 'Verify scoped CI jobs');
    const script = step
      .slice(step.indexOf('        run: |') + '        run: |'.length)
      .replace(/^ {10}/gm, '');
    const environment = { ...process.env, PREVIEW_LANES_ELIGIBLE: 'false' };
    for (const [, key] of step.matchAll(
      /^ {10}((?:RESULT|SCOPE)_[A-Z0-9_]+):/gm
    )) {
      environment[key] = key.startsWith('RESULT_') ? 'skipped' : 'false';
    }
    environment.RESULT_CI_SCOPE = 'success';
  environment.RESULT_CI_GUARDS = 'success';
    for (const [scope, result, expected] of [
      ['true', 'success', 0],
      ['true', 'failure', 1],
      ['true', 'skipped', 1],
      ['true', 'cancelled', 1],
      ['false', 'skipped', 0],
    ]) {
      const run = spawnSync('bash', ['-c', script], {
        encoding: 'utf8',
        env: {
          ...environment,
          SCOPE_GROWTH_RESEARCH: scope,
          RESULT_GROWTH_RESEARCH: result,
        },
      });
      assert.equal(
        run.status,
        expected,
        `scope=${scope}, result=${result}: ${run.stdout}\n${run.stderr}`
      );
    }
  });

  it('provides one stable required PR check that waits for scoped CI jobs', async () => {
    const requiredPrChecksJob = await readRequiredPrChecksJob();
    const expectedNeeds = [
      'ci-scope',
      'ci-guards',
      'library',
      'library-package',
      'native-conversation',
      'angular-compatibility',
      'website',
      'cockpit',
      'cockpit-examples-build',
      'cockpit-smoke',
      'examples-chat-smoke',
      'examples-chat-e2e',
      'examples-ag-ui-e2e',
      'cockpit-e2e-summary',
      'website-e2e',
      'website-production-checks',
      'website-preview-build',
      'website-preview-deploy',
      'website-preview-e2e',
      'posthog-sync-plan',
      'scripts-tests',
      'growth-lifecycle',
      'lifecycle',
      'growth-research',
    ];

    assert.match(requiredPrChecksJob, /name:\s*CI — required/);
    assert.match(
      requiredPrChecksJob,
      /if:\s*\$\{\{\s*always\(\)\s*&&\s*\(github\.event_name == 'pull_request'\s*\|\|\s*github\.event_name == 'merge_group'\)\s*\}\}/
    );

    assert.deepEqual(readJobNeeds(requiredPrChecksJob), expectedNeeds);

    assert.match(
      requiredPrChecksJob,
      /RESULT_EXAMPLES_CHAT_E2E:\s*\$\{\{\s*needs\.examples-chat-e2e\.result\s*\}\}/
    );
    assert.match(
      requiredPrChecksJob,
      /SCOPE_EXAMPLES_CHAT:\s*\$\{\{\s*needs\.ci-scope\.outputs\.examples_chat\s*\}\}/
    );
    assert.match(
      requiredPrChecksJob,
      /require_scoped "examples_chat" "examples\/chat — e2e"/
    );
    assert.match(
      requiredPrChecksJob,
      /require_scoped "website_e2e" "Website — e2e"/
    );
    assert.match(
      requiredPrChecksJob,
      /require_scoped "cockpit_e2e" "Cockpit — e2e"/
    );
    assert.match(
      requiredPrChecksJob,
      /require_scoped\s+\\?\s*"angular_compatibility"\s+\\?\s*"Angular compatibility matrix"/
    );
    assert.match(
      requiredPrChecksJob,
      /RESULT_GROWTH_LIFECYCLE:\s*\$\{\{\s*needs\.growth-lifecycle\.result\s*\}\}/
    );
    assert.match(
      requiredPrChecksJob,
      /RESULT_LIFECYCLE:\s*\$\{\{\s*needs\.lifecycle\.result\s*\}\}/
    );
    assert.match(
      requiredPrChecksJob,
      /SCOPE_GROWTH_LIFECYCLE:\s*\$\{\{\s*needs\.ci-scope\.outputs\.growth_lifecycle\s*\}\}/
    );
    assert.match(
      requiredPrChecksJob,
      /require_scoped "growth_lifecycle" "Growth lifecycle — Node 22"/
    );
    assert.match(
      requiredPrChecksJob,
      /require_scoped "growth_lifecycle" "Lifecycle — Node 24"/
    );
  });

  it('gates the website deploy on both growth lifecycle lanes', async () => {
    const deployJob = await readDeployJob();
    const needs = readJobNeeds(deployJob);

    assert.ok(needs.includes('growth-lifecycle'));
    assert.ok(needs.includes('lifecycle'));
  });

  it('carries no cockpit redirect deployment anywhere', async () => {
    const workflowFiles = await readWorkflowFiles();
    assert.ok(workflowFiles.length > 0, 'expected workflow files to inspect');

    for (const { name, text } of workflowFiles) {
      assert.doesNotMatch(text, /vercel\.cockpit\.json/, `${name}`);
      assert.doesNotMatch(text, /threadplane-cockpit/, `${name}`);
      assert.doesNotMatch(text, /VERCEL_COCKPIT_/, `${name}`);
      assert.doesNotMatch(text, /deploy-smoke\.ts/, `${name}`);
      assert.doesNotMatch(text, /cockpit\.threadplane\.ai/, `${name}`);
    }
  });
});

describe('CI workflow test helpers', () => {
  it('reads multiline and inline needs fields without comment-only entries', () => {
    const multilineJob = `  example:
    needs:
      - ci-scope
      # - comment-only-job
      - library
    runs-on: ubuntu-latest`;
    const inlineJob = `  example:
    needs: [ci-scope, library]
    runs-on: ubuntu-latest`;

    assert.deepEqual(readJobNeeds(readJobBlock(multilineJob, 'example')), [
      'ci-scope',
      'library',
    ]);
    assert.deepEqual(readJobNeeds(readJobBlock(inlineJob, 'example')), [
      'ci-scope',
      'library',
    ]);
  });

  it('does not treat needs result references as job dependencies', () => {
    const job = readJobBlock(
      `  required-pr-checks:
    needs: [ci-scope]
    env:
      RESULT_LIBRARY: \${{ needs.library.result }}`,
      'required-pr-checks'
    );

    assert.deepEqual(readJobNeeds(job), ['ci-scope']);
    assert.match(job, /needs\.library\.result/);
  });
});

// Execute the actual workflow Bash; only external command boundaries are mocked.
const recoverySha = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const promotedSha = '89da2a188bf5c5dcbd79a9ed4ab87a9f9c2d3013';
const unpromotedParent = '16cb465df054e61845a9ea16913da9e1ff8634db';
async function runRecoveryBlock(jobName, stepName, options = {}) {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  let script = readStepRunBlock(readNamedStep(readJobBlock(workflow, jobName), stepName));
  const expressions = {
    'github.event_name': 'workflow_dispatch', 'github.sha': recoverySha,
    'github.event.before': '', 'github.event.pull_request.base.sha': '', 'github.event.pull_request.head.sha': '',
    'github.event.merge_group.base_sha': '', 'github.event.merge_group.head_sha': '',
    'needs.examples-chat-smoke.result': 'success',
    'needs.examples-chat-e2e.result': 'success', 'needs.examples-ag-ui-e2e.result': 'success',
    ...options.expressions,
  };
  script = script.replace(/\$\{\{\s*([^}]+?)\s*\}\}/g, (_, key) => {
    assert.ok(Object.hasOwn(expressions, key), `unmocked workflow expression ${key}`);
    return expressions[key];
  });
  const directory = await mkdtemp(join(tmpdir(), 'ci-main-recovery-'));
  try {
    const output = join(directory, 'output');
    const callsFile = join(directory, 'calls');
    await writeFile(output, '');
    await writeFile(callsFile, '');
    const command = `#!${process.execPath}\n` + `const fs = require('node:fs');\n` +
      `const args = process.argv.slice(2); const command = require('node:path').basename(process.argv[1]);\n` +
      `fs.appendFileSync(process.env.CALLS, JSON.stringify([command, ...args]) + '\\n');\n` +
      `const scenario = JSON.parse(process.env.SCENARIO);\n` +
      `if (command === scenario.commandFailure) process.exit(25);\n` +
      `if (command !== 'git') process.exit(0);\n` +
      `if (args[0] === 'ls-remote') { if (scenario.remoteFailure) process.exit(23); process.stdout.write(scenario.remote ?? process.env.GITHUB_SHA + '\\t' + args.at(-1) + '\\n'); }\n` +
      `else if (args[0] === 'cat-file') process.exit(scenario.missingCommit && !(scenario.fetchMakesCommit && fs.existsSync(process.env.CALLS + '.fetched')) ? 1 : 0);\n` +
      `else if (args[0] === 'rev-parse') console.log(args.at(-1).endsWith('^') ? '${unpromotedParent}' : (scenario.head ?? process.env.GITHUB_SHA));\n` +
      `else if (args[0] === 'merge-base') process.exit(scenario.nonAncestor ? 1 : 0);\n` +
      `else if (args[0] === 'fetch') { if (scenario.fetchFailure) process.exit(26); fs.writeFileSync(process.env.CALLS + '.fetched', ''); }\n` +
      `else { console.error('Unexpected git boundary: ' + args.join(' ')); process.exit(24); }\n`;
    for (const name of ['git', 'node', 'npx']) {
      await writeFile(join(directory, name), command);
      await chmod(join(directory, name), 0o755);
    }
    const result = spawnSync('/bin/bash', ['-e', '-o', 'pipefail', '-c', `${script}\nprintf 'NEXT_MUTATION_BOUNDARY\\n'`], {
      encoding: 'utf8', env: { ...process.env, PATH: `${directory}:/usr/bin:/bin`,
        GITHUB_REF: 'refs/heads/main', GITHUB_SHA: recoverySha, GITHUB_REPOSITORY: 'owner/repository',
        EXPECTED_MAIN: recoverySha, CONFIRM_PRODUCTION: 'true', GITHUB_OUTPUT: output,
        CALLS: callsFile, SCENARIO: JSON.stringify(options.scenario ?? {}), ...options.env },
    });
    assert.ifError(result.error);
    return { result, output: await readFile(output, 'utf8'), calls: (await readFile(callsFile, 'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse) };
  } finally { await rm(directory, { recursive: true, force: true }); }
}
function assertBlocked(run) {
  assert.notEqual(run.result.status, 0, run.result.stdout);
  assert.doesNotMatch(run.result.stdout, /NEXT_MUTATION_BOUNDARY/);
  assert.doesNotMatch(run.output, /main_run=true/);
}

describe('guarded current-main manual recovery', () => {
  it('requires explicit production confirmation and pins the first validation before checkout', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const trigger = workflow.slice(0, workflow.indexOf('\nconcurrency:'));
    assert.match(trigger, /workflow_dispatch:\n    inputs:\n      expectedMain:\n        description: [^\n]+\n        required: true\n        type: string/);
    assert.match(trigger, /confirm_production:\n        description: [^\n]+\n        required: true\n        type: boolean\n        default: false/);
    assert.doesNotMatch(trigger, /expectedMain:[\s\S]*?default:[\s\S]*?confirm_production:/);
    const scope = readJobBlock(workflow, 'ci-scope');
    const guard = readNamedStep(scope, 'Validate manual main recovery');
    assert.ok(scope.indexOf(guard) < scope.indexOf('uses: actions/checkout@'));
    assert.match(guard, /if: github.event_name == 'workflow_dispatch'/);
    assert.match(guard, /EXPECTED_MAIN: \$\{\{ inputs.expectedMain \}\}/);
    assert.match(guard, /CONFIRM_PRODUCTION: \$\{\{ inputs.confirm_production \}\}/);
    assert.doesNotMatch(readStepRunBlock(guard), /\$\{\{ inputs\.|eval/);
    assert.doesNotMatch(scope, /ref:\s*\$\{\{/);
    const pinned = scope.indexOf('- name: Validate checked-out commit');
    assert.ok(pinned > scope.indexOf('uses: actions/checkout@') && pinned < scope.indexOf('uses: actions/setup-node@'));
    assert.match(scope, /main_run: \$\{\{ steps.scope.outputs.main_run \}\}/);
  });
  it('accepts exactly the confirmed live main SHA with one bounded public read', async () => {
    const run = await runRecoveryBlock('ci-scope', 'Validate manual main recovery');
    assert.equal(run.result.status, 0, run.result.stderr);
    assert.deepEqual(run.calls, [['git', 'ls-remote', '--exit-code', 'https://github.com/owner/repository.git', 'refs/heads/main']]);
  });
  for (const [name, env] of Object.entries({
    branch: { GITHUB_REF: 'refs/heads/feature' }, tag: { GITHUB_REF: 'refs/tags/v1' },
    wrong: { EXPECTED_MAIN: 'b'.repeat(40) }, missing: { EXPECTED_MAIN: '' }, short: { EXPECTED_MAIN: 'abc' },
    uppercase: { EXPECTED_MAIN: 'A'.repeat(40) }, nonhex: { EXPECTED_MAIN: 'g'.repeat(40) },
    newline: { EXPECTED_MAIN: `${recoverySha}\n` }, shell: { EXPECTED_MAIN: '$(touch /tmp/never-execute);' },
    false: { CONFIRM_PRODUCTION: 'false' }, unconfirmed: { CONFIRM_PRODUCTION: '' },
  })) it(`rejects ${name} input before checkout, commands or eligibility`, async () => {
    const run = await runRecoveryBlock('ci-scope', 'Validate manual main recovery', { env });
    assertBlocked(run); assert.deepEqual(run.calls, []);
  });
  for (const [name, scenario] of Object.entries({
    empty: { remote: '' }, multiple: { remote: `${recoverySha}\trefs/heads/main\n${recoverySha}\trefs/heads/main\n` },
    blankline: { remote: `${recoverySha}\trefs/heads/main\n\n` },
    malformed: { remote: `${recoverySha} refs/heads/main\n` }, wrongref: { remote: `${recoverySha}\trefs/heads/other\n` },
    moved: { remote: `${'b'.repeat(40)}\trefs/heads/main\n` }, failure: { remoteFailure: true },
  })) it(`rejects ${name} live main response before checkout or eligibility`, async () => {
    assertBlocked(await runRecoveryBlock('ci-scope', 'Validate manual main recovery', { scenario }));
  });
  it('validates the actual pinned checkout before any npm or tests', async () => {
    assert.equal((await runRecoveryBlock('ci-scope', 'Validate checked-out commit')).result.status, 0);
    for (const scenario of [{ missingCommit: true }, { head: 'b'.repeat(40) }]) {
      assertBlocked(await runRecoveryBlock('ci-scope', 'Validate checked-out commit', { scenario }));
    }
  });
  it('selects push full scope for manual runs and emits eligibility only after classification succeeds', async () => {
    const run = await runRecoveryBlock('ci-scope', 'Detect changed CI surfaces');
    assert.equal(run.result.status, 0, run.result.stderr);
    assert.deepEqual(run.calls, [['node', 'scripts/ci-scope.mjs', '--event', 'push', '--output', run.calls[0]?.at(-1)]]);
    assert.match(run.output, /^main_run=true$/m);
    const script = readStepRunBlock(readNamedStep(readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'ci-scope'), 'Detect changed CI surfaces'));
    assert.equal((script.match(/main_run=true/g) ?? []).length, 1);
    assert.ok(script.indexOf('main_run=true') > script.indexOf('--output "$GITHUB_OUTPUT"'));
  });
  it('preserves direct production needs, success eligibility, preview allowlist, and main concurrency', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const expected = {
      deploy: ['ci-scope', 'ci-guards', 'library', 'library-package', 'native-conversation', 'website', 'cockpit', 'cockpit-examples-build', 'cockpit-smoke', 'examples-chat-smoke', 'examples-chat-e2e', 'cockpit-e2e-summary', 'website-e2e', 'website-production-checks', 'growth-lifecycle', 'lifecycle'],
      'demo-deploy': ['ci-scope', 'ci-guards', 'examples-chat-smoke', 'examples-chat-e2e'],
      'ag-ui-demo-deploy': ['ci-scope', 'ci-guards', 'examples-ag-ui-e2e'],
      'production-smoke': ['ci-scope', 'deploy', 'demo-deploy', 'ag-ui-demo-deploy'],
    };
    for (const [name, needs] of Object.entries(expected)) {
      const job = readJobBlock(workflow, name); const guard = readJobFieldBlock(job, 'if');
      assert.deepEqual(readJobNeeds(job), needs);
      for (const text of ["needs.ci-scope.result == 'success'", "needs.ci-scope.outputs.main_run == 'true'", "github.ref == 'refs/heads/main'", "(github.event_name == 'push' || github.event_name == 'workflow_dispatch')"]) assert.ok(guard.includes(text), `${name}: ${text}`);
      if (name === 'production-smoke') assert.doesNotMatch(guard, /always\(/);
      else if (name === 'deploy') assert.match(guard, /always\(\) && !cancelled\(\)/);
      else {
        assert.match(guard, /always\(\) && !cancelled\(\)/);
        assert.ok(job.indexOf('prerequisite jobs') < job.indexOf('uses: actions/checkout@'));
      }
    }
    assert.match(readJobFieldBlock(readJobBlock(workflow, 'website-preview-e2e'), 'if'), /github.event_name == 'pull_request' &&/);
    assert.match(readJobFieldBlock(readJobBlock(workflow, 'required-pr-checks'), 'if'), /github.event_name == 'pull_request'.*github.event_name == 'merge_group'/);
    assert.match(workflow, /group: \$\{\{ github.workflow \}\}-\$\{\{ github.event_name == 'pull_request' && github.event.pull_request.number \|\| github.ref \}\}/);
    assert.match(workflow, /cancel-in-progress: \$\{\{ github.event_name == 'pull_request' \}\}/);
  });
  const verificationJobs = [
    'scripts-tests', 'library-package', 'library', 'native-conversation', 'angular-compatibility', 'website',
    'growth-lifecycle', 'lifecycle', 'growth-research', 'cockpit', 'cockpit-examples-build', 'cockpit-smoke',
    'examples-chat-smoke', 'examples-chat-e2e', 'examples-chat-e2e-summary', 'examples-ag-ui-e2e',
    'cockpit-e2e-dispatcher', 'cockpit-e2e', 'cockpit-e2e-summary', 'website-e2e', 'website-production-checks',
    'posthog-sync-plan',
  ];
  function evaluateJobIf(workflow, name, { github, needs, cancelled = false }) {
    const guard = readJobFieldBlock(readJobBlock(workflow, name), 'if')
      .replace(/^ {4}if:\s*(?:>-)?/, '').replace(/^\s*\$\{\{|\}\}\s*$/g, '').trim();
    const condition = guard
      .replace(/needs\.\*\.result/g, 'results')
      .replace(/needs\.([a-z0-9-]+)\./g, (_, key) => `needs[${JSON.stringify(key)}].`);
    const contains = (values, value) => values.includes(value);
    return Boolean(Function('github', 'needs', 'results', 'contains', 'always', 'cancelled', `return (${condition});`)(
      github, needs, Object.values(needs).map(need => need.result), contains, () => true, () => cancelled
    ));
  }
  it('skips every verification job on a push the merge queue already verified, and only then', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const names = [...workflow.split('\njobs:\n')[1].matchAll(/^ {2}([A-Za-z0-9_-]+):\s*$/gm)].map(match => match[1]);
    // Every job is either a verification job, or one that must still run.
    assert.deepEqual(
      names.filter(name => !verificationJobs.includes(name)).sort(),
      ['ag-ui-demo-deploy', 'ci-guards', 'ci-scope', 'demo-deploy', 'deploy', 'production-smoke', 'required-pr-checks',
        'website-preview-build', 'website-preview-deploy', 'website-preview-e2e'].sort()
    );
    for (const name of verificationJobs) {
      const job = readJobBlock(workflow, name);
      const parents = /^ {4}needs:/m.test(job) ? readJobNeeds(job) : [];
      const needs = (queueVerified) => Object.fromEntries(parents.map(parent => [parent, {
        result: 'success',
        outputs: new Proxy({}, { get: (_, key) => (key === 'queue_verified' ? queueVerified : 'true') }),
      }]));
      for (const event of ['push', 'workflow_dispatch', 'pull_request', 'merge_group']) {
        assert.equal(evaluateJobIf(workflow, name, { github: { event_name: event }, needs: needs('true') }), false, `${name} ${event} verified`);
        for (const value of ['false', '', undefined]) {
          assert.equal(evaluateJobIf(workflow, name, { github: { event_name: event }, needs: needs(value) }), true, `${name} ${event} ${value}`);
        }
      }
    }
    const scope = readJobBlock(workflow, 'ci-scope');
    assert.match(scope, /queue_verified: \$\{\{ steps\.queue\.outputs\.queue_verified \}\}/);
    const step = readNamedStep(scope, 'Look for merge-queue verification of this commit');
    // Manual recovery promises full verification, so only a push may reuse evidence.
    assert.match(step, /^ {8}if: github\.event_name == 'push'$/m);
    assert.match(step, /run: node scripts\/ci-queue-evidence\.mjs --repo "\$GITHUB_REPOSITORY" --sha "\$GITHUB_SHA" --output "\$GITHUB_OUTPUT"/);
    assert.doesNotMatch(step, /continue-on-error/);
    assert.match(scope, /^ {4}permissions:\n {6}contents: read\n {6}actions: read$/m);
    assert.match(readNamedStep(readJobBlock(workflow, 'ci-guards'), 'Test CI scope classifier'), /scripts\/ci-queue-evidence\.spec\.mjs/);
    assert.match(await readFile('scripts/vite.config.mts', 'utf8'), /'ci-queue-evidence\.spec\.mjs'/);
  });
  it('runs production smoke after successful deployments even when the queue already verified their prerequisites', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const job = readJobBlock(workflow, 'production-smoke');
    // An explicit status function overrides the implicit success() on skipped ancestors.
    assert.match(readJobFieldBlock(job, 'if'), /!cancelled\(\)/);
    const github = { ref: 'refs/heads/main', event_name: 'push' };
    const needs = Object.fromEntries(readJobNeeds(job).map(name => [name, { result: 'success' }]));
    needs['ci-scope'].outputs = { main_run: 'true', queue_verified: 'true' };
    const run = (overrides = {}) => evaluateJobIf(workflow, 'production-smoke', { github, needs, ...overrides });
    assert.equal(run(), true);
    assert.equal(run({ cancelled: true }), false);
    assert.equal(run({ github: { ...github, event_name: 'merge_group' } }), false);
    assert.equal(run({ github: { ...github, ref: 'refs/heads/other' } }), false);
    for (const name of Object.keys(needs)) {
      for (const result of ['skipped', 'failure', 'cancelled']) {
        assert.equal(run({ needs: { ...needs, [name]: { ...needs[name], result } } }), false, `${name} ${result}`);
      }
    }
    needs['ci-scope'].outputs.queue_verified = 'false';
    assert.equal(run(), true);
    assert.equal(run({ github: { ...github, event_name: 'workflow_dispatch' } }), true);
    needs['ci-scope'].outputs.main_run = 'false';
    assert.equal(run(), false);
  });
  it('deploys only after full success in this run or merge-queue evidence for this commit', async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const parents = readJobNeeds(readJobBlock(workflow, 'deploy'));
    const main = { ref: 'refs/heads/main', event_name: 'push' };
    const build = (queueVerified, overrides = {}) => Object.fromEntries(parents.map(parent => [parent, {
      result: overrides[parent] ?? (queueVerified === 'true' && !['ci-scope', 'ci-guards'].includes(parent) ? 'skipped' : 'success'),
      outputs: { main_run: 'true', queue_verified: queueVerified },
    }]));
    const run = (needs, github = main, cancelled = false) => evaluateJobIf(workflow, 'deploy', { github, needs, cancelled });
    assert.equal(run(build('false')), true, 'full success');
    assert.equal(run(build('true')), true, 'queue evidence with skipped verification');
    assert.equal(run(build('true'), main, true), false, 'cancelled run');
    for (const github of [{ ...main, ref: 'refs/heads/other' }, { ...main, event_name: 'pull_request' }, { ...main, event_name: 'merge_group' }]) {
      assert.equal(run(build('true'), github), false, JSON.stringify(github));
    }
    for (const parent of parents) {
      for (const result of ['failure', 'cancelled']) {
        for (const verified of ['true', 'false']) assert.equal(run(build(verified, { [parent]: result })), false, `${parent} ${result} ${verified}`);
      }
      // Without evidence a skipped need blocks; with it, only scope and guards may not skip.
      assert.equal(run(build('false', { [parent]: 'skipped' })), false, `${parent} skipped unverified`);
      assert.equal(run(build('true', { [parent]: 'skipped' })), !['ci-scope', 'ci-guards'].includes(parent), `${parent} skipped verified`);
    }
  });
  for (const [job, step, prerequisites] of [
    ['demo-deploy', 'Require demo prerequisite jobs', ['examples-chat-smoke', 'examples-chat-e2e']],
    ['ag-ui-demo-deploy', 'Require AG-UI demo prerequisite jobs', ['examples-ag-ui-e2e']],
  ]) it(`${job} accepts a skipped prerequisite only with merge-queue evidence`, async () => {
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    assert.match(readNamedStep(readJobBlock(workflow, job), step), /ACCEPTED_SKIP: \$\{\{ needs\.ci-scope\.outputs\.queue_verified == 'true' && 'skipped' \|\| 'success' \}\}/);
    for (const prerequisite of prerequisites) {
      const skipped = { [`needs.${prerequisite}.result`]: 'skipped' };
      assert.equal((await runRecoveryBlock(job, step, { expressions: skipped, env: { ACCEPTED_SKIP: 'skipped' } })).result.status, 0);
      assertBlocked(await runRecoveryBlock(job, step, { expressions: skipped, env: { ACCEPTED_SKIP: 'success' } }));
      for (const result of ['failure', 'cancelled']) {
        assertBlocked(await runRecoveryBlock(job, step, { expressions: { [`needs.${prerequisite}.result`]: result }, env: { ACCEPTED_SKIP: 'skipped' } }));
      }
    }
  });
  for (const [job, step, prerequisites] of [
    ['demo-deploy', 'Require demo prerequisite jobs', ['examples-chat-smoke', 'examples-chat-e2e']],
    ['ag-ui-demo-deploy', 'Require AG-UI demo prerequisite jobs', ['examples-ag-ui-e2e']],
  ]) it(`${job} rejects failed or skipped prerequisites before mutation`, async () => {
    assert.equal((await runRecoveryBlock(job, step)).result.status, 0);
    for (const prerequisite of prerequisites) for (const result of ['failure', 'skipped', 'cancelled']) {
      assertBlocked(await runRecoveryBlock(job, step, { expressions: { [`needs.${prerequisite}.result`]: result } }));
    }
  });
  for (const [job, step, ref] of [
    ['deploy', 'Resolve deploy baseline', 'refs/deploy/last-promoted'],
    ['ag-ui-demo-deploy', 'Resolve AG-UI demo deploy baseline', 'refs/deploy/ag-ui-demo-last-promoted'],
  ]) {
    it(`${job} retains the complete last-promoted range across unpromoted parents`, async () => {
      const run = await runRecoveryBlock(job, step, { scenario: { remote: `${promotedSha}\t${ref}\n` } });
      assert.equal(run.result.status, 0, run.result.stderr);
      assert.equal(run.output, `base=${promotedSha}\n`);
      assert.ok(run.calls.some(args => args.join(' ') === `git merge-base --is-ancestor ${promotedSha} ${recoverySha}`));
      assert.ok(!run.calls.some(args => args[1] === 'rev-parse'));
    });
    for (const [name, scenario] of Object.entries({
      missing: { remote: '' }, duplicate: { remote: `${promotedSha}\t${ref}\n${promotedSha}\t${ref}\n` },
      blankline: { remote: `${promotedSha}\t${ref}\n\n` }, uppercase: { remote: `${'A'.repeat(40)}\t${ref}\n` },
      malformed: { remote: `bad\t${ref}\n` }, wrongref: { remote: `${promotedSha}\trefs/heads/main\n` },
      failure: { remoteFailure: true }, unresolved: { remote: `${promotedSha}\t${ref}\n`, missingCommit: true },
      fetchfailure: { remote: `${promotedSha}\t${ref}\n`, missingCommit: true, fetchFailure: true },
      nonancestor: { remote: `${promotedSha}\t${ref}\n`, nonAncestor: true },
    })) it(`${job} blocks ${name} manual marker before mutation`, async () => {
      assertBlocked(await runRecoveryBlock(job, step, { scenario }));
    });
    it(`${job} fetches only the exact validated manual marker when absent locally`, async () => {
      const run = await runRecoveryBlock(job, step, { scenario: { remote: `${promotedSha}\t${ref}\n`, missingCommit: true, fetchMakesCommit: true } });
      assert.equal(run.result.status, 0, run.result.stderr); assert.equal(run.output, `base=${promotedSha}\n`);
      assert.deepEqual(run.calls.filter(args => args[1] === 'fetch'), [['git', 'fetch', '--no-tags', 'origin', promotedSha]]);
    });
    it(`${job} preserves push missing-marker parent fallback`, async () => {
      const run = await runRecoveryBlock(job, step, { expressions: { 'github.event_name': 'push' }, scenario: { remote: '' } });
      assert.equal(run.result.status, 0, run.result.stderr);
      assert.equal(run.output, `base=${unpromotedParent}\n`);
    });
  }
  it('executes all cockpit builds and both PostHog read-only drift gates on manual runs', async () => {
    const build = await runRecoveryBlock('cockpit-examples-build', 'Build cockpit examples (affected on PR, all on main)');
    assert.equal(build.result.status, 0, build.result.stderr);
    assert.deepEqual(build.calls, [['npx', 'nx', 'run-many', '-t', 'build', '--projects=cockpit-*-angular', '--skip-nx-cache']]);
    for (const [step, output] of [['Detect PostHog-relevant changes', 'relevant=true\n'], ['Detect affected', 'is_affected=yes\n']]) {
      const run = await runRecoveryBlock('posthog-sync-plan', step);
      assert.equal(run.result.status, 0, run.result.stderr); assert.equal(run.output, output); assert.deepEqual(run.calls, []);
    }
    const dispatcher = await runRecoveryBlock('cockpit-e2e-dispatcher', 'Compute affected base + head');
    assert.equal(dispatcher.result.status, 0); assert.match(dispatcher.output, /full=true/);
  });
});

it('manual scope uses all fourteen real push outputs and preserves every ordinary scoped lane', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ci-real-full-scope-'));
  try {
    const output = join(directory, 'output');
    const result = spawnSync(process.execPath, ['scripts/ci-scope.mjs', '--event', 'push', '--output', output], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const flags = Object.fromEntries((await readFile(output, 'utf8')).trim().split('\n').map(line => line.split('=')));
    assert.equal(Object.keys(flags).length, 14);
    assert.ok(Object.values(flags).every(value => value === 'true'));
    const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
    const ordinary = ['scripts-tests', 'library', 'library-package', 'angular-compatibility', 'website', 'growth-lifecycle', 'lifecycle', 'growth-research', 'cockpit', 'cockpit-examples-build', 'cockpit-smoke', 'examples-chat-smoke', 'examples-chat-e2e', 'examples-chat-e2e-summary', 'examples-ag-ui-e2e', 'cockpit-e2e-dispatcher', 'cockpit-e2e', 'cockpit-e2e-summary', 'website-e2e', 'posthog-sync-plan'];
    for (const name of ordinary) {
      const job = readJobBlock(workflow, name);
      assert.ok(readJobNeeds(job).includes('ci-scope'), name);
      const guard = readJobFieldBlock(job, 'if');
      const keys = [...guard.matchAll(/needs\.ci-scope\.outputs\.([a-z0-9_]+) == 'true'/g)].map(match => match[1]);
      assert.ok(keys.some(key => flags[key] === 'true'), `${name} must be selected by full scope`);
    }
  } finally { await rm(directory, { recursive: true, force: true }); }
});

it('scope classification failure cannot publish production eligibility', async () => {
  assertBlocked(await runRecoveryBlock('ci-scope', 'Detect changed CI surfaces', { scenario: { commandFailure: 'node' } }));
  for (const event of ['pull_request', 'merge_group']) {
    const run = await runRecoveryBlock('ci-scope', 'Detect changed CI surfaces', { expressions: { 'github.event_name': event, 'github.event.pull_request.base.sha': recoverySha, 'github.event.pull_request.head.sha': recoverySha } });
    assert.equal(run.result.status, 0, run.result.stderr); assert.doesNotMatch(run.output, /main_run=/);
  }
});

for (const [job, step] of [
  ['deploy', 'Check this commit is still the tip of main'],
  ['demo-deploy', 'Check this commit is still the tip of main'],
  ['ag-ui-demo-deploy', 'Check this commit is still the tip of main'],
  ['production-smoke', 'Check this commit is still the tip before recording promotion'],
]) it(`${job} executes the preserved freshness block and fences stale production mutations`, async () => {
  const current = await runRecoveryBlock(job, step);
  assert.equal(current.result.status, 0, current.result.stderr); assert.equal(current.output, 'stale=false\n');
  for (const scenario of [{ remote: '' }, { remoteFailure: true }]) assertBlocked(await runRecoveryBlock(job, step, { scenario }));
  const moved = await runRecoveryBlock(job, step, { scenario: { remote: `${'b'.repeat(40)}\trefs/heads/main\n` } });
  assert.equal(moved.result.status, 0); assert.equal(moved.output, 'stale=true\n');
  // Scheduler eligibility is asserted from YAML separately; Bash mocks do not simulate Actions.
  const block = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), job);
  const mutationNames = {
    deploy: ['Deploy Angular examples to Vercel (production)', 'Promote verified Website artifact unchanged'],
    'demo-deploy': ['Deploy canonical demo to Vercel (production)'],
    'ag-ui-demo-deploy': ['Deploy AG-UI demo SPA to Vercel (production)', 'Record this commit as AG-UI demo promoted'],
    'production-smoke': ['Record this commit as promoted'],
  };
  for (const name of mutationNames[job]) assert.match(readNamedStep(block, name), /if: .*steps.freshness.outputs.stale != 'true'/);
});


it('executes the final Website freshness fence before unchanged-artifact promotion', async () => {
  const step = 'Check this commit is still the tip before Website promotion';
  const current = await runRecoveryBlock('deploy', step);
  assert.equal(current.result.status, 0, current.result.stderr); assert.equal(current.output, 'fresh=true\n');
  for (const scenario of [{ remote: '' }, { remoteFailure: true }]) assertBlocked(await runRecoveryBlock('deploy', step, { scenario }));
  const moved = await runRecoveryBlock('deploy', step, { scenario: { remote: `${'b'.repeat(40)}\trefs/heads/main\n` } });
  assert.equal(moved.result.status, 0); assert.equal(moved.output, 'fresh=false\n');
  const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'deploy');
  const promotion = readNamedStep(job, 'Promote verified Website artifact unchanged');
  assert.match(promotion, /steps.website_promotion_freshness.outputs.fresh == 'true'/);
  assert.match(promotion, /vercel promote "\$\{\{ steps.deploy_website.outputs.deployment_url \}\}"/);
});

it('representative smoke includes the canonical tagged Theming graph', async () => {
  const ci = await readFile('.github/workflows/ci.yml', 'utf8');
  assert.match(ci, /--projects=[^\n]*cockpit-chat-theming-python/);
});

it('runs Theming configuration and network-free graph tests for its aimock React lane', async () => {
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  const scope = readNamedStep(readJobBlock(workflow, 'ci-guards'), 'Test CI scope classifier');
  assert.ok(scope.includes('scripts/react-cockpit/chat-theming-configuration.spec.mjs'));
  // The authored fixture server is gone: e2e runs the real graph on aimock, and
  // the network-free compiled-graph proof is the Python test e2e depends on.
  assert.doesNotMatch(workflow, /chat-theming-fixture\.spec\.mjs/);
  const project = JSON.parse(await readFile('cockpit/chat/theming/react/project.json', 'utf8'));
  assert.deepEqual(project.targets.e2e.dependsOn.at(-1), { target: 'test', projects: ['cockpit-chat-theming-python'] });
  assert.match(readJobBlock(workflow, 'cockpit-e2e'), /output\/playwright\/chat-theming-react\//);
});


it('requires installed native React readiness immediately after owned render state and after build/browser prerequisites', async () => {
  const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'library');
  const name = 'Verify installed native React readiness';
  const step = readNamedStep(job, name);
  assert.match(step, /run: node scripts\/react-parity\/verify-react-readiness\.mjs\s*$/);
  assert.doesNotMatch(withoutLibraryLaneGuard(step), /if:|continue-on-error|\|\|/);
  const owner = readNamedStep(job, 'Verify installed owned render state');
  assert.match(owner, /run: node scripts\/react-parity\/verify-render-state\.mjs/);
  assert.equal(job.slice(job.indexOf(owner) + owner.length, job.indexOf(step)).trim(), '', 'readiness immediately follows owner proof');
  for (const prerequisite of ['Build and validate Angular and React packages', 'Install Chromium for packed runtime consumers', CHROMIUM_INSTALL]) assert.ok(job.indexOf(prerequisite) >= 0 && job.indexOf(prerequisite) < job.indexOf(step));
});


it('runs the Angular list wrapper regression in Firefox on the first chat shard', async () => {
  const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'examples-chat-e2e');
  const install = readNamedStep(job, 'Install Firefox for the Angular list layout regression');
  const regression = readNamedStep(job, 'Verify Angular list wrappers in Firefox');
  for (const step of [install, regression]) assert.match(step, /if: matrix\.shard == 1/);
  assert.match(install, browserInstallPattern('firefox'));
  assert.match(regression, /npx nx e2e examples-chat-angular --skip-nx-cache --skipInstall -- --browser=firefox --grep="ordinary list paragraphs"/);
  assert.ok(job.indexOf(install) < job.indexOf(regression));
});

it('verifies the generative UI engine in the Library quality lane', async () => {
  const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'library');
  const step = readNamedStep(job, 'Verify the generative UI engine');
  assert.match(step, /if: matrix\.lane == 'quality'/);
  assert.match(step, /npx nx run-many -t lint test check-package --projects=intelligent-ui --parallel=1 --skip-nx-cache\s*$/);
  assert.doesNotMatch(step, /continue-on-error|\|\|\s*true|set\s+\+e/);
  const project = JSON.parse(await readFile('libs/intelligent-ui/project.json', 'utf8'));
  for (const target of ['lint', 'test', 'check-package']) assert.ok(project.targets[target], target);
  assert.ok(!project.tags.includes('scope:library'), 'the tag would require an API reference; ci-scope.mjs schedules this job by path');
});

it('verifies the React generative UI example on the first chat shard', async () => {
  const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'examples-chat-e2e');
  const step = readNamedStep(job, 'Verify the React generative UI example');
  assert.match(step, /if: matrix\.shard == 1/);
  assert.match(step, /npx nx run-many -t lint test e2e --projects=examples-chat-react --skip-nx-cache\s*$/);
  assert.doesNotMatch(step, /continue-on-error|\|\|\s*true|set\s+\+e/);
  // After Chromium and the Python environment, which the e2e target needs.
  assert.ok(job.indexOf('uv sync') < job.indexOf(step));
  assert.ok(job.indexOf('browser: chromium') < job.indexOf(step));
  const project = JSON.parse(await readFile('examples/chat/react/project.json', 'utf8'));
  assert.equal(project.targets.e2e.options.config, 'examples/chat/react/e2e/playwright.config.ts');
  assert.equal(project.targets.e2e.options.skipInstall, true);
  assert.ok(project.tags.includes('scope:examples-chat'), 'a change to the example must schedule this job');
  assert.match(job, /examples\/chat\/react\/e2e\/test-results\//);
});

it('runs measured history in all three browsers on the first chat shard', async () => {
  const job = readJobBlock(await readFile('.github/workflows/ci.yml', 'utf8'), 'examples-chat-e2e');
  const install = readNamedStep(job, 'Install WebKit for measured history');
  const regression = readNamedStep(job, 'Verify Angular measured history in Chromium, Firefox and WebKit');
  for (const step of [install, regression]) assert.match(step, /if: matrix\.shard == 1/);
  assert.match(install, browserInstallPattern('webkit'));
  assert.ok(job.indexOf(install) < job.indexOf(regression));
  assert.match(regression, /npx nx run examples-chat-angular:build-measured-history/);
  assert.match(regression, /npx playwright test --config examples\/chat\/angular\/measured-history\/playwright.config.ts\s*$/);
});

it('bounds every Playwright dependency install and configures Ubuntu downloads first', async () => {
  for (const file of ['ci.yml', 'aimock-drift.yml']) {
    const workflow = withoutYamlCommentLines(await readFile(`.github/workflows/${file}`, 'utf8'));
    const steps = workflow.split(/(?=^      - )/m);
    const installs = steps.map((step, index) => ({ step, index })).filter(({ step }) => step.includes(BROWSER_INSTALL_ACTION));
    assert.doesNotMatch(workflow, /npx playwright install/, `${file} installs browsers only through ${BROWSER_INSTALL_ACTION}`);
    assert.equal(installs.length, file === 'ci.yml' ? 13 : 1, `enumerate actual install callers in ${file}`);
    for (const { step, index } of installs) {
      assert.match(step, /timeout-minutes: 10/);
      assert.match(steps[index - 1], /name: Configure bounded Ubuntu package downloads/);
      assert.match(steps[index - 1], /sudo "\$\(command -v node\)" scripts\/configure-ci-apt\.mjs/);
      assert.equal(steps[index - 1].match(/^        if: (.*)$/m)?.[1], step.match(/^        if: (.*)$/m)?.[1], 'setup and installation share any existing guard');
    }
  }
  const workflow = await readFile('.github/workflows/ci.yml', 'utf8');
  assert.match(readNamedStep(readJobBlock(workflow, 'ci-guards'), 'Test CI scope classifier'), /scripts\/configure-ci-apt\.spec\.mjs/);
});
