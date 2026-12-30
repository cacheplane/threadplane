// The preview server (`serve.mjs <example> --backend`) runs the real graph under
// `langgraph dev` on aimock fixtures shared with the Angular example; controls
// come from scripts/react-cockpit/langgraph-proxy.mjs. The example's own e2e
// runs (cockpit/langgraph/decisions/{angular,react}/e2e) drive the decisions;
// this spec keeps the docs page, sources and runtime aligned.
import { documentationModes } from './fixtures/workspace-controls';
import { selectFramework, expectFrameworkControl } from './fixtures/framework-controls';
import { test, expect } from './fixtures/website-test';

test('public React model decisions aligns the concept page, source, runtime and history', async ({ page }, testInfo) => {
  await page.goto('/docs/react/langgraph/concepts/model-decisions');
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'react');
  await expect(page.getByRole('heading', { name: 'Model Decisions', exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('react-decisions-docs-desktop.png') });
  await documentationModes(page).getByRole('button', { name: 'Code', exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/react\//);
  const tree = page.getByRole('complementary', { name: 'File tree' });
  for (const file of ['app.tsx', 'application.ts', 'tools.ts', 'components.tsx', 'offered.ts', 'offered-panel.tsx', 'connection.ts', 'main.tsx'])
    await expect(tree.getByRole('button', { name: file, exact: true })).toBeVisible();
  await expect(tree).not.toContainText(/fixture|\.spec\./);
  await documentationModes(page).getByRole('button', { name: /^Run(?:,|$)/ }).click();
  await expect(page.locator('iframe')).toHaveAttribute('src', /(?:localhost:4633|langgraph\/decisions\/react)/);
  await selectFramework(page, 'angular');
  await expect(page).not.toHaveURL(/\/docs\/react\//);
  await page.goBack();
  await expect(page.getByLabel('Framework')).toHaveAttribute('data-value', 'react');
  await page.reload();
  await expect(page.locator('iframe')).toHaveAttribute('src', /(?:localhost:4633|langgraph\/decisions\/react)/);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectFrameworkControl(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('react-decisions-docs-mobile.png') });
});
