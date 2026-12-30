import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Path, Receiver } from './receiver';
import { slider } from './slider';

// Resolve every public entry through its built package. Angular partial
// declarations use the compiler imported by the test-only Angular bootstrap.
async function buildClients() {
  const { default: linker } = await import(
    '@angular/compiler-cli/linker/babel'
  );
  const { transformAsync } = await import('@babel/core');
  const result = await build({
    entryPoints: ['examples/answer-ui-integration/browser-client.ts'],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    jsx: 'automatic',
    write: false,
    tsconfigRaw: {},
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [
      {
        name: 'built-threadplane-packages',
        setup(builder) {
          // The Angular CLI links deferred block dependencies in a consumer
          // build. The standalone esbuild harness needs the same linker.
          builder.onLoad(
            { filter: /answer-ui\/.*angular.*\.js$/ },
            async ({ path }) => {
              const source = readFileSync(path, 'utf8');
              if (!source.includes('ɵɵngDeclare')) return undefined;
              const result = await transformAsync(source, {
                filename: path,
                babelrc: false,
                configFile: false,
                plugins: [linker],
              });
              assert.ok(result?.code);
              return { contents: result.code, loader: 'js' };
            }
          );
          builder.onResolve({ filter: /^@threadplane\// }, ({ path }) => {
            const [, project, ...parts] = path.split('/');
            const dir = resolve('dist/libs', project);
            const pkg = JSON.parse(
              readFileSync(resolve(dir, 'package.json'), 'utf8')
            );
            const spec =
              pkg.exports[parts.length ? './' + parts.join('/') : '.'];
            assert.ok(spec, 'Missing package export ' + path);
            return {
              path: resolve(
                dir,
                typeof spec === 'string' ? spec : spec.import ?? spec.default
              ),
            };
          });
        },
      },
    ],
  });
  return result.outputFiles[0].contents;
}
let clients: ReturnType<typeof buildClients> | undefined;

/** Use public Chat registration and inspect actual browser requests. */
export async function browserTest(
  path: Path,
  r: Receiver,
  value: number,
  framework: 'angular' | 'react'
) {
  const native = path === 'native';
  const stream =
    r.url + (native ? '/threads/' + r.thread + '/runs/stream' : '/agent');
  const bundle = await (clients ??= buildClients());
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let blocked = 0;
    const requests: string[] = [];
    await page.route('**/*', async (route) => {
      const request = route.request();
      if (
        native &&
        request.method() === 'GET' &&
        request.url().startsWith(r.url + '/threads/' + r.thread + '/runs/')
      ) {
        return route.continue();
      }
      if (request.method() === 'GET' && request.url() === r.url + '/app.js') {
        return route.fulfill({
          contentType: 'text/javascript',
          body: Buffer.from(bundle),
        });
      }
      for (const asset of ['worker.js', 'engine.wasm', 'quickjs-8m.wasm']) {
        if (
          request.method() === 'GET' &&
          request.url() === r.url + '/' + asset
        ) {
          return route.fulfill({ path: resolve('dist/libs/answer-ui', asset) });
        }
      }
      if (request.url() === r.url + '/' && request.method() === 'GET') {
        return route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><title>Local handoff probe</title><link rel="icon" href="data:,"><style>app-root{display:block;height:100vh}body{margin:0}</style><body><app-root></app-root></body>',
        });
      }
      if (request.url() !== stream || request.method() !== 'POST') {
        blocked++;
        return route.abort();
      }
      requests.push(request.postData() ?? '');
      return route.continue();
    });
    await page.exposeFunction('editSlider', async (id: string) => {
      await r.edit(id, value, 'apply');
      const input = page.getByRole('slider', { name: 'Samples' });
      await input.evaluate(
        (element, count) => {
          const set = Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            'value'
          )?.set;
          if (!set) throw new Error('Missing native input setter');
          set.call(element, String(count));
          element.dispatchEvent(new Event('input', { bubbles: true }));
          element.dispatchEvent(new Event('change', { bubbles: true }));
        },
        value,
        { timeout: 20_000 }
      );
      await page.waitForFunction(
        (expected) =>
          [...document.querySelectorAll('[data-primitive=metric]')].some(
            (node) =>
              node.textContent?.replace(/[^0-9]/g, '') === String(expected)
          ),
        value * 2,
        { timeout: 15_000 }
      );
      assert.equal(requests.length, 1, 'A local edit sent a request.');
    });
    await page.exposeFunction('clearTurn', () => r.reset());
    await page.goto(r.url);
    await page.addScriptTag({ type: 'module', url: r.url + '/app.js' });
    const snapshots = await page.evaluate(
      (options) =>
        Promise.race([
          window.runProbe(options),
          new Promise<never>((_, reject) =>
            setTimeout(
              () =>
                reject(
                  new Error('Chat did not finish the three fixture turns')
                ),
              60_000
            )
          ),
        ]),
      {
        framework,
        native,
        threadId: r.thread,
        authorization: r.browserAuth,
        slider,
      }
    );
    assert.deepEqual(errors, []);
    snapshots.forEach(r.snapshot);
    assert.ok(snapshots.length > 0);
    assert.equal(blocked, 0);
    assert.equal(requests.length, 3);
    for (const [index, text] of requests.entries()) {
      const packet = JSON.parse(text);
      const container = native ? packet : packet.forwardedProps;
      if (index === 1) {
        const control = container.threadplane_answer_ui.settings[0].controls[0];
        assert.ok(control.label === 'Samples' && control.value === value);
        assert.equal(text.split(String(value)).length, 2);
        delete container.threadplane_answer_ui;
      }
      assert.ok(!JSON.stringify(packet).includes('threadplane_answer_ui'));
      r.clean(packet, 'browser request outside the envelope');
    }
  } finally {
    await browser.close();
  }
}
