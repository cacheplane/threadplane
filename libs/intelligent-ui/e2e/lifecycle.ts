import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chromium, type CDPSession, type Page } from 'playwright';
import { preview } from 'vite';
import type { WasmMode } from '../src/wasm';

// Only query renderer PIDs reported by this run's isolated Chromium instance.
async function rendererMiB(cdp: CDPSession) {
  const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
  const ids = processInfo.filter((p) => p.type === 'renderer').map((p) => p.id);
  assert.ok(ids.length);
  const rss = execFileSync('ps', ['-o', 'rss=', '-p', ids.join(',')], {
    encoding: 'utf8',
  })
    .trim()
    .split(/\s+/)
    .map(Number);
  assert.equal(rss.length, ids.length);
  return rss.reduce((a, b) => a + b, 0) / 1024;
}

async function settle(page: Page, expected: number, workers = expected) {
  await page.waitForTimeout(650);
  assert.equal(page.workers().length, workers);
  assert.equal(
    await page.locator('#workers').getAttribute('data-workers'),
    String(workers)
  );
  assert.equal(await page.locator('[data-phase=active]').count(), expected);
}

async function visit(page: Page, index: number) {
  const card = page.locator('#order-' + index);
  await card.evaluate((el) => el.scrollIntoView());
  await card.locator('polyline').waitFor({ timeout: 5000 });
  assert.equal(await card.getAttribute('data-revision'), '7');
}

async function edits(
  page: Page,
  index: number,
  start: number,
  n: number,
  returning = false
) {
  return page.locator('#order-' + index).evaluate(
    async (el, { start, n, returning }) => {
      const slider = el.querySelector<HTMLInputElement>('input[type=range]');
      const price = el.querySelector('.metric b');
      if (!slider || !price) throw Error('Order missing');
      const times: number[] = [];
      for (let i = 0; i < n; i++) {
        const value = start + (i % 2);
        const expected = '$' + (2 * value + 30);
        if (price.textContent === expected)
          throw Error('Expected distinct edit');
        const end = new Promise<number>((resolve, reject) => {
          const timer = setTimeout(() => {
            observer.disconnect();
            reject(Error('Edit timed out'));
          }, 5000);
          const observer = new MutationObserver(() => {
            if (price.textContent === expected) {
              const time = performance.now();
              observer.disconnect();
              clearTimeout(timer);
              resolve(time);
            }
          });
          observer.observe(price, {
            subtree: true,
            childList: true,
            characterData: true,
          });
        });
        const begin = performance.now();
        if (returning && i === 0) el.scrollIntoView();
        slider.valueAsNumber = value;
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        times.push((await end) - begin);
      }
      return times;
    },
    { start, n, returning }
  );
}

async function trial(
  url: string,
  count: number,
  policy: 'managed' | 'always',
  configuration: WasmMode | 'pool' = 'inline',
  residentOnly = false
) {
  const pooled = configuration === 'pool';
  const mode = pooled ? 'shared' : configuration;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 850 },
    });
    const cdp = await browser.newBrowserCDPSession();
    const tab = await page.context().newCDPSession(page);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let wasmRequests = 0;
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.endsWith('.wasm')) wasmRequests++;
    });
    await page.goto(
      url +
        `workers.html?count=${count}&policy=${policy}&wasm=${mode}${
          pooled ? '&pool=2' : ''
        }`
    );
    for (let i = 1; i <= count; i++) {
      await visit(page, i);
      await edits(page, i, 40 + i, 1);
    }
    const active = policy === 'always' ? count : 1;
    const workers = pooled ? Math.min(2, count) : active;
    await settle(page, active, workers);
    // Same full DOM, edited controls and GC request for each policy.
    await tab.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(250);
    const visibleMiB = await rendererMiB(cdp);
    const cards = page.locator('.recipe');
    const startup = await cards.evaluateAll((els) =>
      els.map((el) => Number(el.getAttribute('data-startup')))
    );
    assert.equal(startup.length, count);
    assert.ok(startup.every((ms) => ms > 0));
    function checkRequests(restores: number) {
      const expected =
        mode === 'shared' || mode === 'compact'
          ? 1
          : mode === 'inline'
          ? 0
          : count + restores;
      assert.equal(
        wasmRequests,
        expected,
        'Unexpected Wasm request count for ' + mode
      );
      assert.deepEqual(errors, []);
    }
    assert.equal(await page.locator('[data-fallback]').count(), 0);
    assert.equal(await page.locator('[data-wasm=' + mode + ']').count(), count);
    const initialMiB = mode === 'compact' ? 8 : 16;
    const verifyMemory = async () => {
      const sizes = await cards.evaluateAll((els) =>
        els.map((el) => Number(el.getAttribute('data-mib')))
      );
      assert.deepEqual(
        sizes,
        Array(count).fill(initialMiB),
        'Unexpected linear memory or growth'
      );
    };
    await verifyMemory();
    checkRequests(0);
    if (residentOnly) {
      assert.equal(active, count);
      return {
        visibleMiB,
        workers,
        startup,
        hiddenMiB: NaN,
        replay: NaN,
        wake: NaN,
        first: NaN,
        warm: [],
      };
    }
    const hide = async () => {
      await page.locator('footer').evaluate((el) => el.scrollIntoView());
      await settle(
        page,
        policy === 'always' ? count : 0,
        pooled ? workers : policy === 'always' ? count : 0
      );
    };
    await hide();
    await tab.send('HeapProfiler.collectGarbage');
    await page.waitForTimeout(250);
    const hiddenMiB = await rendererMiB(cdp);
    for (let i = 1; i <= count; i++) {
      assert.equal(
        await page.locator('#order-' + i + ' .metric b').textContent(),
        '$' + (110 + i * 2)
      );
    }
    const wake = await page.locator('#order-1').evaluate(
      (el) =>
        new Promise<number>((resolve, reject) => {
          const start = performance.now();
          el.scrollIntoView();
          if (el.getAttribute('data-phase') === 'active') return resolve(0);
          const timer = setTimeout(() => {
            observer.disconnect();
            reject(Error('Restore timed out'));
          }, 5000);
          const observer = new MutationObserver(() => {
            if (el.getAttribute('data-phase') === 'active') {
              clearTimeout(timer);
              observer.disconnect();
              resolve(performance.now() - start);
            }
          });
          observer.observe(el, { attributes: true });
        })
    );
    const replay = Number(
      await page.locator('#order-1').getAttribute('data-restore')
    );
    if (policy === 'managed') assert.ok(replay > 0);
    await edits(page, 1, 65, 5);
    const warm = await edits(page, 1, 70, 60);
    await hide();
    // A user can start an edit before IntersectionObserver reports re-entry.
    const [first] = await edits(page, count, 90, 1, true);
    await settle(page, active, workers);
    assert.equal(await page.locator('[data-fallback]').count(), 0);
    checkRequests(policy === 'always' ? 0 : 2);
    await verifyMemory();
    return {
      visibleMiB,
      hiddenMiB,
      wake,
      replay,
      first,
      warm,
      workers,
      startup,
    };
  } finally {
    await browser.close();
  }
}
function percentile(values: number[], p = 0.5) {
  values.sort((a, b) => a - b);
  if (p === 0.5 && values.length % 2 === 0) {
    const mid = values.length / 2;
    return Number(((values[mid - 1] + values[mid]) / 2).toFixed(2));
  }
  return Number(values[Math.ceil(values.length * p) - 1].toFixed(2));
}

async function modules(url: string, memory = false, pooling = false) {
  const modes: (WasmMode | 'pool')[] = pooling
    ? ['shared', 'pool']
    : memory
    ? ['shared', 'compact']
    : ['inline', 'local', 'shared'];
  const rows = [];
  for (const count of [1, 5, 20]) {
    const results = new Map<
      WasmMode | 'pool',
      { managed: Awaited<ReturnType<typeof trial>>; resident: number }[]
    >();
    // Rotate run order so every loader gets a turn in each position.
    for (let run = 0; run < (memory || pooling ? 4 : 3); run++) {
      const start = run % modes.length;
      for (const mode of [...modes.slice(start), ...modes.slice(0, start)]) {
        const managed = await trial(url, count, 'managed', mode);
        // Use a separate browser to measure all workers resident without affecting restoration.
        const resident =
          count === 1
            ? managed.visibleMiB
            : (await trial(url, count, 'always', mode, true)).visibleMiB;
        const list = results.get(mode) ?? [];
        list.push({ managed, resident });
        results.set(mode, list);
        console.log(
          'Trial',
          run + 1,
          count,
          mode,
          'first',
          managed.startup[0].toFixed(1),
          'wake',
          managed.wake.toFixed(1),
          'visible',
          managed.visibleMiB.toFixed(1),
          'all',
          resident.toFixed(1)
        );
      }
    }
    for (const [mode, runs] of results) {
      const data = runs.map((r) => r.managed);
      const later = data.flatMap((r) => r.startup.slice(1));
      rows.push({
        count,
        mode,
        ...(pooling
          ? {
              workersAll: mode === 'pool' ? Math.min(count, 2) : count,
              replayMs: percentile(data.map((r) => r.replay)),
              warmP95: percentile(
                data.flatMap((r) => r.warm),
                0.95
              ),
            }
          : {}),
        ...(memory
          ? { linearAllMiB: count * (mode === 'compact' ? 8 : 16) }
          : {}),
        coldMs: percentile(data.map((r) => r.startup[0])),
        laterMs: later.length ? percentile(later) : '-',
        wakeMs: percentile(data.map((r) => r.wake)),
        returnEditMs: percentile(data.map((r) => r.first)),
        warmMs: percentile(data.flatMap((r) => r.warm)),
        oneMiB: percentile(data.map((r) => r.visibleMiB)),
        allMiB: percentile(runs.map((r) => r.resident)),
        hiddenMiB: percentile(data.map((r) => r.hiddenMiB)),
      });
    }
  }
  console.table(rows);
}

// A separate run checks the noisiest RSS comparison without managed-page churn.
async function residentOnly(url: string) {
  const modes: WasmMode[] = ['shared', 'compact'];
  const rows = [];
  for (let run = 0; run < 6; run++) {
    const samples = new Map<WasmMode, number>();
    for (const mode of run % 2 ? [...modes].reverse() : modes) {
      const data = await trial(url, 20, 'always', mode, true);
      samples.set(mode, data.visibleMiB);
    }
    rows.push({
      run: run + 1,
      sharedMiB: Number(samples.get('shared')?.toFixed(2)),
      compactMiB: Number(samples.get('compact')?.toFixed(2)),
    });
  }
  console.table([
    ...rows,
    {
      run: 'median',
      sharedMiB: percentile(rows.map((r) => r.sharedMiB)),
      compactMiB: percentile(rows.map((r) => r.compactMiB)),
    },
  ]);
}

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
try {
  const url = server.resolvedUrls?.local[0];
  assert.ok(url);
  if (process.argv.includes('--resident-only')) await residentOnly(url);
  else if (process.argv.includes('--pool')) await modules(url, false, true);
  else if (process.argv.includes('--memory')) await modules(url, true);
  else if (process.argv.includes('--modules')) await modules(url);
  else {
    const rows = [];
    for (const count of [1, 5, 20]) {
      const policies = ['always', 'managed'] as const;
      const results: Record<
        (typeof policies)[number],
        Awaited<ReturnType<typeof trial>>[]
      > = { always: [], managed: [] };
      for (let run = 0; run < 3; run++) {
        for (const policy of run % 2 ? [...policies].reverse() : policies) {
          const data = await trial(url, count, policy);
          results[policy].push(data);
          console.log(
            'Trial',
            run + 1,
            count,
            policy,
            'renderer MiB',
            data.visibleMiB.toFixed(1),
            'return edit ms',
            data.first.toFixed(1)
          );
        }
      }
      for (const policy of policies) {
        const data = results[policy];
        const warm = data.flatMap((r) => r.warm);
        rows.push({
          count,
          policy,
          workers: data[0].workers,
          visibleMiB: percentile(data.map((r) => r.visibleMiB)),
          hiddenMiB: percentile(data.map((r) => r.hiddenMiB)),
          wakeMs: percentile(data.map((r) => r.wake)),
          firstEditMs: percentile(data.map((r) => r.first)),
          warmMs: percentile(warm),
          p95Ms: percentile(warm, 0.95),
        });
      }
    }
    console.table(rows);
  }
} finally {
  await server.close();
}
