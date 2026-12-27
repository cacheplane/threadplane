import { test, expect, type Locator, type Page } from '@playwright/test';
import {
  activeThreadIdFromUrl,
  openDemo,
  selectToolbarOption,
  sendTurnAndWait,
  toolbarSelect,
} from './test-helpers';

// Regenerate restarts a turn from the checkpoint saved before its prompt and
// resends only the prompt's text. That checkpoint holds an earlier turn's
// Gen UI mode, or none, so the shell sends the preference as that run's metadata.
// Fixtures: fixtures/generative-ui.json.
const ALERT_PROMPT = 'Set up a flight alert form for UA 328 to Denver.';
const SIMULATOR_PROMPT = 'What happens to my Denver connection if UA 328 leaves late?';
const QUOTED_PROMPT = 'Paste the source of a delay simulator block so I can read it.';

const DELAY = 'Departure delay (minutes)';

// The result as it is drawn. A screen reader's announcement repeats its words.
const drawn = (within: Locator, text: string) =>
  within.locator('[data-primitive=text]').getByText(text);

interface SavedMessage {
  readonly type?: string;
  readonly additional_kwargs?: Record<string, unknown>;
}

/** The newest assistant message in the thread's saved state. */
async function lastAnswer(page: Page): Promise<SavedMessage | undefined> {
  const threadId = await activeThreadIdFromUrl(page);
  expect(threadId).toBeTruthy();
  const state = await fetch(`http://localhost:2024/threads/${threadId}/state`).then((response) =>
    response.json() as Promise<{ values?: { messages?: SavedMessage[] }; next?: unknown[] }>,
  );
  expect(state.next ?? []).toEqual([]);
  return (state.values?.messages ?? []).filter((message) => message.type === 'ai').at(-1);
}

/** Click Regenerate on `answer` and wait for the bubble that replaces it. */
async function regenerate(page: Page, answer: Locator): Promise<void> {
  await expect(answer).toHaveCount(1);
  // The exact bubble that existed before the click: the wait below cannot be
  // satisfied by the answer that is being replaced.
  const original = await answer.elementHandle();
  if (!original) throw new Error('Expected a finished answer before regenerate');
  await answer.getByRole('button', { name: 'Regenerate response' }).click();
  await expect.poll(() => original.evaluate((element) => element.isConnected), { timeout: 45_000 }).toBe(false);
  await expect(page.locator('chat-message[data-streaming="true"]')).toHaveCount(0, { timeout: 45_000 });
  await expect(page.getByRole('button', { name: 'Stop generating' })).toHaveCount(0, { timeout: 45_000 });
  await expect(answer).toHaveCount(1, { timeout: 45_000 });
}

async function expectSimulator(simulator: Locator): Promise<void> {
  await expect(simulator.getByRole('slider', { name: DELAY })).toHaveValue('20', { timeout: 30_000 });
  await expect(drawn(simulator, 'Buffer at the gate: 10 min')).toBeVisible();
  await expect(simulator.locator('pre')).toHaveCount(0);
  await expect(simulator).not.toContainText('function Answer');
}

test('regenerate: an Answer UI answer comes back as controls, on a first turn', async ({ page }) => {
  // Two turns and a reload. The waits below hold only within a longer budget than the default.
  test.setTimeout(120_000);
  await openDemo(page, '/embed');
  await selectToolbarOption(page, 'Gen UI', 'Answer UI');
  await sendTurnAndWait(page, SIMULATOR_PROMPT, 1);
  const simulator = page.locator('chat-message[data-role="assistant"]').filter({ hasText: 'UA 328 is scheduled into Denver' });
  await expectSimulator(simulator);

  // No checkpoint before this prompt holds a mode at all.
  await regenerate(page, simulator);
  await expectSimulator(simulator);
  await expect(page.locator('chat-message[data-role="user"]')).toHaveCount(1);
  // The graph produced the new answer in Answer UI mode and says so.
  expect((await lastAnswer(page))?.additional_kwargs?.['generative_ui_format']).toBe('answer-ui');

  // The regenerated answer still works, and is restored as controls.
  const delay = simulator.getByRole('slider', { name: DELAY });
  await delay.focus();
  await page.keyboard.press('ArrowRight');
  await expect(drawn(simulator, 'Buffer at the gate: 5 min')).toBeVisible();
  await page.reload();
  await expectSimulator(simulator);
});

test('regenerate: an Answer UI answer comes back as controls after a turn in another format', async ({ page }) => {
  test.setTimeout(120_000);
  await openDemo(page, '/embed');
  await expect(toolbarSelect(page, 'Gen UI')).toHaveText(/A2UI/);
  await sendTurnAndWait(page, ALERT_PROMPT, 1);
  const alert = page.locator('chat-message[data-role="assistant"]')
    .filter({ has: page.locator('.a2ui-surface[data-surface-id="flight-alert"]') });
  await expect(alert.getByRole('textbox', { name: 'Flight number' })).toHaveValue('UA 328', { timeout: 45_000 });

  await selectToolbarOption(page, 'Gen UI', 'Answer UI');
  await sendTurnAndWait(page, SIMULATOR_PROMPT, 2);
  const simulator = page.locator('chat-message[data-role="assistant"]').filter({ hasText: 'UA 328 is scheduled into Denver' });
  await expectSimulator(simulator);

  // The checkpoint before this prompt holds the first turn's mode, A2UI.
  await regenerate(page, simulator);
  await expectSimulator(simulator);
  expect((await lastAnswer(page))?.additional_kwargs?.['generative_ui_format']).toBe('answer-ui');
  // The earlier answer is what it was.
  await expect(alert.getByRole('textbox', { name: 'Flight number' })).toHaveValue('UA 328');
  await expect(page.locator('chat-message[data-role="user"]')).toHaveCount(2);
});

test('regenerate: an answer asked for in another format stays code', async ({ page }) => {
  await openDemo(page, '/embed');
  await expect(toolbarSelect(page, 'Gen UI')).toHaveText(/A2UI/);
  await sendTurnAndWait(page, QUOTED_PROMPT, 1);
  const answer = page.locator('chat-message[data-role="assistant"]').filter({ hasText: 'Here is the block as text.' });
  await expect(answer.locator('pre')).toContainText('function Answer()', { timeout: 30_000 });

  // Regenerated in the A2UI preference: nothing authorizes the fence.
  await regenerate(page, answer);
  await expect(answer.locator('pre')).toContainText('function Answer()', { timeout: 30_000 });
  await expect(answer.getByRole('slider')).toHaveCount(0);
  await expect(page.locator('.tp-answer-ui')).toHaveCount(0);
  expect((await lastAnswer(page))?.additional_kwargs?.['generative_ui_format']).toBeUndefined();
});
