import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
test('Nx uses the isolated installed native build with required package dependencies', () => {
  const project = JSON.parse(
    readFileSync(
      new URL(
        '../../cockpit/runtimes/mastra/react/project.json',
        import.meta.url
      )
    )
  );
  assert.equal(
    project.targets.build.options.command,
    'node scripts/react-cockpit/build.mjs runtimes-mastra'
  );
  assert.deepEqual(project.targets.build.dependsOn.filter(edge => edge.target === 'build'), [
    { target: 'build', projects: ['core', 'content', 'react'] },
  ]);
  assert.deepEqual(project.targets.build.outputs, [
    '{workspaceRoot}/dist/cockpit/runtimes/mastra/react',
  ]);
  assert.deepEqual(project.targets.e2e.dependsOn, ['build']);
  assert.deepEqual(project.targets.e2e.inputs, ['default', 'reactAimockBackend']);
  assert.equal(project.targets['prepare-fixture'], undefined);
});
