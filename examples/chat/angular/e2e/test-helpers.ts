import { expect, type Locator, type Page, type Route } from '@playwright/test';

export function attachBrowserHygiene(page: Page): {
  consoleErrors: string[];
  failedRequests: string[];
} {
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (/PostHog|ERR_NAME_NOT_RESOLVED/i.test(text)) return;
    if (/409 \(Conflict\)/i.test(text)) return;
    consoleErrors.push(text);
  });
  page.on('pageerror', (err) => {
    consoleErrors.push(err.message);
  });
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText ?? '';
    const url = request.url();
    if (isBenignAbortedRequest(url, failure)) return;
    failedRequests.push(`${request.method()} ${url} ${failure}`.trim());
  });

  return { consoleErrors, failedRequests };
}

function isBenignAbortedRequest(url: string, failure: string): boolean {
  if (!/abort|ERR_ABORTED/i.test(failure)) return false;
  if (/runs\/stream/.test(url)) return true;
  return /fonts\.gstatic\.com\/s\/materialsymbolsoutlined\/.+\.woff2/.test(url);
}

export async function openDemo(page: Page, path = '/embed'): Promise<void> {
  // Clear same-origin storage without starting Angular twice. Navigating away
  // during the first app startup can abort lazy chunks and HMR component loads.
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

/**
 * Read the active thread id from the URL. URL is the source of truth
 * for the active thread post-URL-as-truth migration; bare-mode paths
 * (`/embed`, `/popup`, `/sidebar`) return `null`.
 *
 * Use this in place of `JSON.parse(localStorage.getItem(...)).threadId`,
 * which no longer exists.
 */
export async function activeThreadIdFromUrl(page: Page): Promise<string | null> {
  const url = new URL(page.url());
  const segments = url.pathname.split('/').filter(Boolean);
  return segments.length >= 2 ? segments[1] : null;
}

/**
 * Locate the chat-select trigger inside a toolbar field by its label.
 *
 * The toolbar's four dropdowns (Model, Effort, Gen UI, Theme) use the
 * @threadplane/angular/chat `chat-select` primitive — not native <select>. The trigger
 * is the button users click to open the popover.
 *
 * After PR #444 dropped the visible label text from the toolbar, the
 * fields are now identified by stable `data-field` attributes on the
 * `.demo-shell__field` wrapper. The label argument is mapped to the
 * matching attribute value so call sites stay unchanged.
 */
const LABEL_TO_FIELD: Record<string, string> = {
  Model: 'model',
  Effort: 'effort',
  'Gen UI': 'genui',
  Theme: 'theme',
};

function labelToFieldAttr(label: string): string {
  return LABEL_TO_FIELD[label] ?? label.toLowerCase().replace(/\s+/g, '');
}

export function toolbarSelect(page: Page, label: string): Locator {
  const field = labelToFieldAttr(label);
  return page
    .locator(`.demo-shell__field[data-field="${field}"]`)
    .locator('chat-select .chat-select__trigger');
}

/**
 * Open the named chat-select dropdown in the toolbar and click the option
 * whose visible label matches `option`. Replaces the previous
 * `selectOption({ label })` call against native <select> elements.
 *
 * Waits for the menu to be visible before clicking the option so the
 * click doesn't race the menu mount.
 */
export async function selectToolbarOption(
  page: Page,
  label: string,
  option: string
): Promise<void> {
  const trigger = toolbarSelect(page, label);
  await trigger.click();
  // chat-select renders its menu through the chat connected-overlay primitive
  // (body portal), so the menu is in .chat-overlay-container, not inside
  // <chat-select>. Only one select menu is open at a time in this flow.
  const menu = page.locator('.chat-overlay-container .chat-select__menu');
  await menu.waitFor({ state: 'visible' });
  const optionButton = menu
    .locator('.chat-select__option')
    .filter({ hasText: new RegExp(`^\\s*${escapeRegExp(option)}\\s*$`) });
  await optionButton.click();
  // Menu closes on selection; wait for that to avoid racing the next open.
  await menu.waitFor({ state: 'hidden' });
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function isVisible(locator: Locator): Promise<boolean> {
  try {
    return await locator.first().isVisible();
  } catch {
    return false;
  }
}

export async function openChatDevtools(page: Page): Promise<void> {
  const region = page.getByRole('region', { name: 'Chat devtools' });
  const launcher = page.getByRole('button', { name: 'Open chat devtools' });

  await expect
    .poll(
      async () => (await isVisible(region)) || (await isVisible(launcher)),
      {
        timeout: 5_000,
      }
    )
    .toBe(true);

  if (await isVisible(region)) return;

  await launcher.first().click();
  await expect(region).toBeVisible();
}

export async function closeChatDevtools(page: Page): Promise<void> {
  const region = page.getByRole('region', { name: 'Chat devtools' });
  const launcher = page.getByRole('button', { name: 'Open chat devtools' });

  await expect
    .poll(
      async () => (await isVisible(region)) || (await isVisible(launcher)),
      {
        timeout: 5_000,
      }
    )
    .toBe(true);

  if (!(await isVisible(region))) return;

  const close = page
    .locator('chat-debug')
    .getByRole('button', { name: 'Close' });
  await close.first().click();
  await expect(region).toHaveCount(0);
  await expect(launcher.first()).toBeVisible();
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
 * "Finalized" means `chat-message[data-role="assistant"][data-streaming="false"]`:
 * the chat composition wires `[streaming]` to the message delivery phase
 * on the latest assistant `<chat-message>`, so the attribute flips to `"false"`
 * once the agent stops loading and the markdown render has settled.
 *
 * Asserting on intermediate streaming-state DOM (partial `<ul>`, in-flight
 * code fences, etc.) is the source of e2e flake — always wait on this
 * attribute before counting or text-matching downstream of the assistant turn.
 */
export async function sendPromptAndWait(
  page: Page,
  prompt: string
): Promise<Locator> {
  await openDemo(page, '/embed');
  const input = messageInput(page);
  await input.fill(prompt);
  await sendButton(page).click();

  return waitForFinalAssistant(page);
}

/**
 * The fixture server's journal keeps its newest 1000 requests and drops the
 * oldest beyond that (aimock's default `journalMaxEntries`; the harness sets
 * none). At that size its length has stopped growing, so it no longer counts
 * anything.
 */
export const MODEL_JOURNAL_CAPACITY = 1000;

/**
 * The number of requests a journal listing stands for. Throws for a full
 * journal: "the count did not change" would then hold whatever happened.
 */
export function journalRequestCount(entries: unknown): number {
  if (!Array.isArray(entries)) throw new Error('The fixture server journal is not a list.');
  if (entries.length >= MODEL_JOURNAL_CAPACITY) {
    throw new Error(
      `The fixture server journal is full (${entries.length} entries), so it can no longer prove that a step `
      + 'asked no model anything. Start the fixture server with a larger journalMaxEntries.',
    );
  }
  return entries.length;
}

/**
 * How many requests the fixture server has answered since it started: every
 * call any graph node made to a model, title generation included. A spec
 * reads it before and after a step to prove the step asked no model anything.
 */
export async function modelRequestCount(): Promise<number> {
  const url = process.env['EXAMPLES_CHAT_AIMOCK_URL'];
  if (!url) {
    throw new Error(
      'EXAMPLES_CHAT_AIMOCK_URL is not set: the model request count needs the fixture server global-setup starts.',
    );
  }
  const response = await fetch(`${url}/__aimock/journal`, { signal: AbortSignal.timeout(5_000) });
  expect(response.ok).toBe(true);
  return journalRequestCount(await response.json());
}

/**
 * Send one more turn in the open conversation and wait for its answer to
 * finalize. `turn` is the 1-based position of that answer among the
 * assistant messages that carry something to show, so the wait cannot be
 * satisfied by an earlier turn's bubble.
 */
export async function sendTurnAndWait(page: Page, prompt: string, turn: number): Promise<void> {
  const users = page.locator('chat-message[data-role="user"]');
  await messageInput(page).fill(prompt);
  await sendButton(page).click();
  await expect(users).toHaveCount(turn, { timeout: 15_000 });
  await expect(users.nth(turn - 1)).toContainText(prompt);
  // The run is over when the composer offers Send again and no bubble streams.
  await expect(page.locator('chat-message[data-streaming="true"]')).toHaveCount(0, { timeout: 45_000 });
  await expect(page.getByRole('button', { name: 'Stop generating' })).toHaveCount(0, { timeout: 45_000 });
  await expect(sendButton(page)).toBeVisible({ timeout: 45_000 });
}
