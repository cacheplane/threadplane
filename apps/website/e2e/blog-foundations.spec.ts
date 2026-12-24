import { expect, test, type Page } from '@playwright/test';

const STREAMING = '/blog/build-a-streaming-chat-ui-in-angular-with-langgraph';
const FULLSTACK = '/blog/build-fullstack-agentic-angular-apps-using-ag-ui';
const LANGGRAPH_APPROVALS = '/blog/human-in-the-loop-langgraph-agents-in-angular';
const AG_UI_APPROVALS = '/blog/human-in-the-loop-ag-ui-agents-in-angular';

/** Text that appears only in each post's figure code. */
const MARKERS = {
  [STREAMING]: 'The proxy buffers the response',
  [FULLSTACK]: 'blog-trip-stops',
  [LANGGRAPH_APPROVALS]: 'blog-placement-code',
  [AG_UI_APPROVALS]: 'blog-answers-count',
} as const;
const POSTS = Object.keys(MARKERS);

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

test.describe('foundation posts', () => {
  for (const width of [320, 768, 1440]) {
    for (const post of POSTS) {
      test(`${post} shows two figures in order with nothing clipped at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(post);
        expect(await page.locator('figure.blog-figure figcaption b').allTextContents()).toEqual(['Figure 1.', 'Figure 2.']);
        await figure(page, 2).scrollIntoViewIfNeeded();
        expect(await clippedFigures(page)).toEqual([]);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        ).toBe(true);
      });
    }
  }

  // Figures load their code on demand after the page hydrates; a click before
  // that lands on server-rendered markup with no handler yet.
  test('the streaming figures step through the run and close the proxy', async ({ page }) => {
    await page.goto(STREAMING, { waitUntil: 'networkidle' });
    const run = figure(page, 1);
    await run.getByRole('button', { name: 'Start over' }).click();
    await expect(run.getByRole('status')).toContainText('submit()');
    const proxy = figure(page, 2);
    const held = proxy.getByRole('region', { name: 'The proxy buffers the response' });
    await expect(held.getByRole('listitem')).toHaveCount(1);
    for (let chunk = 0; chunk < 4; chunk += 1) await proxy.getByRole('button', { name: 'Next chunk' }).click();
    await expect(held.getByRole('listitem')).toHaveCount(2);
    await expect(held).toContainText('on Sunday.');
  });

  test('the full-stack figures show each stop and what a mistake leaves behind', async ({ page }) => {
    await page.goto(FULLSTACK, { waitUntil: 'networkidle' });
    const trip = figure(page, 1);
    await trip.getByRole('radio', { name: 'The session sends a POST' }).click();
    await expect(trip.locator('.blog-trip-stop')).toContainText('threadId');
    const mistakes = figure(page, 2);
    await mistakes.getByRole('radio', { name: 'A new ID for every chunk' }).click();
    await expect(mistakes.getByRole('region', { name: 'While it streams' }).getByRole('listitem')).toHaveCount(7);
    await expect(mistakes.getByRole('region', { name: 'After the stream closes' }).getByRole('listitem')).toHaveCount(2);
    await mistakes.getByRole('radio', { name: 'No ending' }).click();
    await expect(mistakes.getByRole('region', { name: 'After the stream closes' })).toContainText('We could not confirm');
  });

  test('the LangGraph approval figures count refunds and show who answered', async ({ page }) => {
    await page.goto(LANGGRAPH_APPROVALS, { waitUntil: 'networkidle' });
    const placement = figure(page, 1);
    await expect(placement.locator('dd')).toHaveText(['2 refunds', '2 refunds', '3 refunds']);
    await placement.getByRole('radio', { name: 'In the next node' }).click();
    await expect(placement.locator('dd')).toHaveText(['1 refund', 'No refund', '1 refund']);
    const back = figure(page, 2);
    await back.getByRole('radio', { name: 'You reload, and the thread ID is gone' }).click();
    await expect(back.getByRole('region', { name: 'On the page' })).toContainText('A new, empty conversation');
  });

  test('the AG-UI approval figure sends one answer and keeps focus on the card', async ({ page }) => {
    await page.goto(AG_UI_APPROVALS, { waitUntil: 'networkidle' });
    const wires = figure(page, 1);
    await wires.getByRole('radio', { name: 'Don’t refund' }).click();
    await expect(wires.getByRole('status')).toContainText('No charge issued.');
    const card = figure(page, 2);
    const heard = card.getByRole('region', { name: 'What the server hears' });
    await expect(heard).toContainText('0 answers sent');
    await card.getByRole('button', { name: 'Edit' }).click();
    await expect(card.getByRole('button', { name: 'Save $40' })).toBeFocused();
    await expect(heard).toContainText('0 answers sent');
    await card.getByRole('button', { name: 'Save $40' }).click();
    await expect(card.getByRole('button', { name: 'Answer again' })).toBeFocused();
    await card.getByRole('button', { name: 'Answer again' }).click();
    await expect(heard).toContainText('1 answer sent');
    await expect(card.getByRole('region', { name: 'The chat' })).toContainText('Refund of $40.00 issued');
    // Only the card leaves a line saying what was pressed; the edit form doesn't.
    const chat = card.getByRole('region', { name: 'The chat' });
    await card.getByRole('button', { name: 'Start over' }).click();
    await card.getByRole('button', { name: 'Edit' }).click();
    await card.getByRole('button', { name: 'Don’t refund' }).click();
    await expect(chat).toContainText('No charge issued.');
    await expect(chat).not.toContainText('Declined: Issue refund');
    await card.getByRole('button', { name: 'Start over' }).click();
    await card.getByRole('button', { name: 'Don’t refund' }).click();
    await expect(chat).toContainText('Declined: Issue refund');
  });

  test.describe('production output', () => {
    test.skip(
      !process.env['BASE_URL'] && process.env['WEBSITE_E2E_MODE'] !== 'production',
      'Chunk splitting and the no-JavaScript reading are properties of production output.',
    );

    for (const post of POSTS) {
      test(`${post} loads only its own figure code`, async ({ page }) => {
        const bodies: Promise<string>[] = [];
        page.on('response', (res) => {
          if (res.request().resourceType() === 'script') bodies.push(res.text().catch(() => ''));
        });
        await page.goto(post, { waitUntil: 'networkidle' });
        await figure(page, 2).scrollIntoViewIfNeeded();
        await page.waitForLoadState('networkidle');
        const scripts = await Promise.all(bodies);
        for (const [other, marker] of Object.entries(MARKERS)) {
          expect(scripts.some((body) => body.includes(marker)), marker).toBe(other === post);
        }
      });
    }

    test('the figures make their point without JavaScript', async ({ browser }) => {
      const context = await browser.newContext({ javaScriptEnabled: false });
      const page = await context.newPage();

      await page.goto(STREAMING);
      const proxy = figure(page, 2);
      await expect(proxy.getByRole('region', { name: 'The proxy passes chunks on' }).getByRole('listitem')).toHaveCount(2);
      await expect(proxy.getByRole('region', { name: 'The proxy buffers the response' }).getByRole('listitem')).toHaveCount(1);

      await page.goto(FULLSTACK);
      await expect(figure(page, 1).locator('.blog-trip-stop')).toContainText('TEXT_MESSAGE_CONTENT');
      await expect(figure(page, 2).locator('[data-wrong]').first()).toBeVisible();

      await page.goto(LANGGRAPH_APPROVALS);
      await expect(figure(page, 1).locator('dd').first()).toHaveText('2 refunds');
      await expect(figure(page, 2)).toContainText('The message below it says what happened.');

      await page.goto(AG_UI_APPROVALS);
      await expect(figure(page, 1)).toContainText('on_interrupt');
      await expect(figure(page, 2)).toContainText('You typed “Yes, go ahead”');
      await expect(figure(page, 2)).toContainText('Nothing sent');
      await context.close();
    });
  });
});
