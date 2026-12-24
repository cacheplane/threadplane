import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

/** Exercise only files from the offline npm install, under a non-root URL. */
export async function checkDistribution(
  directory: string,
  stream: string,
  rooms: string,
  outDir = 'node_modules/@threadplane/intelligent-ui'
) {
  const server = await preview({
    root: directory,
    configFile: false,
    base: '/example/nested/',
    build: { outDir },
    preview: { host: '127.0.0.1', port: 0 },
  });
  try {
    const url = server.resolvedUrls?.local[0];
    assert.ok(url);
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const responses: string[] = [];
      page.on('response', (res) => {
        if (res.ok()) responses.push(new URL(res.url()).pathname);
      });
      await page.route(url, (route) =>
        route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><title>Test</title>',
        })
      );
      await page.goto(url);
      const results = await page.evaluate(async (raw) => {
        const entry = './index.js';
        const {
          createWorkerPool,
          createAnswer,
          readAnswerStream,
        }: typeof import('../src/index') = await import(entry);
        const pool = createWorkerPool({ size: 1, compact: true });
        const totals = await Promise.all(
          [31, 42].map(
            (copies) =>
              new Promise<string>((done, fail) => {
                const timeout = setTimeout(
                  () => fail(Error('No completed frame')),
                  12500
                );
                let editing = false;
                const answer = createAnswer({
                  pool,
                  onError() {
                    fail(Error('Guest failed'));
                  },
                  onFrame(frame) {
                    if (frame.revision !== 7) return;
                    if (!editing) return;
                    clearTimeout(timeout);
                    const metric = frame.nodes[4];
                    answer.dispose();
                    if (metric.type === 'metric') done(metric.value);
                    else fail(Error('Missing metric'));
                  },
                });
                const body = new Response(raw).body;
                if (!body) throw Error('Missing stream');
                void readAnswerStream(body, (event) => {
                  if (event.type === 'program') answer.install(event.program);
                })
                  .then(() => answer.whenFrame(7))
                  .then(() => {
                    editing = true;
                    answer.input(0, copies);
                  })
                  .catch(fail);
              })
          )
        );
        const count = pool.size;
        pool.dispose();
        return { totals, count, after: pool.size };
      }, stream);
      assert.deepEqual(results, {
        totals: ['$92', '$114'],
        count: 1,
        after: 0,
      });
      assert.equal(
        responses.filter(
          (file) => file.includes('quickjs-8m') && file.endsWith('.wasm')
        ).length,
        1
      );
      assert.ok(!responses.some((file) => file.includes('fallback')));
      if (outDir === 'dist') {
        await page.route('**/stream.ndjson', (route) =>
          route.fulfill({ body: stream, contentType: 'application/x-ndjson' })
        );
        const dispose = await page.evaluateHandle(async () => {
          const path = './adapters.js';
          return (await import(path)).mount() as Promise<
            () => Promise<number[]>
          >;
        });
        try {
          const angular = page.getByRole('button', { name: 'Angular $90' });
          const react = page.getByRole('button', { name: 'React $90' });
          await angular.click({ timeout: 10000 });
          await react.click({ timeout: 10000 });
          await page
            .getByRole('button', { name: 'Angular $92' })
            .waitFor({ timeout: 5000 });
          await page
            .getByRole('button', { name: 'React $94' })
            .waitFor({ timeout: 5000 });
          console.log(
            'Installed Angular signals and React Strict Mode shared one pool and edited independently'
          );
        } finally {
          assert.deepEqual(await dispose.evaluate((stop) => stop()), [1, 0]);
          await dispose.dispose();
        }
      }
      // Reset the page's compiled module cache before blocking the network.
      // Otherwise a successful adapter run could mask a broken fallback.
      assert.ok(!responses.some((file) => file.includes('fallback')));
      await page.reload();
      await page.route('**/*.wasm', (route) => route.abort());
      await page.evaluate(async (raw) => {
        const entry = './index.js';
        const {
          createWorkerPool,
          createAnswer,
          readAnswerStream,
        }: typeof import('../src/index') = await import(entry);
        const pool = createWorkerPool({ size: 1 });
        try {
          await new Promise<void>((resolve, reject) => {
            const timeout = setTimeout(
              () => reject(Error('No edit acknowledgement')),
              12500
            );
            let editing = false,
              rolledBack = false;
            const answer = createAnswer({
              pool,
              onError: reject,
              onFrame(frame) {
                if (frame.revision !== 7) return;
                if (!editing) {
                  editing = true;
                  answer.input(1, 2);
                  return;
                }
                const people = frame.nodes[1];
                if (people.type !== 'slider')
                  return reject(Error('Missing control'));
                if (!rolledBack && people.value !== 4)
                  return reject(Error('Invalid rollback'));
                if (rolledBack && people.value === 8) {
                  clearTimeout(timeout);
                  answer.dispose();
                  resolve();
                }
              },
              onInputRejected(reason) {
                if (reason.code !== 'constraint' || reason.conflictIndex !== 0)
                  return reject(Error('Wrong rejection'));
                rolledBack = true;
                answer.input(1, 5);
                answer.input(1, 8);
              },
            });
            const body = new Response(raw).body;
            if (!body) throw Error('Missing stream');
            void readAnswerStream(body, (e) => {
              if (e.type === 'program') answer.install(e.program);
            }).catch(reject);
          });
        } finally {
          pool.dispose();
        }
      }, rooms);
      assert.equal(
        responses.filter((file) => file.includes('fallback')).length,
        1
      );
      console.log(
        outDir,
        'compact Wasm, pooling, fallback and edit recovery passed'
      );
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
}
