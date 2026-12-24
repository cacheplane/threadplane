/**
 * NOT a test. Drives /hero?record=1 (the scripted walkthrough runs against the
 * live agent wrapped in HeroRecordingTransport) and writes the captured runs
 * to public/hero-replay.json. Run through record-hero-live.config.ts.
 */
import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

interface RecordingShape {
  version: 1;
  recordedAt: string;
  runs: { label: string; events: { tMs: number; event: { type: string } }[] }[];
}
/* eslint-disable @typescript-eslint/no-explicit-any */
const readRecording = () => (window as any).__heroRecording as RecordingShape | undefined;

const OUT = resolve(__dirname, '../public/hero-replay.json');

test('record hero walkthrough fixture', async ({ page }) => {
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('[browser]', m.text());
  });
  await page.goto('/hero?record=1');
  await expect(page.getByRole('dialog', { name: 'Delete database backups?' })).toBeVisible({ timeout: 90_000 });
  await expect
    .poll(async () => page.evaluate(() => (window as any).__heroRecording?.runs[2]?.events.at(-1)?.event.type), {
      timeout: 200_000,
    })
    .toBe('end');
  const card = page.locator('a2ui-foundation-card');
  await expect(card).toBeVisible();
  await expect(card.getByRole('slider')).toHaveValue('90');
  await expect(card.getByRole('switch')).toBeChecked();
  await expect(card.getByRole('button', { name: /save policy/i })).toBeVisible();
  const rec = (await page.evaluate(readRecording)) as RecordingShape | undefined;
  expect(rec?.runs.map((r) => r.label)).toEqual(['prompt', 'resume', 'genui']);
  expect(JSON.stringify(rec?.runs[0].events)).toMatch(/approval_request/);
  expect(JSON.stringify(rec)).not.toMatch(/sk-[A-Za-z0-9_-]{10,}|Bearer /);
  writeFileSync(OUT, JSON.stringify(rec, null, 2) + '\n');
  console.log(`wrote ${OUT}`);
});
