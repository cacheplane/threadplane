import { expect, test } from '@playwright/test';

test.describe('Render Element Rendering Example', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('app-element-rendering', { state: 'attached' });
  });

  test('renders the sample picker and timeline', async ({ page }) => {
    const picker = page.getByRole('combobox', { name: 'Sample' });
    await expect(picker).toBeVisible();
    await expect(picker.locator('option:checked')).toHaveText('Parent + Children');
    await expect(page.locator('streaming-timeline')).toBeVisible();
  });

  test('shows streaming JSON pane', async ({ page }) => {
    await expect(page.locator('pre')).toBeVisible();
  });

  test('keeps the detail control and its value in Output when switching to JSON', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const detail = page.getByRole('checkbox', { name: 'Show Detail' });
    const before = await detail.isChecked();
    await detail.click();
    await page.getByRole('button', { name: 'JSON', exact: true }).click();
    await expect(detail).toBeHidden();
    await expect(page.locator('pre')).toBeVisible();
    await page.getByRole('button', { name: 'Output', exact: true }).click();
    await expect(detail).toBeChecked({ checked: !before });
  });
});
