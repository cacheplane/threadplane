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
