import { test, expect } from '@playwright/test';
import { submitAndWaitForResponse } from '@threadplane-internal/e2e-harness';

test('streaming: assistant text from the mocked LLM renders in the cockpit chat composition', async ({ page }) => {
  const bubble = await submitAndWaitForResponse(
    page,
    'Tell me one quick fact about Angular signals in two sentences.',
  );

  // The captured fixture's content (Angular signals fact) must reach the
  // rendered bubble. Proves: aimock served the streaming graph's LLM call,
  // ag-ui-langgraph routed back the AI message, the cockpit-ag-ui-streaming-angular
  // app rendered it via the chat composition, and the streaming-finalized
  // signal (data-streaming="false") settled.
  const finalText = await bubble.innerText();
  expect(finalText.toLowerCase()).toContain('signal');
});

test('streaming: editing a message replaces its turn on the server', async ({ page }) => {
  const users = page.locator('chat-message[data-role="human"], chat-message[data-role="user"]');
  const answers = page.locator('chat-message[data-role="assistant"][data-streaming="false"]');
  const input = page.getByRole('textbox', { name: /type a message/i });
  const send = async (text: string, count: number) => {
    await input.fill(text);
    await page.getByRole('button', { name: /send message/i }).click();
    await expect(answers).toHaveCount(count);
    await expect(answers.last()).toContainText(`Reply to ${text}`);
  };

  await page.goto('/');
  await send('Alpha', 1);
  await send('Beta', 2);

  // The message's controls are revealed on hover.
  await users.first().hover();
  await page.getByRole('button', { name: 'Edit message' }).first().click();
  const editor = page.getByRole('textbox', { name: 'Message text' });
  await editor.fill('Gamma');
  await editor.press('ControlOrMeta+Enter');

  // The server streams back the history it now holds. A server that appended
  // the edit would return Alpha and Beta with it.
  await expect(answers.last()).toContainText('Reply to Gamma');
  await expect(answers).toHaveCount(1);
  await expect(users).toHaveCount(1);
  await expect(users).toContainText('Gamma');
  await expect(page.getByText('Reply to Beta')).toHaveCount(0);
});

test('streaming: regenerating an answer replaces it on the server', async ({ page }) => {
  const users = page.locator('chat-message[data-role="human"], chat-message[data-role="user"]');
  const answers = page.locator('chat-message[data-role="assistant"][data-streaming="false"]');
  const input = page.getByRole('textbox', { name: /type a message/i });
  const send = async (text: string, count: number) => {
    await input.fill(text);
    await page.getByRole('button', { name: /send message/i }).click();
    await expect(answers).toHaveCount(count);
    await expect(answers.last()).toContainText(`Reply to ${text}`);
  };

  await page.goto('/');
  await send('Alpha', 1);
  await send('Beta', 2);

  // The run's event stream closes when the regenerated answer is complete.
  const finished = page.waitForEvent(
    'requestfinished',
    (request) => request.method() === 'POST'
  );
  await answers.last().hover();
  await page.getByRole('button', { name: 'Regenerate response' }).last().click();
  await finished;
  await send('Gamma', 3);

  // The server streams back the history it now holds. A server that ran the
  // regenerate on top of the old answer would return both answers to Beta.
  await expect(answers).toHaveCount(3);
  await expect(users).toHaveCount(3);
  await expect(page.getByText('Reply to Beta')).toHaveCount(1);
});
