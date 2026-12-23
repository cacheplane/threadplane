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

test('a2ui: booking prompt renders an a2ui-surface over AG-UI', async ({ page }) => {
  await submitAndWaitForResponse(page, 'I want to fly LAX to JFK');
  // The BookingFormSpec → A2UI envelope arrives in AI message content;
  // the content classifier mounts <a2ui-v1-surface> against a2uiBasicCatalog.
  await expect(page.locator('.a2ui-surface[data-surface-id]').first()).toBeVisible({ timeout: 30000 });
  expect((await page.locator('.a2ui-surface[data-surface-id]').first().boundingBox())?.height).toBeLessThan(700);
});
