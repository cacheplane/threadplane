// nx run answer-ui:benchmark-conversation. See ../../BENCHMARK.md for the measurements.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';
import { chromium, type CDPSession, type Page } from 'playwright';
import { packaged, runtimeFiles } from '../../package/runtime-files.mjs';
import type { WorkerPolicy } from '../../src/binding';
import { stats } from '../workloads';

const { values } = parseArgs({
  options: {
    counts: { type: 'string', default: '1,5,20' },
    trials: { type: 'string', default: '1' },
  },
});
const counts = values.counts.split(',').map(Number);
assert.ok(
  counts.every((n) => [1, 5, 20].includes(n)),
  'Choose from 1,5,20'
);
const trials = Number(values.trials);
assert.ok(
  Number.isSafeInteger(trials) && trials > 0,
  'Expected a positive trial count'
);

// Bundle the chat registrations and their dynamic imports, including the
// package's actual worker and Wasm. Fulfil every request from memory.
const bundle = await build({
  entryPoints: ['e2e/conversation/angular.ts', 'e2e/conversation/react.tsx'],
  bundle: true,
  splitting: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  outdir: '/',
  write: false,
  define: { 'process.env.NODE_ENV': '"production"', ngDevMode: 'false' },
  plugins: [packaged],
});
const files = new Map([
  ...bundle.outputFiles.map((file) => [file.path, file.text] as const),
  ...Object.entries(await runtimeFiles()).map(
    ([path, text]) => ['/' + path, text] as const
  ),
]);
const frameworks = ['angular', 'react'] as const;
const policies = [
  'visible',
  'managed',
  'always',
] as const satisfies readonly WorkerPolicy[];

async function workers(page: Page, expected: number) {
  const end = Date.now() + 10_000;
  while (page.workers().length !== expected && Date.now() < end)
    await delay(25);
  const count = page.workers().length;
  assert.equal(count, expected, 'Live Chromium workers');
  return count;
}

const round = (n: number) => +n.toFixed(2);
async function memory(tab: CDPSession, browser: CDPSession) {
  await tab.send('HeapProfiler.collectGarbage');
  const { usedSize } = await tab.send('Runtime.getHeapUsage');
  // Only the renderer PIDs of this trial's fresh, single-page browser.
  const { processInfo } = await browser.send('SystemInfo.getProcessInfo');
  const ids = processInfo.filter((p) => p.type === 'renderer').map((p) => p.id);
  assert.ok(ids.length);
  const rss = execFileSync('ps', ['-o', 'rss=', '-p', ids.join(',')], {
    encoding: 'utf8',
  })
    .trim()
    .split(/\s+/)
    .map(Number);
  assert.equal(rss.length, ids.length);
  assert.ok(rss.every((value) => value > 0));
  return {
    heapMiB: round(usedSize / 1048576),
    rssMiB: round(rss.reduce((a, b) => a + b, 0) / 1024),
  };
}

async function trial(
  framework: (typeof frameworks)[number],
  policy: (typeof policies)[number],
  count: number
) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 850 },
    });
    const cdp = await browser.newBrowserCDPSession();
    const tab = await page.context().newCDPSession(page);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let peak = 0;
    page.on('worker', () => {
      peak = Math.max(peak, page.workers().length);
    });
    const origin = 'http://127.0.0.1';
    await page.route('**/*', (route) => {
      const { origin: host, pathname } = new URL(route.request().url());
      const html = pathname === '/';
      const body = html
        ? `<!doctype html><style>
             body { width: 640px; margin: auto }
             article, footer { box-sizing: border-box; min-height: 100vh; padding: 24px 0 }
           </style><main></main><footer></footer><script type="module" src="/${framework}.js"></script>`
        : files.get(pathname);
      if (host !== origin || !body) {
        errors.push('Unexpected request ' + route.request().url());
        return route.abort();
      }
      return route.fulfill({
        body,
        contentType: html ? 'text/html' : 'text/javascript',
      });
    });
    await page.goto(origin + '/#' + policy);
    await page.waitForFunction(() => !!window.conversation);
    const baseline = await memory(tab, cdp);
    const live = policy === 'always' ? count : 1;
    const drawn = policy === 'visible' ? 1 : count;
    const load = async (cycle: 1 | 2) => {
      const ms = await page.evaluate((n) => window.conversation.load(n), count);
      await page.waitForFunction(
        ([started, ready]) =>
          window.conversation.events.started === started &&
          document.querySelectorAll('.tp-answer-ui[data-status=ready]')
            .length === ready,
        [count * cycle, drawn]
      );
      await workers(page, live);
      assert.equal(await page.locator('article .metric').count(), drawn);
      return round(ms);
    };
    const coldMs = await load(1);
    const startupPeak = peak;
    const opened = await memory(tab, cdp);
    await page.evaluate(() => window.conversation.visit());
    assert.equal(await page.locator('article .metric').count(), count);
    const active = await workers(page, live);
    const settled = await memory(tab, cdp);
    await page.locator('footer').evaluate((el) => el.scrollIntoView());
    // Stay away past the 400 ms grace period even for the policy expected
    // to keep every worker. Check the actual count before the return edit.
    await delay(600);
    const hidden = await workers(page, policy === 'always' ? count : 0);
    const { returnMs, samples } = await page.evaluate(() =>
      window.conversation.edit()
    );

    // Remove the entire transcript with the page still alive. Reopen the
    // same history with warm modules, then tear down the framework itself.
    await page.evaluate(() => window.conversation.clear());
    await page.waitForFunction(
      (n) => window.conversation.events.disposed === n,
      count
    );
    await workers(page, 0);
    assert.equal(await page.locator('article').count(), 0);
    const released = await memory(tab, cdp);
    const warmMs = await load(2);
    await page.evaluate(() => window.conversation.dispose());
    const after = await workers(page, 0);
    assert.deepEqual(await page.evaluate(() => window.conversation.events), {
      started: count * 2,
      disposed: count * 2,
      frames: count + drawn,
      errors: [],
    });
    assert.deepEqual(errors, []);
    const { medianMs, p95Ms } = stats(samples);
    return {
      chromium: browser.version(),
      framework,
      count,
      policy,
      workers: { startupPeak, active, hidden, after },
      timing: { coldMs, warmMs, returnMs: round(returnMs), medianMs, p95Ms },
      memory: { baseline, opened, settled, released },
    };
  } finally {
    await browser.close();
  }
}

for (let run = 0; run < trials; run++) {
  const rows = [];
  const offset = run % policies.length;
  const order = [...policies.slice(offset), ...policies.slice(0, offset)];
  for (const count of counts) {
    for (const framework of run % 2 ? [...frameworks].reverse() : frameworks) {
      for (const policy of order) {
        console.log('Trial', run + 1, framework, count, policy);
        rows.push(await trial(framework, policy, count));
      }
    }
  }
  console.log('Chromium', rows[0].chromium, process.platform, process.arch);
  console.table(
    rows.map(({ framework, count, policy, workers, timing }) => ({
      framework,
      count,
      policy,
      ...workers,
      ...timing,
    }))
  );
  console.log('Memory in MiB');
  console.table(
    rows.map(({ framework, count, policy, memory }) => ({
      framework,
      count,
      policy,
      emptyRSS: memory.baseline.rssMiB,
      openedRSS: memory.opened.rssMiB,
      editedRSS: memory.settled.rssMiB,
      clearedRSS: memory.released.rssMiB,
      emptyHeap: memory.baseline.heapMiB,
      openedHeap: memory.opened.heapMiB,
      editedHeap: memory.settled.heapMiB,
      clearedHeap: memory.released.heapMiB,
    }))
  );
}
