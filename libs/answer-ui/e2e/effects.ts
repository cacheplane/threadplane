import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { compileAnswerUi } from '../src/compiler-api';
import { stats } from './workloads';

const programs = compileAnswerUi(
  readFileSync('demo/rooms.txt', 'utf8').replace(
    'debounceMs={150}',
    'debounceMs={10}'
  )
);
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
try {
  const url = server.resolvedUrls?.local[0];
  assert.ok(url);
  const browser = await chromium.launch();
  try {
    const assets = [new Set<string>(), new Set<string>()];
    const samples = [];
    for (const count of [1, 5, 20]) {
      for (let trial = 0; trial < 5; trial++) {
        for (const effect of trial % 2 ? [true, false] : [false, true]) {
          const page = await browser.newPage();
          try {
            const errors: string[] = [];
            page.on('pageerror', (e) => errors.push(e.message));
            page.on('response', (r) => {
              const path = new URL(r.url()).pathname;
              if (path.startsWith('/assets/') && path.endsWith('.js'))
                assets[Number(effect)].add(path);
            });
            await page.goto(url + 'effects.html');
            const cdp = await page.context().newCDPSession(page);
            async function heap() {
              await cdp.send('HeapProfiler.collectGarbage');
              return (await cdp.send('Runtime.getHeapUsage')).usedSize / 1024;
            }
            const initial = await heap();
            const result = await page.evaluate(
              (settings) => window.startProfile(settings),
              { count, effect, programs }
            );
            assert.equal(result.workers, Math.min(count, 2));
            const activeKiB = (await heap()) - initial;
            const finish = await page.evaluate(() => window.finishProfile());
            const retainedKiB = (await heap()) - initial;
            assert.equal(page.workers().length, 0);
            const tasksMs = await page.evaluate(
              (mode) => window.dispatchProfile(mode),
              effect
            );
            assert.deepEqual(errors, []);
            samples.push({
              count,
              effect,
              activeKiB,
              retainedKiB,
              tasksMs,
              ...result,
              ...finish,
            });
          } finally {
            await page.close();
          }
        }
      }
    }
    const extra = [...assets[1]].filter((path) => !assets[0].has(path));
    assert.ok(
      extra.some((path) => path.includes('/effect-')),
      'Effect should load only on demand'
    );
    const bytes = extra.map((path) =>
      readFileSync('../../dist/playground/answer-ui' + path)
    );
    console.log({
      chromium: browser.version(),
      extra,
      raw: bytes.reduce((n, b) => n + b.length, 0),
      gzip: bytes.reduce((n, b) => n + gzipSync(b).length, 0),
    });
    const rows = [];
    for (const count of [1, 5, 20])
      for (const effect of [false, true]) {
        const subset = samples.filter(
          (r) => r.count === count && r.effect === effect
        );
        const median = (
          key:
            | 'loadMs'
            | 'startMs'
            | 'commandMs'
            | 'activeKiB'
            | 'retainedKiB'
            | 'lateMs'
            | 'tasksMs'
        ) => stats(subset.map((s) => s[key])).medianMs;
        const edits = stats(subset.flatMap((r) => r.edits));
        rows.push({
          count,
          effect,
          loadMs: median('loadMs'),
          startMs: median('startMs'),
          editMs: edits.medianMs,
          p95Ms: edits.p95Ms,
          commandMs: median('commandMs'),
          expiryRefreshMs: median('lateMs'),
          activeKiB: median('activeKiB'),
          retainedKiB: median('retainedKiB'),
          tasks500Ms: median('tasksMs'),
        });
      }
    console.table(rows);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
