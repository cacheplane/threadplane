#!/usr/bin/env npx tsx
/** Check the deployed decision path without submitting a prompt. */
import { parseArgs } from 'node:util';
import {
  getSharedUrl,
  verifyGraphs,
  verifyHealth,
} from '../verify-shared-deployment';
import { isEntryPoint } from '../entry-point.mjs';

async function main() {
  const { values } = parseArgs({ options: { url: { type: 'string' } } });
  const url = (values.url ?? getSharedUrl()).replace(/\/+$/, '');
  await verifyHealth(url);
  await verifyGraphs(url, ['decisions']);
  console.log(
    'Verified the deployed choose_components → generate path. No model ran.'
  );
}

if (isEntryPoint(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(
      error instanceof Error ? error.message : 'Decision graph check failed'
    );
    process.exitCode = 1;
  });
}
