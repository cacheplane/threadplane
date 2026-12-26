import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  apiRequests,
  choose,
  modelCalls,
  open,
  runs,
  send,
  settled,
} from './support';

// The Angular example's prompts and recorded answers: see serve.mjs.
const TRIP =
  'Give me two quick road trip calculators: fuel cost and drive time.';
const BROKEN = 'Show the road trip fuel calculator with the tip splitter.';
const SLIP = 'Give me three road trip calculators: fuel, time and snacks.';

// The result as it is drawn. A screen reader's announcement repeats its words.
const shown = (within: Page | Locator, text: string) =>
  within.locator('[data-primitive=text]').getByText(text);

const miles = (page: Page) =>
  page.getByRole('slider', { name: 'Trip distance (miles)' });
const speed = (page: Page) =>
  page.getByRole('slider', { name: 'Average speed (mph)' });

async function lifetime(page: Page): Promise<{ activeStream: boolean }> {
  return (await page.request.get('/__lifetime')).json();
}

test('two calculators in one answer keep separate state', async ({ page }) => {
  await open(page);
  await choose(page, 'Answer UI');

  // Hold the stream once both blocks have arrived but before the run ends.
  // (The graph streams content blocks, so match the event, not its text.)
  await page.request.post('/__hold/stream', {
    data: { afterPattern: 'Both use example numbers' },
  });
  await send(page, TRIP);
  await expect.poll(async () => (await lifetime(page)).activeStream).toBe(true);
  await expect(
    page.getByRole('button', { name: 'Stop', exact: true })
  ).toBeVisible();

  // Both work while the answer is still streaming.
  await expect(miles(page)).toHaveValue('300');
  await expect(speed(page)).toHaveValue('60');
  await expect(shown(page, 'Fuel cost: $40.00')).toBeVisible();
  await expect(shown(page, 'Drive time: 5.0 hours')).toBeVisible();

  await miles(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(miles(page)).toHaveValue('350');
  await expect(shown(page, 'Fuel cost: $46.67')).toBeVisible();
  // The other calculator did not move.
  await expect(speed(page)).toHaveValue('60');
  await expect(shown(page, 'Drive time: 5.0 hours')).toBeVisible();

  await speed(page).focus();
  await page.keyboard.press('End');
  await expect(speed(page)).toHaveValue('80');
  await expect(shown(page, 'Drive time: 3.8 hours')).toBeVisible();
  await expect(miles(page)).toHaveValue('350');
  await expect(shown(page, 'Fuel cost: $46.67')).toBeVisible();

  // Finishing the answer keeps what the person set.
  expect((await lifetime(page)).activeStream).toBe(true);
  await page.request.post('/__release');
  await settled(page);
  await expect(miles(page)).toHaveValue('350');
  await expect(speed(page)).toHaveValue('80');
  await expect(shown(page, 'Fuel cost: $46.67')).toBeVisible();
  await expect(shown(page, 'Drive time: 3.8 hours')).toBeVisible();
  expect(runs(await apiRequests(page))).toHaveLength(1);

  // Copy takes the prose and leaves the programs behind.
  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('Here are two quick calculators for the drive.');
  expect(copied).toContain('Fuel is usually the smaller surprise.');
  expect(copied).toContain('Add your own stops to the drive time.');
  expect(copied).not.toContain('useState');
  expect(copied).not.toContain('answer-ui-v1');

  // Reload restores the authored defaults, with no run and no model call.
  const served = await modelCalls(page);
  await page.request.post('/__reset');
  await page.reload();
  await expect(miles(page)).toHaveValue('300');
  await expect(speed(page)).toHaveValue('60');
  await expect(shown(page, 'Fuel cost: $40.00')).toBeVisible();
  await expect(shown(page, 'Drive time: 5.0 hours')).toBeVisible();
  expect(runs(await apiRequests(page))).toEqual([]);
  expect(await modelCalls(page)).toBe(served);
});

test('a broken second block leaves the first one working', async ({ page }) => {
  await open(page);
  await choose(page, 'Answer UI');
  await send(page, BROKEN);
  await expect(
    page.getByText('Use the fuel calculator while the splitter is being fixed.')
  ).toBeVisible();
  await settled(page);

  // The rejected block says so and draws no control.
  await expect(
    page.getByText('This interactive block is unavailable.')
  ).toBeVisible();
  await expect(page.getByRole('slider')).toHaveCount(1);
  await expect(page.getByRole('slider', { name: 'Travelers' })).toHaveCount(0);

  // Its neighbour is untouched.
  await expect(miles(page)).toHaveValue('300');
  await miles(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(miles(page)).toHaveValue('250');
  await expect(shown(page, 'Fuel cost: $33.33')).toBeVisible();

  // The compiler refuses the same source each time, so nothing offers Retry.
  await expect(
    page.getByRole('button', { name: 'Retry', exact: true })
  ).toHaveCount(0);
});

test('the server corrects one block of the answer and its neighbours keep what was set', async ({
  page,
}) => {
  await open(page);
  await choose(page, 'Answer UI');
  // The whole answer has arrived, with one block the compiler refuses. What
  // the graph does next reaches the page when the stream goes on.
  await page.request.post('/__hold/stream', {
    data: { afterPattern: 'Each one works on its own' },
  });
  await send(page, SLIP);
  const cruise = page.getByRole('slider', { name: 'Cruising speed (mph)' });
  const snacks = page.getByRole('slider', { name: 'Travelers with snacks' });
  await expect(
    page.getByText('This interactive block is unavailable.')
  ).toBeVisible();
  await expect(cruise).toHaveCount(0);
  await expect.poll(async () => (await lifetime(page)).activeStream).toBe(true);

  await miles(page).focus();
  await page.keyboard.press('ArrowRight');
  await snacks.focus();
  await page.keyboard.press('ArrowRight');
  await expect(shown(page, 'Fuel cost: $46.67')).toBeVisible();
  await expect(page.getByText('Snack budget: $18')).toBeVisible();
  const kept = await snacks.elementHandle();

  // The graph gives itself 20 seconds for this.
  await page.request.post('/__release');
  await expect(cruise).toHaveValue('60', { timeout: 30_000 });
  await expect(page.getByText('Time at that speed: 5.0 hours')).toBeVisible();
  await settled(page);
  await expect(
    page.getByText('This interactive block is unavailable.')
  ).toHaveCount(0);

  // One message, and the same controls on both sides with what was set.
  await expect(page.getByText('Three small calculators')).toHaveCount(1);
  await expect(miles(page)).toHaveValue('350');
  await expect(snacks).toHaveValue('3');
  expect(await kept?.evaluate((node) => node.isConnected)).toBe(true);
  await expect(snacks).toBeFocused();

  // The corrected block works, and the turn was one run.
  await cruise.focus();
  await page.keyboard.press('End');
  await expect(page.getByText('Time at that speed: 3.8 hours')).toBeVisible();
  expect(runs(await apiRequests(page))).toHaveLength(1);

  // The thread holds the corrected answer. Reading it asks no model.
  const served = await modelCalls(page);
  await page.reload();
  await expect(cruise).toHaveValue('60');
  await expect(page.getByRole('slider')).toHaveCount(3);
  expect(await modelCalls(page)).toBe(served);
});
