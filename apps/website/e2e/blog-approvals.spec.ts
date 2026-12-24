import { expect, test, type Page } from '@playwright/test';

// Batch 1 (Approvals): the three posts about asking a person before acting.
const ASK = '/blog/when-should-an-agent-ask-a-human';
const REACT = '/blog/react-ag-ui-approvals';
const BEYOND = '/blog/agent-ui-beyond-chat';

const figure = (page: Page, n: number) =>
  page.locator('figure.blog-figure', { has: page.locator(`figcaption b:text-is("Figure ${n}.")`) });

/** Figure numbers whose content is wider than the figure (figure bodies hide overflow). */
async function clippedFigures(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('figure.blog-figure'))
      .filter((fig) => {
        const body = fig.querySelector<HTMLElement>('.blog-figure-body');
        return body !== null && body.scrollWidth > body.clientWidth;
      })
      .map((fig) => fig.querySelector('figcaption b')?.textContent ?? '?'),
  );
}

const POSTS = [
  { path: ASK, figures: 3 },
  { path: REACT, figures: 3 },
  { path: BEYOND, figures: 2 },
];

test.describe('approvals posts', () => {
  for (const { path, figures } of POSTS) {
    for (const width of [320, 768, 1440]) {
      test(`${path} shows its figures in order with nothing clipped at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);
        const numbers = await page.locator('figure.blog-figure figcaption b').allTextContents();
        expect(numbers).toEqual(Array.from({ length: figures }, (_, i) => `Figure ${i + 1}.`));
        await figure(page, figures).scrollIntoViewIfNeeded();
        expect(await clippedFigures(page)).toEqual([]);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        ).toBe(true);
      });
    }
  }

  // Figures load their code on demand after the page hydrates; a click before
  // that lands on server-rendered markup with no handler yet.
  test('ask-a-human Figure 1 shows which question each call trips', async ({ page }) => {
    await page.goto(ASK, { waitUntil: 'networkidle' });
    const fig = figure(page, 1);
    await expect(fig.locator('.blog-questions-outcome')).toHaveText('Asks first');
    await fig.getByRole('radio', { name: 'Delete a held backup' }).click();
    await expect(fig.locator('.blog-questions-outcome')).toHaveText('Refused');
    await expect(fig.locator('.blog-questions-returns code')).toContainText('tagged retain');
    await fig.getByRole('radio', { name: 'List the old backups' }).click();
    await expect(fig.locator('.blog-questions-outcome')).toHaveText('Runs');
    await expect(fig.locator('li[data-fires]')).toHaveCount(0);
  });

  test('ask-a-human Figure 2 answers the pause and starts over', async ({ page }) => {
    await page.goto(ASK, { waitUntil: 'networkidle' });
    const fig = figure(page, 2);
    await expect(fig.getByText('Agent paused. Review needed.')).toBeVisible();
    await fig.getByRole('button', { name: 'Accept' }).click();
    await expect(fig.getByText('"freed_gb": 86.5')).toBeVisible();
    await fig.getByRole('button', { name: 'Start over' }).click();
    await fig.getByRole('button', { name: 'Ignore' }).click();
    await expect(fig.getByText('"declined": true')).toBeVisible();
  });

  test('ask-a-human Figure 3 switches frameworks', async ({ page }) => {
    await page.goto(ASK, { waitUntil: 'networkidle' });
    const fig = figure(page, 3);
    await expect(fig.locator('.blog-pause-fence:not([hidden])')).toHaveCount(1);
    await expect(fig.locator('.blog-pause-fence:not([hidden])')).toContainText('interrupt(');
    await fig.getByRole('radio', { name: 'Mastra' }).click();
    await expect(fig.locator('.blog-pause-fence:not([hidden])')).toContainText('suspend');
    await expect(fig.locator('.blog-pause-facts')).toContainText('resumeData');
  });

  test('react approvals Figure 1 refuses the stale card and sends the current one', async ({ page }) => {
    await page.goto(REACT, { waitUntil: 'networkidle' });
    const fig = figure(page, 1);
    const old = fig.getByRole('region', { name: 'Card from the first conversation' });
    const current = fig.getByRole('region', { name: 'Current card' });
    await old.getByRole('button', { name: 'Issue refund' }).click();
    await expect(old.locator('.blog-stale-result')).toContainText('Not sent');
    await expect(old.locator('.blog-stale-result')).toBeFocused();
    await current.getByRole('button', { name: 'Issue refund' }).click();
    await expect(current.locator('.blog-stale-result')).toContainText('current interrupt');
    await fig.getByRole('button', { name: 'Reset' }).click();
    await expect(old.getByRole('button', { name: 'Issue refund' })).toBeVisible();
  });

  test('react approvals Figure 2 shows each answer and its receipt', async ({ page }) => {
    await page.goto(REACT, { waitUntil: 'networkidle' });
    const fig = figure(page, 2);
    await fig.getByRole('button', { name: 'Edit and approve' }).click();
    await expect(fig.locator('.blog-refund-result')).toBeFocused();
    await expect(fig.locator('.blog-refund-result')).toContainText('"amount": 25');
    await expect(fig.locator('.blog-refund-result')).toContainText('$25.00');
    await fig.getByRole('button', { name: 'Try another answer' }).click();
    await expect(fig.getByRole('button', { name: 'Issue refund' })).toBeFocused();
    await fig.getByRole('button', { name: "Don't refund" }).click();
    await expect(fig.locator('.blog-refund-result')).toContainText('Refund cancelled by operator');
  });

  test('react approvals Figure 3 switches between the two endings', async ({ page }) => {
    await page.goto(REACT, { waitUntil: 'networkidle' });
    const fig = figure(page, 3);
    await expect(fig.locator('.blog-ending-alert')).toHaveText(
      'The refund result could not be confirmed. Start a new conversation.',
    );
    await fig.getByRole('radio', { name: 'The resumed run finishes' }).click();
    await expect(fig.locator('.blog-ending-alert')).toHaveCount(0);
    await expect(fig.locator('.blog-ending-screen')).toContainText('Refund decision complete.');
  });

  test('beyond-chat Figure 1 filters the data and replaces the layout', async ({ page }) => {
    await page.goto(BEYOND, { waitUntil: 'networkidle' });
    const fig = figure(page, 1);
    await expect(fig.locator('.blog-dash-stat')).toHaveCount(4);
    await fig.getByRole('radio', { name: 'Filter to cancelled flights' }).click();
    await expect(fig.locator('.blog-dash-table tbody tr')).toHaveCount(3);
    await expect(fig.locator('.blog-dash-parts li[data-changed]')).toHaveCount(1);
    await fig.getByRole('radio', { name: 'One card for today’s flights' }).click();
    await expect(fig.locator('.blog-dash-table')).toHaveCount(0);
    await expect(fig.locator('.blog-dash-card')).toHaveCount(1);
  });

  test('beyond-chat Figure 2 deletes only the rows in the decision', async ({ page }) => {
    await page.goto(BEYOND, { waitUntil: 'networkidle' });
    const fig = figure(page, 2);
    const control = fig.getByRole('region', { name: 'Control' });
    await expect(fig.locator('.blog-surface-rows li[data-retain]')).toHaveCount(2);
    await expect(fig.getByText('In the decision')).toHaveCount(0);
    await control.getByRole('button', { name: 'Accept' }).click();
    await expect(control.locator('.blog-surface-result')).toBeFocused();
    await expect(control.locator('.blog-surface-result')).toContainText('86.5 GB freed');
    await control.getByRole('button', { name: 'Start over' }).click();
    await expect(control.getByRole('button', { name: 'Accept' })).toBeFocused();
  });

  // Each post fetches its own figure chunk and no other. Class names are
  // string literals in each figure module, so they survive minification.
  test.describe('figure code loading', () => {
    test.skip(
      !process.env['BASE_URL'] && process.env['WEBSITE_E2E_MODE'] !== 'production',
      'Chunk splitting is a property of production output.',
    );
    const MARKERS = { [ASK]: 'blog-questions-verdict', [REACT]: 'blog-stale-client', [BEYOND]: 'blog-dash-parts' };

    async function scriptBodies(page: Page, path: string): Promise<string[]> {
      const bodies: Promise<string>[] = [];
      page.on('response', (res) => {
        if (res.request().resourceType() === 'script') bodies.push(res.text().catch(() => ''));
      });
      await page.goto(path, { waitUntil: 'networkidle' });
      for (let step = 0; step < 30; step++) {
        await page.mouse.wheel(0, 900);
        await page.waitForTimeout(80);
      }
      await page.waitForLoadState('networkidle');
      return Promise.all(bodies);
    }

    for (const path of [ASK, REACT, BEYOND, '/docs']) {
      test(`${path} loads only its own figure code`, async ({ page }) => {
        const bodies = await scriptBodies(page, path);
        expect(bodies.length).toBeGreaterThan(0);
        for (const [post, marker] of Object.entries(MARKERS)) {
          expect(bodies.some((body) => body.includes(marker)), `${marker} on ${path}`).toBe(post === path);
        }
      });
    }
  });

  test('the figures read correctly without JavaScript', async ({ browser }) => {
    test.skip(
      !process.env['BASE_URL'] && process.env['WEBSITE_E2E_MODE'] !== 'production',
      'The no-JavaScript rendering contract requires production output.',
    );
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();

    await page.goto(ASK);
    await expect(page.locator('figure.blog-figure figcaption')).toHaveCount(3);
    await expect(figure(page, 1).locator('.blog-questions-outcome')).toHaveText('Asks first');
    await expect(figure(page, 2).getByText('Agent paused. Review needed.')).toBeVisible();
    await expect(figure(page, 3).locator('.blog-pause-fence:not([hidden])')).toContainText('interrupt(');

    await page.goto(REACT);
    await expect(page.locator('figure.blog-figure figcaption')).toHaveCount(3);
    await expect(figure(page, 1).getByRole('button', { name: 'Issue refund' })).toHaveCount(2);
    await expect(figure(page, 3).locator('.blog-ending-alert')).toBeVisible();

    await page.goto(BEYOND);
    await expect(page.locator('figure.blog-figure figcaption')).toHaveCount(2);
    await expect(figure(page, 1).locator('.blog-dash-stat')).toHaveCount(4);
    await expect(figure(page, 2).locator('.blog-surface-rows li')).toHaveCount(5);
    await context.close();
  });
});
