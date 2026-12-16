import { expect, test } from '@playwright/test';

for (const width of [390, 768, 1440]) {
  test(`docs title clears the nav and stays in place through hydration at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    let release: () => void = () => undefined;
    const scripts = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/_next/**', async (route) => {
      if (route.request().resourceType() === 'script') await scripts;
      await route.continue();
    });
    const title = page.locator('main h1');
    const position = () => title.evaluate(async (el) => {
      await document.fonts.ready;
      const { x, y, height } = el.getBoundingClientRect();
      return { x, y, height };
    });
    try {
      await page.goto('/docs/angular/getting-started/quickstart', { waitUntil: 'commit' });
      await expect(title).toBeVisible();
      const initial = await position();
      const navBottom = await page.locator('[data-site-navigation]').evaluate(
        (nav) => nav.getBoundingClientRect().bottom
      );
      expect(initial.y).toBeGreaterThanOrEqual(navBottom);
      release();
      await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
      expect(await position()).toEqual(initial);
    } finally {
      release();
    }
  });
}

for (const width of [1440, 390]) {
  test(`initial docs article links survive workspace handoff at ${width}px`, async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'CPU throttling uses Chromium CDP');
    await page.setViewportSize({ width, height: 900 });
    const session = await context.newCDPSession(page);
    try {
      // Slow hydration to overlap native link activation with the initial
      // article handoff. Unit coverage controls that race deterministically;
      // this journey clicks as soon as the real server article is actionable.
      await session.send('Emulation.setCPUThrottlingRate', { rate: 8 });
      await page.goto('/docs/react/chat/getting-started/quickstart', {
        waitUntil: 'commit',
      });
      await page
        .locator('article')
        .getByRole('link', { name: 'messages example', exact: true })
        .click();
      await expect(page).toHaveURL('/docs/react/chat/concepts/message-model');
      // Throttle the initial handoff and navigation commit only.
      await session.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await expect(
        page.getByRole('heading', {
          level: 1,
          name: 'How does a message become a React row?',
          exact: true,
        })
      ).toBeVisible();
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        'https://threadplane.ai/docs/react/chat/concepts/message-model'
      );
    } finally {
      // A failed navigation may already have closed the page or CDP target.
      await session
        .send('Emulation.setCPUThrottlingRate', { rate: 1 })
        .catch(() => undefined);
      await session.detach().catch(() => undefined);
    }
  });
}
