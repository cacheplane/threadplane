import { covers, expect, test } from './fixtures/website-test';
import { editorialRoutes, expectGrid, gridCoverage, responsiveWidths } from './fixtures/spacing-grid';

for (const width of responsiveWidths) {
  test(`editorial pages remain readable at ${width}px`, gridCoverage(editorialRoutes, width), async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const route of editorialRoutes) {
      const response = await page.goto(route);
      expect(response?.status(), route).toBe(200);
      await expect(page.locator('h1')).toHaveCount(1);
      expect(
        (await page.locator('h1').boundingBox())?.y
      ).toBeGreaterThanOrEqual(112);
      await page.evaluate(() => document.fonts.ready);
      await expectGrid(page, route, width);
      if (route.startsWith('/blog/')) {
        await expect(page.locator('.docs-prose h2').first()).toBeVisible();
        await expect(page.locator('.blog-post-meta')).toContainText('min read');
        if (width < 1024) {
          await page.locator('.blog-mobile-toc summary').click();
          await expect(
            page.getByRole('navigation', { name: 'Article contents' })
          ).toBeVisible();
        } else {
          await expect(page.locator('.docs-toc')).toBeVisible();
        }
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        route
      ).toBe(width);
    }
  });
}

for (const width of [375, 1440]) {
  const layout = width === 375
    ? 'post pages swap the rail for the collapsible contents at 375px'
    : 'post pages put the contents rail left of a narrow text column at 1440px';
  test(`article contents navigate beneath the header at ${width}px`, covers(layout), async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/blog/ag-ui-vs-webmcp');
    await expect(page.locator('.docs-prose h2').first()).toBeVisible();
    await test.step(layout, async () => {
      if (width === 375) {
        await expect(page.locator('.blog-mobile-toc')).toBeVisible();
        await expect(page.locator('.docs-toc')).toBeHidden();
        return;
      }
      const rail = await page.locator('.docs-toc').boundingBox();
      const paragraph = await page.locator('.docs-prose > p').first().boundingBox();
      const code = await page.locator('.docs-prose > figure').first().boundingBox();
      if (!rail || !paragraph || !code) throw new Error('rail, paragraph and code block must render');
      expect(rail.x + rail.width).toBeLessThan(paragraph.x);
      expect(paragraph.width).toBeLessThanOrEqual(620);
      // Code, tables and pictures keep the width the article had before.
      expect(code.width).toBeGreaterThanOrEqual(700);
    });
    const target = page.locator('.docs-prose h2').nth(1);
    const id = await target.getAttribute('id');
    expect(id).toBeTruthy();
    const toc =
      width < 1024
        ? page.locator('.blog-mobile-toc')
        : page.locator('.docs-toc');
    if (width < 1024) await toc.locator('summary').click();
    await toc.locator(`a[href="#${id}"]`).click();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    await expect
      .poll(async () => (await target.boundingBox())?.y ?? 0)
      .toBeGreaterThanOrEqual(64);
    await expect
      .poll(async () => (await target.boundingBox())?.y ?? 900)
      .toBeLessThan(140);
    await expect(page.locator('.mdx-pre-copy').first()).toBeVisible();
    await page.getByRole('link', { name: 'All articles', exact: true }).click();
    await expect(page).toHaveURL(/\/blog$/);
  });
}
