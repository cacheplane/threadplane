import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Page } from 'playwright';
import { compileAnswerUi } from '../src/compiler-api';
import { prompts } from './questions';

const port = Number(process.env.HOOKS_PORT ?? 4328);
const folder = resolve('../../output/playwright');
mkdirSync(folder, { recursive: true });
const out = mkdtempSync(folder + '/natural-');
console.log('Results:', out);

async function trial(page: Page, id: string, renderer: string, prompt: string) {
  const errors: string[] = [];
  let requests = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (r.method() === 'POST') requests++;
  });
  page.setDefaultTimeout(10000);
  await page.goto('http://127.0.0.1:' + port + '/?renderer=' + renderer);
  await page.locator('#progress', { hasText: 'Local preview' }).waitFor();

  await page.uncheck('#hold');
  await page.fill('#prompt', prompt);
  const model = await page.innerText('#model');
  await page.click('#generate');
  await page
    .locator('#progress', { hasText: /^(Complete|Failed|Stopped)$/ })
    .waitFor({ timeout: 55000 });
  const source = ':::jsx\n' + (await page.inputValue('#editor')) + '\n:::\n';
  writeFileSync(out + '/' + id + '.txt', source);
  const status = await page.innerText('#progress');
  const metrics = await page.innerText('#metrics');
  const message = await page.textContent('#problem');
  const view = page.locator('answer-view');
  let diagnostic = '';
  try {
    compileAnswerUi(source);
  } catch (error) {
    diagnostic = (error as Error).message;
  }
  const result = {
    id,
    renderer,
    model,
    prompt,
    status,
    metrics,
    message,
    diagnostic,
    requests,
    errors,
    preview: await view.innerText(),
  };
  writeFileSync(out + '/' + id + '.json', JSON.stringify(result, null, 2));
  console.log(id, status, metrics, message, diagnostic);
  assert.equal(requests, 1);
  if (status === 'Complete') {
    await view.screenshot({ path: out + '/' + id + '.png' });
  } else if (
    message &&
    /key|quota|Request rejected|Could not stream|cannot access/.test(message)
  ) {
    throw Error(message);
  }
}

const browser = await chromium.launch();
try {
  for (const round of [1, 2, 3]) {
    for (const [name, prompt] of Object.entries(prompts)) {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 1024 },
      });
      try {
        await trial(
          page,
          name + '-' + round,
          round === 2 ? 'react' : 'angular',
          prompt
        );
      } finally {
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}
