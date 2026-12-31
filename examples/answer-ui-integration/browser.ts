import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Path, Receiver } from './receiver';
import { capture, revision, slider } from './slider';
import type { Journey } from './browser-client';

// Resolve every public entry through its built package. Angular partial
// declarations use the compiler imported by the test-only Angular bootstrap.
export async function bundleClients(
  entry: 'browser-client.ts' | 'rollback-client.tsx'
) {
  const { default: linker } = await import(
    '@angular/compiler-cli/linker/babel'
  );
  const { transformAsync } = await import('@babel/core');
  const result = await build({
    entryPoints: ['examples/answer-ui-integration/' + entry],
    // Keep the rollback fixture's worker and engine separately replaceable.
    ...(entry === 'rollback-client.tsx' && {
      splitting: true,
      outdir: 'dist/answer-ui-probe',
    }),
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
  return result.outputFiles;
}

async function buildClients() {
  return (await bundleClients('browser-client.ts'))[0].contents;
}
let clients: ReturnType<typeof buildClients> | undefined;
let browser: ReturnType<typeof chromium.launch> | undefined;

export async function closeBrowser() {
  const running = browser;
  browser = undefined;
  await (await running)?.close();
}

/** Use public Chat registration and inspect actual browser requests. */
export async function browserTest(
  path: Path,
  r: Receiver,
  value: number,
  framework: 'angular' | 'react',
  journey: Journey = {
    name: 'handoff',
    prompts: ['Show slider', 'Use my setting', 'Next turn'],
    replies: [slider, 'Applied.', 'Plain.'],
  }
) {
  const panel = journey.name === 'panel-width';
  const css =
    framework === 'react'
      ? readFileSync('dist/libs/react/src/chat/styles.css', 'utf8')
      : '';
  const native = path === 'native';
  const stream =
    r.url + (native ? '/threads/' + r.thread + '/runs/stream' : '/agent');
  const bundle = await (clients ??= buildClients());
  const instance = await (browser ??= chromium.launch({ headless: true }));
  const context = await instance.newContext({ serviceWorkers: 'block' });
  try {
    const page = await context.newPage();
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
          body:
            '<!doctype html><title>Local handoff probe</title><link rel="icon" href="data:,"><style>' +
            css +
            'app-root{display:block;height:100vh}body{margin:0}</style><body><app-root></app-root></body>',
        });
      }
      if (request.url() !== stream || request.method() !== 'POST') {
        blocked++;
        return route.abort();
      }
      requests.push(request.postData() ?? '');
      return route.continue();
    });
    await page.exposeFunction('bindPanel', (id: string, prior: string) =>
      r.bindPanel(id, journey.replies[0], prior, journey.replies[1])
    );
    await page.exposeFunction('checkCube', async (index: number) => {
      const slice = page.locator('.slice').nth(index);
      const shape = slice.getByRole('img', { name: /^True shape/ });
      const camera = slice.getByRole('img', { name: /^Unit cube/ });
      const offset = slice.getByRole('slider', {
        name: 'Plane offset, x + y + z',
      });
      const verifyShape = async (at: string, sides: number) => {
        assert.equal(await offset.inputValue({ timeout: 15_000 }), at);
        assert.equal(await shape.locator('circle').count(), sides);
      };
      await verifyShape(index ? '2.25' : '1.5', index ? 3 : 6);
      const before = await camera.getAttribute('aria-label');
      await camera.press('ArrowRight');
      assert.notEqual(await camera.getAttribute('aria-label'), before);
      await verifyShape(index ? '2.25' : '1.5', index ? 3 : 6);
      const screenshots = process.env.TP_PROBE_SCREENSHOTS;
      if (screenshots && !index && native) {
        for (const width of [390, 1280]) {
          await page.setViewportSize({ width, height: 900 });
          await slice.scrollIntoViewIfNeeded();
          await page.screenshot({
            path: resolve(screenshots, framework + '-' + width + '.png'),
            animations: 'disabled',
          });
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth
            )
          );
        }
      }
      for (const at of index ? ['1.5'] : ['1', '0.5']) {
        await slice
          .getByRole('button', { name: 'Set offset to ' + at, exact: true })
          .click();
        await verifyShape(at, index ? 6 : 3);
      }
      assert.equal(requests.length, index ? 3 : 1);
    });
    await page.exposeFunction('editSlider', async (id: string) => {
      if (!panel) await r.edit(id, value, 'apply');
      const input = page.getByRole('slider', {
        name: panel ? 'Panel width' : 'Samples',
      });
      assert.equal(
        await input.inputValue({ timeout: 20_000 }),
        panel ? '240' : '10'
      );
      // The native input changes before the worker returns the new frame.
      // Confirm the calculation for each edit before starting the next one.
      const verifyEdit = async (count: number) => {
        await page.waitForFunction(
          ({ expected, selector }) =>
            [...document.querySelectorAll(selector)].some(
              (node) =>
                node.textContent?.replace(/[^0-9]/g, '') === String(expected)
            ),
          {
            expected: count * 2,
            selector: panel
              ? '[data-primitive=text]'
              : '[data-primitive=metric]',
          },
          { timeout: 15_000 }
        );
        assert.equal(await input.inputValue(), String(count));
      };
      const first = panel ? value - 1 : value;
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
        first,
        { timeout: 20_000 }
      );
      await verifyEdit(first);
      if (panel) {
        await input.press('ArrowRight');
        await verifyEdit(value);
      }
      assert.equal(
        requests.length,
        panel && !journey.sliderFirst ? 2 : 1,
        'A local edit sent a request.'
      );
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
        journey,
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
      if (index === 1 && journey.name === 'handoff') {
        const packet = container.threadplane_answer_ui;
        const expected = capture(packet.rendered.message, value);
        assert.deepEqual(packet, {
          version: 1,
          rendered: { ...expected.rendered, revision },
          settings: [{ ...expected.settings[0], revision }],
        });
        assert.equal(text.split(String(value)).length, 2);
        delete container.threadplane_answer_ui;
      }
      if (index === 2 && panel) {
        assert.deepEqual(container.threadplane_answer_ui.settings[0].controls, [
          {
            label: 'Panel width',
            value,
            saidSince: journey.sliderFirst ? 1 : 0,
          },
        ]);
        delete container.threadplane_answer_ui;
      }
      assert.ok(!JSON.stringify(packet).includes('threadplane_answer_ui'));
      r.clean(packet, 'browser request outside the envelope');
    }
  } finally {
    await context.close();
  }
}
