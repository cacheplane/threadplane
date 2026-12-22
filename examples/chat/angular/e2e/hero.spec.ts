import { test, expect } from '@playwright/test';
import { attachBrowserHygiene } from './test-helpers';

test.describe('hero walkthrough', () => {
  // The replay is a real live stream now (hundreds of token events per run),
  // so one full pass runs well past Playwright's 30s default.
  test.describe.configure({ timeout: 120_000 });
  test('replays to the interrupt, takes over to live, and can replay again', async ({ page }) => {
    const hygiene = attachBrowserHygiene(page);
    await page.goto('/hero');
    const pill = page.locator('[data-hero-pill]');
    await expect(pill).toContainText(/recorded LangGraph run/i);
    // The script types and sends; the replayed run pauses on the interrupt.
    await expect(page.locator('hero-cursor')).toHaveAttribute('data-visible', 'true', {
      timeout: 15_000,
    });
    await expect(page.getByRole('dialog', { name: 'Delete database backups?' })).toBeVisible({ timeout: 60_000 });
    // Cancel stops the recording before it can replay a successful deletion.
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(pill).toContainText(/Live · LangGraph/);
    await expect(page.locator('[data-hero-banner]')).toContainText(/walkthrough was a recording/i);
    await expect(page.locator('hero-cursor')).toHaveAttribute('data-visible', 'false');
    // Back to replay.
    await page.getByRole('button', { name: /replay walkthrough/i }).click();
    await expect(pill).toContainText(/recorded LangGraph run/i);
    expect(hygiene.consoleErrors).toEqual([]);
  });

  test('the embedded walkthrough switches themes across approval, generated UI and takeover', async ({
    page, baseURL,
  }) => {
    const hygiene = attachBrowserHygiene(page);
    // Serve a cross-origin parent on an allowed origin without requiring Next.js.
    const parent = 'http://localhost:3000/';
    const hero = new URL('/hero', baseURL);
    // Chromium treats a route.fulfill document as a public network origin.
    await page.context().grantPermissions(['local-network-access'], { origin: parent });
    await page.route(parent, (route) => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><iframe src="${hero.href}" width="1100" height="680"></iframe>`,
    }));
    await page.goto(parent);
    const frame = page.frameLocator('iframe');
    const root = frame.locator('html');
    const theme = (value: string) => page.locator('iframe').evaluate(
      (el: HTMLIFrameElement, data) => el.contentWindow?.postMessage(
        { type: 'tplane-hero', visible: true, theme: data.value }, data.origin,
      ),
      { value, origin: hero.origin },
    );
    await expect(frame.locator('[data-hero-pill]')).toBeVisible({ timeout: 30_000 });
    await theme('dark');
    const dialog = frame.getByRole('dialog', { name: 'Delete database backups?' });
    await expect(dialog).toBeVisible({ timeout: 60_000 });
    await expect(frame.locator('app-backup-table [data-state="rows"]')).toBeAttached();
    await theme('light');
    await expect(root).toHaveAttribute('data-threadplane-chat-theme', 'light');
    await expect(dialog).toBeVisible();

    const form = frame.locator('a2ui-foundation-card');
    await expect(form.getByRole('button', { name: /Save policy/i })).toBeVisible({ timeout: 90_000 });
    await expect(form.getByRole('switch')).toBeChecked();
    await expect(form.getByRole('slider')).toHaveValue('90');
    await theme('dark');
    await expect(root).toHaveAttribute('data-theme', 'default-dark');
    await expect(form).toBeVisible();
    await expect(frame.locator('[data-hero-pill]')).toContainText(/recorded LangGraph run/i);

    await frame.getByRole('button', { name: /Take control/ }).click();
    const composer = frame.getByRole('textbox', { name: 'Type a message' });
    await composer.fill('Keep this draft');
    await theme('light');
    await expect(root).toHaveAttribute('data-color-scheme', 'light');
    await expect(composer).toHaveValue('Keep this draft');
    expect(hygiene.consoleErrors).toEqual([]);
  });

  test('focusing the composer takes over', async ({ page }) => {
    const hygiene = attachBrowserHygiene(page);
    await page.goto('/hero');
    await page.locator('[data-hero-surface] textarea').focus();
    await expect(page.locator('[data-hero-pill]')).toContainText(/Live · LangGraph/);
    expect(hygiene.consoleErrors).toEqual([]);
  });
});
