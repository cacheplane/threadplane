import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import type { Path, Receiver } from './receiver';
import { slider } from './slider';

/** Inspect real browser requests independently from the SDK's fetch hook. */
export async function browserTest(path: Path, r: Receiver, value: number) {
  const native = path === 'native';
  const stream =
    r.url + (native ? '/threads/' + r.thread + '/runs/stream' : '/agent');
  const bundle = await build({
    entryPoints: ['examples/answer-ui-integration/browser-client.ts'],
    bundle: true,
    platform: 'browser',
    write: false,
    tsconfig: 'tsconfig.base.json',
  });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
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
      if (request.url() === r.url + '/' && request.method() === 'GET') {
        return route.fulfill({
          contentType: 'text/html',
          body: '<!doctype html><title>Local handoff probe</title><link rel="icon" href="data:,">',
        });
      }
      if (request.url() !== stream || request.method() !== 'POST') {
        blocked++;
        return route.abort();
      }
      requests.push(request.postData() ?? '');
      return route.continue();
    });
    await page.exposeFunction('editSlider', (id: string) =>
      r.edit(id, value, 'apply')
    );
    await page.exposeFunction('clearTurn', () => r.reset());
    await page.goto(r.url);
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const snapshots = await page.evaluate(
      (options) => window.runProbe(options),
      {
        native,
        threadId: r.thread,
        authorization: r.browserAuth,
        slider,
      }
    );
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
