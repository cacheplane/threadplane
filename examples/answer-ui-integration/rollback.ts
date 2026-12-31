import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { chromium, expect, type Page } from '@playwright/test';
import { bundleClients } from './browser';
import { slider } from './slider';

// The complete Markdown recording from the v0.5.0-rc.6 Answer UI README.
const printing = readFileSync(
  'examples/answer-ui-integration/printing-rc6.md',
  'utf8'
).trimEnd();
const legacy = printing.replace('answer-ui-v1', 'threadplane-ui-v1');
const unsupported = slider
  .replace('answer-ui-v1', 'answer-ui-v2')
  .replace('Samples', 'Unknown');
const origin = 'https://rollback.invalid/';
type Framework = 'angular' | 'react';
type Mode = 'enabled' | 'disabled' | 'mismatch';

// Exercise the real worker loader and message validation. This deliberately
// incompatible worker starts normally but returns a frame the page cannot read.
const incompatibleWorker = `
  self.onmessage = () => self.postMessage({revision: 1, nodes: [{type: 'future-control'}]});
  self.postMessage('ready');
`;

async function main() {
  const files = await bundleClients('rollback-client.tsx');
  const scripts = new Map(
    files.map((file) => [
      origin + basename(file.path),
      Buffer.from(file.contents),
    ])
  );
  const browser = await chromium.launch();
  try {
    for (const framework of ['angular', 'react'] as const) {
      const errors: string[] = [];
      async function open(mode: Mode, history: string) {
        const page = await browser.newPage({ serviceWorkers: 'block' });
        const assets: string[] = [];
        page.on('pageerror', (error) =>
          errors.push(error.stack ?? error.message)
        );
        await page.route('**/*', (route) => {
          const request = route.request();
          const url = request.url();
          if (request.method() === 'GET' && url === origin) {
            return route.fulfill({
              contentType: 'text/html',
              body: '<!doctype html><link rel="icon" href="data:,"><style>app-root{display:block;height:100vh}</style><app-root></app-root><script type="module" src="/rollback-client.js"></script>',
            });
          }
          const script = scripts.get(url);
          if (request.method() !== 'GET' || !script) {
            errors.push('Unexpected request ' + request.method() + ' ' + url);
            return route.abort();
          }
          const name = basename(url);
          if (/^(engine|worker-text|worker-self)-/.test(name))
            assets.push(name);
          const mismatch =
            mode === 'mismatch' && name.startsWith('worker-text-');
          return route.fulfill({
            contentType: 'text/javascript',
            body: mismatch
              ? 'export const text = ' + JSON.stringify(incompatibleWorker)
              : script,
          });
        });
        await page.goto(origin);
        assert.deepEqual(errors, []);
        await page.evaluate((options) => window.openChat(options), {
          framework,
          history,
          enabled: mode !== 'disabled',
        });
        return { page, assets };
      }
      await rehearse(framework, open);
      assert.deepEqual(errors, []);
      console.log(
        framework + ' passed disable, reopen, worker mismatch and restore'
      );
    }
  } finally {
    await browser.close();
  }
}

const run = (page: Page) =>
  page.getByRole('button', { name: 'Run', exact: true });
const copies = (page: Page) => page.getByRole('slider', { name: 'Copies' });
const samples = (page: Page) => page.getByRole('slider', { name: 'Samples' });
const record = (page: Page) => page.evaluate(() => window.historyJson());
const begin = (page: Page, text: string) =>
  page.evaluate((text) => window.beginReply(text), text);
const finish = (page: Page, text: string) =>
  page.evaluate((text) => window.finishReply(text), text);
const released = async (page: Page) => {
  await expect(page.getByRole('slider')).toHaveCount(0);
  await expect.poll(() => page.workers().length).toBe(0);
};

async function rehearse(
  framework: Framework,
  open: (
    mode: Mode,
    history: string
  ) => Promise<{ page: Page; assets: string[] }>
) {
  console.log(framework + ' replaying local Markdown');
  const initial = JSON.stringify([
    { role: 'user', id: 'q', content: 'How much?' },
    { role: 'assistant', id: 'old', content: legacy },
    { role: 'assistant', id: 'future', content: unsupported },
  ]);
  const { page: live, assets } = await open('enabled', initial);
  await expect(run(live)).toHaveCount(1);
  await expect(live.locator('pre')).toContainText('Unknown');
  await released(live);
  await run(live).click();
  await copies(live).press('ArrowRight');
  await expect(live.getByText('$70', { exact: true })).toBeVisible();
  await begin(live, slider);
  await expect(samples(live)).toHaveValue('10');
  assert.ok(assets.some((name) => name.startsWith('engine-')));
  const before = await record(live);
  await live.evaluate(() => window.disableAnswers());
  await released(live);
  assert.equal(await record(live), before);
  const late = '\n\n**Still readable.**';
  await finish(live, late);
  const code = ['setCopies', 'Unknown', 'Samples'];
  await expect(live.locator('pre')).toContainText(code);
  await expect(
    live.locator('strong', { hasText: 'Still readable.' })
  ).toBeVisible();
  await expect(run(live)).toHaveCount(0);
  const saved = await record(live);
  assert.deepEqual(
    JSON.parse(saved)
      .filter((message: { role: string }) => message.role === 'assistant')
      .map((message: { content: string }) => message.content),
    [legacy, unsupported, slider + late]
  );
  await live.close();

  const disabled = await open('disabled', saved);
  await expect(disabled.page.locator('pre')).toContainText(code);
  await expect(run(disabled.page)).toHaveCount(0);
  assert.equal(await record(disabled.page), saved);
  await begin(disabled.page, '**No controls**');
  await expect(
    disabled.page.getByText('No controls', { exact: true })
  ).toBeVisible();
  await finish(disabled.page, ' and ordinary prose.');
  await expect(disabled.page.getByText('and ordinary prose.')).toBeVisible();
  await released(disabled.page);
  assert.deepEqual(disabled.assets, []);
  await disabled.page.close();

  const stale = await open('mismatch', saved);
  await expect(run(stale.page)).toHaveCount(2);
  await run(stale.page).first().click();
  await expect(stale.page.getByRole('button', { name: 'Retry' })).toBeVisible();
  assert.ok(stale.assets.some((name) => name.startsWith('worker-text-')));
  await released(stale.page);
  await expect(
    stale.page.locator('strong', { hasText: 'Still readable.' })
  ).toBeVisible();
  assert.equal(await record(stale.page), saved);
  await stale.page.close();

  const { page: restored } = await open('enabled', saved);
  await expect(run(restored)).toHaveCount(2);
  await released(restored);
  await expect(restored.locator('pre')).toContainText('Unknown');
  await run(restored).first().click();
  await expect(copies(restored)).toHaveValue('30');
  await expect(restored.getByText('$60', { exact: true })).toBeVisible();
  // Stream the original rc.6 recording without the legacy spelling change.
  await begin(restored, printing);
  await expect(copies(restored)).toHaveCount(2);
  await copies(restored).last().press('ArrowRight');
  await expect(restored.getByText('$70', { exact: true })).toBeVisible();
  await finish(restored, '\n\nRecovered.');
  await expect(restored.getByText('Recovered.', { exact: true })).toBeVisible();
  await expect(run(restored)).toHaveCount(1);
  const recovered = await record(restored);
  assert.equal(
    JSON.parse(recovered).at(-1).content,
    printing + '\n\nRecovered.'
  );
  await restored.close();

  const { page: reopened } = await open('enabled', recovered);
  await expect(run(reopened)).toHaveCount(3);
  await released(reopened);
  assert.equal(await record(reopened), recovered);
  await reopened.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
