import { expect, test, type Page } from '@playwright/test';

const POST = '/blog/threadplane-0-4-0';

const figure = (page: Page, n: number) =>
  page.locator('figure.blog-figure', { has: page.locator(`figcaption b:text-is("Figure ${n}.")`) });

/** Figure numbers whose content is wider than the figure (figure bodies hide overflow). */
async function clippedFigures(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('figure.blog-figure'))
      .filter((fig) => {
        const body = fig.querySelector<HTMLElement>('.blog-figure-body');
        return body !== null && body.scrollWidth > body.clientWidth;
      })
      .map((fig) => fig.querySelector('figcaption b')?.textContent ?? '?'),
  );
}

test.describe('0.4.0 release post', () => {
  for (const width of [320, 768, 1440]) {
    test(`shows its three figures in order with captions and nothing clipped at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(POST);
      const numbers = await page.locator('figure.blog-figure figcaption b').allTextContents();
      expect(numbers).toEqual(['Figure 1.', 'Figure 2.', 'Figure 3.']);
      await expect(figure(page, 1).locator('video')).toBeVisible();
      await figure(page, 3).scrollIntoViewIfNeeded();
      expect(await clippedFigures(page)).toEqual([]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
      ).toBe(true);
      // The chart's labels are page text, so they stay readable however
      // narrow the drawing gets.
      const sizes = await page
        .locator('.blog-chart-label')
        .evaluateAll((els) => els.map((el) => parseFloat(getComputedStyle(el).fontSize)));
      expect(sizes.length).toBe(6);
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
    });
  }

  // Figures load their code on demand after the page hydrates; a click before
  // that lands on server-rendered markup with no handler yet.
  test('Figure 2 switches between the rate and the trend', async ({ page }) => {
    await page.goto(POST, { waitUntil: 'networkidle' });
    const fig = figure(page, 2);
    await expect(fig.getByRole('img', { name: /April: 84\.2%/ })).toBeVisible();
    await fig.getByRole('radio', { name: 'Ask for the rate' }).click();
    await expect(fig.locator('.blog-chart-sent code')).toContainText('"stat_card"');
    await expect(fig.locator('.blog-chart-stat-value')).toHaveText('84.2%');
  });

  test('Figure 3 books the slot once and resets', async ({ page }) => {
    await page.goto(POST, { waitUntil: 'networkidle' });
    const fig = figure(page, 3);
    const react = fig.getByRole('region', { name: 'React · thread 1' });
    const angular = fig.getByRole('region', { name: 'Angular · thread 2' });
    await react.getByRole('button', { name: 'Approve' }).click();
    await expect(react.locator('.blog-race-receipt')).toHaveText('Booked');
    await expect(react.locator('.blog-race-receipt')).toBeFocused();
    await angular.getByRole('button', { name: 'Approve' }).click();
    await expect(angular.locator('.blog-race-receipt')).toHaveText('Slot unavailable');
    await expect(angular.locator('.blog-race-receipt')).toBeFocused();
    await fig.getByRole('button', { name: 'Reset' }).click();
    await expect(react.getByRole('button', { name: 'Approve' })).toBeVisible();
    await expect(angular.getByRole('button', { name: 'Approve' })).toBeVisible();
  });

  test('the figures read correctly without JavaScript', async ({ browser }) => {
    test.skip(
      !process.env['BASE_URL'] && process.env['WEBSITE_E2E_MODE'] !== 'production',
      'The no-JavaScript rendering contract requires production output.',
    );
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(POST);
    await expect(page.locator('figure.blog-figure figcaption')).toHaveCount(3);
    await expect(figure(page, 1).locator('video source')).toHaveAttribute('src', /threadplane-0\.4\.0\.mp4$/);
    await expect(figure(page, 2).locator('.blog-chart-sent code')).toContainText('"line_chart"');
    await expect(figure(page, 2).locator('svg.blog-chart-svg')).toBeVisible();
    await expect(figure(page, 3).getByRole('button', { name: 'Approve' })).toHaveCount(2);
    await context.close();
  });
});
