import { expect, type Locator, type Page } from '@playwright/test';

/** Both demo shells use the same replay and an ordinary, unverified bridge. */
export async function checkLocalAnswer(
  page: Page,
  input: Locator,
  send: Locator,
  optIn: boolean
) {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (
      request.method() === 'POST' &&
      new URL(request.url()).pathname === '/agent'
    ) {
      requests.push(request.postData() ?? '');
    }
  });
  await page.goto(optIn ? '/?genui=answer-ui' : '/');
  await input.fill('How many wheels do six bicycles need?');
  await send.click();
  await expect(
    page.getByText('Six bicycles need twelve wheels.')
  ).toBeVisible();
  const slider = page.getByRole('slider', { name: 'Bicycles' });
  if (!optIn) {
    await expect(
      page.locator('pre').filter({ hasText: 'function Answer()' })
    ).toBeVisible();
    await expect(slider).toHaveCount(0);
    return;
  }
  await expect(slider).toHaveValue('6', { timeout: 20_000 });
  const wheels = page.locator('[data-primitive="metric"]');
  await expect(wheels).toContainText('12');
  await slider.press('ArrowRight');
  await expect(wheels).toContainText('14');
  expect(requests).toHaveLength(1);
  await input.fill('say hi briefly');
  await send.click();
  await expect(
    page.getByText('Hi! How can I help?', { exact: true })
  ).toBeVisible();
  expect(requests).toHaveLength(2);
  for (const raw of requests) {
    expect(JSON.parse(raw).forwardedProps?.gen_ui_mode).toBe('answer-ui');
    expect(raw).not.toMatch(
      /threadplane_answer_ui|answer_ui_(settings|rendered)|untrusted_controls/
    );
  }
}
