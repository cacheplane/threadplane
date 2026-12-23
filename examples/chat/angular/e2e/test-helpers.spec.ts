import { expect, test } from '@playwright/test';
import { attachBrowserHygiene, journalRequestCount, MODEL_JOURNAL_CAPACITY, openDemo } from './test-helpers';

test('openDemo clears storage before one app startup and preserves later reloads', async ({ page }) => {
  let appStarts = 0;
  await page.route('**/helper-seed', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>Seed storage</title>',
  }));
  await page.route('**/helper-app?mode=embed', (route) => {
    appStarts += 1;
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><script>
        document.documentElement.dataset.local = localStorage.getItem('saved') ?? 'empty';
        document.documentElement.dataset.session = sessionStorage.getItem('saved') ?? 'empty';
      </script>`,
    });
  });
  await page.goto('/helper-seed');
  await page.evaluate(() => {
    localStorage.setItem('saved', 'stale');
    sessionStorage.setItem('saved', 'stale');
  });
  const hygiene = attachBrowserHygiene(page);

  await openDemo(page, '/helper-app?mode=embed');

  expect(appStarts).toBe(1);
  await expect(page.locator('html')).toHaveAttribute('data-local', 'empty');
  await expect(page.locator('html')).toHaveAttribute('data-session', 'empty');
  await expect(page).toHaveURL(/\/helper-app\?mode=embed$/);

  await page.evaluate(() => {
    localStorage.setItem('saved', 'current');
    sessionStorage.setItem('saved', 'current');
  });
  await page.reload();
  expect(appStarts).toBe(2);
  await expect(page.locator('html')).toHaveAttribute('data-local', 'current');
  await expect(page.locator('html')).toHaveAttribute('data-session', 'current');

  await openDemo(page, '/helper-app?mode=embed');
  expect(appStarts).toBe(3);
  await expect(page.locator('html')).toHaveAttribute('data-local', 'empty');
  await expect(page.locator('html')).toHaveAttribute('data-session', 'empty');
  expect(hygiene.consoleErrors).toEqual([]);
  expect(hygiene.failedRequests).toEqual([]);
});

test('journalRequestCount counts a journal that can still grow and refuses one that cannot', () => {
  expect(journalRequestCount([])).toBe(0);
  expect(journalRequestCount(new Array(102).fill({}))).toBe(102);
  expect(journalRequestCount(new Array(MODEL_JOURNAL_CAPACITY - 1).fill({}))).toBe(MODEL_JOURNAL_CAPACITY - 1);
  // A full journal drops its oldest entry for each new one: its length is
  // the same before and after a model request.
  expect(() => journalRequestCount(new Array(MODEL_JOURNAL_CAPACITY).fill({}))).toThrow(/journal is full/);
  expect(() => journalRequestCount({ entries: [] })).toThrow(/not a list/);
});
