// Run against a single GitHub run downloaded with
// gh run download RUN_ID --pattern 'website-metrics-*' --dir dist/ci-metrics
// node apps/website/scripts/check-website-metrics.mjs dist/ci-metrics
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function reconcile(inventory, reports, preview) {
  const suites = [
    'site',
    'control-plane',
    'agents',
    'ag-ui',
    'chat',
    'chat-tools',
    'render',
    'built',
    'copy',
    'bfcache',
  ];
  if (preview) suites.push('preview');
  let count = 0;
  let flaky = 0;
  for (const suite of suites) {
    const expected = new Set(inventory[suite]);
    if (!expected.size || expected.size !== inventory[suite].length)
      throw new Error('Missing or duplicate inventory for ' + suite);
    const phases =
      suite === 'copy'
        ? ['public-copy']
        : ['built', 'bfcache', 'preview'].includes(suite)
        ? [suite]
        : Array.from(
            {
              length: suite === 'site' ? 3 : suite === 'control-plane' ? 2 : 1,
            },
            (_, index) => 'local-' + suite + '-' + (index + 1)
          );
    for (const phase of phases) {
      const report = reports.get(phase);
      if (report?.status !== 'passed' || !report.cases.length)
        throw new Error('Missing or unsuccessful Website report for ' + phase);
      for (const test of report.cases) {
        const key = JSON.stringify(test.titlePath);
        if (!expected.delete(key))
          throw new Error(
            'Unexpected or duplicate case in ' + phase + ' ' + key
          );
        if (
          !['expected', 'flaky'].includes(test.outcome) ||
          !test.attempts.some((a) => a.status === 'passed' && a.requests)
        )
          throw new Error('Missing measured pass for ' + key);
        count++;
        if (test.outcome === 'flaky') flaky++;
      }
    }
    if (expected.size)
      throw new Error(
        'Unexecuted cases in ' + suite + '\n' + [...expected].join('\n')
      );
  }
  return { count, flaky };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const root = process.argv[2];
  const reports = new Map();
  let inventory;
  // A rerun of failed jobs retains successful shards from earlier attempts.
  // Choose the newest artifact for each job before reading its contents.
  const jobs = new Map();
  for (const dir of readdirSync(root)) {
    const match = /^website-metrics-(.+)-(\d+)$/.exec(dir);
    if (!match) continue;
    const [, name, attempt] = match;
    if (Number(attempt) > (jobs.get(name)?.attempt ?? 0))
      jobs.set(name, { dir, attempt: Number(attempt) });
  }
  for (const { dir } of jobs.values()) {
    for (const file of readdirSync(join(root, dir))) {
      if (!file.endsWith('.json')) continue;
      const data = JSON.parse(readFileSync(join(root, dir, file), 'utf8'));
      if (file === 'inventory.json') inventory = data;
      if (!data.cases) continue;
      if (process.env.GITHUB_SHA && data.revision !== process.env.GITHUB_SHA)
        throw new Error('Wrong commit for ' + data.phase);
      if (reports.has(data.phase))
        throw new Error('Duplicate phase ' + data.phase);
      reports.set(data.phase, data);
    }
  }
  if (!inventory) throw new Error('Missing Website coverage inventory');
  const result = reconcile(
    inventory,
    reports,
    process.argv.includes('--preview') || reports.has('preview')
  );
  console.log(
    `Verified ${result.count} Website executions including ${result.flaky} flaky passes.`
  );
}
