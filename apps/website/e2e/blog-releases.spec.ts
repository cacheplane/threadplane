import { expect, test, type Page } from '@playwright/test';

/*
 * Batch 7 (Releases and trust): the 0.1.0 and 0.3.0 release posts and the
 * HVTrust post, in the shape of blog-release-post.spec.ts.
 */
const POSTS = [
  { route: '/blog/threadplane-0-1-0', figures: 2 },
  { route: '/blog/threadplane-0-3-0', figures: 2 },
  { route: '/blog/threadplane-earns-grade-a-hvtrust', figures: 2 },
] as const;

const figure = (page: Page, n: number) =>
  page.locator('figure.blog-figure', {
    has: page.locator(`figcaption b:text-is("Figure ${n}.")`),
  });

/** Figure numbers whose content is wider than the figure (figure bodies hide overflow). */
async function clippedFigures(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('figure.blog-figure'))
      .filter((fig) => {
        const body = fig.querySelector<HTMLElement>('.blog-figure-body');
        return body !== null && body.scrollWidth > body.clientWidth;
      })
      .map((fig) => fig.querySelector('figcaption b')?.textContent ?? '?')
  );
}

for (const { route, figures } of POSTS) {
  test.describe(route, () => {
    for (const width of [320, 768, 1440]) {
      test(`shows its figures in order with captions and nothing clipped at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(route);
        const numbers = await page
          .locator('figure.blog-figure figcaption b')
          .allTextContents();
        expect(numbers).toEqual(
          Array.from({ length: figures }, (_, i) => `Figure ${i + 1}.`)
        );
        await figure(page, figures).scrollIntoViewIfNeeded();
        expect(await clippedFigures(page)).toEqual([]);
        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth <=
              document.documentElement.clientWidth
          )
        ).toBe(true);
      });
    }
  });
}

// Figures load their code on demand after the page hydrates; a click before
// that lands on server-rendered markup with no handler yet.
test('0.1.0 Figure 1 changes the adapter imports and keeps the component body', async ({
  page,
}) => {
  await page.goto('/blog/threadplane-0-1-0', { waitUntil: 'networkidle' });
  const fig = figure(page, 1);
  const config = fig
    .getByRole('region', { name: 'app.config.ts' })
    .locator('pre');
  const component = fig
    .getByRole('region', { name: 'app.component.ts' })
    .locator('pre');
  const body = async () =>
    ((await component.textContent()) ?? '').split('@Component')[1];
  await expect(config).toContainText("from '@threadplane/langgraph'");
  const before = await body();
  await fig.getByRole('radio', { name: 'AG-UI' }).click();
  await expect(config).toContainText("from '@threadplane/ag-ui'");
  await expect(component).toContainText(
    "import { injectAgent } from '@threadplane/ag-ui';"
  );
  expect(await body()).toBe(before);
});

test('0.1.0 Figure 2 classifies each failure', async ({ page }) => {
  await page.goto('/blog/threadplane-0-1-0', { waitUntil: 'networkidle' });
  const fig = figure(page, 2);
  await fig.getByRole('radio', { name: 'The request is rejected' }).click();
  await expect(fig.locator('[data-field="kind"]')).toHaveText('server');
  await expect(fig.locator('[data-field="retryable"]')).toHaveText('false');
  await fig
    .getByRole('radio', { name: 'The request is rejected' })
    .press('ArrowRight');
  await expect(
    fig.getByRole('radio', { name: 'The person presses stop' })
  ).toBeFocused();
  await expect(fig.locator('[data-field="kind"]')).toHaveText('aborted');
});

test('0.3.0 Figure 1 settles each ending', async ({ page }) => {
  await page.goto('/blog/threadplane-0-3-0', { waitUntil: 'networkidle' });
  const fig = figure(page, 1);
  const read = (key: string) => fig.locator(`[data-read="${key}"] dd`);
  await expect(read('outcome')).toHaveText("'aborted'");
  await expect(read('error')).toHaveText('undefined');
  await fig.getByRole('radio', { name: 'Failed' }).click();
  await expect(read('status')).toHaveText("'error'");
  await fig.getByRole('radio', { name: 'Finished' }).click();
  await expect(read('usage')).toContainText('totalTokens: 15');
});

test('HVTrust Figure 1 lights a signal where it counts', async ({ page }) => {
  await page.goto('/blog/threadplane-earns-grade-a-hvtrust', {
    waitUntil: 'networkidle',
  });
  const fig = figure(page, 1);
  const lit = fig.locator(
    '.blog-hvtrust-part[data-on="true"] .blog-hvtrust-part-points'
  );
  await expect(lit).toHaveText(['9.6', '6.5']);
  await fig.getByRole('radio', { name: /^npm provenance/ }).click();
  await expect(lit).toHaveText(['7.5', '7.2']);
  await expect(fig.getByRole('status')).toHaveText(
    'npm provenance: 14.7 points, from Safety and Identity.'
  );
});

test('the figures read correctly without JavaScript', async ({ browser }) => {
  test.skip(
    !process.env['BASE_URL'] &&
      process.env['WEBSITE_E2E_MODE'] !== 'production',
    'The no-JavaScript rendering contract requires production output.'
  );
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();

  await page.goto('/blog/threadplane-0-1-0');
  await expect(page.locator('figure.blog-figure figcaption')).toHaveCount(2);
  await expect(
    figure(page, 1).getByRole('region', { name: 'app.config.ts' })
  ).toContainText('@threadplane/langgraph');
  await expect(figure(page, 2).locator('[data-field="kind"]')).toHaveText(
    'connection'
  );

  await page.goto('/blog/threadplane-0-3-0');
  await expect(figure(page, 1).locator('[data-read="outcome"] dd')).toHaveText(
    "'aborted'"
  );
  await expect(
    figure(page, 2).getByRole('group', { name: 'With the template' })
  ).toContainText('Your chatActivityTemplate');

  await page.goto('/blog/threadplane-earns-grade-a-hvtrust');
  await expect(figure(page, 1).locator('.blog-hvtrust-total b')).toHaveText(
    '54.3 of 60'
  );
  await expect(figure(page, 2).locator('.blog-hvtrust-source')).toHaveCount(6);
  await context.close();
});
