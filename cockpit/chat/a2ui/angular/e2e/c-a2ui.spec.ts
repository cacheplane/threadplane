import { test, expect } from '@playwright/test';
import {
  cancelA2uiBooking,
  completeA2uiBooking,
  submitAndWaitForResponse,
} from '@threadplane-internal/e2e-harness';

test('submits edits once and restores the selected flight search', async ({ page }) => {
  test.setTimeout(90000);
  await submitAndWaitForResponse(page, 'I want to fly LAX to JFK');
  await completeA2uiBooking(page);
});

test('Stop preserves the edited form without showing a cancelled result', async ({ page }) => {
  test.setTimeout(60000);
  await submitAndWaitForResponse(page, 'I want to fly LAX to JFK');
  await cancelA2uiBooking(page);
});

test('c-a2ui: LAX-JFK prompt renders a2ui-surface with form spec', async ({ page }) => {
  await submitAndWaitForResponse(page, 'I want to fly LAX to JFK');

  // The BookingFormSpec tool call returns an A2UI form spec which the
  // chat-lib content-classifier mounts as a <a2ui-v1-surface> with the
  // booking surface_id. Presence proves the envelope parsed and the
  // A2UI host wired up against the cap's catalog views.
  await expect(page.locator('.a2ui-surface[data-surface-id]')).toBeVisible();
  await expect(page.getByText('Response complete.', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect((await page.locator('.a2ui-surface[data-surface-id]').boundingBox())?.height).toBeLessThan(700);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.evaluate(() => window.postMessage({ type: 'tplane:theme', theme: 'dark' }, location.origin));
  await expect.poll(() => page.locator('.a2ui-surface[data-surface-id] input[type="date"]').evaluate(element => getComputedStyle(element).colorScheme)).toBe('dark');
});

test('c-a2ui: SFO-SEA prompt also renders a2ui-surface', async ({ page }) => {
  await submitAndWaitForResponse(page, 'I want to fly SFO to SEA');
  await expect(page.locator('.a2ui-surface[data-surface-id]')).toBeVisible();
});

test('keeps the sign when replacing a populated numeric field', async ({ page }) => {
  await submitAndWaitForResponse(page, 'I want to fly LAX to JFK');
  const amount = page.locator('[data-a2ui-id="passengers"] input[type="number"]');
  await amount.fill('7');
  await amount.selectText();
  await amount.press('-');
  // Let Angular process the model echo before the user types the digit.
  await page.evaluate(() => new Promise<void>(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  ));
  await amount.press('5');
  await expect(amount).toHaveValue('-5');
});
