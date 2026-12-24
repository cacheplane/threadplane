import { expect, test, type Page } from '@playwright/test';

/** Batch 5 (Contracts and APIs): json-render vs A2UI, injectAgent(), AG-UI vs WebMCP. */
const POSTS = [
  { path: '/blog/json-render-vs-a2ui-choosing', figures: 2 },
  { path: '/blog/what-inject-agent-returns', figures: 2 },
  { path: '/blog/ag-ui-vs-webmcp', figures: 1 },
] as const;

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

test.describe('contracts and APIs posts', () => {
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
  test('json-render vs A2UI: Figure 1 switches contracts and keeps the card', async ({ page }) => {
    await page.goto(POSTS[0].path, { waitUntil: 'networkidle' });
    const fig = figure(page, 1);
    await expect(fig.getByRole('region', { name: 'What arrives' })).toContainText('"stat_card"');
    await fig.getByRole('radio', { name: 'A2UI' }).click();
    await expect(fig.getByRole('region', { name: 'What arrives' })).toContainText('updateDataModel');
    await expect(fig.locator('.blog-chart-stat-value')).toHaveText('84.2%');
  });

  test('json-render vs A2UI: Figure 2 follows each press', async ({ page }) => {
    await page.goto(POSTS[0].path, { waitUntil: 'networkidle' });
    const fig = figure(page, 2);
    await fig.getByRole('button', { name: 'Save trip' }).click();
    const local = fig.getByRole('group', { name: /saveTrip handler ran/ });
    await expect(local).toBeFocused();
    await expect(local).toContainText('The agent hears nothing');
    // The button stays, so the reader can press again and land on the result again.
    await fig.getByRole('button', { name: 'Save trip' }).click();
    await expect(fig.getByRole('group', { name: /saveTrip handler ran/ })).toBeFocused();
    await fig.getByRole('radio', { name: 'A2UI' }).click();
    await fig.getByRole('button', { name: 'Search flights' }).click();
    const remote = fig.getByRole('group', { name: /went to the agent/ });
    await expect(remote).toBeFocused();
    await expect(remote).toContainText('"bookingSubmit"');
  });

  test('injectAgent(): Figure 1 steps through the turn by keyboard', async ({ page }) => {
    await page.goto(POSTS[1].path, { waitUntil: 'networkidle' });
    const fig = figure(page, 1);
    const checked = fig.getByRole('radio', { checked: true });
    await expect(checked).toContainText('reserve pauses for a decision');
    await checked.focus();
    await page.keyboard.press('ArrowDown');
    await expect(fig.getByRole('radio', { checked: true })).toContainText('agent.resume');
    await expect(fig.getByRole('radio', { checked: true })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(fig.locator('.blog-signals-read')).toContainText('"content":"Done"');
    await expect(fig.getByRole('status')).toHaveText(/resume resolved success/);
  });

  test('injectAgent(): Figure 2 shows the new empty thread', async ({ page }) => {
    await page.goto(POSTS[1].path, { waitUntil: 'networkidle' });
    const fig = figure(page, 2);
    await fig.getByRole('radio', { name: /switchThread\(null\)/ }).click();
    await expect(fig.locator('.blog-signals-read')).toContainText('sessionEpoch()1');
  });

  test('AG-UI vs WebMCP: Figure 1 switches doors', async ({ page }) => {
    await page.goto(POSTS[2].path, { waitUntil: 'networkidle' });
    const fig = figure(page, 1);
    await expect(fig.locator('.blog-doors-hop')).toHaveCount(5);
    await expect(fig).toContainText('TOOL_CALL_START');
    await fig.getByRole('radio', { name: /WebMCP/ }).click();
    await expect(fig.locator('.blog-doors-note')).toContainText('A sketch');
    await expect(fig.locator('.blog-doors-sees')).toContainText('stay with the browser’s agent');
  });

  test('the figures read correctly without JavaScript', async ({ browser }) => {
    test.skip(
      !process.env['BASE_URL'] && process.env['WEBSITE_E2E_MODE'] !== 'production',
      'The no-JavaScript rendering contract requires production output.',
    );
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();

    await page.goto(POSTS[0].path);
    await expect(page.locator('figure.blog-figure figcaption')).toHaveCount(2);
    await expect(figure(page, 1).locator('.blog-chart-sent')).toContainText('"stat_card"');
    await expect(figure(page, 1).locator('.blog-chart-stat-value')).toHaveText('84.2%');
    await expect(figure(page, 2).getByRole('button', { name: 'Save trip' })).toBeVisible();
    await expect(figure(page, 2).locator('.blog-press-goes')).toHaveText('A press goes to your saveTrip handler, in the browser.');

    await page.goto(POSTS[1].path);
    await expect(figure(page, 1).locator('.blog-signals-read')).toContainText("submit() resolved 'paused'");
    await expect(figure(page, 1).locator('.blog-signals-read')).toContainText('"status":"pending"');
    await expect(figure(page, 2).locator('.blog-signals-read')).toContainText('isThreadLoading()true');

    await page.goto(POSTS[2].path);
    await expect(figure(page, 1).locator('.blog-doors-hop')).toHaveCount(5);
    await expect(figure(page, 1)).toContainText('TOOL_CALL_START');
    await context.close();
  });
});
