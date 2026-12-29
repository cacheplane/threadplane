import { expect, type Locator, type Page } from '@playwright/test';

export async function expectDownload(page: Page, link: Locator, filename: string) {
  // Chromium omits Playwright's extra headers on downloads. Use the website
  // preview's existing automation authorization to set its browser cookie.
  if (process.env['VERCEL_AUTOMATION_BYPASS_SECRET']) {
    await page.request.get('/', {
      headers: { 'x-vercel-set-bypass-cookie': 'true' },
      maxRedirects: 0,
    });
  }
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    link.click(),
  ]);
  expect(await download.failure()).toBeNull();
  expect(download.suggestedFilename()).toBe(filename);
}
