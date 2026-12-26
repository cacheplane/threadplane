import { expect, test, type Page } from '@playwright/test';
import {
  apiRequests,
  choose,
  modelCalls,
  open,
  runs,
  send,
  sentModes,
  settled,
} from './support';

// The result as it is drawn. A screen reader's announcement repeats its words.
const drawn = (page: Page, text: string) =>
  page.locator('[data-primitive=text]').getByText(text);

// Regenerate restarts a turn from the checkpoint saved before its prompt and
// resends only the prompt's text. That checkpoint holds an earlier turn's
// format, or none, so the shell sends the preference as the run's metadata.
// The Angular example's prompts and recorded answers: see serve.mjs.
const ALERT = 'Set up a flight alert form for UA 328 to Denver.';
const SIMULATOR = 'What happens to my Denver connection if UA 328 leaves late?';
const QUOTED = 'Paste the source of a delay simulator block so I can read it.';

const delay = (page: Page) =>
  page.getByRole('slider', { name: 'Departure delay (minutes)' });
const source = (page: Page) =>
  page.locator('pre', { hasText: 'function Answer' });

/** Regenerate the newest answer and wait for the run it starts to end. */
async function regenerate(page: Page): Promise<void> {
  const started = runs(await apiRequests(page)).length;
  await page.getByRole('button', { name: 'Regenerate' }).last().click();
  await expect
    .poll(async () => runs(await apiRequests(page)).length)
    .toBe(started + 1);
  await settled(page);
}

async function expectSimulator(page: Page): Promise<void> {
  await expect(delay(page)).toHaveValue('20');
  await expect(drawn(page, 'Buffer at the gate: 10 min')).toBeVisible();
  await expect(source(page)).toHaveCount(0);
}

test('a regenerated Answer UI answer comes back as controls', async ({
  page,
}) => {
  await open(page);
  await choose(page, 'Answer UI');
  await send(page, SIMULATOR);
  await expect(delay(page)).toBeVisible();
  await settled(page);
  await expectSimulator(page);

  // No checkpoint before this prompt holds a format at all.
  const calls = await modelCalls(page);
  await regenerate(page);
  await expectSimulator(page);
  expect(sentModes(await apiRequests(page))).toEqual([
    'answer-ui',
    'answer-ui',
  ]);
  // One prompt, answered again by one model call.
  expect(await modelCalls(page)).toBe(calls + 1);
  await expect(page.getByText(SIMULATOR)).toHaveCount(1);

  // The new answer works, and the graph marked it: a reload restores it.
  await delay(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(drawn(page, 'Buffer at the gate: 5 min')).toBeVisible();
  await page.request.post('/__reset');
  await page.reload();
  await expectSimulator(page);
  expect(runs(await apiRequests(page))).toEqual([]);
});

test('it comes back as controls after a turn in another format', async ({
  page,
}) => {
  await open(page);
  await send(page, ALERT);
  await expect(
    page.getByRole('heading', { name: 'Flight alert' })
  ).toBeVisible();
  await settled(page);

  await choose(page, 'Answer UI');
  await send(page, SIMULATOR);
  await expect(delay(page)).toBeVisible();
  await settled(page);

  // The checkpoint before this prompt holds the first turn's format, A2UI.
  await regenerate(page);
  await expectSimulator(page);
  expect(sentModes(await apiRequests(page))).toEqual([
    'a2ui',
    'answer-ui',
    'answer-ui',
  ]);
  await expect(
    page.getByRole('textbox', { name: 'Flight number' })
  ).toHaveValue('UA 328');
});

test('a regenerated answer asked for in another format stays code', async ({
  page,
}) => {
  await open(page);
  await send(page, QUOTED);
  await expect(page.getByText('Here is the block as text.')).toBeVisible();
  await settled(page);
  await expect(source(page)).toBeVisible();

  await regenerate(page);
  expect(sentModes(await apiRequests(page))).toEqual(['a2ui', 'a2ui']);
  await expect(source(page)).toBeVisible();
  await expect(page.getByRole('slider')).toHaveCount(0);
  await expect(page.locator('.tp-answer-ui')).toHaveCount(0);
});
