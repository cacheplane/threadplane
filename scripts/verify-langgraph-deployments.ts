#!/usr/bin/env npx tsx
/**
 * Check deployment health and optionally read graph metadata without starting runs.
 *
 * Usage:
 *   npx tsx scripts/verify-langgraph-deployments.ts
 *   npx tsx scripts/verify-langgraph-deployments.ts --capability streaming
 *   npx tsx scripts/verify-langgraph-deployments.ts --smoke
 */
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { parseArgs } from 'node:util';
import { verifyGraphs, verifyHealth } from './verify-shared-deployment';

const urls: Record<string, string> = JSON.parse(
  readFileSync(resolve(__dirname, '../deployment-urls.json'), 'utf-8')
);

const {
  values: { capability, smoke },
} = parseArgs({
  options: { capability: { type: 'string' }, smoke: { type: 'boolean' } },
});
if (capability !== undefined && !Object.hasOwn(urls, capability)) {
  console.error(`Unknown capability: ${capability}`);
  process.exit(1);
}

const graphNames = new Map([
  ['planning', 'da-planning'],
  ['filesystem', 'da-filesystem'],
  ['skills', 'da-skills'],
]);

const entries = capability
  ? [[capability, urls[capability]] as const]
  : Object.entries(urls);

async function main() {
  const health = new Map<string, Promise<void>>();
  let passed = 0;
  let failed = 0;
  for (const [name, url] of entries) {
    if (!url || url === 'PENDING_DEPLOYMENT' || url.includes('placeholder')) {
      console.log(`${name}: skipped (pending deployment)`);
      continue;
    }

    try {
      const ready = health.get(url) ?? verifyHealth(url);
      health.set(url, ready);
      await ready;
      if (smoke) await verifyGraphs(url, [graphNames.get(name) ?? name]);
      console.log(`${name}: healthy${smoke ? ', checked graph' : ''}`);
      passed++;
    } catch (error) {
      console.error(
        `${name}: ${error instanceof Error ? error.message : 'check failed'}`
      );
      failed++;
    }
  }

  console.log(`${passed} passed, ${failed} failed out of ${entries.length}`);
  if (passed + failed === 0)
    console.error('No active deployments were checked.');
  if (!passed || failed) process.exitCode = 1;
}

main();
