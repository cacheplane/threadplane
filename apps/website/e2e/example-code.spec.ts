import { test, expect } from './fixtures/website-test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * `<ExampleCode>` renders a docs page's example file through the docs code
 * pipeline. jsdom proves the element tree; only a browser proves that the
 * fence was highlighted, that the title bar is visible, and that the copy
 * button copies the example source rather than the title or the markers.
 */
test.describe('ExampleCode on a docs page', () => {
  test('large files keep their text and height as highlighting comes into view', async ({ page }) => {
    await page.goto('/docs/react/chat/a2ui/overview');
    await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
    await page.getByText('Trace the flight form from Python to React', { exact: true }).click();
    const pre = page.locator('.mdx-example-code[data-example-file$="/graph.py"] pre');
    const colors = pre.locator('span[style*="color"]');
    await expect(pre).not.toBeInViewport();
    await expect(colors).toHaveCount(0);
    // Keep the whole file searchable without laying out a grid row per line.
    await expect(pre.locator('[data-line]')).toHaveCount(1);
    await page.evaluate(() => document.fonts.ready);
    const measure = () => pre.evaluate((el) => ({
      text: el.textContent,
      height: el.scrollHeight,
    }));
    const before = await measure();
    // Offscreen layout can be skipped, but the reserved space must match
    // the highlighted file so later sections stay at the same position.
    await expect(pre.locator('code')).toHaveCSS('content-visibility', 'auto');
    const source = readFileSync(
      resolve(__dirname, '../../../cockpit/chat/a2ui/python/src/graph.py'),
      'utf8'
    );
    expect(before.text).toBe(source.replace(/\n$/, ''));
    await pre.scrollIntoViewIfNeeded();
    const firstToken = colors.first();
    await expect(firstToken).toBeAttached();
    const dark = await firstToken.evaluate((el) => {
      const style = getComputedStyle(el);
      const swatch = document.createElement('span');
      swatch.style.color = style.getPropertyValue('--shiki-dark');
      return swatch.style.color;
    });
    expect(dark).toBeTruthy();
    await expect(firstToken).toHaveCSS('color', dark);
    const minimumContrast = await pre.evaluate((block) => {
      // Shiki tokens use opaque sRGB colours. Compare the rendered dark
      // palette, including comments, against the actual reader background.
      function luminance(rgb: string) {
        const [r, g, b] = (rgb.match(/\d+/g) ?? []).map((channel) => {
          const c = Number(channel) / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      const bg = luminance(getComputedStyle(block).backgroundColor);
      const palette = new Set(
        Array.from(block.querySelectorAll('span[style]'), (token) => getComputedStyle(token).color)
      );
      return Math.min(...Array.from(palette, (color) => (luminance(color) + 0.05) / (bg + 0.05)));
    });
    expect(minimumContrast).toBeGreaterThanOrEqual(4.5);
    expect(await measure()).toEqual(before);
  });

  const route = '/docs/angular/langgraph/guides/streaming';
  const file =
    'cockpit/langgraph/streaming/angular/src/app/streaming.component.ts';

  for (const [name, selector] of [
    ['snippet', '.docs-prose > [data-rehype-pretty-code-figure] pre'],
    ['example file', `.mdx-example-code[data-example-file="${file}"] pre`],
  ]) {
    test(`offscreen ${name} reserves its height and scrolls to the last column`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(route);
      await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
      const pre = page.locator(selector).first();
      await expect(pre).not.toBeInViewport();
      await expect(pre.locator('code')).toHaveCSS('content-visibility', 'auto');
      await page.evaluate(() => document.fonts.ready);
      const height = () => pre.evaluate((el) => el.offsetHeight);
      const reserved = await height();
      await pre.scrollIntoViewIfNeeded();
      await expect(pre.locator('[data-line] > span').first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      // The grid's intrinsic width can resolve a few frames after it enters
      // the viewport. Wait for an actual scroll range before using it.
      await expect.poll(() => pre.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0);
      expect(await height()).toBe(reserved);
      const end = await pre.evaluate((el) => {
        const code = el.querySelector('code');
        if (!code) throw new Error('Expected a code block inside the scroller');
        el.scrollLeft = el.scrollWidth;
        return {
          scrolled: el.scrollLeft,
          lastColumn: code.getBoundingClientRect().left + code.scrollWidth,
          right: el.getBoundingClientRect().right,
        };
      });
      expect(end.scrolled).toBeGreaterThan(0);
      expect(end.lastColumn).toBeLessThanOrEqual(end.right);
    });
  }

  test('renders a highlighted, titled, copyable block from the example file', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(route);

    const block = page
      .locator(`.mdx-example-code[data-example-file="${file}"]`)
      .first();
    await expect(block).toBeVisible();
    await expect(block.locator('.mdx-example-code-title')).toHaveText(
      'streaming.component.ts'
    );
    await expect(block).toHaveAttribute('role', 'group');

    // Both the MDX fence and the Code tab's Shiki markup carry token colours.
    const pre = block.locator('pre').first();
    await expect(pre).toBeVisible();
    await expect(pre).toContainText('export class StreamingComponent');
    // The workspace replaces the server article. Scroll the mounted block
    // so the highlighting observer and Playwright see the same element.
    await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
      'data-hydrated',
      'true'
    );
    await pre.scrollIntoViewIfNeeded();
    await expect(pre.locator('span[style*="color"]').nth(10)).toBeAttached();

    // Read only once the button acknowledges the copy.
    await block.locator('button[aria-label="Copy code"]').click();
    await expect(
      block.getByRole('button', { name: 'Copied', exact: true })
    ).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('export class StreamingComponent');
    expect(copied).toBe(await pre.textContent());
  });
});
