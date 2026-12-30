// The preview server (`serve.mjs <example> --backend`) runs the real graph under
// `langgraph dev` on aimock fixtures shared with the Angular example; controls
// come from scripts/react-cockpit/langgraph-proxy.mjs.
import { documentationModes } from './fixtures/workspace-controls';
import { selectFramework, expectFrameworkControl } from './fixtures/framework-controls';
import { test, expect } from './fixtures/website-test';

test('public React memory keep topic docs, sources, runtime, and history aligned', async ({
  page,
}, testInfo) => {
  await page.goto('/docs/react/langgraph/guides/memory');
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'react');
  await expect(
    page.getByRole('heading', { name: 'What does the agent remember?', exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Stream an answer from LangGraph', exact: true })
  ).toHaveCount(0);
  await expect(
    page.locator(
      '[data-example-file="cockpit/langgraph/memory/react/src/application.ts"]'
    )
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('react-memory-docs-desktop.png'),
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
    /(?:localhost:4602|langgraph\/memory\/react)/
  );
  await selectFramework(page, 'angular');
  await expect(page).not.toHaveURL(/\/docs\/react\//);
  await page.goBack();
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'react');
  await page.reload();
  await expect(page.locator('iframe')).toHaveAttribute(
    'src',
    /(?:localhost:4602|langgraph\/memory\/react)/
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await expectFrameworkControl(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('react-memory-docs-mobile.png'),
  });
});

test('switching away releases held React extraction and returning starts empty', async ({
  page,
  request,
}) => {
  test.skip(
    Boolean(process.env['BASE_URL']),
    'Local extraction lifetime is verified before deployment'
  );
  await request.post('http://127.0.0.1:4602/__reset');
  await request.post('http://127.0.0.1:4602/__ready', { timeout: 180000 });
  // Hold once the reply has streamed, before extraction saves facts.
  await request.post('http://127.0.0.1:4602/__hold/stream', { data: { afterText: 'Memory reply complete.' } });
  await page.goto('/docs/react/langgraph/guides/memory?mode=run');
  const frame = page.frameLocator('iframe');
  await frame.getByLabel('Message', { exact: true }).fill('Remember Mira');
  await frame.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(
    frame.getByRole('region', { name: 'Conversation' })
  ).toContainText('Memory reply');
  await expect(
    frame.getByRole('region', { name: 'Learned facts' })
  ).toContainText('No facts yet.');
  const oldFrame = await page.locator('iframe').elementHandle();
  await selectFramework(page, 'angular');
  await expect.poll(() => oldFrame?.evaluate((element) => element.isConnected)).toBe(false);
  await expect
    .poll(
      async () =>
        (
          await (await request.get('http://127.0.0.1:4602/__lifetime')).json()
        ).activeStream
    )
    .toBe(false);
  await selectFramework(page, 'react');
  await expect(frame.getByRole('status')).toHaveText('Ready.');
  await expect(
    frame.getByRole('region', { name: 'Learned facts' })
  ).toContainText('No facts yet.');
  await frame.getByLabel('Message', { exact: true }).fill('Recall');
  await frame.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(
    frame.getByRole('region', { name: 'Conversation' })
  ).toContainText('No facts remembered.');
  await expect(frame.getByRole('status')).toHaveText('Response complete.');
  const proof = await (
    await request.get('http://127.0.0.1:4602/__requests')
  ).json();
  expect(
    proof.filter((entry: { path: string }) => entry.path === '/api/threads')
  ).toHaveLength(2);
});

test('missing React topics return 404 without an Angular frame', async ({ page }) => {
  const response = await page.goto('/docs/react/langgraph/concepts/angular-signals?mode=run');
  expect(response?.status()).toBe(404);
  await expect(page.locator('iframe')).toHaveCount(0);
});
