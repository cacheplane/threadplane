import { expect, test, type Page } from '@playwright/test';

/*
 * Batch 2 (Runtimes): the three runtime posts' figures, in order and
 * unclipped at three widths, each interaction, and the no-JavaScript reading.
 */

const SWAP = '/blog/we-measured-the-runtime-swap';
const CHANGES = '/blog/what-changes-when-the-runtime-changes';
const REQUIRED = '/blog/why-do-agent-ui-libraries-require-a-runtime';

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

const noJavaScript = () =>
  test.skip(
    !process.env['BASE_URL'] && process.env['WEBSITE_E2E_MODE'] !== 'production',
    'The no-JavaScript rendering contract requires production output.',
  );

for (const route of [SWAP, CHANGES, REQUIRED]) {
  for (const width of [320, 768, 1440]) {
    test(`${route} shows two figures in order with nothing clipped at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(route, { waitUntil: 'networkidle' });
      const numbers = await page.locator('figure.blog-figure figcaption b').allTextContents();
      expect(numbers).toEqual(['Figure 1.', 'Figure 2.']);
      await figure(page, 2).scrollIntoViewIfNeeded();
      expect(await clippedFigures(page)).toEqual([]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
      ).toBe(true);
    });
  }
}

test.describe('we measured the runtime swap', () => {
  // Figures load their code on demand after the page hydrates; a click before
  // that lands on server-rendered markup with no handler yet.
  test('Figure 1 replays each runtime before and after the fixes', async ({ page }) => {
    await page.goto(SWAP, { waitUntil: 'networkidle' });
    const fig = figure(page, 1);
    const status = fig.getByRole('status');
    await expect(status).toContainText('Finished as a success');
    await fig.getByRole('radio', { name: 'After the fixes (Aug 31)' }).click();
    await expect(status).toContainText('Paused for approval');
    await expect(fig.locator('.blog-rt-evidence code')).toContainText('"resume"');
    await fig.getByRole('radio', { name: 'Mastra' }).click();
    await fig.getByRole('radio', { name: 'Before the fixes' }).click();
    await expect(status).toContainText('Paused, then paused again');
    await expect(fig.locator('.blog-rt-wire li[data-pause]')).toHaveCount(2);
  });

  test('arrow keys move between runtimes', async ({ page }) => {
    await page.goto(SWAP, { waitUntil: 'networkidle' });
    const fig = figure(page, 1);
    await fig.getByRole('radio', { name: 'AWS Strands' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(fig.getByRole('radio', { name: 'Microsoft Agent Framework' })).toBeFocused();
    await expect(fig.getByRole('status')).toContainText('Microsoft Agent Framework');
  });

  test('the figures read correctly without JavaScript', async ({ browser }) => {
    noJavaScript();
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(SWAP);
    await expect(figure(page, 1).locator('.blog-rt-wire li')).toHaveCount(9);
    await expect(figure(page, 1).getByRole('status')).toContainText('Finished as a success');
    await expect(figure(page, 2)).toContainText('The availability is gone.');
    await context.close();
  });
});

test.describe('what changes when the runtime changes', () => {
  test('Figure 1 swaps the session factory and keeps the component', async ({ page }) => {
    await page.goto(CHANGES, { waitUntil: 'networkidle' });
    const fig = figure(page, 1);
    const component = fig.getByRole('region', { name: 'app.component.ts' });
    const before = await component.textContent();
    await fig.getByRole('radio', { name: 'AG-UI' }).click();
    await expect(fig.getByRole('region', { name: 'app.config.ts' })).toContainText("from '@threadplane/ag-ui'");
    await expect(fig.getByText('3 lines differ')).toBeVisible();
    expect(await component.textContent()).toBe(before);
  });

  test("Figure 2 answers the bridge's notice only under 'auto'", async ({ page }) => {
    await page.goto(CHANGES, { waitUntil: 'networkidle' });
    const fig = figure(page, 2);
    await expect(fig.getByRole('status')).toContainText('Observed, not answered');
    await fig.getByRole('radio', { name: "'auto'" }).click();
    await expect(fig.getByRole('status')).toContainText('Paused for approval');
    await expect(fig.locator('.blog-rt-evidence code')).toContainText('command: { resume: decision }');
  });

  test('the figures read correctly without JavaScript', async ({ browser }) => {
    noJavaScript();
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(CHANGES);
    await expect(figure(page, 1).locator('.blog-rt-line[data-changed]')).toHaveCount(5);
    await expect(figure(page, 2).getByRole('status')).toContainText('Observed, not answered');
    await context.close();
  });
});

test.describe('why do agent UI libraries require a runtime', () => {
  test('Figure 2 follows the key through each setup', async ({ page }) => {
    await page.goto(REQUIRED, { waitUntil: 'networkidle' });
    const fig = figure(page, 2);
    const request = fig.getByRole('region', { name: 'The request' });
    await expect(request).toContainText('x-api-key');
    await fig.getByRole('radio', { name: 'Straight to the deployment' }).click();
    await expect(request).toContainText('apiKey: null');
    await fig.getByRole('radio', { name: 'With a per-user token' }).click();
    await expect(fig.getByRole('region', { name: 'The session' })).toContainText('defaultHeaders');
  });

  test('the figures read correctly without JavaScript', async ({ browser }) => {
    noJavaScript();
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(REQUIRED);
    await expect(figure(page, 1).locator('.blog-rt-path')).toHaveCount(3);
    await expect(figure(page, 2).getByRole('region', { name: 'The request' })).toContainText('x-api-key');
    await context.close();
  });
});

/*
 * Each post downloads its own figure chunk and no other. Class names are
 * string literals in each figure's module, so they survive minification.
 */
const MARKERS = { [SWAP]: 'blog-rt-wire', [CHANGES]: 'blog-rt-line', [REQUIRED]: 'blog-rt-hops' } as const;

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

test.describe('runtime figure code loading', () => {
  test.skip(
    !process.env['BASE_URL'] && process.env['WEBSITE_E2E_MODE'] !== 'production',
    'Chunk splitting is a property of production output.',
  );

  for (const path of [SWAP, CHANGES, REQUIRED, '/blog/agent-ui-beyond-chat', '/docs']) {
    test(`${path} loads only its own runtime figures`, async ({ page }) => {
      const bodies = await scriptBodies(page, path);
      expect(bodies.length).toBeGreaterThan(0);
      for (const [post, marker] of Object.entries(MARKERS)) {
        expect(bodies.some((body) => body.includes(marker)), marker).toBe(post === path);
      }
    });
  }
});
