import { test, expect, type Locator, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Backend: aimock replays fixtures/decisions.json (chat model) and
// fixtures/decisions/*.json (decision model) into a real `langgraph dev`.
// The decision for prompts 1 and 2 is recorded; prompt 3 has no decision
// fixture, so the mock answers 404, the decision fails and every component is
// offered.

const WEATHER = 'What is the weather at SFO right now?';
const JOKE = 'Tell me a joke about pilots.';
const FLIGHT = 'Show the status of flight TP100.';

/** The component names, in the order the panel lists them. */
const CATALOG = ['weather_card', 'flight_status', 'departures_board', 'airport_info'] as const;
/** The graph's policy: `pick_many(answers, keep=0.5)`. */
const KEEP = 0.5;

/**
 * AIMOCK_MODE=record sends each prompt to the real models. Nothing recorded
 * exists yet and the real answers are not known, so a test then only drives
 * its run; every assertion applies in replay.
 */
const RECORDING = process.env['AIMOCK_MODE'] === 'record';
const TIMEOUT = RECORDING ? 120_000 : 30_000;
test.describe.configure({ timeout: RECORDING ? 240_000 : 60_000 });

interface RecordedAnswer {
  readonly name: string;
  readonly probability: number;
  readonly kept: boolean;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** True when the decision request's state (the conversation) ends with the user's `prompt`. */
function endsWithPrompt(state: unknown, prompt: string): boolean {
  const last = Array.isArray(state) ? state.at(-1) : undefined;
  return isObject(last) && last['role'] === 'user' && last['content'] === prompt;
}

/** The decision model's recorded answer for each component, for the request that ends with `prompt`. */
function recordedAnswers(prompt: string): RecordedAnswer[] {
  const file = resolve(__dirname, 'fixtures/decisions/recorded.json');
  if (!existsSync(file)) throw new Error(`${file} is missing: record prompts 1 and 2 (AIMOCK_MODE=record).`);
  const { decisions } = JSON.parse(readFileSync(file, 'utf8')) as {
    decisions: { match: { state: unknown }; response: { body: unknown } }[];
  };
  const entries = decisions.filter((decision) => endsWithPrompt(decision.match.state, prompt));
  if (entries.length === 0) throw new Error(`No recorded decision ends with "${prompt}": record it again.`);
  if (entries.length > 1) {
    throw new Error(`${entries.length} recorded decisions end with "${prompt}": remove the duplicate recording or record it again.`);
  }
  const [entry] = entries;
  const answers = isObject(entry.response.body) ? entry.response.body['answers'] : undefined;
  return CATALOG.map((name) => {
    const answer = isObject(answers) ? answers[name] : undefined;
    const probability = isObject(answer) ? answer['noul'] : undefined;
    if (typeof probability !== 'number') throw new Error(`The recorded decision for "${prompt}" has no answer for ${name}.`);
    return { name, probability, kept: probability >= KEEP };
  });
}

const percent = (probability: number) => `${Math.round(probability * 100)}%`;
const exactly = (text: string) => new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);

const offeredPanel = (page: Page) => page.getByRole('region', { name: 'Offered components' });

/** One row per catalog name: its name, its probability (or a dash) and whether it was offered. */
async function expectRows(page: Page, rows: readonly { name: string; probability?: number; offered: boolean }[]) {
  const items = offeredPanel(page).getByRole('listitem');
  await expect(items).toHaveCount(rows.length);
  for (const [index, row] of rows.entries()) {
    const probability = row.probability === undefined ? '—' : percent(row.probability);
    await expect(items.nth(index)).toHaveText(
      new RegExp(`^\\s*${row.name}\\s*${probability}\\s*${row.offered ? 'Offered' : 'Held back'}\\s*$`),
    );
  }
}

/** Sends `prompt` on a new conversation and waits until the run has finished and the composer is usable again. */
async function sendAndSettle(page: Page, prompt: string): Promise<void> {
  await page.goto('/');
  const input = page.getByRole('textbox', { name: /message|prompt/i });
  await input.fill(prompt);
  await page.getByRole('button', { name: /send message/i }).click();
  // The decision record is written before the chat model runs; once it is
  // shown, "Ready." can only mean the run is over.
  await expect(offeredPanel(page).getByText(/Send a message to see/)).toHaveCount(0, { timeout: TIMEOUT });
  await expect(page.getByText('Ready.', { exact: true })).toBeVisible({ timeout: TIMEOUT });
  await expect(page.getByRole('button', { name: 'New conversation' })).toBeEnabled();
  await expect(input).toBeEditable();
}

/** In record mode, drives the run and returns true: the test stops there. */
async function recordOnly(page: Page, prompt: string): Promise<boolean> {
  if (!RECORDING) return false;
  await sendAndSettle(page, prompt);
  return true;
}

/** The tool names each chat-model request for `prompt` carried, from the mock server's journal. */
async function toolsSentWith(prompt: string): Promise<string[][]> {
  const url = process.env['DECISIONS_AIMOCK_URL'];
  if (!url) throw new Error('Global setup must expose the local aimock journal URL');
  const response = await fetch(`${url}/__aimock/journal`, { signal: AbortSignal.timeout(5_000) });
  expect(response.ok).toBe(true);
  const entries = (await response.json()) as {
    body?: { messages?: { role: string; content: unknown }[]; tools?: { function?: { name?: string } }[] };
  }[];
  return entries
    .filter((entry) => entry.body?.messages?.some((message) => message.role === 'user' && message.content === prompt))
    .map((entry) => (entry.body?.tools ?? []).map((tool) => tool.function?.name ?? '').sort());
}

async function expectToolsSent(prompt: string, offered: readonly string[]) {
  const requests = await toolsSentWith(prompt);
  expect(requests.length).toBeGreaterThan(0);
  for (const tools of requests) expect(tools).toEqual([...offered].sort());
}

const transcript = (page: Page): Locator => page.locator('chat');

test('offers the components the decision model keeps', async ({ page }) => {
  if (await recordOnly(page, WEATHER)) return;
  const answers = recordedAnswers(WEATHER);
  const kept = answers.filter((answer) => answer.kept).map((answer) => answer.name);
  expect(kept, 'weather_card must be kept for this prompt: re-record it or change the prompt').toContain('weather_card');
  expect(kept.length, 'at least one component must be held back for this prompt: re-record it or change the prompt')
    .toBeLessThan(CATALOG.length);

  await sendAndSettle(page, WEATHER);
  await expect(transcript(page).locator('[data-component="weather_card"]')).toBeVisible();
  await expectRows(page, answers.map(({ name, probability, kept: offered }) => ({ name, probability, offered })));
  await expectToolsSent(WEATHER, kept);

  await page.getByRole('button', { name: /open chat devtools/i }).click();
  const devtools = page.getByRole('region', { name: 'Chat devtools' });
  await devtools.getByRole('tab', { name: 'Decisions' }).click();
  const record = devtools.locator('.decisions__row').filter({ hasText: 'choose-components' });
  await expect(record).toHaveCount(1);
  await expect(record.locator('.decisions__status')).toHaveText('acted');
});

test('offers everything when nothing is a confident match', async ({ page }) => {
  if (await recordOnly(page, JOKE)) return;
  const answers = recordedAnswers(JOKE);
  expect(
    answers.filter((answer) => answer.kept).map((answer) => answer.name),
    'no component may be kept for this prompt: re-record it or change the prompt',
  ).toEqual([]);

  await sendAndSettle(page, JOKE);
  await expect(offeredPanel(page).getByText(
    exactly('No component was a confident match, so every component was offered.'),
  )).toBeVisible();
  await expectRows(page, answers.map(({ name, probability }) => ({ name, probability, offered: true })));
  await expect(
    page.locator('chat-message[data-role="assistant"][data-streaming="false"]').last(),
  ).toHaveText(/\S/);
  await expect(transcript(page).locator('[data-component]')).toHaveCount(0);
  await expectToolsSent(JOKE, CATALOG);
});

test('fails open when the decision model cannot be reached', async ({ page }) => {
  if (await recordOnly(page, FLIGHT)) return;
  await sendAndSettle(page, FLIGHT);
  await expect(offeredPanel(page).getByText(
    exactly('The decision failed (error), so every component was offered.'),
  )).toBeVisible();
  await expectRows(page, CATALOG.map((name) => ({ name, offered: true })));
  const card = transcript(page).locator('[data-component="flight_status"]');
  await expect(card).toBeVisible();
  await expect(card).toContainText('TP100');
  await expect(page.getByText('Response failed. Try again.')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expectToolsSent(FLIGHT, CATALOG);
});

for (const viewport of [{ width: 1024, height: 768 }, { width: 375, height: 812 }]) {
  test(`the header buttons are not covered at ${viewport.width}px`, async ({ page }) => {
    test.skip(RECORDING, 'sends no prompt');
    await page.setViewportSize(viewport);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Open chat devtools' })).toBeVisible();
    // Each visible header button must own its full width, inside the viewport.
    const covered = await page.locator('.ex-header button:visible').evaluateAll((buttons) =>
      buttons.flatMap((button) => {
        const box = button.getBoundingClientRect();
        const owns = [0.1, 0.5, 0.9].every((at) =>
          button.contains(document.elementFromPoint(box.left + box.width * at, box.top + box.height / 2)));
        return owns ? [] : [button.getAttribute('aria-label') ?? button.textContent?.trim()];
      }));
    expect(covered).toEqual([]);

    await page.getByRole('button', { name: 'Open chat devtools' }).click();
    await expect(page.getByRole('region', { name: 'Chat devtools' })).toBeVisible();
  });
}
