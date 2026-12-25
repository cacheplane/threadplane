import { test, expect } from '@playwright/test';
import { attachBrowserHygiene, openDemo } from './test-helpers';

test('browser hygiene pilot: repeated mode switches do not leak visible chat DOM', async ({
  page,
}) => {
  await openDemo(page, '/embed');
  const hygiene = attachBrowserHygiene(page);

  const client = await page.context().newCDPSession(page);
  await client.send('Performance.enable');
  async function retainedHeapBytes() {
    // Compare live objects at both endpoints, independent of Chromium's GC timing.
    await client.send('HeapProfiler.collectGarbage');
    const { metrics } = await client.send('Performance.getMetrics');
    const bytes = metrics.find((metric) => metric.name === 'JSHeapUsedSize')?.value;
    if (bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) {
      throw new Error('Expected a positive JSHeapUsedSize reading from Chromium');
    }
    return bytes;
  }

  await expect(page.locator('embed-mode')).toHaveCount(1);
  const before = await retainedHeapBytes();

  for (let i = 0; i < 10; i++) {
    await page
      .locator('.demo-shell__segmented-button', { hasText: 'Popup' })
      .click();
    await expect(page).toHaveURL(/\/popup$/);
    await page
      .locator('.demo-shell__segmented-button', { hasText: 'Sidebar' })
      .click();
    await expect(page).toHaveURL(/\/sidebar$/);
    await page
      .locator('.demo-shell__segmented-button', { hasText: 'Embed' })
      .click();
    await expect(page).toHaveURL(/\/embed$/);
  }

  await expect(page.locator('embed-mode')).toHaveCount(1);
  await expect(page.locator('popup-mode')).toHaveCount(0);
  await expect(page.locator('sidebar-mode')).toHaveCount(0);
  await expect(page.locator('chat-message')).toHaveCount(0);
  expect(await retainedHeapBytes()).toBeLessThan(before + 20_000_000);
  expect(hygiene.consoleErrors).toEqual([]);
  expect(hygiene.failedRequests).toEqual([]);
});
