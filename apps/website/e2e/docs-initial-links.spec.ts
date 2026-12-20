import { expect, test, type Page } from '@playwright/test';

async function holdWorkspaceScripts(page: Page) {
  let release!: () => void;
  const scripts = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/_next/**', async (route) => {
    if (route.request().resourceType() === 'script') await scripts;
    await route.continue();
  });
  return release;
}

for (const mode of ['Docs', 'Code', 'API']) {
  test(`Streaming defers offscreen blocks before opening ${mode}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const release = await holdWorkspaceScripts(page);
    const query = mode === 'Docs' ? '' : `?mode=${mode.toLowerCase()}`;
    const article = page.locator('.website-workspace-fallback article');
    const example = article.locator('.mdx-example-code').last();
    try {
      await page.goto(`/docs/angular/langgraph/guides/streaming${query}`, { waitUntil: 'commit' });
      await expect(article.locator('h1')).toBeInViewport();
      await expect(article.locator('video')).toBeInViewport();
      await expect(example).toHaveCSS('content-visibility', 'auto');
      await expect(example).not.toBeInViewport();
      if (mode === 'Docs') {
        // A fragment jump must use the actual heights even before hydration.
        const heading = article.locator('h2[id]').last();
        await heading.evaluate((el) => { location.hash = el.id; });
        await expect(example).toHaveCSS('content-visibility', 'visible');
        await expect(heading).toBeInViewport();
      }
    } finally {
      release();
    }
    const workspace = page.locator('[data-workspace-shell]');
    await expect(workspace).toHaveAttribute('data-hydrated', 'true');
    await expect(workspace).toHaveAttribute('data-workspace-mode', mode);
    await expect(article).toHaveCount(0);
    if (mode === 'Docs') {
      await expect(workspace.locator('article h2[id]').last()).toBeInViewport();
      await expect(workspace.locator('.mdx-example-code').last()).toHaveCSS('content-visibility', 'visible');
    }
  });
}

for (const width of [390, 768, 1440]) {
  test(`docs title clears the nav and stays in place through hydration at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const release = await holdWorkspaceScripts(page);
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
