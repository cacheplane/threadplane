import { expect, test, type Page } from '@playwright/test';

/** Batch 4 (Concepts): the four concept posts and their figures. */
const POSTS = {
  threadplane: '/blog/what-is-a-threadplane',
  durable: '/blog/durable-agent-interfaces',
  twoFrontends: '/blog/one-agent-backend-two-frontends',
  react: '/blog/react-langgraph-agent-ui',
} as const;

/** Class names only each post's figure code contains (string literals survive minification). */
const MARKERS = {
  threadplane: 'blog-own-layers',
  durable: 'blog-drop-row',
  twoFrontends: 'blog-screens-row',
  react: 'blog-observe-row',
} as const;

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

test.describe('concept posts', () => {
  for (const width of [320, 768, 1440]) {
    test(`show their figures in order with nothing clipped at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const path of Object.values(POSTS)) {
        await page.goto(path);
        const numbers = await page.locator('figure.blog-figure figcaption b').allTextContents();
        expect(numbers, path).toEqual(['Figure 1.', 'Figure 2.']);
        await figure(page, 2).scrollIntoViewIfNeeded();
        expect(await clippedFigures(page), path).toEqual([]);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
          path,
        ).toBe(true);
      }
    });
  }

  test('the React and Angular panes sit side by side on a wide screen and stack on a phone', async ({ page }) => {
    const panes = () =>
      figure(page, 2)
        .locator('.blog-side-by-side-pane')
        .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(POSTS.twoFrontends);
    const [react, angular] = await panes();
    expect(react).toBe(angular);
    await page.setViewportSize({ width: 320, height: 900 });
    const [top, below] = await panes();
    expect(below).toBeGreaterThan(top);
  });

  // Figures load their code on demand after the page hydrates; a click before
  // that lands on server-rendered markup with no handler yet.
  test('What is a threadplane: Figure 1 moves between pieces, Figure 2 lights the members', async ({ page }) => {
    await page.goto(POSTS.threadplane, { waitUntil: 'networkidle' });
    const own = figure(page, 1);
    await own.getByRole('radio', { name: 'Answers' }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(own.getByRole('radio', { name: 'Thread ID' })).toBeFocused();
    await expect(own.locator('.blog-own-layer[data-active] .blog-own-layer-name')).toHaveText(['Agent backend', 'Your app']);
    const contract = figure(page, 2);
    await contract.getByRole('radio', { name: 'Recover' }).click();
    await expect(contract.locator('.blog-code-hl')).toHaveCount(2);
    await expect(contract.locator('.blog-code-result-output')).toContainText('checkStatus() reads what happened');
  });

  test('Durable interfaces: a mid-run check settles without a second run', async ({ page }) => {
    await page.goto(POSTS.durable, { waitUntil: 'networkidle' });
    const fig = figure(page, 1);
    await fig.getByRole('button', { name: 'Check status' }).click();
    await expect(fig.locator('.blog-drop-answer')).toHaveText('Suggestion 2: Cannon Beach.');
    await expect(fig.locator('.blog-drop-answer')).toBeFocused();
    await expect(fig.locator('.blog-drop-runs')).toHaveText('Runs for this question: 1');
    await fig.getByRole('radio', { name: 'Run failed' }).click();
    await fig.getByRole('button', { name: 'Retry' }).click();
    await expect(fig.locator('.blog-drop-runs')).toHaveText('Runs for this question: 2');
  });

  test('Two frontends: React on thread 1 gets the second suggestion, and Angular sees it after a reload', async ({ page }) => {
    await page.goto(POSTS.twoFrontends, { waitUntil: 'networkidle' });
    const fig = figure(page, 1);
    const react = fig.getByRole('region', { name: 'React app' });
    const angular = fig.getByRole('region', { name: 'Angular app' });
    await react.getByRole('button', { name: 'Send' }).click();
    await expect(react.locator('.blog-screens-log li').last()).toHaveText('Suggestion 2: Cannon Beach.');
    await expect(react.locator('.blog-screens-log li').last()).toBeFocused();
    await expect(angular.locator('.blog-screens-log li')).toHaveCount(2);
    await angular.getByRole('button', { name: 'Load thread 1 again' }).click();
    await expect(angular.locator('.blog-screens-log li')).toHaveCount(4);
    await fig.getByRole('button', { name: 'Reset' }).click();
    await expect(react.getByRole('button', { name: 'Send' })).toBeVisible();
  });

  test('React agent UI: hiding the header mid-run leaves the run alone', async ({ page }) => {
    await page.goto(POSTS.react, { waitUntil: 'networkidle' });
    const fig = figure(page, 2);
    await fig.getByRole('button', { name: 'Send' }).click();
    await fig.getByRole('checkbox', { name: 'Show the header' }).uncheck();
    await expect(fig.locator('.blog-observe-header')).toHaveCount(0);
    await fig.getByRole('checkbox', { name: 'Show the header' }).check();
    await expect(fig.locator('.blog-observe-header')).toHaveText('Receiving a response');
    await expect(fig.locator('.blog-observe-facts')).toContainText('Runs started1');
    await fig.getByRole('button', { name: 'Finish the run' }).click();
    await expect(fig.locator('.blog-observe-messages li').last()).toHaveText('Suggestion 2: Cannon Beach.');
  });

  test('the figures read correctly without JavaScript', async ({ browser }) => {
    test.skip(
      !process.env['BASE_URL'] && process.env['WEBSITE_E2E_MODE'] !== 'production',
      'The no-JavaScript rendering contract requires production output.',
    );
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(POSTS.threadplane);
    await expect(figure(page, 1).locator('.blog-own-facts')).toContainText('Read back by load()');
    await expect(figure(page, 2).locator('pre')).toContainText('interface AgentSession');
    await page.goto(POSTS.durable);
    await expect(figure(page, 1).getByRole('button', { name: 'Check status' })).toBeVisible();
    await expect(figure(page, 2).getByRole('group', { name: 'Angular' })).toContainText('localStorage');
    await page.goto(POSTS.twoFrontends);
    await expect(figure(page, 1).getByRole('region', { name: 'Angular app' })).toContainText("Suggestion 1: Powell's Books.");
    await page.goto(POSTS.react);
    await expect(figure(page, 2).locator('.blog-observe-header')).toHaveText('Idle');
    await context.close();
  });
});

test.describe('concept posts load only their own figure code', () => {
  test.skip(
    !process.env['BASE_URL'] && process.env['WEBSITE_E2E_MODE'] !== 'production',
    'Chunk splitting is a property of production output.',
  );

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

  const loaded = (bodies: string[]) =>
    (Object.keys(MARKERS) as (keyof typeof MARKERS)[]).filter((key) => bodies.some((body) => body.includes(MARKERS[key])));

  for (const key of Object.keys(POSTS) as (keyof typeof POSTS)[]) {
    test(`${POSTS[key]} loads its figures and no other concept post's`, async ({ page }) => {
      expect(loaded(await scriptBodies(page, POSTS[key]))).toEqual([key]);
    });
  }

  for (const path of ['/blog/agent-ui-beyond-chat', '/docs']) {
    test(`${path} loads no concept figure code`, async ({ page }) => {
      const bodies = await scriptBodies(page, path);
      expect(bodies.length).toBeGreaterThan(0);
      expect(loaded(bodies)).toEqual([]);
    });
  }
});
