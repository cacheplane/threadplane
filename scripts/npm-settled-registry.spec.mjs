import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withSettledRegistryRetry } from './npm-settled-registry.mjs';

const now = () => Date.parse('2026-01-01T12:00:00Z');
const settled = { npm_config_before: '2026-01-01T06:00:00.000Z' };

for (const asynchronous of [false, true])
  test(`retries a failed ${asynchronous ? 'async' : 'sync'} install once against the settled registry`, async () => {
    const attempts = [];
    const install = (failures) => (extra) => {
      attempts.push(extra);
      const failed = attempts.length <= failures;
      if (asynchronous)
        return failed ? Promise.reject(new Error('E404')) : Promise.resolve('ok');
      if (failed) throw new Error('E404');
      return 'ok';
    };

    assert.equal(await withSettledRegistryRetry(install(0), now), 'ok');
    assert.deepEqual(attempts.splice(0), [{}]);

    assert.equal(await withSettledRegistryRetry(install(1), now), 'ok');
    assert.deepEqual(attempts.splice(0), [{}, settled]);

    await assert.rejects(async () => withSettledRegistryRetry(install(2), now), /E404/);
    assert.equal(attempts.length, 2);
  });
