import { expect, test, type Page } from '@playwright/test';

const STRANDS = '/blog/build-an-aws-strands-agent-ui-in-angular-with-ag-ui';
const AG_UI = '/blog/angular-chat-app-tutorial-with-ag-ui';
const LANGGRAPH = '/blog/angular-chat-app-tutorial-with-langchain-langgraph';
const POSTS = [STRANDS, AG_UI, LANGGRAPH];

/** Class names that appear only in each post's figure code. */
const MARKERS = {
  [STRANDS]: 'blog-stream-tool',
  [AG_UI]: 'blog-runs-list',
  [LANGGRAPH]: 'blog-threads-url',
} as const;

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

test.describe('tutorial posts', () => {
  for (const width of [320, 768, 1440]) {
    for (const post of POSTS) {
      test(`${post} shows two figures in order with nothing clipped at ${width}px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(post);
        const numbers = await page
          .locator('figure.blog-figure figcaption b')
          .allTextContents();
        expect(numbers).toEqual(['Figure 1.', 'Figure 2.']);
        await figure(page, 2).scrollIntoViewIfNeeded();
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
  }

  // Figures load their code on demand after the page hydrates; a click before
  // that lands on server-rendered markup with no handler yet.
  test('Strands Figure 1 steps through the word_count stream', async ({
    page,
  }) => {
    await page.goto(STRANDS, { waitUntil: 'networkidle' });
    const fig = figure(page, 1);
    await expect(
      fig.getByRole('radio', { name: 'word_count tool' })
    ).toHaveAttribute('aria-checked', 'true');
    await expect(fig.locator('.blog-stream-result')).toHaveText('7');
    await fig.getByRole('button', { name: 'Start over' }).click();
    await expect(fig.getByRole('button', { name: 'Next event' })).toBeFocused();
    await expect(fig.getByRole('status')).toContainText('submit()');
    await fig.getByRole('button', { name: 'Next event' }).click();
    await expect(fig.getByRole('status')).toContainText('RUN_STARTED');
  });

  test('AG-UI Figure 1 sends a fifth run with the answer', async ({ page }) => {
    await page.goto(AG_UI, { waitUntil: 'networkidle' });
    const fig = figure(page, 1);
    const runs = fig
      .getByRole('region', { name: 'Runs' })
      .getByRole('listitem');
    await expect(runs).toHaveCount(4);
    await fig.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(runs).toHaveCount(5);
    await expect(runs.last()).toContainText(
      'confirm_clear result {"cleared":true,"removed":1}'
    );
    await expect(
      fig.getByText('Approved: Clear the reading list')
    ).toBeVisible();
  });

  test('AG-UI Figure 2 lights up each helper', async ({ page }) => {
    await page.goto(AG_UI, { waitUntil: 'networkidle' });
    const fig = figure(page, 2);
    await fig.getByRole('radio', { name: 'confirm_clear' }).click();
    await expect(fig.locator('.blog-server-result')).toContainText('ask()');
  });

  test('LangGraph Figure 1 stamps the URL with the new thread', async ({
    page,
  }) => {
    await page.goto(LANGGRAPH, { waitUntil: 'networkidle' });
    const fig = figure(page, 1);
    await expect(fig.locator('.blog-threads-url')).toContainText(
      'localhost:4200/3b6f0c52-'
    );
    await fig.getByRole('button', { name: 'Start over' }).click();
    await expect(fig.getByRole('button', { name: 'Next move' })).toBeFocused();
    await expect(fig.locator('.blog-threads-url')).toHaveText(
      'localhost:4200/'
    );
    await fig.getByRole('button', { name: 'Next move' }).click();
    await expect(fig.locator('.blog-threads-url')).toContainText(
      'localhost:4200/3b6f0c52-'
    );
    await expect(fig.getByText('No conversations yet.')).toBeVisible();
    await fig.getByRole('button', { name: 'Next move' }).click();
    await expect(
      fig.getByRole('group', { name: 'Sidebar' }).getByRole('listitem')
    ).toHaveText(['Juniper word memory']);
  });

  test.describe('production output', () => {
    test.skip(
      !process.env['BASE_URL'] &&
        process.env['WEBSITE_E2E_MODE'] !== 'production',
      'Chunk splitting and the no-JavaScript rendering contract are properties of production output.'
    );

    for (const post of POSTS) {
      test(`${post} loads only its own figure code`, async ({ page }) => {
        const bodies: Promise<string>[] = [];
        page.on('response', (res) => {
          if (res.request().resourceType() === 'script')
            bodies.push(res.text().catch(() => ''));
        });
        await page.goto(post, { waitUntil: 'networkidle' });
        for (let step = 0; step < 30; step++) {
          await page.mouse.wheel(0, 900);
          await page.waitForTimeout(80);
        }
        await page.waitForLoadState('networkidle');
        const scripts = await Promise.all(bodies);
        for (const [other, marker] of Object.entries(MARKERS)) {
          expect(
            scripts.some((body) => body.includes(marker)),
            marker
          ).toBe(other === post);
        }
      });
    }

    test('the figures read correctly without JavaScript', async ({
      browser,
    }) => {
      const context = await browser.newContext({ javaScriptEnabled: false });
      const page = await context.newPage();

      await page.goto(STRANDS);
      await expect(
        figure(page, 1).locator('.blog-stream-events li')
      ).toHaveCount(16);
      await expect(
        figure(page, 1).getByText('That sentence has 7 words.', {
          exact: true,
        })
      ).toBeVisible();
      await expect(figure(page, 2).locator('.blog-path-url code')).toHaveText([
        "url: 'http://localhost:8080/invocations'",
        "url: '/api/strands'",
      ]);

      await page.goto(AG_UI);
      await expect(
        figure(page, 1)
          .getByRole('region', { name: 'Runs' })
          .getByRole('listitem')
      ).toHaveCount(4);
      await expect(
        figure(page, 1).getByRole('button', { name: 'Clear', exact: true })
      ).toBeVisible();
      await expect(
        figure(page, 2).locator('.blog-server-result')
      ).toContainText('action()');

      await page.goto(LANGGRAPH);
      await expect(
        figure(page, 1).locator('.blog-threads-moves li')
      ).toHaveCount(8);
      await expect(figure(page, 1).locator('.blog-threads-url')).toContainText(
        'localhost:4200/3b6f0c52-'
      );
      await expect(figure(page, 1).getByText('Got it: juniper.')).toBeVisible();
      await expect(figure(page, 2).locator('.blog-reads-rows li')).toHaveText([
        'Grey cat name ideas',
        'Juniper word memory',
      ]);
      await context.close();
    });
  });
});
