import { test, expect, type Page } from '@playwright/test';
import {
  closeChatDevtools,
  messageInput,
  modelRequestCount,
  openDemo,
  selectToolbarOption,
  sendButton,
  sendTurnAndWait,
  toolbarSelect,
} from './test-helpers';

// Several Intelligent UI blocks in one answer, on the stock <chat-sidebar>.
// Fixtures: fixtures/generative-ui.json.
const CALCULATORS_PROMPT = 'Give me two quick road trip calculators: fuel cost and drive time.';
const BROKEN_PROMPT = 'Show the road trip fuel calculator with the tip splitter.';

// The same two blocks, replayed a few characters at a time with a long
// closing passage, so the answer is still arriving while they are used.
const SLOW_PROMPT = 'Take your time with two road trip calculators: fuel cost, then drive time.';

const MILES = 'Trip distance (miles)';
const SPEED = 'Average speed (mph)';

async function openSidebar(page: Page): Promise<void> {
  // The open sidebar panel covers part of the toolbar, so the preference is
  // chosen in embed mode. It is stored, and the sidebar route reads it back.
  await openDemo(page, '/embed');
  await selectToolbarOption(page, 'Gen UI', 'Intelligent UI');
  await page.goto('/sidebar');
  await closeChatDevtools(page);
  await expect(toolbarSelect(page, 'Gen UI')).toHaveText(/Intelligent UI/);
  await expect(page.getByRole('complementary')).toHaveAttribute('aria-hidden', 'false');
}

test('intelligent ui: two calculators in one message keep independent state', async ({ page }) => {
  await openSidebar(page);
  await sendTurnAndWait(page, CALCULATORS_PROMPT, 1);

  const answer = page.getByRole('complementary').locator('chat-message[data-role="assistant"]');
  const blocks = answer.locator('.tp-answer');
  await expect(blocks).toHaveCount(2, { timeout: 30_000 });
  const fuel = blocks.nth(0);
  const time = blocks.nth(1);
  const miles = fuel.getByRole('slider', { name: MILES });
  const speed = time.getByRole('slider', { name: SPEED });
  await expect(miles).toHaveValue('300');
  await expect(speed).toHaveValue('60');
  await expect(fuel.getByText('Fuel cost: $40.00')).toBeVisible();
  await expect(time.getByText('Drive time: 5.0 hours')).toBeVisible();

  // The Markdown around and between the blocks is intact and in order.
  await expect(answer).toContainText('Here are two quick calculators for the drive.');
  await expect(answer).toContainText('Fuel is usually the smaller surprise.');
  await expect(answer).toContainText('Both use example numbers.');
  await expect(answer.locator('pre')).toHaveCount(0);
  const order = await answer.evaluate((element) => {
    const text = element.textContent ?? '';
    return ['Here are two quick', 'Fuel cost:', 'Fuel is usually', 'Drive time:', 'Both use example']
      .map((needle) => text.indexOf(needle));
  });
  expect(order.every((at) => at >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);

  const requests = await modelRequestCount();

  // Keyboard on the first: the second does not move.
  await miles.focus();
  await page.keyboard.press('ArrowRight');
  await expect(miles).toHaveValue('350');
  await expect(fuel.getByText('Fuel cost: $46.67')).toBeVisible();
  await expect(speed).toHaveValue('60');
  await expect(time.getByText('Drive time: 5.0 hours')).toBeVisible();

  // Pointer on the second: the first keeps what it was given.
  const box = await speed.boundingBox();
  if (!box) throw new Error('The speed slider has no box');
  await page.mouse.click(box.x + box.width - 2, box.y + box.height / 2);
  await expect(speed).toHaveValue('80');
  await expect(time.getByText('Drive time: 3.8 hours')).toBeVisible();
  await expect(miles).toHaveValue('350');
  await expect(fuel.getByText('Fuel cost: $46.67')).toBeVisible();

  // Local edits ask no model anything, and a reload restores the authored
  // defaults of both blocks, again without a request.
  expect(await modelRequestCount()).toBe(requests);
  await page.reload();
  await closeChatDevtools(page);
  await expect(blocks).toHaveCount(2, { timeout: 30_000 });
  await expect(miles).toHaveValue('300');
  await expect(speed).toHaveValue('60');
  await expect(fuel.getByText('Fuel cost: $40.00')).toBeVisible();
  await expect(time.getByText('Drive time: 5.0 hours')).toBeVisible();
  expect(await modelRequestCount()).toBe(requests);
});

test('intelligent ui: a broken second block leaves the first usable and shows the labelled fallback', async ({ page }) => {
  await openSidebar(page);
  await sendTurnAndWait(page, BROKEN_PROMPT, 1);

  const answer = page.getByRole('complementary').locator('chat-message[data-role="assistant"]');
  const blocks = answer.locator('.tp-answer');
  await expect(blocks).toHaveCount(2, { timeout: 30_000 });

  // The first block works.
  const miles = blocks.nth(0).getByRole('slider', { name: MILES });
  await expect(miles).toHaveValue('300');
  await miles.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(miles).toHaveValue('250');
  await expect(blocks.nth(0).getByText('Fuel cost: $33.33')).toBeVisible();

  // The second is replaced by the labelled fallback: no controls, no source.
  const broken = blocks.nth(1);
  await expect(broken.getByRole('status')).toHaveText('This interactive block is unavailable.', { timeout: 30_000 });
  await expect(broken.getByRole('slider')).toHaveCount(0);
  await expect(answer).not.toContainText('for (let i');
  await expect(answer).toContainText('The tip splitter divides the dinner bill between travelers.');
  await expect(answer).toContainText('Use the fuel calculator while the splitter is being fixed.');

  // Retry runs the same source again in the browser. It asks no model, the
  // block is still refused, and its neighbor keeps the reader's value.
  const requests = await modelRequestCount();
  await broken.getByRole('button', { name: 'Retry' }).click();
  await expect(broken.getByRole('status')).toHaveText('This interactive block is unavailable.', { timeout: 30_000 });
  await expect(miles).toHaveValue('250');
  expect(await modelRequestCount()).toBe(requests);
});

test('intelligent ui: both calculators take input while the answer is still streaming, and Copy takes the prose', async ({ page, context }) => {
  test.setTimeout(120_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openSidebar(page);

  await messageInput(page).fill(SLOW_PROMPT);
  await sendButton(page).click();

  const answer = page.getByRole('complementary').locator('chat-message[data-role="assistant"]');
  const blocks = answer.locator('.tp-answer');
  const miles = blocks.nth(0).getByRole('slider', { name: MILES });
  const speed = blocks.nth(1).getByRole('slider', { name: SPEED });
  const stop = page.getByRole('button', { name: 'Stop generating' });

  // The first block is usable before the second has arrived. The graph's
  // mark on the answer comes with the run's final state, so until then only
  // the shell's own record of the turn it sent authorizes these blocks.
  await expect(miles).toHaveValue('300', { timeout: 45_000 });
  await miles.focus();
  await page.keyboard.press('ArrowRight');
  await expect(miles).toHaveValue('350');
  await expect(blocks.nth(0).getByText('Fuel cost: $46.67')).toBeVisible();
  await expect(stop).toBeVisible();

  await expect(speed).toHaveValue('60', { timeout: 45_000 });
  await speed.focus();
  await page.keyboard.press('End');
  await expect(speed).toHaveValue('80');
  await expect(blocks.nth(1).getByText('Drive time: 3.8 hours')).toBeVisible();
  // Each kept its own value, and the run has not ended yet.
  await expect(miles).toHaveValue('350');
  await expect(answer.locator('pre')).toHaveCount(0);
  await expect(stop).toBeVisible();
  await expect(answer).toHaveAttribute('data-streaming', 'true');

  // Completion keeps what the reader set and the Markdown around the blocks.
  await expect(stop).toHaveCount(0, { timeout: 60_000 });
  await expect(answer).toHaveAttribute('data-streaming', 'false');
  await expect(answer).toContainText('check the forecast the evening before you go.');
  await expect(blocks).toHaveCount(2);
  await expect(miles).toHaveValue('350');
  await expect(speed).toHaveValue('80');
  await expect(blocks.nth(0).getByText('Fuel cost: $46.67')).toBeVisible();
  await expect(blocks.nth(1).getByText('Drive time: 3.8 hours')).toBeVisible();

  // Copy takes the prose and leaves the programs behind.
  const requests = await modelRequestCount();
  await answer.hover();
  await answer.getByRole('button', { name: 'Copy to clipboard' }).click();
  await expect(answer.getByRole('button', { name: 'Copied' })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('Here are the two calculators, one after the other.');
  expect(copied).toContain('Fuel is usually the smaller surprise.');
  expect(copied).toContain('check the forecast the evening before you go.');
  expect(copied).not.toContain('useState');
  expect(copied).not.toContain('function Answer');
  expect(copied).not.toContain('threadplane-ui-v1');
  expect(await modelRequestCount()).toBe(requests);
});
