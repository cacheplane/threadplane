import { test, expect, type Page } from './fixtures/website-test';
import { browseDocsTrigger } from './fixtures/workspace-controls';

/**
 * jsdom has no CSS and no layout engine, so `src/components/shared/Nav.spec.tsx`
 * can exercise every state transition of the mobile drawer (push, pop, focus,
 * Escape) without ever being able to catch what only a real browser renders:
 * the overlay's `top: calc(var(--nav-h) - 1px)` landing in the wrong place, an
 * overlay host swallowing or mispositioning pointer events over a row (a
 * failure mode this repo has shipped before), an `lg:hidden` regression
 * leaking the hamburger onto desktop, or a scroll lock that never engages or
 * never releases. These assertions are about geometry and real pointer
 * delivery, so — like e2e/nav-panels.spec.ts for the desktop panels — they
 * only mean anything in a real browser.
 */

const dialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Mobile navigation' });

test.describe('mobile nav drawer', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
  });

  test('opens the root drawer with its composition flush under the nav', async ({
    page,
  }) => {
    await test.step('opens and shows the four root rows', async () => {
      await page.goto('/');
      await page.getByRole('button', { name: 'Open menu' }).click();

      const drawer = dialog(page);
      await expect(drawer).toBeVisible();

      await expect(
        drawer.getByRole('button', { name: 'Libraries' })
      ).toBeVisible();
      await expect(drawer.getByRole('button', { name: 'Docs' })).toBeVisible();
      await expect(
        drawer.getByRole('button', { name: 'Solutions' })
      ).toBeVisible();

      const blog = drawer.getByRole('link', { name: 'Blog' });
      await expect(blog).toBeVisible();
      await expect(blog).toHaveAttribute('href', '/blog');
    });
    await test.step('sits flush under the nav', async () => {
      const drawer = dialog(page);
      await expect(drawer).toBeVisible();

      const navBox = await page.locator('nav.nav-bar').boundingBox();
      const drawerBox = await drawer.boundingBox();
      if (!navBox || !drawerBox) throw new Error('nav or drawer has no box');

      // `top: calc(var(--nav-h) - 1px)` exists precisely so the drawer overlaps
      // the nav's own 1px border rather than leaving a gap or an overshoot —
      // the class of offset bug that has shipped on this repo before.
      // `boundingBox()` returns {x, y, width, height} — not `bottom` — so the
      // nav's bottom edge is derived, not read directly.
      const navBottom = navBox.y + navBox.height;
      expect(Math.abs(drawerBox.y - navBottom)).toBeLessThanOrEqual(1);
    });
  });

  test('a click on the Libraries row actually reaches it', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Open menu' }).click();

    const drawer = dialog(page);
    const librariesRow = drawer.getByRole('button', { name: 'Libraries' });
    await expect(librariesRow).toBeVisible();

    // Independent of whether .click() "succeeds": ask the browser what
    // element is actually topmost at the row's centre. An invisible overlay
    // host sitting over the row — the exact failure mode this repo has
    // shipped before — would still let Playwright's actionability checks
    // pass (the row is visible and unobscured *by Playwright's own reading of
    // the DOM*), but elementFromPoint reports what a real finger would hit.
    const box = await librariesRow.boundingBox();
    if (!box) throw new Error('Libraries row has no box');
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const topmostIsRow = await page.evaluate(
      ({ x, y }) => {
        const el = document.elementFromPoint(x, y);
        return Boolean(el?.closest('.nav-mobile-row'));
      },
      centre,
    );
    expect(topmostIsRow).toBe(true);

    await librariesRow.click();

    // The level actually pushed: the library links are showing, not
    // just "the click handler ran" (which jsdom already proves).
    await expect(drawer.getByRole('button', { name: 'Back to menu' })).toBeVisible();
    await expect(drawer.getByRole('link', { name: /^LangGraph/ })).toBeVisible();
    await expect(drawer.getByRole('link', { name: /^AG-UI/ })).toBeVisible();
    await expect(drawer.getByRole('link', { name: /^Chat and threads/ })).toBeVisible();
    await expect(drawer.getByRole('link', { name: /^Vercel json-render/ })).toBeVisible();
    for (const href of ['/angular', '/react', '/langgraph', '/ag-ui', '/chat', '/render', '/a2ui', '/answer-ui']) {
      await expect(drawer.locator('a[href="' + href + '"]')).toBeVisible();
    }
    for (const href of ['/human-in-the-loop', '/durable-threads']) {
      await expect(drawer.locator('a[href="' + href + '"]')).toHaveCount(0);
    }
    await expect(drawer.getByText('Not sure which one?')).toBeVisible();
    await expect(drawer.getByRole('link', { name: /Choosing an adapter/ })).toBeVisible();
  });

  test('pushes into Libraries and pops back to the root rows', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Open menu' }).click();

    const drawer = dialog(page);
    await drawer.getByRole('button', { name: 'Libraries' }).click();

    await expect(drawer.getByRole('button', { name: 'Back to menu' })).toBeVisible();
    await expect(drawer.getByRole('link', { name: /^LangGraph/ })).toBeVisible();

    await drawer.getByRole('button', { name: 'Back to menu' }).click();

    await expect(drawer.getByRole('button', { name: 'Libraries' })).toBeVisible();
    await expect(drawer.getByRole('button', { name: 'Docs' })).toBeVisible();
    await expect(drawer.getByRole('button', { name: 'Solutions' })).toBeVisible();
    await expect(drawer.getByRole('link', { name: /^LangGraph/ })).toHaveCount(0);
  });

  test('locks body scroll while open and releases it on close', async ({ page }) => {
    await page.goto('/');

    expect(
      await page.evaluate(() => document.body.style.overflow),
    ).not.toBe('hidden');

    await page.getByRole('button', { name: 'Open menu' }).click();
    await expect(dialog(page)).toBeVisible();
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');

    await page.getByRole('button', { name: 'Close menu' }).click();
    await expect(dialog(page)).toBeHidden();
    expect(
      await page.evaluate(() => document.body.style.overflow),
    ).not.toBe('hidden');
  });

  test('the hamburger is not present at desktop width', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden();
  });

  test('opens workspace documentation navigation on /docs', async ({ page }) => {
    await page.goto('/docs');
    await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden();
    const trigger = browseDocsTrigger(page);
    await expect(page.locator('nav[data-site-navigation]').getByRole('button', { name: 'Browse docs', exact: true })).toBeVisible();
    await trigger.click();

    const drawer = page.getByRole('dialog', { name: 'Documentation control plane', exact: true });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('button', { name: 'Framework', exact: true })).toBeVisible();
    await expect(drawer.getByRole('tab', { name: 'Guides' })).toBeVisible();
    await expect(drawer.getByRole('button', { name: 'Search docs' })).toBeVisible();

    // Documentation has its own workspace drawer rather than the site menu.
    await expect(drawer.getByRole('button', { name: 'Libraries' })).toHaveCount(0);
    await expect(drawer.getByRole('button', { name: 'Solutions' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(trigger).toBeFocused();
    await trigger.click();
    await drawer.getByRole('button', { name: 'Search docs' }).click();
    await expect(drawer).toBeHidden();
    await expect(page.getByRole('dialog', { name: 'Search documentation' })).toBeVisible();
  });
});

test.describe('site menu on a docs URL that renders the not-found page', () => {
  // The docs header (48px, docs menu button in place of the site menu) is
  // keyed on the /docs route, but a not-found or error page has no docs menu.
  for (const width of [375, 900]) {
    test(`keeps a visible, working site menu at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const response = await page.goto('/docs/angular/nope');
      expect(response?.status()).toBe(404);
      await expect(page.locator('.recovery-page')).toBeVisible();
      // Phones keep the ordinary 64px header, not the 48px docs header.
      if (width < 768)
        expect((await page.locator('nav.nav-bar').boundingBox())?.height).toBe(64);
      const open = page.getByRole('button', { name: 'Open menu' });
      await expect(open).toBeVisible();
      await open.click();
      await expect(dialog(page)).toBeVisible();
      // On a /docs URL the site menu opens at its docs level.
      await expect(dialog(page).getByRole('link').first()).toBeVisible();
    });
  }
});
