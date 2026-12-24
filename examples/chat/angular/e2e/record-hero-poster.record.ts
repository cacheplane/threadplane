/**
 * Capture the actual approval dialog, including the backups selected for deletion.
 * npx playwright test -c examples/chat/angular/e2e/record-hero.config.ts
 */
import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import sharp from 'sharp';

for (const mobile of [false, true]) {
  test.describe(mobile ? 'phone' : 'desktop', () => {
    test.use(mobile ? { viewport: { width: 390, height: 988 }, deviceScaleFactor: 2 } : {});

    test('capture both themes at the same approval', async ({ page }) => {
      await page.goto('/hero');
      await page.evaluate(() => document.fonts.ready);
      const approval = page.getByRole('dialog', { name: 'Delete database backups?' });
      await expect(approval).toBeVisible({ timeout: 60_000 });
      await expect(approval.getByRole('button', { name: 'Delete 3 backups' })).toBeVisible();
      await expect(approval.locator('li')).toHaveCount(3);
      // Leave space for the website's own control and hide the scripted pointer.
      await page.addStyleTag({ content: '.hero__take, hero-cursor { visibility: hidden !important; }' });

      for (const theme of ['dark', 'light']) {
        await page.evaluate((scheme) => {
          const root = document.documentElement;
          root.setAttribute('data-color-scheme', scheme);
          root.setAttribute('data-threadplane-chat-theme', scheme);
          root.setAttribute('data-theme', 'default-' + scheme);
        }, theme);
        await expect(approval).toBeInViewport({ ratio: 1, timeout: 1500 });
        await expect(page.locator('vite-error-overlay')).toHaveCount(0);
        const png = await page.screenshot({ animations: 'disabled' });
        expect(await approval.isVisible()).toBe(true);
        const file = `hero-walkthrough-poster${mobile ? '-mobile' : ''}${theme === 'light' ? '-light' : ''}.webp`;
        const image = sharp(png);
        if (mobile) image.resize({ width: 585 });
        const info = await image.webp({ quality: 85, effort: 6 })
          .toFile(resolve(__dirname, '../../../../apps/website/public/screenshots', file));
        if (mobile) expect(info.size).toBeLessThanOrEqual(36_000);
      }
    });
  });
}
