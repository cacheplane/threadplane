import { expect, test } from './fixtures/website-test';
import { expectGrid, footerWidths, gridCoverage } from './fixtures/spacing-grid';

test('stale newsletter policy keeps a usable refresh action on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.route('**/api/newsletter', (route) =>
    route.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'policy_version_mismatch' }),
    })
  );
  await page.goto('/privacy');
  await page.getByLabel('Email', { exact: true }).fill('reader@example.com');
  await page.getByRole('button', { name: 'Subscribe', exact: true }).click();
  const refresh = page.getByRole('button', {
    name: 'Refresh page',
    exact: true,
  });
  await expect(refresh).toBeVisible();
  expect((await refresh.boundingBox())?.height).toBeGreaterThanOrEqual(44);
});

test('the guide prompt leaves focused footer links visible and stays reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await page.goto('/');
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('dialog', { name: 'Mobile navigation' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.clock.fastForward(31_000);
  const toast = page.locator('[data-announcement-toast]');
  await expect(toast).toHaveAttribute('data-mounted', 'true');
  await expect(toast).toHaveCSS('transition-duration', '0s');
  const dismiss = toast.getByRole('button', { name: 'Dismiss' });
  await dismiss.focus();
  await page.keyboard.press('Shift+Tab');
  const link = page.locator('footer a:focus');
  await expect(link).toBeFocused();
  await expect.poll(() => link.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  })).toBe(true);
  await page.keyboard.press('Tab');
  await expect(dismiss).toBeFocused();
  await expect(toast).toHaveCSS('opacity', '1');
  await page.keyboard.press('Escape');
  await expect(toast).toHaveCount(0);
});

test('the migration checklist names each task and plain code can receive focus', async ({ page }) => {
  await page.goto('/docs/angular/chat/migrations/upgrading');
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
  const tasks = page.locator('.docs-prose .task-list-item input');
  await expect(tasks.first()).toBeVisible();
  for (const task of await tasks.all()) await expect(task).toHaveAccessibleName(/\S/);

  await page.goto('/docs/angular/chat/guides/streaming');
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
  const plain = page.locator('.docs-prose pre').filter({ hasText: '→ ContentClassifier' });
  await expect(plain).toHaveAttribute('tabindex', '0');
  await plain.focus();
  await expect(plain).toBeFocused();
});

test('mobile navigation keeps focus inside its drawer', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto('/privacy');
  await page.getByRole('button', { name: 'Open menu' }).click();
  const drawer = page.getByRole('dialog', { name: 'Mobile navigation' });
  await expect(drawer).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press(i < 6 ? 'Tab' : 'Shift+Tab');
    expect(
      await drawer.evaluate((el) => el.contains(document.activeElement))
    ).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(drawer).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeFocused();
});

for (const route of ['/privacy', '/docs/angular/langgraph/guides/streaming']) {
  test(`keyboard users can skip navigation on ${route}`, async ({ page }) => {
    await page.goto(route);
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(() => !!document.activeElement?.closest('main'))
    ).toBe(true);
  });
}

for (const width of footerWidths) {
  test(`footer stays aligned and touchable at ${width}px`, gridCoverage(['/privacy'], width), async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const response = await page.goto('/privacy');
    expect(response?.status()).toBe(200);
    await page.evaluate(() => document.fonts.ready);
    await expectGrid(page, '/privacy', width);
    const footer = page.locator('footer');
    await expect(footer.getByRole('navigation')).toHaveCount(4);
    const geometry = await footer.evaluate((el) => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      targets: [...el.querySelectorAll('a, input[type="email"], button')].map(
        (target) => ({
          name: target.textContent || target.getAttribute('aria-label'),
          height: target.getBoundingClientRect().height,
        })
      ),
    }));
    expect(geometry.overflow).toBe(false);
    for (const target of geometry.targets)
      expect(target.height, target.name || 'input').toBeGreaterThanOrEqual(44);
    await expect(
      footer.getByRole('link', { name: 'Threadplane for React', exact: true })
    ).toHaveAttribute('href', '/react');
    await expect(
      footer.getByRole('link', { name: 'Threadplane for Angular', exact: true })
    ).toHaveAttribute('href', '/angular');
  });
}
