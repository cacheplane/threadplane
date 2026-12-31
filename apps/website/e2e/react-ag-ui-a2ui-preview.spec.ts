import { documentationModes, openWorkspaceTool } from './fixtures/workspace-controls';
import { selectFramework, expectFrameworkControl } from './fixtures/framework-controls';
import { test, expect, type Page } from './fixtures/website-test';
import { fromPageOrReactPreview } from './fixtures/react-preview-requests';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const route = '/docs/angular/a2ui/getting-started/introduction';
const reactRoute = '/docs/react/a2ui/getting-started/introduction';
const reactFrame = /(?:127\.0\.0\.1:4647|localhost:4647|ag-ui\/a2ui\/react)/;
const observations = new WeakMap<
  Page,
  { requests: string[]; errors: string[] }
>();

test.beforeEach(async ({ page, request }) => {
  expect((await request.post('http://127.0.0.1:4647/__reset')).ok()).toBe(true);
  const observed = { requests: [] as string[], errors: [] as string[] };
  observations.set(page, observed);
  page.on('request', (request) => {
    if (
      ['fetch', 'xhr'].includes(request.resourceType()) &&
      new URL(request.url()).pathname === '/ag-ui/a2ui/agent' &&
      fromPageOrReactPreview(request, reactFrame)
    )
      observed.requests.push(request.method());
  });
  page.on('pageerror', (error) => observed.errors.push(error.message));
});
test.afterEach(async ({ page, request }, testInfo) => {
  const observed = observations.get(page);
  const receiptPath = testInfo.outputPath('passive-runtime-requests.json');
  await writeFile(receiptPath, JSON.stringify(observed, null, 2) + '\n');
  await testInfo.attach('passive-runtime-requests', {
    path: receiptPath,
    contentType: 'application/json',
  });
  expect(observed?.requests).toEqual([]);
  expect(observed?.errors).toEqual([]);
  // The recording proxy saw no agent request (scripts/react-cockpit/ag-ui-proxy.mjs).
  expect(
    await (await request.get('http://127.0.0.1:4647/__requests')).json()
  ).toEqual([]);
  expect((await request.post('http://127.0.0.1:4647/__reset')).ok()).toBe(true);
});

async function hydrated(page: Page, mode: 'Docs' | 'Code' | 'Run') {
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
    'data-hydrated',
    'true'
  );
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
    'data-workspace-mode',
    mode
  );
}
async function emptyRun(page: Page, draft = '') {
  await hydrated(page, 'Run');
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'react');
  await expect(page).toHaveURL(/\/docs\/react\//);
  await expect(page).toHaveURL(/(?:\?|&)mode=run(?:&|$)/);
  await expect(page.locator('iframe')).toBeVisible();
  await expect(page.locator('iframe')).toHaveAttribute('src', reactFrame);
  const frame = page.frameLocator('iframe');
  await expect(
    frame.getByRole('heading', { name: 'Plan a flight', exact: true })
  ).toBeVisible();
  await expect(frame.getByRole('status', { name: 'Conversation status' })).toHaveText('Ready.');
  await expect(
    frame
      .getByRole('region', { name: 'Conversation', exact: true })
      .locator('article')
  ).toHaveCount(0);
  await expect(frame.getByLabel('Message', { exact: true })).toHaveValue(draft);
}
async function mode(page: Page, name: 'Docs' | 'Code' | 'Run') {
  await documentationModes(page)
    .getByRole('button', {
      name: name === 'Run' ? /^Run(?:,|$)/ : name,
      exact: name !== 'Run',
    })
    .click();
  await hydrated(page, name);
}

test('native AG-UI A2UI keeps canonical Docs, Code and Run aligned', async ({
  page,
}, testInfo) => {
  await page.goto(reactRoute, { waitUntil: 'domcontentloaded' });
  await hydrated(page, 'Docs');
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'react');
  await expect(
    page.getByRole('heading', { name: 'What is A2UI?', exact: true })
  ).toBeVisible();
  await expect(
    page.locator(
      '[data-example-file="libs/cockpit-a2ui-react/src/protocol.ts"]'
    )
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('react-ag-ui-a2ui-docs-desktop.png'),
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: testInfo.outputPath('react-ag-ui-a2ui-docs-mobile.png'),
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await mode(page, 'Code');
  const files = page.getByRole('complementary', { name: 'File tree' });
  for (const name of [
    'app.tsx',
    'application.ts',
    'connection.ts',
    'data.ts',
    'terminal.ts',
    'protocol.ts',
    'form.ts',
    'actions.ts',
    'views.tsx',
    'main.tsx',
    'styles.css',
    'graph.py',
  ])
    await expect(
      files.getByRole('button', { name, exact: true })
    ).toBeVisible();
  await expect(page.getByRole('tabpanel')).toContainText('A2uiDemo');
  await files.getByRole('button', { name: 'graph.py', exact: true }).click();
  await expect(page.getByRole('tabpanel')).toContainText('a2ui');
  await expect(files).not.toContainText('fixture');
  await expect(files).not.toContainText('probe');
  await mode(page, 'Run');
  await emptyRun(page);
  const iframeUrl = await page.locator('iframe').getAttribute('src');
  expect(iframeUrl).toBeTruthy();
  if (!iframeUrl) throw Error('Missing native AG-UI A2UI iframe source');
  const htmlResponse = await page.request.get(iframeUrl);
  expect(htmlResponse.ok()).toBe(true);
  const html = await htmlResponse.text();
  const assets = [
    {
      path: 'index.html',
      sha256: createHash('sha256').update(html).digest('hex'),
    },
  ];
  for (const match of html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)) {
    const url = new URL(match[1], iframeUrl);
    const response = await page.request.get(url.href);
    expect(response.ok()).toBe(true);
    assets.push({
      path: url.pathname.replace('/ag-ui/a2ui/react/', ''),
      sha256: createHash('sha256')
        .update(await response.body())
        .digest('hex'),
    });
  }
  expect(assets.some((asset) => asset.path.endsWith('.js'))).toBe(true);
  expect(assets.some((asset) => asset.path.endsWith('.css'))).toBe(true);
  const assetReceipt = testInfo.outputPath('served-native-assets.json');
  await writeFile(assetReceipt, JSON.stringify(assets, null, 2) + '\n');
  await testInfo.attach('served-native-assets', {
    path: assetReceipt,
    contentType: 'application/json',
  });
  await page.screenshot({
    path: testInfo.outputPath('react-ag-ui-a2ui-run-desktop.png'),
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
    path: testInfo.outputPath('react-ag-ui-a2ui-run-mobile.png'),
  });
});

test('native AG-UI A2UI retains Angular as the canonical default', async ({
  page,
}) => {
  await page.goto(route, { waitUntil: 'domcontentloaded' });
  await hydrated(page, 'Docs');
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'angular');
  const introduction = page.getByRole('heading', {
    name: 'What is A2UI?',
    exact: true,
  });
  await expect(introduction).toBeVisible();
  const source = page.locator('article [data-example-file]');
  await expect(source).toHaveAttribute('data-example-file', /\/graph\.py$/);
  await selectFramework(page, 'react');
  await expect(introduction).toBeVisible();
  await expect(source).toHaveAttribute(
    'data-example-file',
    'libs/cockpit-a2ui-react/src/protocol.ts'
  );
  await expect(page).toHaveURL(/\/docs\/react\//);
});

test('native AG-UI A2UI preserves its mounted frame and unsent draft through modes and history', async ({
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
    .fill('Unsent A2UI history draft');
  await mode(page, 'Docs');
  await expect(page).toHaveURL(/\/docs\/react\//);
  await mode(page, 'Code');
  await expect(page).toHaveURL(/mode=code/);
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await hydrated(page, 'Docs');
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await emptyRun(page, 'Unsent A2UI history draft');
  expect(
    await page
      .locator('iframe')
      .evaluate((frame, original) => frame === original, mountedFrame)
  ).toBe(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await emptyRun(page);
});

test('native AG-UI A2UI accepts the supported AG-UI iframe endpoint without starting work', async ({
  page,
}) => {
  await page.goto(reactRoute + '?mode=run', {
    waitUntil: 'domcontentloaded',
  });
  await emptyRun(page);
  await openWorkspaceTool(page, 'Settings');
  const settings = page.locator('[data-runtime-target-settings]');
  await expect(settings).toBeVisible();
  await settings.getByRole('radio', { name: 'Custom AG-UI' }).check();
  await settings
    .locator('input[name="rtu"]')
    .fill('http://127.0.0.1:4647/ag-ui/a2ui/agent');
  await settings.getByRole('button', { name: 'Use custom target' }).click();
  await expect(settings).toHaveAttribute('data-runtime-target-kind', 'ag-ui');
  await page
    .getByRole('button', { name: 'Close Settings', exact: true })
    .click();
  await expect(settings).toBeHidden();
  await expect(page.frameLocator('iframe').getByRole('status', { name: 'Conversation status' })).toHaveText(
    'Ready.'
  );
  await page
    .frameLocator('iframe')
    .getByRole('button', { name: 'Try a flight request' })
    .click();
  await expect(
    page.frameLocator('iframe').getByLabel('Message', { exact: true })
  ).toHaveValue('I want to fly LAX to JFK');
});
