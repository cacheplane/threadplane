import { expect, test } from './fixtures/website-test';
import { docsEntryGridRoutes, expectGrid, gridCoverage, responsiveWidths } from './fixtures/spacing-grid';
import { INSTALL_COMMANDS } from '../src/lib/installation';

test('mobile React entry keeps scoped search reachable', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto('/docs/react/getting-started/quickstart');
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
  await page
    .getByRole('button', { name: 'Search the docs', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Search documentation' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('combobox').fill('streaming');
  await expect(dialog.getByRole('option').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
});

test('React quickstart leads to installation and both adapters', async ({
  page,
}) => {
  await page.goto('/docs/react/getting-started/quickstart');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('React');
  await expect(page.getByRole('link', {name:'Install the React packages'})).toHaveAttribute('href', '/docs/react/chat/getting-started/installation');
  await expect(page.locator('[data-quickstart] .docs-prose')).toContainText('createFakeAgentSession');
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://threadplane.ai/docs/react/getting-started/quickstart'
  );
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  const guide = page.getByRole('link', {
    name: /^Connect LangGraph/,
  });
  await expect(guide).toHaveAttribute(
    'href',
    '/docs/react/langgraph/getting-started/quickstart'
  );
  await guide.click();
  await expect(page).toHaveURL(/\/docs\/react\/langgraph\/getting-started\/quickstart$/);
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
    'data-hydrated',
    'true'
  );
});

test('copying an Angular install command keeps the docs hub open', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/docs');
  // Hydration replaces the server fallback with the interactive workspace.
  // Open the disclosure on that stable tree, then verify copying preserves it.
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
  const install = page.locator('.docs-entry-install').first();
  await install.locator('summary').click();
  await expect(install).toHaveAttribute('open', '');
  const copy = install.getByRole('button');
  await expect(copy).toBeVisible();
  expect(await copy.evaluate((button) => button.closest('a') === null)).toBe(
    true
  );
  await copy.click();
  await expect(page).toHaveURL(/\/docs$/);
  await expect(copy).toHaveAttribute('aria-label', 'Copied');
  await expect(install).toHaveAttribute('open', '');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    INSTALL_COMMANDS.langgraph
  );
});

test('an install disclosure opened before hydration stays open and can copy', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  let releaseScripts: () => void = () => undefined;
  const scriptsReady = new Promise<void>((resolve) => { releaseScripts = resolve; });
  await page.route('**/_next/**', async (route) => {
    if (route.request().resourceType() === 'script') await scriptsReady;
    await route.continue();
  });
  try {
    await page.goto('/docs', { waitUntil: 'commit' });
    const fallback = page.locator('.website-workspace-fallback');
    await expect(fallback).toBeVisible();
    await expect(page.locator('[data-workspace-shell]')).toHaveCount(0);
    const initialInstall = fallback.locator('.docs-entry-install').first();
    await initialInstall.locator('summary').click();
    await expect(initialInstall).toHaveAttribute('open', '');
    releaseScripts();
    await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
    await expect(fallback).toHaveCount(0);
    const install = page.getByRole('region', { name: 'Docs workspace panel', exact: true }).locator('.docs-entry-install').first();
    await expect(install).toHaveAttribute('open', '');
    const copy = install.getByRole('button');
    await copy.click();
    await expect(copy).toHaveAttribute('aria-label', 'Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      INSTALL_COMMANDS.langgraph
    );
    await expect(install).toHaveAttribute('open', '');
  } finally {
    releaseScripts();
  }
});

for (const width of responsiveWidths) {
  test(`docs entry pages remain readable at ${width}px`, gridCoverage(docsEntryGridRoutes, width), async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const route of [
      '/docs',
      '/docs/choosing-an-adapter',
      '/docs/react/getting-started/quickstart',
      '/docs/angular/chat/getting-started/quickstart',
    ]) {
      const response = await page.goto(route);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        route
      ).toBe(width);
      if (docsEntryGridRoutes.includes(route)) {
        expect(response?.status(), route).toBe(200);
        if (route.startsWith('/docs/')) {
          await expect(page.locator('[data-workspace-shell]')).toHaveAttribute('data-hydrated', 'true');
        }
        await page.evaluate(() => document.fonts.ready);
        await expectGrid(page, route, width);
      }
    }
  });
}
