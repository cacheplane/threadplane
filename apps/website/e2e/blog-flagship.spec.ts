import { expect, test, type Page } from '@playwright/test';

const POST = '/blog/traces-vs-raw-message-history';

const figure = (page: Page, n: number) =>
  page.locator('figure.blog-figure', { has: page.locator(`figcaption b:text-is("Figure ${n}.")`) });

async function noSidewaysScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}

/**
 * Figure numbers whose content is wider than the figure. Figure bodies hide
 * overflow, so the page never scrolls sideways and the extra content is cut off.
 */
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

/** True when the second box sits below the first rather than beside it. */
function stacked(a: { y: number; height: number } | null, b: { y: number } | null) {
  return a !== null && b !== null && b.y >= a.y + a.height - 1;
}

test.describe('Traces flagship post', () => {
  for (const width of [320, 768, 1440]) {
    test(`shows all six figures with captions and no sideways scroll at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(POST);
      await expect(page.locator('figure.blog-figure')).toHaveCount(6);
      for (let n = 1; n <= 6; n += 1) {
        await figure(page, n).scrollIntoViewIfNeeded();
        await expect(figure(page, n)).toBeVisible();
        await expect(figure(page, n).locator('figcaption')).toContainText(`Figure ${n}.`);
      }
      expect(await noSidewaysScroll(page)).toBe(true);
      expect(await clippedFigures(page)).toEqual([]);
      if (width === 320) {
        const picker = figure(page, 3);
        expect(
          stacked(
            await picker.getByRole('group', { name: 'Friday', exact: true }).boundingBox(),
            await picker.getByRole('group', { name: 'With the picker' }).boundingBox(),
          ),
        ).toBe(true);
        const devices = figure(page, 6);
        expect(
          stacked(
            await devices.getByRole('region', { name: 'Laptop' }).boundingBox(),
            await devices.getByRole('region', { name: 'Phone' }).boundingBox(),
          ),
        ).toBe(true);
      }
    });
  }

  test('each figure answers its control with the scenario result', async ({ page }) => {
    // Figure code loads on demand after hydration; wait for it before clicking.
    await page.goto(POST, { waitUntil: 'networkidle' });

    const records = figure(page, 1);
    await records.getByRole('radio', { name: 'What we saved' }).click();
    await expect(records.locator('tbody tr[data-hidden="true"]')).toHaveCount(2);
    await expect(records.locator('.blog-records-call')).toHaveText(['c7', 'c7']);

    const retry = figure(page, 2);
    await retry.getByRole('button', { name: 'Play' }).click();
    await expect(retry.locator('.blog-trace-pin[data-visible="true"]')).toHaveCount(2, { timeout: 8000 });

    const picker = figure(page, 3);
    await picker.getByRole('button', { name: 'Portland, Maine (PWM)' }).click();
    await expect(picker.getByText('1 search · to=PWM after=18:00')).toBeVisible();
    await expect(picker.getByRole('button', { name: 'Approve flight to Portland, Maine (PWM)' })).toBeVisible();

    const server = figure(page, 5);
    await server.getByRole('radio', { name: 'Blank destination' }).click();
    await expect(server.locator('[data-field="kind"]')).toHaveText('choose-airport');
    await expect(server.locator('[data-field="searches"]')).toHaveText('0');

    const devices = figure(page, 6);
    await devices.getByRole('button', { name: 'Change destination to Maine' }).click();
    await devices.getByRole('button', { name: 'Approve flight to Portland, Oregon (PDX)' }).click();
    await expect(devices.locator('.blog-devices-server')).toContainText('offers v2 !== trip v3 → null');
    await expect(
      devices.getByText('Your trip changed. The laptop shows the new itinerary and asks again: F75 to Portland, Maine (PWM) at 7:30 pm.'),
    ).toBeVisible();
  });

  test('the figures read correctly without JavaScript', async ({ browser }) => {
    // Next dev streams the article into a hidden Suspense segment that only its
    // development script reveals; readers get the prerendered production page,
    // which this checks locally in production mode and post-deploy at BASE_URL.
    test.skip(
      !process.env['BASE_URL'] && process.env['WEBSITE_E2E_MODE'] !== 'production',
      'The no-JavaScript rendering contract requires production output.',
    );
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(POST);
    await expect(page.locator('figure.blog-figure figcaption')).toHaveCount(6);
    await expect(figure(page, 1).getByText('Find a flight to Portland after 6 pm.')).toBeVisible();
    await expect(figure(page, 1).getByRole('button', { name: 'Approve' })).toBeVisible();
    await expect(figure(page, 2).locator('.blog-trace-pin[data-visible="true"]')).toHaveCount(2);
    await expect(figure(page, 3).getByRole('button', { name: 'Portland, Oregon (PDX)' })).toBeVisible();
    await expect(figure(page, 4).getByText('18 of 20 passed; 2 searched too early (ambiguous trips)')).toBeVisible();
    await expect(figure(page, 5).locator('[data-field="kind"]')).toHaveText('invalid-input');
    await expect(figure(page, 5).locator('pre code')).toContainText('async function runSearch');
    await expect(figure(page, 6).getByRole('button', { name: 'Approve flight to Portland, Oregon (PDX)' })).toBeVisible();
    await context.close();
  });

  test('Play shows both access-log pins at once under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(POST, { waitUntil: 'networkidle' });
    const retry = figure(page, 2);
    await retry.getByRole('button', { name: 'Reset' }).click();
    await expect(retry.locator('.blog-trace-pin[data-visible="true"]')).toHaveCount(0);
    await retry.getByRole('button', { name: 'Play' }).click();
    await expect(retry.locator('.blog-trace-pin[data-visible="true"]')).toHaveCount(2, { timeout: 500 });
  });

  test('a hash link lands with its heading below the site header', async ({ page }) => {
    await page.goto(`${POST}#who-gets-to-set-the-destination`);
    const heading = page.getByRole('heading', { level: 2, name: 'Who gets to set the destination?' });
    await expect(heading).toBeInViewport();
    const headerBottom = await page.locator('header').first().evaluate((el) => el.getBoundingClientRect().bottom);
    await expect.poll(async () => (await heading.boundingBox())?.y ?? -1).toBeGreaterThanOrEqual(headerBottom);
  });
});

test('callouts keep the reading width and full figures span the article column', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/blog/build-a-streaming-chat-ui-in-angular-with-langgraph');
  const widths = await page.evaluate(() => {
    const prose = document.querySelector('.docs-prose');
    const width = (el: Element | null | undefined) => (el ? Math.round(el.getBoundingClientRect().width) : -1);
    return {
      paragraph: width(prose?.querySelector(':scope > p')),
      callout: width(prose?.querySelector(':scope > [data-mdx="callout"]')),
    };
  });
  expect(widths.callout).toBeGreaterThan(0);
  expect(widths.callout).toBe(widths.paragraph);

  await page.goto(POST);
  const full = await page.evaluate(() => {
    const prose = document.querySelector<HTMLElement>('.docs-prose');
    const wide = prose?.querySelector<HTMLElement>(':scope > .blog-figure[data-width="wide"]');
    if (!prose || !wide) return null;
    const copy = wide.cloneNode(true) as HTMLElement;
    copy.dataset.width = 'full';
    prose.append(copy);
    const style = getComputedStyle(prose);
    const column = prose.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return { full: Math.round(copy.getBoundingClientRect().width), wide: Math.round(wide.getBoundingClientRect().width), column: Math.round(column) };
  });
  expect(full).not.toBeNull();
  expect(full?.full).toBe(full?.column);
  expect(full?.full).toBeGreaterThan(full?.wide ?? Infinity);
});

test('a short post without figures keeps the rail and the covered Keep reading cards', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // A post from before the back-catalogue rewrite (which covers 2026-06-20 onwards), so it stays free of figures.
  await page.goto('/blog/build-a-streaming-chat-ui-in-angular-with-langgraph');
  await expect(page.locator('.blog-post-rail')).toBeVisible();
  await expect(page.locator('figure.blog-figure')).toHaveCount(0);
  const cards = page.locator('.post-end-card');
  await expect(cards).toHaveCount(3);
  for (const card of await cards.all()) await expect(card.locator('svg')).toHaveCount(1);
});
