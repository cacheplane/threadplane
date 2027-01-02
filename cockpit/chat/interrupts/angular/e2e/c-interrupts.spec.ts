import { test, expect } from '@playwright/test';
import {
  sendPromptAndWaitForInterrupt,
  clickInterruptActionAndWaitFinal,
} from '@threadplane-internal/e2e-harness';

test('c-interrupts: confirm path books the flight via book_flight + resume("confirm")', async ({ page }) => {
  await sendPromptAndWaitForInterrupt(page, 'Book me on UA123.');

  const finalBubble = await clickInterruptActionAndWaitFinal(page, 'Accept');
  await expect(finalBubble).toContainText(/booked/i, { useInnerText: true });
  await expect(finalBubble).toContainText(/ua123/i, { useInnerText: true });
});

test('c-interrupts: cancel path returns "Booking cancelled." via resume("cancel")', async ({ page }) => {
  await sendPromptAndWaitForInterrupt(page, 'Book me on AA404.');

  const finalBubble = await clickInterruptActionAndWaitFinal(page, 'Ignore');
  await expect(finalBubble).toContainText(/cancel/i, { useInnerText: true });
});
