import { expect, test } from '@playwright/test';

test.describe('Render Repeat Loops Example', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('app-repeat-loops', { state: 'attached' });
  });

  test('renders the sample picker and timeline', async ({ page }) => {
    const picker = page.getByRole('combobox', { name: 'Sample' });
    await expect(picker).toBeVisible();
    await expect(picker.locator('option:checked')).toHaveText('Simple List');
    await expect(page.locator('streaming-timeline')).toBeVisible();
  });

  test('shows streaming JSON pane', async ({ page }) => {
    await expect(page.locator('pre')).toBeVisible();
  });

  test('Sections repeats tasks relative to each section', async ({ page }) => {
    await page.getByRole('combobox', { name: 'Sample' }).selectOption({ label: 'Sections' });
    await page.getByRole('button', { name: 'Finish', exact: true }).click();
    await expect(page.locator('pre')).toContainText('"$item": "tasks"');
    const sections = page.locator('[primary] demo-card');
    await expect(sections).toHaveCount(2);
    await expect(sections.first().locator('demo-text p')).toHaveText([
      'Build component library', 'Add accessibility tests',
    ]);
    await expect(sections.last().locator('demo-text p')).toHaveText([
      'Optimize database queries', 'Add rate limiting',
    ]);
  });

  test('repeats one row per /items entry and re-renders when an item is added', async ({ page }) => {
    await page.getByRole('button', { name: 'Finish', exact: true }).click();

    const renderedRows = page.locator('[primary] demo-text p');
    await expect(renderedRows).toHaveText(['Alpha', 'Beta', 'Gamma'], { timeout: 30_000 });

    await page.locator('button', { hasText: '+ Add Item' }).click();

    await expect(renderedRows).toHaveText(['Alpha', 'Beta', 'Gamma', 'Item 1']);
  });
});
