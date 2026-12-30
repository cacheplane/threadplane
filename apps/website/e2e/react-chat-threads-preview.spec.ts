import { documentationModes } from './fixtures/workspace-controls';
import { hydrated, previewChecks, runTitles } from './fixtures/react-preview';
import { selectFramework, expectFrameworkControl } from './fixtures/framework-controls';
import { test, expect, type Page } from './fixtures/website-test';
import { fromPageOrReactPreview } from './fixtures/react-preview-requests';
const route = '/docs/angular/chat/guides/thread-routing';
const reactRoute = '/docs/react/chat/guides/thread-routing';
const reactFrame = /(?:localhost:4625|chat\/threads\/react)/;
/**
 * The connected sidebar lists saved conversations and project names on mount.
 * Those searches are read-only; creating a thread or starting a run is not.
 */
function readOnlyListing(method: string, pathname: string): boolean {
  return (
    method === 'POST' &&
    /\/(?:threads|store\/items)\/search$/.test(pathname)
  );
}
const observations = new WeakMap<
  Page,
  { requests: string[]; errors: string[] }
>();
test.beforeEach(async ({ page }) => {
  const observed = { requests: [] as string[], errors: [] as string[] };
  observations.set(page, observed);
  page.on('request', (request) => {
    const pathname = new URL(request.url()).pathname;
    if (
      ['fetch', 'xhr'].includes(request.resourceType()) &&
      /\/threads(?:\/|$)/.test(pathname) &&
      !readOnlyListing(request.method(), pathname) &&
      fromPageOrReactPreview(request, reactFrame)
    )
      observed.requests.push(`${request.method()} ${pathname}`);
  });
  page.on('pageerror', (error) => observed.errors.push(error.message));
});
test.afterEach(async ({ page }) => {
  expect(observations.get(page)?.requests).toEqual([]);
  expect(observations.get(page)?.errors).toEqual([]);
});
async function emptyRun(page: Page, draft = '') {
  await hydrated(page, 'run');
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'react');
  await expect(page).toHaveURL(/(?:\?|&)mode=run(?:&|$)/);
  await expect(page.locator('iframe')).toBeVisible();
  await expect(page.locator('iframe')).toHaveAttribute(
    'src',
    reactFrame
  );
  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('status')).toHaveText('Ready.');
  await expect(
    frame
      .getByRole('region', { name: 'Conversation', exact: true })
      .locator('article')
  ).toHaveCount(0);
  await expect(frame.getByLabel('Message', { exact: true })).toHaveValue(draft);
}
test('native Chat Threads keeps canonical Docs, Code and Run aligned', async ({
  page,
}, testInfo) => {
  await page.goto(reactRoute, { waitUntil: 'domcontentloaded' });
  await hydrated(page, 'docs');
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'react');
  await expect(
    page.getByRole('heading', {
      name: 'Give each trip its own URL',
      exact: true,
    })
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('react-chat-threads-docs-desktop.png'),
  });
  const source = page.locator(
    '[data-example-file="cockpit/chat/threads/react/src/application.ts"]'
  );
  const summary = page.getByText('How the demo restores each draft', {
    exact: true,
  });
  await expect(source).toBeHidden();
  await summary.click();
  await expect(source).toBeVisible();
  await summary.click();
  await expect(source).toBeHidden();
  await documentationModes(page)
    .getByRole('button', { name: 'Code', exact: true })
    .click();
  await hydrated(page, 'code');
  await expect(page).toHaveURL(/(?:\?|&)mode=code(?:&|$)/);
  await documentationModes(page)
    .getByRole('button', { name: /^Run(?:,|$)/ })
    .click();
  await emptyRun(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectFrameworkControl(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('react-chat-threads-run-mobile.png'),
  });
});
test('the canonical thread-routing guide keeps Angular as its default frontend', async ({
  page,
}) => {
  await page.goto(route, { waitUntil: 'domcontentloaded' });
  await hydrated(page, 'docs');
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'angular');
  await expect(
    page.getByRole('heading', {
      name: 'Give each trip its own URL',
      exact: true,
    })
  ).toHaveCount(0);
  await selectFramework(page, 'react');
  await expect(
    page.getByRole('heading', {
      name: 'Give each trip its own URL',
      exact: true,
    })
  ).toBeVisible();
  await expect(page).toHaveURL(/\/docs\/react\//);
});
const checks = previewChecks(reactRoute, emptyRun, observations);
test(runTitles.directRun, checks.directRun);
test(
  'history preserves the mounted React owner and unsent draft without creating threads or runs',
  checks.history
);
test(
  'reload clears an unsent React draft without creating threads or runs',
  checks.reload
);
