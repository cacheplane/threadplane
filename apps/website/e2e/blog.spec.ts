import { test, expect } from '@playwright/test';

test('the mobile architecture example is readable before and after replay', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/blog/build-a-streaming-chat-ui-in-angular-with-langgraph');
  const example = page.locator('.arch-flow-card');
  const last = example.locator('.arch-flow-log-message').last();
  await expect(last).toBeVisible();
  const consolePanel = example.locator('.arch-flow-console-panel');
  expect(await consolePanel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect((await last.boundingBox())?.width).toBeGreaterThan(180);
  await example.getByRole('button', { name: 'Replay' }).click();
  await expect(last).toBeHidden();
  await example.getByRole('button', { name: 'Show all' }).click();
  await expect(last).toBeVisible();
  await expect(example.locator('[data-role="assistant"].arch-flow-bubble')).toContainText('OnPush');
});

test.describe('Blog landing page', () => {
  test('renders brand header + tag filter + at least one post card', async ({
    page,
  }) => {
    await page.goto('/blog');

    await expect(
      page.getByRole('heading', {
        level: 1,
        name: /Notes from the flight deck/i,
      })
    ).toBeVisible();

    await page.locator('.blog-topic-picker summary').click();
    // The topic picker contains the "All" chip in active state.
    await expect(page.getByText('All', { exact: true })).toBeVisible();

    // At least one post link rendered
    await expect(page.locator('a[href^="/blog/"]').first()).toBeVisible();
  });

  test('every post card shows its cover art', async ({ page }) => {
    await page.goto('/blog');
    const cards = page.locator('.post-card');
    expect(await cards.count()).toBeGreaterThan(0);
    await expect(page.locator('.post-card .post-card-cover svg')).toHaveCount(await cards.count());
  });

  test('clicking a tag chip filters the list via ?tag=', async ({ page }) => {
    await page.goto('/blog');
    await page.locator('.blog-topic-picker summary').click();

    // Click the "tutorial" chip — assumes at least one post is tagged tutorial.
    await page
      .getByRole('link', { name: 'tutorial', exact: true })
      .first()
      .click();

    // URL reflects the filter
    await expect(page).toHaveURL(/[?&]tag=tutorial(&|$)/);

    // The active chip uses aria-current=page
    await expect(
      page.locator('[aria-current="page"]').filter({ hasText: 'tutorial' })
    ).toBeVisible();
  });

  test('unknown tag renders empty state with a view-all link', async ({
    page,
  }) => {
    await page.goto('/blog?tag=__no_such_tag__');

    await expect(page.getByText(/No posts tagged/i)).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'View all posts' })
    ).toBeVisible();
  });
});
