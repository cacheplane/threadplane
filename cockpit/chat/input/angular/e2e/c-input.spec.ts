import { test, expect } from '@playwright/test';
import { submitAndWaitForResponse } from '@threadplane-internal/e2e-harness';

const PROMPT = 'Hello';

test('c-input: user message and AI response both render', async ({ page }) => {
  const bubble = await submitAndWaitForResponse(page, PROMPT);

  await expect(
    page.locator('chat-message[data-role="user"]').last(),
  ).toContainText(PROMPT);

  await expect(bubble).toContainText('chat-input demo');
});

test('c-input: chat-message-list renders both turns', async ({ page }) => {
  await submitAndWaitForResponse(page, PROMPT);

  // c-input uses raw ChatMessageListComponent primitives with projected
  // templates (per PR #466's fix). Regression coverage for that fix.
  await expect(page.locator('chat-message-list chat-message')).toHaveCount(2);
});

test('composer settings survive switching views and preserve the draft', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const input = page.locator('chat-input textarea');
  const settings = page.getByRole('button', { name: 'Composer', exact: true });
  const chat = page.getByRole('button', { name: 'Chat', exact: true });
  await input.fill('Unsent draft');
  await settings.click();
  await expect(page.locator('aside')).toContainText('Unsent');
  await page.getByLabel('Custom placeholder').fill('Try this');
  await page.getByLabel('Enter sends a message').uncheck();
  const disable = page.getByLabel('Disable message input');
  await disable.check();
  await chat.click();
  await expect(input).toBeDisabled();
  await expect(input).toHaveValue('Unsent draft');
  await settings.click();
  await disable.uncheck();
  await chat.click();
  await expect(input).toHaveAttribute('placeholder', 'Try this');
  await input.press('End');
  await input.press('Enter');
  await expect(input).toHaveValue('Unsent draft\n');
  await input.fill(PROMPT);
  await input.press('Control+Enter');
  await expect(page.locator('chat-message[data-role="assistant"]').last()).toContainText('chat-input demo');
});
