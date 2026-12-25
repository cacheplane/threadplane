import type { Page } from '@playwright/test';

/** An origin every built example accepts as its embedding page. */
const PARENT_URL = 'http://127.0.0.1:3000/';

/**
 * Opens an empty page on the parent origin, for a test to fill with
 * `page.setContent`. Playwright answers the request itself: a real server
 * would need that one port, so two examples could not run side by side.
 */
export async function openParentPage(page: Page): Promise<void> {
  // Chromium asks before a page that no local server sent frames a local one.
  await page.context().grantPermissions(['local-network-access']);
  await page.route(PARENT_URL, (route) =>
    route.fulfill({ contentType: 'text/html', body: '' })
  );
  await page.goto(PARENT_URL);
}
