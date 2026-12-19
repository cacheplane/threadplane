import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createRailwayContext, project } from 'railway/iac';
import demo from './ag-ui-demo/.railway/railway.ts';
import cockpit from './threadplane-ag-ui/.railway/railway.ts';

const targets = [
  {
    name: 'threadplane-ag-ui',
    id: '5d9f70b9-895c-4319-b1e2-9a433d68b57c',
    program: cockpit,
    uploads: {
      'ag-ui-dev': '../ag-ui-dev',
      'ag-ui-maf': '../ag-ui-maf',
      'ag-ui-mastra': '../ag-ui-mastra',
    },
  },
  {
    name: 'ag-ui-demo',
    id: '99c253cd-1ecf-4ebe-b048-70169ed10f55',
    program: demo,
    uploads: { 'ag-ui-demo': '../../examples/ag-ui/python' },
  },
];

for (const { name, id, program, uploads } of targets) {
  const evaluate = async (projectId, environment) =>
    program(createRailwayContext({ projectId, environment }), project);

  test(`${name} rejects the wrong project or environment`, async () => {
    await assert.rejects(evaluate('wrong-project', 'production'), /project/);
    await assert.rejects(evaluate(id, 'staging'), /production/);
  });

  test(`${name} preserves the production inventory and upload settings`, async () => {
    const config = await evaluate(id, 'production');
    assert.equal(config.name, name);
    assert.equal(config.id, id);
    assert.deepEqual(config.variables, { managed: false });

    const resources = config.resources;
    const expected = Object.keys(uploads).map((key) => `service.${key}`);
    if (program === cockpit) expected.push('volume.ag-ui-mastra-volume');
    assert.deepEqual(resources.map((r) => r.address).sort(), expected.sort());

    for (const [service, dir] of Object.entries(uploads)) {
      const node = resources.find((r) => r.address === `service.${service}`);
      assert.equal(node.kind, 'empty', 'railway up supplies the source');
      assert.equal(node.source, undefined);
      assert.equal(node.configFile, undefined);
      assert.equal(node.variables, undefined);
      assert.equal(node.networking, undefined);
      assert.deepEqual(node.volumeMounts ?? {}, {});
      if (service !== 'ag-ui-mastra') {
        assert.equal(node.volumeAttachments, undefined);
      }
      assert.deepEqual(node.build, {
        builder: 'DOCKERFILE',
        dockerfilePath: 'Dockerfile',
      });
      assert.deepEqual(node.deploy, {
        healthcheckPath: '/ok',
        healthcheckTimeout: 60,
        restartPolicyType: 'ON_FAILURE',
        restartPolicyMaxRetries: 3,
        multiRegionConfig: { 'us-west2': { numReplicas: 1 } },
      });

      // Keep both deployment paths consistent until the legacy files retire.
      const file = new URL(`${dir}/railway.json`, import.meta.url);
      const { $schema, ...legacy } = JSON.parse(readFileSync(file, 'utf8'));
      const { multiRegionConfig, ...deploy } = node.deploy;
      assert.deepEqual(legacy, { build: node.build, deploy }, file.pathname);
    }
  });
}

test('only Mastra mounts the existing volume, at /data', async () => {
  const { resources } = await cockpit(
    createRailwayContext({
      environment: 'production',
      projectId: targets[0].id,
    }),
    project
  );
  const volume = resources.find((r) => r.type === 'volume');
  assert.deepEqual(volume.config, { region: 'us-west2', sizeMB: 5000 });
  const mastra = resources.find((r) => r.name === 'ag-ui-mastra');
  assert.deepEqual(mastra.volumeAttachments, {
    'ag-ui-mastra-volume': {
      volume: volume.address,
      mountPath: '/data',
      volumeConfig: volume.config,
    },
  });
});
