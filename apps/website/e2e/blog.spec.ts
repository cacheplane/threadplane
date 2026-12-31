import { covers, test, expect } from './fixtures/website-test';

test.describe('Blog landing page', () => {
  const coverArt = 'every post card shows its cover art';
  const tagFilter = 'clicking a tag chip filters the list via ?tag=';
  test('renders brand header + tag filter + at least one post card', covers(coverArt, tagFilter), async ({
    page,
  }) => {
    await page.goto('/blog');
    await test.step(coverArt, async () => {
      const cards = page.locator('.post-card');
      expect(await cards.count()).toBeGreaterThan(0);
      await expect(page.locator('.post-card .post-card-cover svg')).toHaveCount(await cards.count());
    });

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

    await test.step(tagFilter, async () => {
      await page
        .getByRole('link', { name: 'tutorial', exact: true })
        .first()
        .click();
      await expect(page).toHaveURL(/[?&]tag=tutorial(&|$)/);
      await expect(
        page.locator('[aria-current="page"]').filter({ hasText: 'tutorial' })
      ).toBeVisible();
    });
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
