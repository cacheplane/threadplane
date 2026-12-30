import { documentationModes } from './fixtures/workspace-controls';
import { hydrated, previewChecks, runTitles } from './fixtures/react-preview';
import { selectFramework, expectFrameworkControl } from './fixtures/framework-controls';
import { test, expect, type Page } from './fixtures/website-test';
import { fromPageOrReactPreview } from './fixtures/react-preview-requests';
const route = '/docs/angular/chat/components/chat-trace';
const reactRoute = '/docs/react/chat/components/chat-trace';
const reactFrame = /(?:localhost:4626|chat\/timeline\/react)/;
const observations = new WeakMap<
  Page,
  { requests: string[]; errors: string[] }
>();
test.beforeEach(async ({ page }) => {
  const observed = { requests: [] as string[], errors: [] as string[] };
  observations.set(page, observed);
  page.on('request', (request) => {
    if (
      ['fetch', 'xhr'].includes(request.resourceType()) &&
      /\/threads(?:\/|$)/.test(new URL(request.url()).pathname) &&
      fromPageOrReactPreview(request, reactFrame)
    )
      observed.requests.push(request.method());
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
      .getByRole('region', { name: 'Current conversation', exact: true })
      .locator('article')
  ).toHaveCount(0);
  await expect(frame.getByLabel('Message', { exact: true })).toHaveValue(draft);
}
test('native Chat Timeline keeps canonical Docs, Code and Run aligned', async ({
  page,
}, testInfo) => {
  await page.goto(reactRoute, { waitUntil: 'domcontentloaded' });
  await hydrated(page, 'docs');
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'react');
  await expect(
    page.getByRole('heading', {
      name: 'Timeline and Trace',
      exact: true,
    })
  ).toBeVisible();
  await expect(
    page.locator(
      '[data-example-file="cockpit/chat/timeline/react/src/application.ts"]'
    )
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('react-chat-timeline-docs-desktop.png'),
  });
  await documentationModes(page)
    .getByRole('button', { name: 'Code', exact: true })
    .click();
  await hydrated(page, 'code');
  for (const name of ['app.tsx', 'application.ts', 'checkpoints.ts', 'preview.ts', 'authority.ts', 'connection.ts', 'main.tsx', 'styles.css'])
    await expect(page.getByRole('complementary', { name: 'File tree' }).getByRole('button', { name, exact: true })).toBeVisible();
  await expect(page.getByRole('tabpanel')).toContainText('createTimelineApplication');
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
  expect(await page.frameLocator('iframe').locator('html').evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('react-chat-timeline-run-mobile.png'),
  });
});
test('the canonical chat-trace guide keeps Angular as its default frontend', async ({
  page,
}) => {
  await page.goto(route, { waitUntil: 'domcontentloaded' });
  await hydrated(page, 'docs');
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'angular');
  await expect(
    page.getByRole('heading', {
      name: 'Timeline and Trace',
      exact: true,
    })
  ).toHaveCount(0);
  await selectFramework(page, 'react');
  await expect(
    page.getByRole('heading', {
      name: 'Timeline and Trace',
      exact: true,
    })
  ).toBeVisible();
  await expect(page).toHaveURL(/\/docs\/react\//);
});
const checks = previewChecks(reactRoute, emptyRun, observations);
test(runTitles.directRun, checks.directRun);
test(runTitles.history, checks.history);
test(runTitles.reload, checks.reload);
