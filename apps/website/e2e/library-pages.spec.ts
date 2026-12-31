import { expect, test } from './fixtures/website-test';
import { expectGrid, gridCoverage, libraryRoutes, responsiveWidths } from './fixtures/spacing-grid';

test('Angular chat demo and local starter are usable from the landing page', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/chat');
  await page
    .locator('.pd-hero')
    .getByRole('button', { name: 'Chat', exact: true })
    .click();
  await expect(page.locator('.pd-deck pre')).toContainText('mockAgent');
  await page.getByRole('link', { name: /Get started/ }).click();
  await expect(page).toHaveURL(/\/chat#get-started$/);
  const starter = page.locator('#get-started');
  await starter.getByRole('button', { name: 'Copy install command' }).click();
  const command = await starter.locator('.pd-install pre').innerText();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    command
  );
});

test('the saved framework follows a visitor from setup to examples', async ({
  page,
}) => {
  await page.goto('/docs/react/getting-started/quickstart');
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem('threadplane.docs.framework'))
    )
    .toBe('react');
  await page.goto('/');
  await expect(page.locator('.hero-text-link')).toHaveAttribute(
    'href',
    '/docs/react/chat/guides/generative-ui?mode=run'
  );
  await expect(page.locator('#capability-visible a')).toHaveAttribute(
    'href',
    '/docs/react/chat/components/chat-tool-calls'
  );
  await page.getByRole('button', { name: 'Install Threadplane' }).click();
  await expect(
    page.getByRole('tab', { name: 'React', exact: true })
  ).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await page.goto('/langgraph');
  await expect(
    page
      .getByRole('group', { name: 'Framework' })
      .first()
      .getByRole('button', { name: 'React' })
  ).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/chat');
  await expect(page.locator('.pd-install pre')).toContainText(
    '@threadplane/react'
  );
});

test('the four discovery pages have usable, local examples on phones and desktop', async ({
  page,
}) => {
  for (const [path, action, result] of [
    ['/human-in-the-loop', 'Approve', 'Approved.'],
    ['/durable-threads', 'Chicago', 'Review the itinerary'],
    ['/angular', 'Complete step', 'Prepare a shortlist'],
    ['/react', 'Monthly', 'Last 7 months'],
  ]) {
    await page.goto(path);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://threadplane.ai' + path
    );
    const preview = page.getByRole('complementary', {
      name: 'Interactive example',
    });
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(preview).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        path
      ).toBe(width);
      const title = await page.locator('h1').boundingBox();
      const example = await preview.boundingBox();
      if (!title || !example)
        throw new Error('Missing discovery layout on ' + path);
      expect(title.y).toBeGreaterThanOrEqual(96);
      if (width === 1440)
        expect(example.x).toBeGreaterThanOrEqual(title.x + title.width);
      else expect(example.y).toBeGreaterThan(title.y + title.height);
    }
    const status = preview.getByRole('status');
    const before = await status.innerText();
    await preview
      .getByRole('button', { name: action, exact: true })
      .press('Enter');
    await expect(status).toContainText(result);
    await expect.poll(() => status.innerText()).not.toEqual(before);
  }
});

for (const width of responsiveWidths) {
  test(`library pages fit with readable media and forms at ${width}px`, gridCoverage(libraryRoutes, width), async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const route of libraryRoutes) {
      const response = await page.goto(route);
      expect(response?.status(), route).toBe(200);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('.pd-deck')).toBeVisible();
      await expect(page.locator('.pd-tile').first()).toBeAttached();
      await page.evaluate(() => document.fonts.ready);
      await expectGrid(page, route, width);
      await expect(page.locator('#get-started a')).toHaveAttribute(
        'href',
        /^\/docs\//
      );
      await expect(page.locator('iframe')).toHaveCount(0);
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

test('AG-UI streams state and handles client tools with the keyboard', async ({
  page,
}) => {
  await page.goto('/ag-ui');
  await expect(page.locator('.pd-hours')).toHaveCount(3);
  await page
    .getByRole('button', { name: 'Client tool', exact: true })
    .press('Enter');
  await expect(page.locator('.pd-band')).toContainText('TOOL_CALL_END');
});
test('LangGraph resumes a review and forks from its checkpoint', async ({
  page,
}) => {
  await page.goto('/langgraph');
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await page.locator('.pd-card .pd-list button').first().click();
  await expect(page.locator('.pd-card .pd-list a').first()).toContainText('✓');
  await page.getByRole('button', { name: 'Fork', exact: true }).click();
  await page.locator('.pd-card form button').click();
  await expect(page.locator('.pd-card .pd-list')).toContainText(
    'checkpoint history'
  );
});

test('A2UI patches a specific row and reports the submitted action', async ({
  page,
}) => {
  await page.goto('/a2ui');
  const binding = page.locator('.pd-band');
  await binding.getByRole('button', { name: 'Apply €320' }).click();
  await expect(binding.getByRole('slider')).toHaveValue('320');
  await expect(binding.locator('.pd-trace')).toContainText('320');
  const rows = page.locator('.pd-example').filter({
    has: page.getByRole('heading', { name: 'Patch one row at a time' }),
  });
  const inputs = rows.locator('.native input');
  await inputs.first().fill('Amelia');
  await rows.getByRole('button', { name: /Apply updateDataModel/ }).click();
  await expect(inputs.first()).toHaveValue('Amelia');
  await expect(inputs.last()).toHaveValue('Lin');
  const guest = page.locator('.pd-example').last();
  await guest.locator('.native input').fill('Iris');
  await guest.getByRole('button', { name: 'Save guest' }).click();
  await expect(guest.locator('.a2ui-action pre')).toContainText('Iris');
});
test('Answer UI preserves worker state when the host changes the control', async ({
  page,
}) => {
  await page.goto('/answer-ui');
  const binding = page.locator('.pd-band');
  await binding.getByRole('slider').press('ArrowRight');
  await expect(binding.locator('.pd-trace')).toContainText('setMonthly(100)');
  await binding.getByRole('button', { name: 'Stepper' }).click();
  await binding.getByRole('button', { name: 'Increase deposit' }).click();
  await expect(binding.locator('.pd-trace')).toContainText('17 months');
});
test('json-render computes the same total from both framework stores', async ({
  page,
}) => {
  await page.goto('/render');
  for (const framework of ['Angular', 'React']) {
    await page
      .locator('.pd-hero')
      .getByRole('group', { name: 'Framework' })
      .getByRole('button', { name: framework })
      .click();
    const demo = page.locator('.pd-band');
    await demo
      .locator('.native.' + framework.toLowerCase() + ' .stepper button')
      .last()
      .click();
    await expect(demo.locator('.pd-trace')).toContainText('€720');
    await expect(demo.locator('.native')).toContainText('€720');
  }
});

test('primitive search stays within the category and opens source beside the preview', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/answer-ui');
  const gallery = page.locator('#components');
  const search = gallery.getByRole('searchbox');
  const count = gallery.locator('.pd-total');
  const total = await count.innerText();
  await gallery.getByRole('button', { name: 'Inputs', exact: true }).click();
  await search.fill('metric');
  await expect(gallery.getByRole('status')).toContainText('No matches');
  await gallery.getByRole('button', { name: 'Data', exact: true }).click();
  await expect(count).toHaveText('1 / ' + total);
  await gallery.getByRole('button', { name: 'View code for metric' }).click();
  const tile = gallery.locator('.pd-open');
  await expect(tile.locator('pre')).toContainText('answer-ui-v1');
  const [preview, code] = await tile.evaluate((element) =>
    ['.pd-view', '.pd-code'].map((selector) => {
      const rect = element.querySelector(selector)?.getBoundingClientRect();
      if (!rect) throw new Error('Missing ' + selector);
      return {
        left: rect.left,
        right: rect.right,
        center: rect.y + rect.height / 2,
      };
    })
  );
  expect(code.left).toBeGreaterThan(preview.right);
  expect(code.center).toBeCloseTo(preview.center, 1);
  await gallery.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(search).toHaveValue('');
  await expect(count).toHaveText(total);
  await expect(tile).toHaveCount(0);
});
