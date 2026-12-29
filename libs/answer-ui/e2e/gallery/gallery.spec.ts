import { expect, test } from '@playwright/test';
import { readdir } from 'node:fs/promises';
import { dirname } from 'node:path';

test('Angular and React gallery', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/gallery.html');
  const examples = page.locator('nav button');
  await expect(examples.first()).toBeVisible();
  const titles = await examples.allTextContents();
  expect(titles.length).toBeGreaterThanOrEqual(27);
  const files: string[] = [];

  for (const title of titles) {
    await test.step(title, async () => {
      // A fresh document cannot still contain the previous example's frame.
      await page.goto('/gallery.html?example=' + encodeURIComponent(title));
      await expect(page.locator('#name')).toHaveText(title);
      const panels = page.locator('.panels');
      for (const selector of ['#angular', '#react .tp-answer-ui']) {
        const pane = panels.locator(selector);
        await expect(pane).toHaveAttribute('data-status', 'ready');
        await expect(pane.locator('.tp-answer-ui-view')).toBeVisible();
      }
      await panels.evaluate(async (node) => {
        await document.fonts.ready;
        await Promise.all(
          Array.from(node.querySelectorAll('img'), (img) => img.decode())
        );
      });

      // One image shows both renderers side by side or stacked on the phone.
      for (const theme of ['light', 'dark']) {
        await page.locator('#theme').selectOption(theme);
        await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
        const file =
          title.toLowerCase().replace(/[^a-z0-9]+/g, '-') +
          '-' +
          theme +
          '.png';
        files.push(file);
        await expect.soft(panels, title + ' ' + theme).toHaveScreenshot(file, {
          animations: 'disabled',
          threshold: 0.1,
          maxDiffPixels: 0,
        });
      }
    });
  }

  expect(errors).toEqual([]);
  // Reject removed examples and filename collisions, including in update mode.
  const folder = dirname(info.snapshotPath(files[0]));
  const saved = (await readdir(folder)).filter((file) => file.endsWith('.png'));
  expect(saved.sort()).toEqual(files.sort());
});
