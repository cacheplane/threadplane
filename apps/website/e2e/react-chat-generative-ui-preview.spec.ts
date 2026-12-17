import { documentationModes } from './fixtures/workspace-controls';
import { selectFramework, expectFrameworkControl } from './fixtures/framework-controls';
import { test, expect, type Page } from '@playwright/test';
import { fromPageOrReactPreview } from './fixtures/react-preview-requests';
const route = '/docs/angular/chat/guides/generative-ui';
const reactRoute = '/docs/react/chat/guides/generative-ui';
const reactFrame = /(?:localhost:4627|chat\/generative-ui\/react)/;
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
async function hydrated(page: Page, mode: 'docs' | 'code' | 'run') {
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
    'data-hydrated',
    'true'
  );
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
    'data-workspace-mode',
    { docs: 'Docs', code: 'Code', run: 'Run' }[mode]
  );
}
async function emptyRun(page: Page, draft = '') {
  await hydrated(page, 'run');
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'react');
  await expect(page).toHaveURL(/(?:\?|&)mode=run(?:&|$)/);
  await expect(page.locator('iframe')).toBeVisible();
  await expect(page.locator('iframe')).toHaveAttribute('src', reactFrame);
  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('status', { name: 'Conversation status' })).toHaveText('Ready.');
  await expect(
    frame
      .getByRole('region', { name: 'Conversation', exact: true })
      .locator('article')
  ).toHaveCount(0);
  await expect(frame.getByLabel('Message', { exact: true })).toHaveValue(draft);
}
test('native Chat Generative UI keeps canonical Docs, Code and Run aligned', async ({
  page,
}, testInfo) => {
  await page.goto(reactRoute, { waitUntil: 'domcontentloaded' });
  await hydrated(page, 'docs');
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'react');
  await expect(
    page.getByRole('heading', {
      name: 'Show a dashboard inside a React conversation',
      exact: true,
    })
  ).toBeVisible();
  await expect(
    page.locator(
      '[data-example-file="cockpit/chat/generative-ui/react/src/application.ts"]'
    )
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('react-chat-generative-ui-docs-desktop.png'),
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: testInfo.outputPath('react-chat-generative-ui-docs-mobile.png'),
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await documentationModes(page)
    .getByRole('button', { name: 'Code', exact: true })
    .click();
  await hydrated(page, 'code');
  for (const name of [
    'app.tsx',
    'application.ts',
    'connection.ts',
    'dashboard-views.tsx',
    'dashboard-data.ts',
    'dashboard-spec.ts',
    'tool-evidence.ts',
    'observation.ts',
    'terminal.ts',
    'main.tsx',
    'styles.css',
  ])
    await expect(
      page
        .getByRole('complementary', { name: 'File tree' })
        .getByRole('button', { name, exact: true })
    ).toBeVisible();
  await expect(page.getByRole('tabpanel')).toContainText(
    'createConnectedApplication'
  );
  for (const name of ['graph.py', 'dashboard_tools.py', 'operations.py', 'dashboard_contract.py'] as const) {
    const file = page.getByRole('complementary', { name: 'File tree' }).getByRole('button', { name, exact: true });
    await expect(file).toBeVisible();
    await file.click();
    await expect(page.getByRole('tabpanel')).toContainText({
      'graph.py': 'plan_dashboard_operation',
      'dashboard_tools.py': 'query_recent_disruptions',
      'operations.py': 'def admit(',
      'dashboard_contract.py': 'def validate_spec(',
    }[name]!);
  }
  await expect(page).toHaveURL(/(?:\?|&)mode=code(?:&|$)/);
  await documentationModes(page)
    .getByRole('button', { name: /^Run(?:,|$)/ })
    .click();
  await emptyRun(page);
  await page.screenshot({
    path: testInfo.outputPath('react-chat-generative-ui-run-desktop.png'),
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expectFrameworkControl(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);
  expect(
    await page
      .frameLocator('iframe')
      .locator('html')
      .evaluate((element) => element.scrollWidth <= element.clientWidth)
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('react-chat-generative-ui-run-mobile.png'),
  });
});
test('the canonical generative-ui guide keeps Angular as its default frontend', async ({
  page,
}) => {
  await page.goto(route, { waitUntil: 'domcontentloaded' });
  await hydrated(page, 'docs');
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'angular');
  await expect(
    page.getByRole('heading', {
      name: 'Show a dashboard inside a React conversation',
      exact: true,
    })
  ).toHaveCount(0);
  await selectFramework(page, 'react');
  await expect(
    page.getByRole('heading', {
      name: 'Show a dashboard inside a React conversation',
      exact: true,
    })
  ).toBeVisible();
  await expect(page).toHaveURL(/\/docs\/react\//);
});
test('a direct React run link mounts an empty conversation without creating a thread', async ({
  page,
}) => {
  await page.goto(reactRoute + '?mode=run', {
    waitUntil: 'domcontentloaded',
  });
  await emptyRun(page);
});
test('history preserves the mounted React owner and unsent draft without runtime requests', async ({
  page,
}) => {
  await page.goto(reactRoute + '?mode=run', {
    waitUntil: 'domcontentloaded',
  });
  await emptyRun(page);
  const mountedFrame = await page.locator('iframe').elementHandle();
  await page
    .frameLocator('iframe')
    .getByLabel('Message', { exact: true })
    .fill('Unsent history draft');
  await expect(
    page.frameLocator('iframe').getByLabel('Message', { exact: true })
  ).toHaveValue('Unsent history draft');
  const before = [...(observations.get(page)?.requests ?? [])];
  await documentationModes(page)
    .getByRole('button', { name: 'Code', exact: true })
    .click();
  await hydrated(page, 'code');
  await expect(page).toHaveURL(/(?:\?|&)mode=code(?:&|$)/);
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await emptyRun(page, 'Unsent history draft');
  expect(
    await page
      .locator('iframe')
      .evaluate((frame, original) => frame === original, mountedFrame)
  ).toBe(true);
  expect(observations.get(page)?.requests).toEqual(before);
});
test('reload clears an unsent React draft without runtime requests', async ({
  page,
}) => {
  await page.goto(reactRoute + '?mode=run', {
    waitUntil: 'domcontentloaded',
  });
  await emptyRun(page);
  const before = [...(observations.get(page)?.requests ?? [])];
  await page
    .frameLocator('iframe')
    .getByLabel('Message', { exact: true })
    .fill('Unsent reload draft');
  await expect(
    page.frameLocator('iframe').getByLabel('Message', { exact: true })
  ).toHaveValue('Unsent reload draft');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await emptyRun(page);
  expect(observations.get(page)?.requests).toEqual(before);
});
