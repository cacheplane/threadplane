import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { parse } from 'yaml';
import metrics from '../.github/actions/runner-resources/measure.cjs';

const action = './.github/actions/runner-resources';
const yaml = path => parse(readFileSync(path, 'utf8'));

test('counts busy CPU across cores once and takes the highest used-memory sample', () => {
  const start = metrics.busyTicks('cpu  100 10 50 800 20 3 5 6 10 2\ncpu0 0 0');
  const end = metrics.busyTicks('cpu  300 12 70 900 30 4 8 9 40 3');
  const ram = metrics.usedKiB('MemTotal: 16384 kB\nMemFree: 0 kB\nMemAvailable: 4095 kB');
  assert.deepEqual(metrics.summarize(start, end, 100, [10, ram, 50]), {
    cpu_seconds: 2.26, peak_ram_mib: 13, ram_samples: 3,
  });
  assert.throws(() => metrics.busyTicks('cpu 1'));
  assert.throws(() => metrics.usedKiB('MemTotal: 10 kB'));
  assert.throws(() => metrics.summarize(end, start, 100, [1]));
});

test('all browser runners measure once before setup and post even on failure', () => {
  const { runs } = yaml(action + '/action.yml');
  assert.equal(runs.post, runs.main);
  assert.equal(runs['post-if'], 'always()');
  const workspace = './.github/actions/setup-workspace';
  assert.deepEqual(yaml(workspace + '/action.yml').runs.steps[0], { uses: action });
  const files = readdirSync('.github/workflows').filter(file => file.endsWith('.yml'));
  const covered = [];
  for (const file of files) {
    const { jobs } = yaml('.github/workflows/' + file);
    for (const [name, { steps = [] }] of Object.entries(jobs)) {
      if (!steps.some(step => step.uses?.includes('install-playwright-browser') ||
        /playwright (test|install)|nx e2e|:e2e|:deployed-smoke|:verify-docs-deployment|-t e2e/.test(step.run)) &&
        !['website-preview-build', 'website-e2e-assets'].includes(name)) continue;
      const setup = steps.filter(step => [workspace, action].includes(step.uses));
      assert.equal(setup.length, 1, file + ' ' + name);
      assert.equal(setup[0].if, undefined);
      const checkout = steps.findIndex(step => step.uses?.startsWith('actions/checkout@'));
      assert.ok(checkout >= 0 && steps[checkout + 1] === setup[0], file + ' ' + name);
      covered.push(name);
    }
  }
  for (const name of ['website-e2e', 'cockpit-e2e', 'website-preview-e2e', 'replay', 'test', 'deploy', 'production-smoke'])
    assert.ok(covered.includes(name), name);
});

test('Linux main and post hooks emit JSON and a summary and stop the sampler', {
  skip: process.platform !== 'linux',
}, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'runner-metrics-test-'));
  const env = { ...process.env, RUNNER_TEMP: dir, GITHUB_STATE: join(dir, 'state'), GITHUB_STEP_SUMMARY: join(dir, 'summary') };
  const invoke = () => execFileSync(process.execPath, [action + '/measure.cjs'], { env, encoding: 'utf8' });
  try {
    invoke();
    env.STATE_metrics = readFileSync(env.GITHUB_STATE, 'utf8').trim().split('=')[1];
    await new Promise(resolve => setTimeout(resolve, 1500));
    const output = invoke();
    const row = JSON.parse(output.split('RUNNER_RESOURCES ')[1]);
    assert.ok(row.cpu_seconds >= 0 && row.peak_ram_mib > 0 && row.ram_samples >= 3);
    assert.match(readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8'), /Peak RAM/);
    assert.equal(readFileSync(join(JSON.parse(env.STATE_metrics).dir, 'stop'), 'utf8'), '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
