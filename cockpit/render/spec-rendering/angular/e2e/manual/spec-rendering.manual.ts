import { expect, test } from '@playwright/test';

test.describe('Render Spec Rendering Example', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('http://localhost:4401');
    await page.waitForSelector('app-spec-rendering', { state: 'attached' });
  });

  test('renders the sample picker and timeline', async ({ page }) => {
    const picker = page.getByRole('combobox', { name: 'Sample' });
    await expect(picker).toBeVisible();
    await expect(picker.locator('option:checked')).toHaveText('Heading + Text');
    await expect(page.locator('streaming-timeline')).toBeVisible();
  });

  test('shows streaming JSON pane', async ({ page }) => {
    await expect(page.locator('pre')).toBeVisible();
  });
});
