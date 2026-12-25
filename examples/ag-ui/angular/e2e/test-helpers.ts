import { expect, type Locator, type Page, type Route } from '@playwright/test';
export { openChatDevtools, closeChatDevtools } from '@threadplane-internal/e2e-harness';

export function attachBrowserHygiene(page: Page): {
  consoleErrors: string[];
  failedRequests: string[];
} {
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (
      /PostHog|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION_RESET/i.test(text)
    )
      return;
    consoleErrors.push(text);
  });
  page.on('pageerror', (err) => {
    consoleErrors.push(err.message);
  });
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText ?? '';
    const url = request.url();
    if (/runs\/stream|\/agent/.test(url) && /abort|ERR_ABORTED/i.test(failure))
      return;
    failedRequests.push(`${request.method()} ${url} ${failure}`.trim());
  });

  return { consoleErrors, failedRequests };
}

export async function openDemo(page: Page, path = '/'): Promise<void> {
  // Reset storage on a blank document at the same origin. A second navigation
  // during app startup would abort the lazy mode's JavaScript request.
  const storageDocument = (route: Route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>Reset demo storage</title>',
  });
  await page.route(path, storageDocument, { times: 1 });
  try {
    await page.goto(path);
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
  } finally {
    await page.unroute(path, storageDocument);
  }
  await page.goto(path);
}

export function messageInput(page: Page): Locator {
  return page.getByRole('textbox', { name: /type a message|message|prompt/i });
}

export function sendButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Send message' });
}

export async function waitForFinalAssistant(page: Page): Promise<Locator> {
  const finalizedAssistant = page
    .locator('chat-message[data-role="assistant"][data-streaming="false"]')
    .last();
  await expect(finalizedAssistant).toBeAttached({ timeout: 45_000 });
  await expect
    .poll(
      async () => ((await finalizedAssistant.innerText()) ?? '').trim().length,
      {
        timeout: 30_000,
      }
    )
    .toBeGreaterThan(0);
  return finalizedAssistant;
}

/**
 * Send a user prompt and wait for the assistant bubble to finalize.
 *
 * "Finalized" means `chat-message[data-role="assistant"][data-streaming="false"]`.
 * The attribute reflects the message's authoritative delivery phase and flips
 * only when the session completes that message generation.
 *
 * Use this helper for final-state assertions. Tests that intentionally verify
 * progressive rendering should sample the streaming message directly.
 */
export async function sendPromptAndWait(
  page: Page,
  prompt: string
): Promise<Locator> {
  await openDemo(page, '/');
  const input = messageInput(page);
  await input.fill(prompt);
  await sendButton(page).click();

  return waitForFinalAssistant(page);
}
