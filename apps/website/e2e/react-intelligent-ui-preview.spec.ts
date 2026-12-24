import { test, expect } from '@playwright/test';
import { documentationModes } from './fixtures/workspace-controls';
import { selectFramework } from './fixtures/framework-controls';

test('Intelligent UI connects the source, code and interactive recordings in both frameworks', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/docs/react/render/guides/intelligent-ui', {
    waitUntil: 'domcontentloaded',
  });
  await expect(page.locator('[data-workspace-shell]')).toHaveAttribute(
    'data-hydrated',
    'true'
  );
  await expect(
    page.locator('[data-example-file$="main.tsx"]')
  ).toBeVisible();
  const nav = documentationModes(page);
  await nav.getByRole('button', { name: 'Code', exact: true }).click();
  await expect(page).toHaveURL(/mode=code/);
  await nav.getByRole('button', { name: /^Run(?:,|$)/ }).click();
  const frame = page.locator('iframe').contentFrame();
  await expect(frame.getByRole('slider', { name: 'Copies' })).toBeVisible();
  // Both builds draw the same answer, so check which framework is running.
  await expect(frame.locator('[ng-version]')).toHaveCount(0);
  await frame.getByRole('checkbox').check();
  await expect(frame.locator('.metric b')).toHaveText('$115');
  await selectFramework(page, 'angular');
  await expect(page).toHaveURL(/docs\/angular\/render\/guides\/intelligent-ui/);
  await expect(frame.locator('.metric b')).toHaveText('$90');
  await expect(frame.locator('[ng-version]')).not.toHaveCount(0);
  await expect(frame.locator('figure')).toHaveCount(2);
  expect(errors).toEqual([]);
});
