import { documentationModes } from './fixtures/workspace-controls';
import { selectFramework, expectFrameworkControl } from './fixtures/framework-controls';
import { test, expect, type APIRequestContext } from './fixtures/website-test';

// These cases own one local producer's request log and held response.
test.describe.configure({ mode: 'default' });

const localRequestCount = async (
  request: APIRequestContext
): Promise<number | undefined> =>
  process.env['BASE_URL']
    ? undefined
    : (await (await request.get('http://127.0.0.1:4612/__requests')).json())
        .length;

test('canonical JSON Render Run keeps a retained layout bound to current native shared data', async ({
  page,
  request,
}) => {
  test.skip(
    Boolean(process.env['BASE_URL']),
    'The real AG-UI server is verified before deployment'
  );
  const origin = 'http://127.0.0.1:4612';
  await request.post(origin + '/__reset');
  await page.goto('/docs/react/ag-ui/guides/json-render?mode=run');
  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('status', { name: 'Conversation status' })).toHaveText('Ready.');
  for (const mode of ['full', 'filter']) {
    await frame.getByLabel('Message', { exact: true }).fill(mode);
    const response = page.waitForResponse(
      (candidate) =>
        new URL(candidate.url()).pathname === '/ag-ui/json-render/agent' &&
        candidate.request().method() === 'POST' &&
        candidate.request().postDataJSON().messages.at(-1)?.content === mode
    );
    await frame.getByRole('button', { name: 'Send', exact: true }).click();
    const received = await response;
    expect(received.status()).toBe(200);
    expect(received.headers()['content-type']).toContain('text/event-stream');
    await expect(frame.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
  }
  await expect(frame.locator('[data-dashboard-spec-owner]')).toHaveCount(1);
  await expect(frame.locator('.dashboard-metric')).toHaveText('84.2%');
  const table = frame.getByRole('table', { name: 'Disruptions', exact: true });
  await expect(table).toContainText('AA456');
  await expect(table).not.toContainText('UA123');
  const wire = await (await request.get(origin + '/__requests')).json();
  expect(wire).toHaveLength(2);
  expect(wire[1].body.threadId).toBe(wire[0].body.threadId);
  expect(wire[1].body.messages).toHaveLength(10);
  expect(
    wire.every(
      (entry: { path: string }) => entry.path === '/ag-ui/json-render/agent'
    )
  ).toBe(true);
});

test('public React AG-UI JSON Render keeps Docs, Code, and Run aligned', async ({
  page,
  request,
}, testInfo) => {
  const requestsBefore = await localRequestCount(request);
  await page.goto('/docs/react/ag-ui/guides/json-render');
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'react');
  await expect(
    page.getByRole('heading', {
      name: 'Render a dashboard from AG-UI state',
      exact: true,
    })
  ).toBeVisible();
  await expect(
    page.getByRole('heading', {
      name: 'Resume a paused AG-UI run',
      exact: true,
    })
  ).toHaveCount(0);
  await expect(
    page.locator(
      '[data-example-file="cockpit/ag-ui/json-render/react/src/application.ts"]'
    )
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('react-ag-ui-json-render-docs-desktop.png'),
  });
  await documentationModes(page)
    .getByRole('button', { name: 'Code', exact: true })
    .click();
  await expect(page).toHaveURL(/\/docs\/react\//);
  await documentationModes(page)
    .getByRole('button', { name: /^Run(?:,|$)/ })
    .click();
  await expect(page.locator('iframe')).toHaveAttribute(
    'src',
    /(?:localhost:4612|ag-ui\/json-render\/react)/
  );
  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('status', { name: 'Conversation status' })).toHaveText('Ready.');
  expect(await localRequestCount(request)).toBe(requestsBefore);
});

test('public React AG-UI JSON Render restores its runtime through frontend history', async ({
  page,
  request,
}) => {
  const requestsBefore = await localRequestCount(request);
  await page.goto('/docs/react/ag-ui/guides/json-render?mode=run');
  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('status', { name: 'Conversation status' })).toHaveText('Ready.');
  await selectFramework(page, 'angular');
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'angular');
  await expect(page).not.toHaveURL(/\/docs\/react\//);
  await expect(page.locator('iframe')).toHaveAttribute(
    'src',
    /(?:localhost:4323(?:[/?#]|$)|\/ag-ui\/json-render\/?(?:[?#]|$))/
  );
  await page.goBack();
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'react');
  await expect(page).toHaveURL(/\/docs\/react\//);
  await expect(page.locator('iframe')).toHaveAttribute(
    'src',
    /(?:localhost:4612|ag-ui\/json-render\/react)/
  );
  await expect(frame.getByRole('status', { name: 'Conversation status' })).toHaveText('Ready.');
  await expect(frame.locator('[data-dashboard-message]')).toHaveCount(0);
  await expect(frame.getByLabel('Message', { exact: true })).toHaveValue('');
  expect(await localRequestCount(request)).toBe(requestsBefore);
});

test('public React AG-UI JSON Render reloads an empty native runtime and fits mobile', async ({
  page,
  request,
}, testInfo) => {
  const requestsBefore = await localRequestCount(request);
  await page.goto('/docs/react/ag-ui/guides/json-render?mode=run');
  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('status', { name: 'Conversation status' })).toHaveText('Ready.');
  await frame.getByLabel('Message', { exact: true }).fill('Unsent local draft');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'react');
  await expect(page.locator('iframe')).toHaveAttribute(
    'src',
    /(?:localhost:4612|ag-ui\/json-render\/react)/
  );
  await expect(frame.getByRole('status', { name: 'Conversation status' })).toHaveText('Ready.');
  const url = new URL(page.url());
  expect(url.pathname).toBe('/docs/react/ag-ui/guides/json-render');
  expect(url.pathname).toContain('/docs/react/');
  expect(url.searchParams.has('frontend')).toBe(false);
  await expect(frame.locator('[data-dashboard-message]')).toHaveCount(0);
  await expect(frame.getByLabel('Message', { exact: true })).toHaveValue('');
  expect(await localRequestCount(request)).toBe(requestsBefore);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectFrameworkControl(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('react-ag-ui-json-render-docs-mobile.png'),
  });
});

test('switching away disposes a held server-tool stream and returning stays lazy', async ({
  page,
  request,
}) => {
  test.skip(
    Boolean(process.env['BASE_URL']),
    'Local execution lifetime is verified before deployment'
  );
  const origin = 'http://127.0.0.1:4612';
  await request.post(origin + '/__reset');
  await page.goto('/docs/react/ag-ui/guides/json-render?mode=run');
  const frame = page.frameLocator('iframe');
  await expect(frame.getByRole('status', { name: 'Conversation status' })).toHaveText('Ready.');
  // Hold the real stream after the first tool result (scripts/react-cockpit/ag-ui-proxy.mjs).
  await request.post(origin + '/__hold/stream', { data: { afterType: 'TOOL_CALL_RESULT' } });
  await frame.getByLabel('Message', { exact: true }).fill('full');
  const response = page.waitForResponse(
    (candidate) =>
      new URL(candidate.url()).pathname === '/ag-ui/json-render/agent' &&
      candidate.request().method() === 'POST' &&
      candidate.request().postDataJSON().messages.at(-1)?.content === 'full'
  );
  await frame.getByRole('button', { name: 'Send', exact: true }).click();
  const received = await response;
  expect(received.status()).toBe(200);
  expect(received.headers()['content-type']).toContain('text/event-stream');
  await expect
    .poll(
      async () =>
        (
          await (await request.get(origin + '/__lifetime')).json()
        ).active
    )
    .toBe(true);
  await expect(frame.getByRole('status', { name: 'Conversation status' })).toHaveText('Updating the dashboard…');
  const oldFrame = await page.locator('iframe').elementHandle();
  await selectFramework(page, 'angular');
  await expect.poll(() => oldFrame?.evaluate((element) => element.isConnected)).toBe(false);
  await expect
    .poll(
      async () =>
        (
          await (await request.get(origin + '/__lifetime')).json()
        ).active
    )
    .toBe(false);
  await request.post(origin + '/__release');
  await selectFramework(page, 'react');
  await expect(frame.getByRole('status', { name: 'Conversation status' })).toHaveText('Ready.');
  await expect(frame.locator('[data-dashboard-message]')).toHaveCount(0);
  await expect(frame.getByLabel('Message', { exact: true })).toHaveValue('');
  const proof = await (await request.get(origin + '/__requests')).json();
  expect(proof).toHaveLength(1);
  expect(proof[0].path).toBe('/ag-ui/json-render/agent');
});
