import { expect, test } from '@playwright/test';

test.describe('Render Registry Example', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:4404');
    await page.waitForSelector('app-registry', { state: 'attached' });
  });

  test('renders the sample picker and timeline', async ({ page }) => {
    const picker = page.getByRole('combobox', { name: 'Sample' });
    await expect(picker).toBeVisible();
    await expect(picker.locator('option:checked')).toHaveText('Basic Types');
    await expect(page.locator('streaming-timeline')).toBeVisible();
  });

  test('shows streaming JSON pane', async ({ page }) => {
    await expect(page.locator('pre')).toBeVisible();
  });
});
