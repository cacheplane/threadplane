// nx run answer-ui:benchmark-conversation. See ../../BENCHMARK.md for the measurements.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpus } from 'node:os';
import { basename } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { build } from 'esbuild';
import { chromium, type CDPSession, type Page } from 'playwright';
import { packaged, runtimeFiles } from '../../package/runtime-files.mjs';
import type { WorkerPolicy } from '../../src/binding';
import { leaveEvidence } from '../evidence';
import { stats } from '../workloads';

const { values } = parseArgs({
  options: {
    counts: { type: 'string', default: '1,5,20' },
    trials: { type: 'string', default: '1' },
    managed: { type: 'boolean', default: false },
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
  metafile: true,
  splitting: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  outdir: '/',
  write: false,
  define: { 'process.env.NODE_ENV': '"production"', ngDevMode: 'false' },
  plugins: [packaged],
});
const assets = await runtimeFiles();
const files = new Map([
  ...bundle.outputFiles.map((file) => [file.path, file.text] as const),
  ...Object.entries(assets).map(([path, text]) => ['/' + path, text] as const),
]);
// Look inside split chunks, including any dependencies accidentally moved
// into a framework's initial download. QuickJS and Effect ship in the worker.
const guestFiles = new Set(Object.keys(assets).map((path) => '/' + path));
const compilerFiles = new Set<string>();
for (const [file, output] of Object.entries(bundle.metafile.outputs)) {
  const path = '/' + basename(file);
  for (const input of Object.keys(output.inputs)) {
    if (input === 'src/page-compiler.ts') compilerFiles.add(path);
    if (
      /^src\/(page-compiler|compiler|client|index)\.ts$/.test(input) ||
      /node_modules\/(effect|quickjs-emscripten-core|@jitl|@babel\/parser)\//.test(
        input
      )
    )
      guestFiles.add(path);
  }
}
assert.ok(compilerFiles.size, 'Expected to find the compiler in the bundle');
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
  const name = `conversation ${framework} ${policy} ${count}`;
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
    const requested = new Set<string>();
    await page.route('**/*', (route) => {
      const { origin: host, pathname } = new URL(route.request().url());
      requested.add(pathname);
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
    await page.evaluate(() => window.conversation.markdown());
    await page
      .getByText('Printing costs $2 a copy.', { exact: true })
      .waitFor();
    assert.equal(peak, 0, 'Markdown started a worker');
    assert.deepEqual(
      [...requested].filter((path) => guestFiles.has(path)),
      [],
      'Markdown loaded the compiler, runtime or guest'
    );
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
    assert.ok([...compilerFiles].some((path) => requested.has(path)));
    assert.ok(requested.has('/chunks/engine.js'));
    assert.ok(requested.has('/chunks/worker-text.js'));
    const startupPeak = peak;
    const opened = await memory(tab, cdp);
    await page.evaluate(() => window.conversation.visit());
    assert.equal(await page.locator('article .metric').count(), count);
    const active = await workers(page, live);
    const settled = await memory(tab, cdp);
    const hidden = policy === 'always' ? count : 0;
    const returns = [];
    // Wait for physical suspension before *each* sample. Always has no
    // restore, so keep one return edit as a control past the grace period.
    for (let i = 0; i < (hidden ? 1 : 20); i++) {
      await page.locator('footer').evaluate((el) => el.scrollIntoView());
      if (hidden) await delay(600);
      await workers(page, hidden);
      returns.push(
        await page.evaluate((i) => window.conversation.returnEdit(i), i)
      );
      await workers(page, live);
    }
    const samples = await page.evaluate(() => window.conversation.edit());

    // Remove the entire transcript with the page still alive. Reopen the
    // same history with warm modules, then tear down the framework itself.
    const teardown = async (unmount: boolean) => {
      await page.evaluate((all) => window.conversation.teardown(all), unmount);
      await page.waitForFunction(
        (n) => window.conversation.events.disposed === n,
        count * (unmount ? 2 : 1)
      );
      assert.deepEqual(
        await page.evaluate(() => window.conversation.callbacks()),
        { intervals: 0, frames: 0 },
        'Callbacks left after ' + (unmount ? 'unmount' : 'clear')
      );
      return workers(page, 0);
    };
    await teardown(false);
    assert.equal(await page.locator('article').count(), 0);
    const released = await memory(tab, cdp);
    const warmMs = await load(2);
    const after = await teardown(true);
    const unmounted = await memory(tab, cdp);
    assert.deepEqual(await page.evaluate(() => window.conversation.events), {
      started: count * 2,
      disposed: count * 2,
      frames: count + drawn,
      errors: [],
    });
    assert.deepEqual(errors, []);
    const { medianMs, p95Ms } = stats(samples.map((s) => s.domMs));
    const paintP95 = stats(samples.map((s) => s.paintMs)).p95Ms;
    const restoreP95 = hidden
      ? null
      : stats(returns.map((s) => s.paintMs)).p95Ms;
    if (paintP95 >= 100 || (restoreP95 !== null && restoreP95 >= 250))
      console.warn(name, 'Review p95 targets (100 ms input, 250 ms restore)', {
        paintP95,
        restoreP95,
      });
    return {
      chromium: browser.version(),
      framework,
      count,
      policy,
      workers: { startupPeak, active, hidden, after },
      timing: {
        coldMs,
        warmMs,
        returnMs: round(returns[0].domMs),
        medianMs,
        p95Ms,
        paintP95,
        restoreP95,
      },
      memory: { baseline, opened, settled, released, unmounted },
    };
  } catch (error) {
    for (const page of browser.contexts().flatMap((context) => context.pages()))
      await leaveEvidence(page, name);
    throw error;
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
      for (const policy of values.managed ? (['managed'] as const) : order) {
        console.log('Trial', run + 1, framework, count, policy);
        rows.push(await trial(framework, policy, count));
      }
    }
  }
  console.log(
    'Chromium',
    rows[0].chromium,
    process.platform,
    process.arch,
    cpus()[0]?.model,
    'in-memory responses'
  );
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
      proseRSS: memory.baseline.rssMiB,
      openedRSS: memory.opened.rssMiB,
      editedRSS: memory.settled.rssMiB,
      clearedRSS: memory.released.rssMiB,
      unmountedRSS: memory.unmounted.rssMiB,
      proseHeap: memory.baseline.heapMiB,
      openedHeap: memory.opened.heapMiB,
      editedHeap: memory.settled.heapMiB,
      clearedHeap: memory.released.heapMiB,
      unmountedHeap: memory.unmounted.heapMiB,
    }))
  );
}
