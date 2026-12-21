import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Batch 6 of the blog back catalogue: the production and testing posts.
 * Each post shows its figures in order at three widths with nothing clipped,
 * answers its controls once hydrated, reads without JavaScript, and loads
 * only its own figure code.
 */
const POSTS = {
  rl: { path: '/blog/storage-for-reinforcement-learning', figures: 2, marker: 'blog-denominator' },
  production: { path: '/blog/agentic-ui-in-angular-production-patterns', figures: 2, marker: 'blog-failure-result' },
  subgraphs: { path: '/blog/langgraph-subgraphs-when-to-split', figures: 2, marker: 'blog-attribution' },
  fixtures: { path: '/blog/what-fixture-replay-cant-catch', figures: 2, marker: 'blog-midstream' },
  devtools: { path: '/blog/debugging-angular-agent-ui-ag-ui-devtools', figures: 1, marker: 'blog-endpoint' },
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

const pick = (fig: Locator, name: string | RegExp) => fig.getByRole('radio', { name }).click();

test.describe('production and testing posts: layout', () => {
  for (const [key, post] of Object.entries(POSTS)) {
    for (const width of [320, 768, 1440]) {
      test(`${key}: figures in order with nothing clipped at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(post.path);
        const numbers = await page.locator('figure.blog-figure figcaption b').allTextContents();
        expect(numbers).toEqual(Array.from({ length: post.figures }, (_, i) => `Figure ${i + 1}.`));
        await figure(page, post.figures).scrollIntoViewIfNeeded();
        expect(await clippedFigures(page)).toEqual([]);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
        ).toBe(true);
      });
    }
  }
});

// Figures load their code on demand after the page hydrates; a click before
// that lands on server-rendered markup with no handler yet.
test.describe('production and testing posts: figures', () => {
  test('storage post: the reward follows the export and the dates read', async ({ page }) => {
    await page.goto(POSTS.rl.path, { waitUntil: 'networkidle' });
    const clock = figure(page, 1);
    const reward = clock.getByRole('status').locator('b');
    await expect(reward).toHaveText('+1');
    await pick(clock, 'trips-v2 on day 10');
    await expect(reward).toHaveText('−1');
    await pick(clock, 'trips-v1, rebuilt on day 10');
    await pick(clock, 'Filing date only');
    await expect(reward).toHaveText('−1');
    await pick(clock, 'Receipt date only');
    await expect(reward).toHaveText('+1');

    const denominator = figure(page, 2);
    await pick(denominator, 'Out of every request');
    await expect(denominator.getByRole('region', { name: 'Always ask' })).toContainText(
      '60 of 100 requests ended in a booking without a complaint',
    );
  });

  test('production post: the run state and the failures', async ({ page }) => {
    await page.goto(POSTS.production.path, { waitUntil: 'networkidle' });
    const run = figure(page, 1);
    await expect(run.getByRole('radio', { name: /RUN_FINISHED/ })).toHaveAttribute('aria-checked', 'true');
    await pick(run, /on_interrupt/);
    await expect(run).toContainText('An approval card. The composer waits for your answer.');
    await run.getByRole('radio', { name: /on_interrupt/ }).press('ArrowUp');
    await expect(run.getByRole('radio', { name: /TOOL_CALL_END/ })).toBeFocused();

    const failures = figure(page, 2);
    await pick(failures, 'The stream closes mid-reply');
    await expect(failures).toContainText('Trying again could repeat it.');
    await expect(failures.locator('.blog-failure-button')).toHaveCount(0);
    await pick(failures, 'The server answers 401');
    await expect(failures).toContainText('Authentication failed. Check your credentials.');
  });

  test('subgraphs post: the stream and the attribution ladder', async ({ page }) => {
    await page.goto(POSTS.subgraphs.path, { waitUntil: 'networkidle' });
    const stream = figure(page, 1);
    await expect(stream.getByRole('radio', { name: /The stream closes/ })).toHaveAttribute('aria-checked', 'true');
    await pick(stream, /values\|research/);
    await expect(stream).toContainText('a namespaced event never ends it');
    await pick(stream, 'Child shares messages (a sketch)');

    const ladder = figure(page, 2);
    await pick(ladder, 'Two calls, nothing to tell them apart');
    await expect(ladder).toContainText('tools · no tool call');
  });

  test('fixture replay post: entry order and mid-stream checks', async ({ page }) => {
    await page.goto(POSTS.fixtures.path, { waitUntil: 'networkidle' });
    const order = figure(page, 1);
    await expect(order).toContainText('The run finishes after two model calls.');
    await pick(order, 'Swapped');
    await expect(order).toContainText('The run never finishes, and nothing errors.');
    await expect(order.locator('.blog-fixture-rounds li')).toHaveCount(3);

    const sampling = figure(page, 2);
    const verdict = sampling.locator('.blog-midstream-verdict');
    await expect(verdict).toHaveText('Passes');
    await pick(sampling, 'Assert on every frame');
    await expect(verdict).toHaveText('Fails at frame 3');
    await pick(sampling, 'Threadplane’s session');
    await expect(verdict).toHaveText('Passes');
  });

  test('DevTools post: the endpoint as written and with the fix', async ({ page }) => {
    await page.goto(POSTS.devtools.path, { waitUntil: 'networkidle' });
    const endpoint = figure(page, 1);
    await expect(endpoint).toContainText('run-never-terminated');
    await expect(endpoint).toContainText('No retry offered');
    await endpoint.getByRole('radio', { name: 'The endpoint as written' }).press('ArrowRight');
    await expect(endpoint.getByRole('radio', { name: 'With the fix' })).toHaveAttribute('aria-checked', 'true');
    await expect(endpoint).toContainText('No issues');
    await expect(endpoint).toContainText('Retry response');
  });
});

test.describe('production and testing posts: production output', () => {
  test.skip(
    !process.env['BASE_URL'] && process.env['WEBSITE_E2E_MODE'] !== 'production',
    'The no-JavaScript contract and chunk splitting are properties of production output.',
  );

  test('the figures read correctly without JavaScript', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();

    await page.goto(POSTS.rl.path);
    await expect(figure(page, 1).getByRole('status')).toContainText('+1');
    await expect(figure(page, 2)).toContainText('Hypothetical numbers: 100 requests per router');

    await page.goto(POSTS.production.path);
    await expect(figure(page, 1)).toContainText('An approval card. The composer waits for your answer.');
    await expect(figure(page, 2)).toContainText('Retry response');

    await page.goto(POSTS.subgraphs.path);
    await expect(figure(page, 1)).toContainText('research · complete · 1 message');
    await expect(figure(page, 2)).toContainText('itinerary · Itinerary LAX to JFK');

    await page.goto(POSTS.fixtures.path);
    await expect(figure(page, 1)).toContainText('The run finishes after two model calls.');
    await expect(figure(page, 2).locator('.blog-midstream-frames li')).toHaveCount(8);

    await page.goto(POSTS.devtools.path);
    await expect(figure(page, 1)).toContainText('Connection closed without RUN_FINISHED or RUN_ERROR');
    await context.close();
  });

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

  for (const [key, post] of Object.entries(POSTS)) {
    test(`${key}: loads only its own figure code`, async ({ page }) => {
      const bodies = await scriptBodies(page, post.path);
      for (const [other, { marker }] of Object.entries(POSTS)) {
        expect(bodies.some((body) => body.includes(marker)), `${key} loads ${other}`).toBe(other === key);
      }
    });
  }

  test('a plain post loads none of these figures', async ({ page }) => {
    const bodies = await scriptBodies(page, '/blog/agent-ui-beyond-chat');
    expect(bodies.length).toBeGreaterThan(0);
    for (const { marker } of Object.values(POSTS)) expect(bodies.some((body) => body.includes(marker))).toBe(false);
  });
});
