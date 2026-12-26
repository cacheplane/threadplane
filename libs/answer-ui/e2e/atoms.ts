import { build, type Plugin } from 'esbuild';
import { chromium, type CDPSession } from 'playwright';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { packaged, runtimeFiles } from '../package/runtime-files.mjs';
import { compileAnswerUi } from '../src/compiler-api';
import { stats } from './workloads';
import {
  quoteSource,
  printSource,
  controlModes,
  localModes,
  localPrograms,
  type Workload,
} from './local-workloads';

// Build the same worker twice. The baseline omits the Atom library entirely
// and consumes the previous hook init envelope, including identical source.
const baseline: Plugin = {
  name: 'baseline',
  setup(ctx) {
    ctx.onResolve({ filter: /^\.\/atom-runtime$/ }, () => ({
      path: 'old',
      namespace: 'baseline',
    }));
    ctx.onLoad({ filter: /.*/, namespace: 'baseline' }, () => ({
      contents:
        'export const atomBootstrap="",createAtomGraph=()=>{throw Error("Unexpected Atom program")}',
    }));
  },
};
async function bundle(entry: string) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    minify: true,
    write: false,
    plugins: [packaged],
  });
  return result.outputFiles[0].text;
}

async function heap(cdp: CDPSession, expected: number) {
  const { targetInfos } = await cdp.send('Target.getTargets');
  const workers = targetInfos.filter((t) => t.type === 'worker');
  assert.equal(workers.length, expected);
  let bytes = 0;
  for (const { targetId } of workers) {
    const { sessionId } = await cdp.send('Target.attachToTarget', {
      targetId,
      flatten: false,
    });
    try {
      let id = 0;
      async function send(method: string) {
        const request = ++id;
        return new Promise<{ usedSize: number }>((ok, fail) => {
          const timer = setTimeout(
            () => fail(Error('Worker CDP timeout')),
            6000
          );
          function receive(event: { sessionId: string; message: string }) {
            if (event.sessionId !== sessionId) return;
            const data = JSON.parse(event.message);
            if (data.id !== request) return;
            clearTimeout(timer);
            cdp.off('Target.receivedMessageFromTarget', receive);
            if (data.error) fail(Error(data.error.message));
            else ok(data.result);
          }
          cdp.on('Target.receivedMessageFromTarget', receive);
          cdp
            .send('Target.sendMessageToTarget', {
              sessionId,
              message: JSON.stringify({ id: request, method }),
            })
            .catch(fail);
        });
      }
      await send('HeapProfiler.collectGarbage');
      bytes += (await send('Runtime.getHeapUsage')).usedSize;
    } finally {
      await cdp.send('Target.detachFromTarget', { sessionId });
    }
  }
  return Math.round(bytes / 1024);
}
const compareLocals = process.argv.includes('--locals');
const compareEarly = process.argv.includes('--early');
const compareControls = process.argv.includes('--controls');
const jsx = process.argv.includes('--jsx');
const direct = process.argv.includes('--direct');
const studies = direct || process.argv.includes('--studies');
const sameWorker =
  compareLocals || compareEarly || compareControls || jsx || studies;
const current = await runtimeFiles();
const builds: Record<string, string>[] = sameWorker
  ? [current]
  : [await runtimeFiles([baseline]), current];
const probe = await bundle('e2e/atom-probe.ts');
const browser = await chromium.launch();
const rounds = Number(process.env.ATOM_TRIALS ?? (sameWorker ? 6 : 5));
try {
  const cdp = await browser.newBrowserCDPSession();
  console.log(
    'Chromium',
    browser.version(),
    'trials',
    rounds,
    'worker raw/gzip bytes',
    builds.map((b) => [
      Buffer.byteLength(b['worker.js']),
      gzipSync(b['worker.js']).length,
    ])
  );
  const examples: Workload[] = direct
    ? ['pad', 'trim', 'triangle']
    : studies
    ? ['curve', 'rhythm', 'kite']
    : jsx
    ? ['stepper', 'bars', 'bounce']
    : compareControls
    ? ['controls']
    : compareEarly
    ? ['quote']
    : compareLocals
    ? ['projection', 'score', 'samples']
    : ['savings', 'stopwatch'];
  for (const example of examples) {
    const variants =
      jsx || studies
        ? (studies ? ['OpenAI'] : ['preset', 'OpenAI']).map((mode) => ({
            mode,
            programs: compileAnswerUi(
              readFileSync(
                'demo/' +
                  (mode === 'OpenAI' ? 'openai-' : '') +
                  example +
                  '.txt',
                'utf8'
              )
            ),
          }))
        : compareControls
        ? controlModes.map((mode) => ({
            mode,
            programs: compileAnswerUi(printSource(mode)),
          }))
        : compareEarly
        ? ['standard', 'early'].map((mode) => ({
            mode,
            programs: compileAnswerUi(quoteSource(mode === 'early')),
          }))
        : compareLocals
        ? localModes.map((mode) => ({
            mode,
            programs: localPrograms(example, mode),
          }))
        : ['previous', 'Atom'].map((mode) => {
            const programs = compileAnswerUi(
              readFileSync('demo/' + example + '.txt', 'utf8')
            );
            assert.ok(programs[0].kind === 'init' && programs[0].atoms);
            if (mode === 'previous') delete programs[0].atoms;
            return { mode, programs };
          });
    for (const count of [1, 5, 20]) {
      const samples = [];
      for (let trial = 0; trial < rounds; trial++) {
        for (let i = 0; i < variants.length; i++) {
          const variant = (trial + i) % variants.length;
          const page = await browser.newPage();
          try {
            const { programs } = variants[variant];
            await page.route('**/*', (route) => {
              const path = new URL(route.request().url()).pathname;
              if (path === '/')
                return route.fulfill({
                  contentType: 'text/html',
                  body: '<!doctype html><script type="module" src="/profile.js"></script>',
                });
              const body =
                path === '/profile.js'
                  ? probe
                  : builds[sameWorker ? 0 : variant][path.slice(1)];
              return body
                ? route.fulfill({ contentType: 'text/javascript', body })
                : route.abort();
            });
            await page.goto('http://127.0.0.1/');
            const result = await page.evaluate(
              (config) => window.probe(config),
              {
                count,
                programs,
                example,
                recording: variants[variant].mode === 'OpenAI',
              }
            );
            assert.equal(result.workers, Math.min(count, 2));
            const heapKiB = await heap(cdp, result.workers);
            await page.evaluate(() => window.release());
            samples.push({ ...result, variant, heapKiB });
          } catch (error) {
            console.error(example, count, variants[variant].mode, trial);
            throw error;
          } finally {
            await page.close();
          }
        }
      }
      for (const [variant, { mode }] of variants.entries()) {
        const set = samples.filter((s) => s.variant === variant);
        const median = (
          key: 'startup' | 'restore' | 'first' | 'heapKiB' | 'controlsReady'
        ) => stats(set.map((s) => s[key])).medianMs;
        console.log(
          JSON.stringify({
            example,
            count,
            engine: mode,
            ...(example === 'projection'
              ? {
                  off: stats(set.flatMap((s) => s.times.slice(0, 20))).medianMs,
                  on: stats(set.flatMap((s) => s.times.slice(20))).medianMs,
                }
              : {}),
            first: median('first'),
            ...(compareControls
              ? { controlsReady: median('controlsReady') }
              : {}),
            startup: median('startup'),
            ...stats(set.flatMap((s) => s.times)),
            ...(direct
              ? { keyboard: stats(set.flatMap((s) => s.keyTimes)) }
              : {}),
            restore: median('restore'),
            heapKiB: median('heapKiB'),
          })
        );
      }
    }
  }
} finally {
  await browser.close();
}
