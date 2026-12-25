import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
test('uses the installed native build and the aimock-backed browser target', () => {
  const project = JSON.parse(
    readFileSync(
      new URL(
        '../../cockpit/runtimes/microsoft-agent-framework/react/project.json',
        import.meta.url
      )
    )
  );
  assert.equal(
    project.targets.build.options.command,
    'node scripts/react-cockpit/build.mjs runtimes-microsoft-agent-framework'
  );
  assert.deepEqual(project.targets.build.dependsOn.filter(edge => edge.target === 'build'), [
    { target: 'build', projects: ['core', 'content', 'react'] },
  ]);
  assert.deepEqual(project.targets.build.outputs, [
    '{workspaceRoot}/dist/cockpit/runtimes/microsoft-agent-framework/react',
  ]);
  assert.equal(project.targets.e2e.executor, '@nx/playwright:playwright');
  assert.equal(project.targets.e2e.cache, false);
  assert.deepEqual(project.targets.e2e.dependsOn, ['build']);
  assert.deepEqual(project.targets.e2e.inputs, ['default', 'reactAimockBackend']);
  assert.equal(project.targets.e2e.options.config, 'cockpit/runtimes/microsoft-agent-framework/react/e2e/playwright.config.ts');
  assert.equal(project.targets['prepare-fixture'], undefined);
});
