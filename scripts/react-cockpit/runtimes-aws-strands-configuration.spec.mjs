import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { deriveCockpitCaps, selectCockpitCaps } from '../cockpit-matrix.mjs';
import { reactCockpitConfiguration } from './configuration.mjs';
import { copyStrandsRecipes } from './copy-strands-recipes.mjs';

test('only the Strands consumer gets the scheduler recipes beside its React app', t => {
  const root = mkdtempSync(join(tmpdir(), 'strands-recipes-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const consumer = join(root, 'consumer');
  const shared = 'cockpit/runtimes/aws-strands/shared';
  const recipes = ['approval-policy.ts', 'receipt.ts', 'recovery.ts'];
  mkdirSync(join(root, shared), { recursive: true });
  for (const file of [...recipes, 'project.json', 'recovery.spec.ts', 'fixture.ts']) {
    writeFileSync(join(root, shared, file), file);
  }
  mkdirSync(consumer);
  copyStrandsRecipes(root, consumer, reactCockpitConfiguration('runtimes-mastra'));
  assert.deepEqual(readdirSync(consumer), []);
  const config = reactCockpitConfiguration('runtimes-aws-strands');
  copyStrandsRecipes(root, consumer, config);
  const target = join(consumer, config.appPath, 'src', '../../shared');
  assert.deepEqual(readdirSync(target).sort(), recipes);
  for (const file of recipes) assert.equal(readFileSync(join(target, file), 'utf8'), file);
});

test('a shared recipe selects both Strands browser targets without widening the matrix', { timeout: 100000 }, () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const affectedBy = file => new Set(JSON.parse(execFileSync(process.execPath, [
    fileURLToPath(import.meta.resolve('nx/bin/nx.js')), 'show', 'projects',
    '--affected', `--files=cockpit/runtimes/aws-strands/${file}`, '--json',
  ], {
    cwd: root, encoding: 'utf8', timeout: 45000,
    env: { ...process.env, NX_DAEMON: 'false', NX_ISOLATE_PLUGINS: 'false', NX_LOAD_DOT_ENV_FILES: 'false' },
  })));
  const caps = deriveCockpitCaps(root);
  const selected = affected => selectCockpitCaps(caps, affected, { fullFleet: false })
    .map(cap => cap.angular).sort();
  const affected = affectedBy('shared/approval-policy.ts');
  assert.ok(affected.has('cockpit-strands-recipes'));
  const projects = selected(affected);
  assert.deepEqual(projects.filter(project => project.startsWith('cockpit-runtimes-aws-strands-')), [
    'cockpit-runtimes-aws-strands-angular',
    'cockpit-runtimes-aws-strands-react',
  ]);
  // Both apps also feed website builds and their transitive dependents.
  assert.deepEqual(projects, selected(affectedBy('angular/src/app/aws-strands.component.ts')));
  assert.ok(projects.length < caps.length);
});

test('uses the installed native build and the aimock-backed browser target', () => {
  const project = JSON.parse(
    readFileSync(
      new URL(
        '../../cockpit/runtimes/aws-strands/react/project.json',
        import.meta.url
      )
    )
  );
  assert.equal(
    project.targets.build.options.command,
    'node scripts/react-cockpit/build.mjs runtimes-aws-strands'
  );
  assert.deepEqual(project.targets.build.dependsOn.filter(edge => edge.target === 'build'), [
    { target: 'build', projects: ['core', 'content', 'react'] },
  ]);
  assert.deepEqual(project.targets.build.outputs, [
    '{workspaceRoot}/dist/cockpit/runtimes/aws-strands/react',
  ]);
  assert.equal(project.targets.e2e.executor, '@nx/playwright:playwright');
  assert.equal(project.targets.e2e.cache, false);
  assert.deepEqual(project.targets.e2e.dependsOn, ['build']);
  assert.deepEqual(project.targets.e2e.inputs, ['default', 'reactAimockBackend']);
  assert.equal(project.targets['prepare-fixture'], undefined);
  assert.equal(
    project.targets.e2e.options.config,
    'cockpit/runtimes/aws-strands/react/e2e/playwright.config.ts'
  );
});
