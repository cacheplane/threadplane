import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { compile, scenario, stats, workloads, type Mode } from './workloads';

const directory = '../../dist/playground/answer-ui/assets/';
const entry = readdirSync(directory).find((name) =>
  /^worker-.*\.js$/.test(name)
);
assert.ok(entry);
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
try {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const url = server.resolvedUrls?.local[0];
    assert.ok(url);
    // Isolate the built worker from the demo UI and its own worker. Routing
    // disables the HTTP cache. Engine caches may still warm between trials.
    await page.route('**/probe.html', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><title>Worker profile</title>',
      })
    );
    await page.goto(url + 'probe.html');
    const files = new Set<string>();
    page.on('response', (r) => {
      const path = new URL(r.url()).pathname;
      if (path.startsWith('/assets/')) files.add(path.slice('/assets/'.length));
    });
    const rows = [];
    for (const count of workloads) {
      for (const mode of ['live-all', 'live'] as Mode[]) {
        const programs = compile(scenario(count), mode);
        const samples = [];
        const starts = [];
        for (let trial = 0; trial < 3; trial++) {
          const result = await page.evaluate(
            async ({ entry, programs, expected }) => {
              const start = performance.now();
              const worker = new Worker('/assets/' + entry, { type: 'module' });
              const times: number[] = [];
              let first = 0;
              try {
                for (let i = 0; i < programs.length + 120; i++) {
                  const install = i < programs.length;
                  const message = install
                    ? { type: 'install', program: programs[i] }
                    : {
                        type: 'input',
                        revision: 32,
                        index: 0,
                        value: 1 + ((i - programs.length + 80) % 100),
                      };
                  const before = performance.now();
                  const reply = await new Promise<{
                    revision: number;
                    nodes?: unknown[];
                  }>((resolve, reject) => {
                    const timeout = setTimeout(
                      () => reject(Error('Worker timeout')),
                      10000
                    );
                    worker.onmessage = (e) => {
                      if (e.data === 'ready') return;
                      clearTimeout(timeout);
                      resolve(e.data);
                    };
                    worker.onerror = () => {
                      clearTimeout(timeout);
                      reject(Error('Worker failed'));
                    };
                    worker.postMessage(message);
                  });
                  const end = performance.now();
                  if (!i) first = end - start;
                  if (!reply || reply.revision !== (install ? i + 1 : 32))
                    throw Error('Wrong worker revision');
                  if (!install && reply.nodes?.length !== expected)
                    throw Error('Unexpected patch size');
                  if (i >= programs.length + 20) times.push(end - before);
                }
                return { times, first };
              } finally {
                worker.terminate();
              }
            },
            { entry, programs, expected: mode === 'live' ? count + 1 : 32 }
          );
          samples.push(...result.times);
          starts.push(result.first);
        }
        rows.push({
          mode,
          count,
          firstReplyMs: stats(starts).medianMs,
          ...stats(samples),
        });
      }
    }
    console.table(rows);
    assert.ok(files.has(entry));
    const assets = [...files].map((file) => {
      const data = readFileSync(directory + file);
      return { file, bytes: data.length, gzipBytes: gzipSync(data).length };
    });
    console.table(assets);
    console.log(
      'Worker assets',
      assets.reduce((sum, a) => sum + a.bytes, 0),
      'bytes,',
      assets.reduce((sum, a) => sum + a.gzipBytes, 0),
      'gzip bytes'
    );
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
