import { expect, test } from '@playwright/test';

for (const framework of ['angular', 'react']) {
  test(
    framework + ' restores both pauses and verifies the edited meeting',
    async ({ page }) => {
      const posts: {
        threadId: string;
        resume?: {
          payload: {
            action?: { surfaceId: string };
            approved?: boolean;
          };
        }[];
      }[] = [];
      page.on('request', (r) => {
        if (r.url().endsWith('/guest-agent')) posts.push(r.postDataJSON());
      });
      await page.goto('/guest-' + framework + '.html');
      await page.getByRole('button', { name: 'Request form' }).click();
      const input = page.getByRole('textbox', { name: 'Guest' });
      await expect(input).toBeVisible();
      await page.reload();
      const save = page.getByRole('button', { name: 'Request approval' });
      await expect(save).toBeDisabled();
      await expect(input).toBeVisible();
      expect(
        await input.evaluate((el) => getComputedStyle(el).borderTopWidth)
      ).not.toBe('0px');
      expect(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth)
      ).toBe(true);
      await input.fill('X'.repeat(81));
      await save.click();
      await expect(page.getByRole('status')).toContainText('1 to 80');
      expect(posts).toHaveLength(1);
      await input.fill('Ada');
      await page
        .getByRole('textbox', { name: 'Meeting title' })
        .fill('Research');
      const time = page.getByRole('textbox', { name: 'Tuesday start' });
      await time.fill('24:15');
      await save.click();
      await expect(page.getByRole('status')).toContainText('24-hour time');
      expect(posts).toHaveLength(1);
      await time.fill('14:30');
      await expect(save).toBeEnabled();
      await save.click();
      const status = page.getByRole('status');
      await expect(status).toHaveText(
        'Review · Research · Tuesday 14:30 · Ada'
      );
      await page.reload();
      await expect(status).toHaveText(
        'Review · Research · Tuesday 14:30 · Ada'
      );
      expect(posts).toHaveLength(2);
      const surfaceId = posts[1].resume?.[0].payload.action?.surfaceId;
      expect(surfaceId).toBeTruthy();
      const before = await page.request.get(
        '/guest-receipt/' + posts[0].threadId + '/' + surfaceId
      );
      expect(before.status()).toBe(404);
      const approve = framework === 'angular';
      await page
        .getByRole('button', {
          name: approve ? 'Approve' : 'Decline',
          exact: true,
        })
        .click();
      const result =
        (approve ? 'Approved' : 'Declined') +
        ' · Research · Tuesday 14:30 · Ada';
      await expect(status).toHaveText(result);
      await page.reload();
      await expect(status).toHaveText(result);
      expect(posts).toHaveLength(3);
      expect(posts[2].threadId).toBe(posts[0].threadId);
      expect(posts[2].resume?.[0].payload).toMatchObject({ approved: approve });
      expect(posts[1].threadId).toBe(posts[0].threadId);
      expect(posts[1].resume?.[0].payload).toMatchObject({
        version: '1.0',
        action: {
          name: 'requestApproval',
          sourceComponentId: 'request',
          context: { guest: 'Ada', title: 'Research', time: '14:30' },
        },
      });
      expect(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth)
      ).toBe(true);
    }
  );
}

test('a lost receipt never claims success or resubmits the form', async ({
  page,
}) => {
  let writes = 0;
  await page.route('**/guest-agent', async (route) => {
    if (route.request().postDataJSON().resume?.length) writes++;
    await route.continue();
  });
  await page.route('**/guest-receipt/**', (route) => route.abort());
  await page.goto('/guest-react.html');
  await page.getByRole('button', { name: 'Request form' }).click();
  await page.getByRole('textbox', { name: 'Guest' }).fill('Grace');
  await page.getByRole('button', { name: 'Request approval' }).click();
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Outcome unknown');
  await page.unroute('**/guest-receipt/**');
  await page.getByRole('button', { name: 'Check receipt' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Approved · Design review · Tuesday 10:00 · Grace'
  );
  expect(writes).toBe(2);
});

test('a different guest on the same receipt cannot confirm the submitted action', async ({
  page,
}) => {
  await page.route('**/guest-receipt/**', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), guest: 'Other guest' },
    });
  });
  await page.goto('/guest-angular.html');
  await page.getByRole('button', { name: 'Request form' }).click();
  await page.getByRole('textbox', { name: 'Guest' }).fill('Lin');
  await page.getByRole('button', { name: 'Request approval' }).click();
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Outcome unknown');
  await page.unroute('**/guest-receipt/**');
  await page.reload();
  await expect(page.getByRole('status')).toHaveText(
    'Approved · Design review · Tuesday 10:00 · Lin'
  );
});
