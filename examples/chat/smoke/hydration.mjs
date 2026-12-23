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
  assert.equal(html.match(/<textarea\b/g)?.length, 5, 'Expected five server-rendered composers');
  assert.match(html, /<chat-message\b[^>]*data-role="assistant"/, 'Expected restored history in the prerender');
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
  const booking = page.locator('booking-chat');
  const forms = booking.locator('a2ui-v1-surface');
  await expect(forms).toHaveCount(1);
  const name = forms.first().getByLabel('Guest');
  await expect(name).toHaveValue('Grace');
  await name.fill('Ada');
  await forms.first().getByRole('button', { name: 'Save guest' }).click();
  await expect(forms).toHaveCount(2);
  await expect(forms.last().getByLabel('Guest')).toHaveValue('Ada');
  await expect(name).toHaveValue('Ada');
  await expect(booking.locator('chat-message[data-role="user"]')).toHaveCount(1);
  await expect(booking.getByText('Response complete.', { exact: true })).toBeVisible();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
