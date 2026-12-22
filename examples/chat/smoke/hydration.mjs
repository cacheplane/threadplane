import assert from 'node:assert/strict';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';

const output = process.argv[2];
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });

  // Serve the production prerender and its bundles without a dev server.
  await page.route('http://localhost/**', route => {
    const { pathname } = new URL(route.request().url());
    return route.fulfill({ path: join(output, pathname === '/' ? 'index.html' : pathname) });
  });
  const response = await page.goto('http://localhost/', { waitUntil: 'networkidle' });
  const html = await response.text();
  assert.equal(html.match(/<textarea\b/g)?.length, 4, 'Expected four server-rendered composers');
  assert.deepEqual(errors, []);

  // All four projections share the same agent. The first send switches from
  // welcome to transcript, and the second exercises the replacement composer.
  const chat = page.locator('#empty');
  const variants = ['empty', 'footer', 'suggestions', 'both'];
  await expect(page.getByText('Suggestion', { exact: true })).toHaveCount(2);
  for (const turn of [1, 2]) {
    await chat.getByRole('textbox').fill(`Question ${turn}`);
    await chat.getByRole('button', { name: 'Send message' }).click({ timeout: 5000 });
    for (const id of variants) {
      await expect(page.locator(`#${id}`).getByText('Hydrated reply', { exact: true })).toHaveCount(turn);
    }
    await expect(page.getByText('Suggestion', { exact: true })).toHaveCount(0);
    for (const id of ['footer', 'both']) {
      await expect(page.locator(`#${id} [chatInputFooter]`)).toHaveText('Footer');
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
