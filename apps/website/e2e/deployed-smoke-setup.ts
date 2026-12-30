import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { smokeDeployment } from '../deployed-smoke';
import { waitForDocsRevision } from '../scripts/docs-deployment';
import {
  seedRuntimeBypass,
  RUNTIME_BYPASS_STORAGE_STATE,
} from './runtime-bypass-setup';

export default async function verifyPreview() {
  const { website, examples, bypass } = smokeDeployment(process.env);
  const api = { [website]: 0, [examples]: 0 };
  function record(origin: string) {
    if (!process.env['WEBSITE_METRICS_PHASE']) return;
    api[origin]++;
    const directory = resolve(__dirname, '../../../dist/website-metrics');
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, 'preview-setup.json'),
      JSON.stringify({ phase: 'preview-setup', requests: { api } }, null, 2)
    );
  }
  const verify = () =>
    waitForDocsRevision({
      origin: website,
      revision: process.env['DOCS_DEPLOYMENT_REVISION']!,
      bypassOrigin: website,
      bypassSecret: bypass,
      attempts: 1,
      fetchRevision: (url, init) => {
        record(website);
        return fetch(url, init);
      },
    });
  await verify();
  record(examples);
  if (
    (await seedRuntimeBypass({
      RUNTIME_BYPASS_ORIGIN: examples,
      VERCEL_EXAMPLES_AUTOMATION_BYPASS_SECRET:
        process.env['VERCEL_EXAMPLES_AUTOMATION_BYPASS_SECRET'],
    })) !== 'seeded'
  )
    throw new Error('Missing preview cookie');
  return async () => {
    try {
      await verify();
    } finally {
      unlinkSync(RUNTIME_BYPASS_STORAGE_STATE);
    }
  };
}
