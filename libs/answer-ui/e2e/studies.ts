import { still } from './still';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import type { Study } from '../demo/studies';

export async function exerciseStudy(
  page: Page,
  name: Study,
  phase: 'early' | 'complete'
) {
  const view = page.locator('answer-view');
  const button = (name: RegExp) => view.getByRole('button', { name });
  const range = (name: string) => view.getByRole('slider', { name });
  const visible = async (selector: string) =>
    view.locator(selector).first().waitFor();
  const readout = async (text: RegExp) =>
    view.locator('span', { hasText: text }).first().waitFor();
  const output = async (n: string) =>
    view.locator('output', { hasText: new RegExp('^' + n + '$') }).waitFor();
  if (phase === 'early') {
    if (name === 'curve') {
      const day = button(/^Day 4$/i);
      await day.press('Enter');
      await visible('circle[aria-label="Day 4"][fill="#d47f00"]');
      assert.ok(await day.evaluate((n) => n === document.activeElement));
    } else if (name === 'kite') {
      await range('Span').fill('200');
      await output('200');
      await range('Drop').fill('120');
      await output('120');
    } else {
      await button(/^Step 2$/i).click();
      await visible('button[aria-label="Step 2"][aria-pressed=true]');
    }
    return;
  }
  if (name === 'curve') {
    await output('80');
    await range('Level').fill('50');
    await readout(/375/);
    await visible('polyline[points*="160,75"]');
    await visible('circle[cx="160"][cy="75"]');
    await view
      .locator('line[y1="65"][y2="65"][stroke]')
      .waitFor({ state: 'attached' });
    await view.getByRole('checkbox').uncheck();
    await view.locator('line').waitFor({ state: 'detached' });
    await button(/Reset/i).click();
    await readout(/405/);
    await output('40');
    await view.locator('line[y1="65"]').waitFor({ state: 'attached' });
  } else if (name === 'kite') {
    await readout(/16000/);
    await visible('polygon[points*="60,50"][points*="160,170"]');
    await visible('polygon[points*="260,50"][points*="160,170"]');
    assert.equal(await view.locator('line').count(), 2);
    await view.getByRole('checkbox').uncheck();
    await view.locator('line').first().waitFor({ state: 'detached' });
    await page.click('#hide');
    await page.locator('#phase', { hasText: 'suspended' }).waitFor();
    await page.click('#hide');
    await page.locator('#phase', { hasText: 'active' }).waitFor();
    await button(/reset/i).click();
    await readout(/11200/);
    await output('160');
    await output('100');
    assert.equal(await view.locator('line').count(), 2);
  } else {
    await visible('rect[fill="#d47f00"]');
    assert.equal(await view.locator('rect[fill="#d47f00"]').count(), 4);
    const marker = view.locator('circle:not([fill="#fff"])');
    const first = await still(marker, 'cx');
    await view.locator('button', { hasText: /^Play$/i }).click();
    await page.locator('#clocks', { hasText: '1' }).waitFor();
    await page.waitForFunction(
      (x) =>
        document
          .querySelector('answer-view circle:not([fill="#fff"])')
          ?.getAttribute('cx') !== x,
      first
    );
    await view.locator('button', { hasText: /^Pause$/i }).click();
    await page.locator('#clocks', { hasText: '0' }).waitFor();
    await button(/Clear/i).click();
    await view
      .locator('button[aria-pressed=true]')
      .first()
      .waitFor({ state: 'detached' });
    assert.equal(await still(marker, 'cx'), first);
    assert.equal(await view.locator('rect[fill="#d47f00"]').count(), 0);
  }
}
