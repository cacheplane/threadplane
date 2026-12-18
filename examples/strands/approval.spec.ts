import { test, expect } from '@playwright/test';
for (const pagePath of ['/', '/react.html', '/angular.html']) {
  test(
    pagePath + ' restores the same proposal and declines once',
    async ({ page }) => {
      const posts: {
        threadId: string;
        resume: { payload: { approved: boolean } }[];
      }[] = [];
      page.on('request', (r) => {
        if (r.url().endsWith('/agent')) posts.push(r.postDataJSON());
      });
      await page.goto(pagePath);
      await page.getByRole('button', { name: 'Request meeting' }).click();
      await expect(page.getByRole('button', { name: 'Approve' })).toBeVisible();
      await page.reload();
      const decline = page.getByRole('button', { name: 'Decline' });
      await decline.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('status')).toHaveText('Declined');
      expect(posts).toHaveLength(2);
      expect(posts[1].threadId).toBe(posts[0].threadId);
      expect(posts[1].resume[0].payload.approved).toBe(false);
      expect(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth)
      ).toBe(true);
      await page.reload();
      await expect(page.getByRole('status')).toHaveText('Declined');
      expect(posts).toHaveLength(2);
    }
  );
}
test('reload during resume only looks for a receipt', async ({ page }) => {
  let posts = 0;
  await page.route('**/agent', async (route) => {
    posts++;
    if (!route.request().postDataJSON().resume?.length) return route.continue();
    await route.abort();
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Request meeting' }).click();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByRole('status')).toContainText('Outcome unknown');
  await page.reload();
  await expect(page.getByRole('status')).toContainText('Outcome unknown');
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  expect(posts).toBe(2);
});
test('lost response reconciles without posting again', async ({ page }) => {
  let posts = 0;
  await page.route('**/agent', async (route) => {
    posts++;
    if (!route.request().postDataJSON().resume?.length) return route.continue();
    await route.fetch();
    await route.abort();
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Request meeting' }).click();
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByRole('status')).toContainText('Outcome unknown');
  await page.getByRole('button', { name: 'Check receipt' }).click();
  await expect(page.getByRole('status')).toHaveText(
    /^(Booked|Slot unavailable)$/
  );
  expect(posts).toBe(2);
});
