import assert from 'node:assert/strict';
import { test as base } from '@playwright/test';
import { prepareConsumer, root } from './prepare-consumer';
export type RetainedConsumer = ReturnType<
  typeof import('../tooling/retained-build.mjs').readRetainedBuild
>;
// Fresh-build cases never request this fixture. Servers and browser state
// remain owned by each test, even when workers read the same capture.
export const test = base.extend<
  { retainedConsumer: RetainedConsumer },
  { preparedConsumer: RetainedConsumer }
>({
  preparedConsumer: [
    async ({}, use, workerInfo) => {
      const { selectedFramework } = await import('../tooling/commands.mjs');
      const framework = selectedFramework(
        workerInfo.project.metadata.framework
      );
      const { readRetainedBuild } = await import(
        '../tooling/retained-build.mjs'
      );
      if (
        framework === 'react' &&
        process.env.NATIVE_SHARE_REACT_BUILD === '1'
      ) {
        const directory = process.env.NATIVE_REACT_CAPTURE;
        assert.ok(directory, 'Missing React capture from global setup');
        const retained = readRetainedBuild(directory);
        assert.equal(retained.framework, framework);
        await use(retained);
        return;
      }
      const { directory, dispose } = await prepareConsumer(framework);
      try {
        await use(readRetainedBuild(directory));
      } finally {
        dispose();
      }
    },
    { scope: 'worker', timeout: 300_000 },
  ],
  retainedConsumer: async ({ preparedConsumer }, use, testInfo) => {
    const { selectedFramework } = await import('../tooling/commands.mjs');
    const framework = selectedFramework(testInfo.project.metadata.framework);
    const { inputFingerprint, buildInputRoots } = await import(
      '../tooling/consumer.mjs'
    );
    assert.deepEqual(
      inputFingerprint(root, buildInputRoots(root, framework)),
      preparedConsumer.inputs,
      'Native consumer inputs changed after worker preparation'
    );
    await use(preparedConsumer);
  },
});
