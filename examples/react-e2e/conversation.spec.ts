import { expect, test } from '@playwright/test';
import { checkLocalAnswer } from '../ag-ui/answer-ui.e2e';

const chat = process.env.REACT_EXAMPLE === 'chat';

if (!chat) {
  for (const optIn of [false, true]) {
    test(
      optIn
        ? 'the AG-UI demo keeps Answer UI controls local'
        : 'the AG-UI default shows code',
      async ({ page }) => {
        await checkLocalAnswer(
          page,
          page.getByRole('textbox', { name: 'Message' }),
          page.getByRole('button', { name: 'Send', exact: true }),
          optIn
        );
      }
    );
  }
}

test.beforeAll(async ({ request }) => {
  test.setTimeout(120_000);
  await expect
    .poll(
      async () => {
        const response = await request
          .get(`http://127.0.0.1:${chat ? 2024 : 8000}/ok`)
          .catch(() => null);
        return response?.ok();
      },
      { timeout: 90_000 }
    )
    .toBe(true);
});

test('streams a reply and continues the conversation', async ({
  page,
}, testInfo) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  const threads: string[] = [];
  page.on('request', (req) => {
    if (req.method() !== 'POST') return;
    const path = new URL(req.url()).pathname;
    if (path === '/agent') threads.push(req.postDataJSON().threadId);
    const run = path.match(/\/threads\/([^/]+)\/runs\/stream$/);
    if (run) threads.push(run[1]);
  });
  await page.goto('/');
  if (chat)
    await page.getByRole('button', { name: 'New', exact: true }).click();
  else
    await expect(
      page.getByRole('heading', { name: 'Where would you like to go?' })
    ).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('start.png') });
  const input = page.getByRole('textbox', { name: 'Message' });
  const send = page.getByRole('button', { name: 'Send', exact: true });
  // Persisted conversation titles can contain the same opening text.
  const transcript = chat
    ? page.getByRole('region', { name: 'Conversation messages', exact: true })
    : page;
  await input.fill('stream a long deterministic answer');
  await send.click();
  await expect(
    page.getByRole('button', { name: 'Stop', exact: true })
  ).toBeVisible();
  await expect(
    transcript.getByText('Streaming smoke response begins', { exact: false })
  ).toBeVisible();
  await expect(
    transcript.getByText('Final marker: complete.', { exact: false })
  ).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('desktop.png') });
  await page.setViewportSize({ width: 375, height: 760 });
  await input.fill('say hi briefly');
  await send.click();
  const reply = transcript.getByText('Hi! How can I help?', { exact: true });
  await expect(reply).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('mobile.png') });
  expect(threads).toHaveLength(2);
  expect(threads[0]).toBeTruthy();
  expect(threads[1]).toBe(threads[0]);
  if (chat) {
    await page.reload();
    await expect(reply).toBeVisible();
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true);
  expect(errors).toEqual([]);
});

test('recovers from an unavailable agent', async ({ page }) => {
  if (chat) {
    await page.route('**/api/threads/search', (route) => route.abort(), {
      times: 1,
    });
    await page.goto('/');
    await expect(page.getByRole('alert')).toContainText('Could not refresh');
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Refresh', exact: true })
    ).toBeEnabled();
  } else {
    await page.route('**/agent', (route) => route.fulfill({ status: 503 }), {
      times: 1,
    });
    await page.goto('/');
    await page.getByRole('textbox', { name: 'Message' }).fill('say hi briefly');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    // A failed request is not automatically replayed. The user can send again.
    await page.getByRole('textbox', { name: 'Message' }).fill('say hi briefly');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(
      page.getByText('Hi! How can I help?', { exact: true })
    ).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  }
});
