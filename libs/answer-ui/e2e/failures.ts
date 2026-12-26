// What a reader gets when a file of the package does not arrive, with the real
// compiler, runtime and engine. Run by `eval/browsers.mts` in each browser:
// what they remember about a failed import is their own.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, resolve } from 'node:path';
import { build } from 'esbuild';
import type { Browser, Page } from 'playwright';
import { packaged, runtimeFiles } from '../package/runtime-files.mjs';
import { defaultLabels } from '../src/view/labels';

const bundle = await build({
  absWorkingDir: resolve(import.meta.dirname, '..'),
  entryPoints: { page: 'e2e/failures-page.ts' },
  bundle: true,
  splitting: true,
  metafile: true,
  minify: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  outdir: '/',
  write: false,
  logLevel: 'error',
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [packaged],
});
const files = new Map([
  ...bundle.outputFiles.map((file) => [file.path, file.text] as const),
  ...Object.entries(await runtimeFiles()).map(
    ([path, text]) => ['/' + path, text] as const
  ),
]);
/** The request that an `import()` of this module makes. */
const chunk = (module: string) => {
  const found = Object.entries(bundle.metafile.outputs).find(
    ([, output]) => output.entryPoint === module
  );
  assert.ok(found, module);
  return '/' + basename(found[0]);
};

interface Site {
  page: Page;
  errors: string[];
  warnings: string[];
  asked: string[];
  /** What to do with a file: not there, or no answer until it is let go. */
  faults: Map<string, 'missing' | 'hanging'>;
  release(): void;
}
async function visit(
  browser: Browser,
  faults: Site['faults'],
  policy: string | undefined,
  use: (site: Site) => Promise<void>,
  hash = ''
) {
  const asked: string[] = [];
  const held: (() => void)[] = [];
  const release = () => held.splice(0).forEach((answer) => answer());
  const server = createServer((request, response) => {
    const path = request.url ?? '/';
    asked.push(path);
    if (policy) response.setHeader('content-security-policy', policy);
    const fault = faults.get(path);
    const body =
      path === '/'
        ? '<!doctype html><meta charset="utf-8"><title>Test</title><script type="module" src="/page.js"></script>'
        : files.get(path);
    if (!body || fault === 'missing') return void response.writeHead(404).end();
    response.setHeader(
      'content-type',
      path === '/' ? 'text/html' : 'text/javascript'
    );
    if (fault) held.push(() => response.end(body));
    else response.end(body);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  const warnings: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
    if (m.type() === 'warning') warnings.push(m.text());
  });
  try {
    // A page of Firefox is not loaded before a file it asked for meanwhile is.
    await page.goto(
      `http://127.0.0.1:${(server.address() as AddressInfo).port}/${hash}`,
      { waitUntil: 'domcontentloaded' }
    );
    await use({ page, errors, warnings, asked, faults, release });
  } catch (error) {
    console.log([await page.locator('body').innerText(), ...errors].join('\n'));
    throw error;
  } finally {
    await page.close();
    server.close();
    server.closeAllConnections();
  }
}

const engineFile = '/chunks/engine.js';
const workerText = '/chunks/worker-text.js';
const workerChunk = '/chunks/worker-self.js';
/** What a page has to allow, with where it may take workers from. */
const policy = (workers: string) =>
  `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src ${workers}; style-src 'self' 'unsafe-inline'`;
const trusted =
  "; require-trusted-types-for 'script'; trusted-types threadplane-answer-ui";
// The browser also tells of a schema library that looks whether it may eval.
const own = (errors: string[]) =>
  errors.filter((text) => !/JavaScript eval|TrustedScript\b/.test(text));

const slow = { timeout: 60_000 };
const count = (page: Page) => page.getByRole('slider', { name: 'Count' });
const cases: Record<string, (browser: Browser) => Promise<void>> = {
  'the compiler is missing once': (b) => missing(b, chunk('src/page-compiler.ts')),
  'the runtime is missing once': (b) => missing(b, chunk('src/index.ts')),
  'the renderer is missing once': (b) => missing(b, chunk('src/view/react.ts')),
  'the engine is missing once': (b) => missing(b, engineFile),
  // Another of its forms takes over, so the reader has nothing to press.
  'the worker as text is missing once': (browser) =>
    visit(browser, new Map([[workerText, 'missing']]), undefined, async ({ page, asked }) => {
      await count(page).waitFor(slow);
      assert.ok(asked.includes(workerText));
      assert.ok(asked.includes(workerChunk));
    }),
  "the worker's own chunk is missing once": (browser) =>
    visit(browser, new Map([[workerChunk, 'missing']]), policy("'self'"), async ({ page, asked }) => {
      await count(page).waitFor(slow);
      assert.ok(asked.includes(workerChunk));
      assert.ok(asked.includes('/worker.js'));
    }),
  'every form of the worker is missing once': (b) =>
    missing(b, workerText, workerChunk, '/worker.js'),
  'every form that a policy leaves is missing once': (b) =>
    missing(b, workerChunk, '/worker.js', policy("'self'")),
  'the engine is slow, and Retry waits for the same request': (browser) =>
    visit(browser, new Map([[engineFile, 'hanging']]), undefined, async ({ page, asked, release }) => {
      // Restored and complete, and still nothing to use.
      const block = page.locator('.tp-answer-ui[aria-busy="true"]');
      await block.waitFor({ ...slow, state: 'attached' });
      const retry = page.getByRole('button', { name: 'Retry' });
      await retry.waitFor(slow);
      release();
      await retry.click();
      await count(page).waitFor(slow);
      await page.locator('.tp-answer-ui[aria-busy="false"]').waitFor(slow);
      assert.equal(asked.filter((path) => path === engineFile).length, 1);
    }),
  'a block that stops when it runs says so once': (browser) =>
    visit(
      browser,
      new Map(),
      undefined,
      async ({ page, warnings }) => {
        const retry = page.getByRole('button', { name: 'Retry' });
        const own = () => warnings.filter((text) => text.includes('@threadplane/'));
        await retry.waitFor(slow);
        for (let i = 0; i < 2; i++) {
          await retry.click();
          await page.locator('.tp-answer-ui[data-status="loading"], .tp-answer-ui[data-status="streaming"]').waitFor({ ...slow, state: 'detached' });
          await retry.waitFor(slow);
        }
        assert.equal(own().length, 1);
        assert.match(own()[0], /guest-failed/);
        assert.doesNotMatch(own()[0], /Count|size/);
      },
      '#stops'
    ),
  'a policy forbids the engine': (browser) =>
    visit(
      browser,
      new Map(),
      "default-src 'self'; style-src 'self' 'unsafe-inline'",
      async ({ page, errors }) => {
        // The time a worker has to reply is 30 seconds. This does not wait.
        await page
          .getByRole('button', { name: 'Retry' })
          .waitFor({ timeout: 25_000 });
        const named = errors.filter((text) => text.startsWith('Interactive blocks'));
        assert.equal(named.length, 1);
        assert.match(named[0], /'wasm-unsafe-eval'/);
      }
    ),
  'the policy the package asks for is enough': (browser) =>
    visit(browser, new Map(), policy("'self' blob:"), async ({ page, errors, asked }) => {
      await count(page).waitFor(slow);
      assert.deepEqual(own(errors), []);
      assert.ok(asked.includes(workerText));
      assert.ok(!asked.includes(workerChunk));
    }),
  'a policy without blob workers takes the chunk, and does not load the text': (browser) =>
    visit(browser, new Map(), policy("'self'"), async ({ page, asked }) => {
      await count(page).waitFor(slow);
      assert.ok(asked.includes(workerChunk));
      assert.ok(!asked.includes(workerText));
      assert.ok(!asked.includes('/worker.js'));
    }),
  'Trusted Types with the name of the package are enough': (browser) =>
    visit(browser, new Map(), policy("'self' blob:") + trusted, async ({ page, errors }) => {
      await count(page).waitFor(slow);
      assert.deepEqual(own(errors), []);
    }),
  'Trusted Types without blob workers are enough': (browser) =>
    visit(browser, new Map(), policy("'self'") + trusted, async ({ page, asked }) => {
      await count(page).waitFor(slow);
      assert.ok(asked.includes(workerChunk));
    }),
};
/** Files that do not arrive, and maybe a policy. A new page gets them. */
async function missing(browser: Browser, ...faulty: string[]) {
  const rule = faulty.find((text) => text.includes(';'));
  const gone = faulty.filter((text) => text !== rule);
  const faults: Site['faults'] = new Map(gone.map((file) => [file, 'missing']));
  await visit(browser, faults, rule, async ({ page }) => {
    const reload = page.getByRole('button', { name: defaultLabels.reload });
    await reload.waitFor(slow);
    assert.equal(await page.getByRole('status').textContent(), defaultLabels.unloaded);
    assert.equal(await page.getByRole('button').count(), 1);
    assert.equal(Math.round((await reload.boundingBox())?.height ?? 0), 44);
    faults.clear();
    await reload.click();
    await count(page).waitFor(slow);
  });
}

/** Whether every case passed. */
export async function checkFailures(browser: Browser) {
  let good = true;
  for (const [name, check] of Object.entries(cases)) {
    const wrong = await check(browser).then(
      () => '',
      (error: Error) => error.message.split('\n')[0]
    );
    good &&= !wrong;
    console.log(wrong ? 'FAIL' : 'ok  ', browser.browserType().name(), name, wrong);
  }
  return good;
}
