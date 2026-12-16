import { expect, test } from '@playwright/test';

test('Angular chat demo and local starter are usable from the landing page', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/chat');
  await expect(page.getByRole('link', { name: 'Try the Angular demo' })).toHaveAttribute(
    'href', '/docs/angular/chat/guides/generative-ui?mode=run'
  );
  await page.getByRole('link', { name: 'View the code', exact: true }).click();
  await expect(page).toHaveURL(/\/chat#chat-starter$/);
  const starter = page.locator('#chat-starter');
  await expect(starter.locator('pre')).toContainText('provideFakeAgent');
  await starter.getByRole('button', { name: 'Copy install command' }).click();
  const command = await starter.locator('.chat-install code').innerText();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(command);
});

test('the saved framework follows a visitor from setup to examples', async ({ page }) => {
  await page.goto('/docs/react/getting-started/quickstart');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('threadplane.docs.framework'))).toBe('react');
  await page.goto('/');
  await expect(page.locator('.hero-text-link')).toHaveAttribute('href', '/docs/react/chat/guides/generative-ui?mode=run');
  await expect(page.locator('#capability-visible a')).toHaveAttribute('href', '/docs/react/chat/components/chat-tool-calls');
  await page.getByRole('button', { name: 'Install Threadplane' }).click();
  await expect(page.getByRole('tab', { name: 'React', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await page.goto('/langgraph');
  await expect(page.getByRole('link', { name: /See it live/ })).toHaveAttribute('href', '/docs/react/langgraph/guides/streaming?mode=run');
  await page.goto('/chat');
  await expect(page.getByRole('link', { name: 'Try the Angular demo' })).toHaveAttribute('href', '/docs/angular/chat/guides/generative-ui?mode=run');
});

test('the four discovery pages have usable, local examples on phones and desktop', async ({ page }) => {
  for (const [path, action, result] of [
    ['/human-in-the-loop', 'Approve', 'Approved.'],
    ['/durable-threads', 'Chicago', 'Review the itinerary'],
    ['/angular', 'Complete step', 'Prepare a shortlist'],
    ['/react', 'Monthly', 'Last 7 months'],
  ]) {
    await page.goto(path);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://threadplane.ai' + path);
    const preview = page.getByRole('complementary', { name: 'Interactive example' });
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(preview).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(width);
      const title = await page.locator('h1').boundingBox();
      const example = await preview.boundingBox();
      if (!title || !example) throw new Error('Missing discovery layout on ' + path);
      expect(title.y).toBeGreaterThanOrEqual(96);
      if (width === 1440) expect(example.x).toBeGreaterThanOrEqual(title.x + title.width);
      else expect(example.y).toBeGreaterThan(title.y + title.height);
    }
    const status = preview.getByRole('status');
    const before = await status.innerText();
    await preview.getByRole('button', { name: action, exact: true }).press('Enter');
    await expect(status).toContainText(result);
    await expect.poll(() => status.innerText()).not.toEqual(before);
  }
});

const routes = ['langgraph', 'ag-ui', 'chat', 'render'];

for (const width of [320, 375, 768, 1440]) {
  test(`library pages fit with readable media and forms at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const route of routes) {
      await page.goto(`/${route}`);
      await expect(page.locator('h1')).toHaveCount(1);
      expect(
        (await page.locator('h1').boundingBox())?.y
      ).toBeGreaterThanOrEqual(112);
      await expect(
        page.getByRole('link', { name: 'React docs', exact: true })
      ).toBeVisible();
      await expect(
        page.getByRole('link', { name: 'Angular docs', exact: true })
      ).toBeVisible();
      const code = page.getByRole('tab', { name: 'Code', exact: true });
      if (await code.count()) {
        await code.click();
        await expect(code).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByRole('tabpanel')).toBeVisible();
      }
      const examples = page.locator('.library-code-examples summary');
      if (await examples.count()) {
        await examples.click();
        await expect(page.locator('.library-code-examples')).toHaveAttribute(
          'open',
          ''
        );
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        route
      ).toBe(width);
      const report = page.locator('#whitepaper-block');
      await expect(
        report.getByRole('button', { name: 'Get the field report' })
      ).toBeVisible();
      expect(
        (await report.getByLabel('Work email').boundingBox())?.width
      ).toBeGreaterThanOrEqual(200);
      expect(
        (await report.getByLabel('Work email').boundingBox())?.height
      ).toBeLessThanOrEqual(56);
    }
  });
}

test('AG-UI media switches with the keyboard and does not mount an unrelated live demo', async ({
  page,
}) => {
  await page.goto('/ag-ui');
  const video = page.getByRole('tab', { name: 'Video', exact: true });
  await video.focus();
  await video.press('ArrowRight');
  const code = page.getByRole('tab', { name: 'Code', exact: true });
  await expect(code).toBeFocused();
  await expect(code).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toContainText('provideAgent');
  await expect(
    page.getByRole('tab', { name: 'Live', exact: true })
  ).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
});
