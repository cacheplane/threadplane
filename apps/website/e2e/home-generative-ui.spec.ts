import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

async function chapter(page: Page, id: string) {
  const section = page.locator('#' + id);
  await section.scrollIntoViewIfNeeded();
  await expect(section.locator('.picker button')).toHaveCount(3);
  return section;
}

test('map links keep the library heading visible and support back navigation', async ({
  page,
}) => {
  await expect(page.locator('script[src$="-gallery/home.js"]')).toHaveCount(0);
  await page.locator('#landscape a[href="#answer-ui"]').click();
  const section = page.locator('#answer-ui');
  await expect(section.locator('h2')).toBeInViewport();
  await expect(section.locator('.picker button')).toHaveCount(3);
  await section.getByRole('link', { name: /Explore Answer UI/ }).click();
  await expect(page).toHaveURL(/\/answer-ui$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/#answer-ui$/);
  await expect(section.locator('.picker button')).toHaveCount(3);
});

test('the map and all nine conversation previews fit a phone', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const id of ['a2ui', 'answer-ui', 'render']) {
    const section = await chapter(page, id);
    const choices = section.locator('.picker button');
    for (const button of await choices.all()) {
      await button.click();
      await expect(section.locator('.demo > *').first()).toBeVisible();
      const [sourceTop, previewTop] = await section
        .locator('.pair > .source, .pair > .panel')
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getBoundingClientRect().top)
        );
      expect(previewTop).toBeLessThan(sourceTop);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth)
      ).toBe(375);
    }
  }
});

test('the landscape links to the three libraries and follows the shared framework', async ({
  page,
}) => {
  const map = page.locator('#landscape');
  await map.scrollIntoViewIfNeeded();
  const libraries = ['a2ui', 'answer-ui', 'render'];
  const ids = ['open-source', 'landscape', ...libraries, 'teams'];
  const sections = page.locator(ids.map((id) => '#' + id).join(', '));
  const order = await sections.evaluateAll((nodes) => nodes.map((n) => n.id));
  expect(order).toEqual(ids);
  for (const id of libraries) {
    await expect(map.locator(`a[href="#${id}"]`)).toBeVisible();
  }

  const apps = map.locator('.branch').filter({ hasText: /App components/i });
  const links = apps.locator('.exits a');
  await expect(links).toHaveText([/Threadplane Tool Views/i]);
  const guide = (fw: string) => `/docs/${fw}/ag-ui/guides/tool-views`;
  await expect(links).toHaveAttribute('href', guide('angular'));

  const a2ui = await chapter(page, 'a2ui');
  await a2ui.locator('.platform button').filter({ hasText: /React/ }).click();
  await expect(links).toHaveAttribute('href', guide('react'));
  await expect(a2ui.locator('.source pre')).toContainText('@threadplane/react');
  const render = await chapter(page, 'render');
  await expect(render.locator('.source pre')).toContainText(
    '@threadplane/react'
  );
  await render
    .locator('.platform button')
    .filter({ hasText: /Angular/ })
    .click();
  await expect(links).toHaveAttribute('href', guide('angular'));
});

test('A2UI binds the budget, patches one guest and sends a flight selection', async ({
  page,
}) => {
  const section = await chapter(page, 'a2ui');
  const picker = section.locator('.picker');
  const budget = section.locator('#example-budget');
  await expect(budget.locator('.source')).toHaveAttribute(
    'data-format',
    'Threadplane'
  );
  await budget.getByRole('slider').press('ArrowRight');
  await expect(budget.locator('.signal')).toContainText('/budget → 190');

  await picker.getByRole('button', { name: /guest/i }).click();
  const guests = section.locator('#example-guests');
  const names = guests.getByRole('textbox');
  await names.first().fill('Ava');
  await guests.getByRole('button', { name: /Lin/ }).click();
  await expect(names.nth(1)).toHaveValue('Lin');
  await expect(names.first()).toHaveValue('Ava');

  await picker.getByRole('button', { name: /flight/i }).click();
  const flight = section.locator('#example-flight');
  await flight.getByRole('button', { name: /select/i }).click();
  await expect(flight.locator('.signal')).toHaveText('flightSelect → UA204');
});

test('Answer UI opens on Markdown and renders interactive answers between paragraphs', async ({
  page,
}) => {
  const section = await chapter(page, 'answer-ui');
  const picker = section.locator('.picker');
  const chart = section.locator('#example-chart');
  const first = chart.locator('.sources button').first();
  await expect(first).toHaveText('Markdown');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(chart.locator('pre')).toContainText('```answer-ui-v1');
  await expect(chart.locator('.speaker')).toContainText('4 hours');
  await expect(chart.locator('.speaker + .demo + .after-block')).toContainText(
    'Review'
  );
  const review = chart.getByRole('slider', { name: /Review/ });
  await review.press('ArrowRight');
  await expect(review).toHaveAttribute('aria-valuetext', /3\.5/);

  await picker.getByRole('button', { name: /savings/i }).click();
  const savings = section.locator('#example-savings');
  await savings.getByRole('slider').press('ArrowRight');
  await expect(savings.locator('.demo')).toContainText('19 months');

  await picker.getByRole('button', { name: /wind/i }).click();
  const wind = section
    .locator('#example-compass')
    .getByRole('slider', { name: /Wind from/ });
  await wind.press('ArrowRight');
  await expect(wind).toHaveValue('310');
});

test('Answer UI replay keeps edits made before the rest of the message arrives', async ({
  page,
}) => {
  const section = await chapter(page, 'answer-ui');
  const stream = section.locator('#answer-pipeline');
  await stream.scrollIntoViewIfNeeded();
  const sliders = stream.getByRole('slider');
  await expect(sliders).toHaveCount(2);
  await stream.locator('.replay').click();
  await expect(sliders).toHaveCount(1);
  await sliders.first().press('ArrowRight');
  await expect(sliders.first()).toHaveValue('5');
  await expect(stream.locator('.replay')).toBeEnabled({ timeout: 15_000 });
  await expect(sliders).toHaveCount(2);
  await expect(sliders.first()).toHaveValue('5');
  await expect(stream.locator('.notes')).toContainText(
    'Remaining · 16,000 tokens'
  );
});

test('json-render updates computed prices, selected bars and repeated tasks', async ({
  page,
}) => {
  const section = await chapter(page, 'render');
  const picker = section.locator('.picker');
  const stay = section.locator('#example-stay');
  await expect(stay.locator('.source')).toHaveAttribute(
    'data-format',
    'Threadplane'
  );
  await stay.getByRole('button', { name: /increase nights/i }).click();
  await expect(stay.locator('.demo')).toContainText('€720');

  await picker.getByRole('button', { name: /spending/i }).click();
  const spending = section.locator('#example-spending');
  await spending.getByRole('button', { name: /Fri/ }).click();
  await expect(spending.locator('.demo')).toContainText('Fri · €76');

  await picker.getByRole('button', { name: /checklist/i }).click();
  const packing = section.locator('#example-packing');
  await packing.getByRole('checkbox', { name: /check in online/i }).check();
  await expect(packing.locator('.signal')).toHaveText('2 of 3 complete');
});
