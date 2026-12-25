import { test, expect } from '@playwright/test';
import { submitAndWaitForResponse } from '@threadplane-internal/e2e-harness';

const PROMPT = 'Hello';

test('c-timeline: AI response renders in composed chat surface', async ({ page }) => {
  const bubble = await submitAndWaitForResponse(page, PROMPT);
  await expect(bubble).toContainText('chat-timeline demo');
  const draft = page.locator('textarea');
  await draft.fill('Do not send this draft');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Timeline', exact: true }).click();
  await page.getByRole('button', { name: 'Refresh checkpoints' }).click();
  await expect(page.getByText('Checkpoints refreshed.')).toBeVisible();
  await page.locator('chat-timeline-slider')
    .getByRole('button', { name: /^Fork from .+/ }).first().click();
  const preview = page.getByRole('region', { name: 'Historical preview' });
  await expect(preview).toContainText('Hello');
  await preview.getByRole('button', { name: 'Cancel preview' }).click();
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await expect(draft).toHaveValue('Do not send this draft');
});

test('c-timeline: chat-timeline-slider sidebar is mounted', async ({ page }) => {
  await page.goto('/');
  // Distinctive surface — slider reflects checkpoint state.
  await expect(page.locator('chat-timeline-slider')).toBeVisible();
});
