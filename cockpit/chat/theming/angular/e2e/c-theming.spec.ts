import { test, expect } from '@playwright/test';
import { submitAndWaitForResponse } from '@threadplane-internal/e2e-harness';

const PROMPT = 'Hello';

test('c-theming: AI response renders in composed chat surface', async ({ page }) => {
  const bubble = await submitAndWaitForResponse(page, PROMPT);
  await expect(bubble).toContainText('chat-theming demo');
});

test('c-theming: theme picker buttons are present in sidebar', async ({ page }) => {
  await page.goto('/');
  // Distinctive surface — four theme-picker buttons that set CSS custom
  // properties on document.documentElement.
  for (const label of ['Dark', 'Light', 'Ocean', 'Forest']) {
    await expect(page.getByRole('button', { name: label })).toBeVisible();
  }
});

test('narrow theme changes keep the draft and selection across resizes', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const draft = page.getByRole('textbox');
  const theme = page.getByRole('button', { name: 'Theme', exact: true });
  const ocean = page.getByRole('button', { name: 'Ocean', exact: true });
  await draft.fill('Draft before changing the palette');
  await theme.click();
  await expect(draft).toBeHidden();
  await ocean.click();
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await expect(draft).toHaveValue('Draft before changing the palette');
  await expect(page.locator('.ex-header')).toHaveCSS('background-color', 'rgb(17, 27, 49)');
  await page.setViewportSize({ width: 1024, height: 812 });
  await expect(ocean).toBeVisible();
  await theme.click();
  await expect(ocean).toBeHidden();
  await theme.click();
  await expect(ocean).toHaveClass(/theme-button--active/);
  await expect(draft).toHaveValue('Draft before changing the palette');
});

test('c-theming: presets theme the complete shell with the shared palette', async ({ page }) => {
  await page.goto('/');
  const header = page.locator('.ex-header');
  await expect(header).toHaveCSS('background-color', 'rgb(21, 37, 62)');
  for (const [name, surface, text, border, muted] of [
    ['Dark', 'rgb(21, 37, 62)', 'rgb(245, 245, 245)', 'rgba(255, 255, 255, 0.12)', 'rgb(160, 160, 160)'],
    ['Light', 'rgb(255, 255, 255)', 'rgb(10, 10, 10)', 'rgb(231, 233, 237)', 'rgb(91, 98, 109)'],
    ['Ocean', 'rgb(17, 27, 49)', 'rgb(200, 214, 229)', 'rgb(96, 123, 156)', 'rgb(163, 184, 207)'],
    ['Forest', 'rgb(32, 52, 32)', 'rgb(212, 230, 212)', 'rgb(118, 144, 118)', 'rgb(167, 192, 167)'],
  ]) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(header).toHaveCSS('background-color', surface);
    await expect(header).toHaveCSS('color', text);
    await expect(header).toHaveCSS('border-bottom-color', border);
    await page.getByRole('button', { name: 'About this example' }).click();
    const dialog = page.getByRole('dialog', { name: 'About this example' });
    await expect(dialog.locator('p').first()).toHaveCSS('color', muted);
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('.example-submission-status')).toHaveCSS('color', muted);
  }
});
