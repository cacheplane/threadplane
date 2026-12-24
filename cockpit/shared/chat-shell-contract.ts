import { expect, type Page } from '@playwright/test';

async function checkAbout(page: Page) {
  const trigger = page.getByRole('button', { name: 'About this example' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'About this example' });
  await expect(dialog.getByRole('heading', { name: 'About this example' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
}

/** Full viewport contract shared by both framework adapters, without CSS overrides. */
export async function expectMessagesShell(page: Page, width: number, height: number) {
  const angular = await page.locator('example-chat-layout').count() > 0;
  const header = page.locator('.ex-header');
  const panel = page.locator('.ex-inspector');
  const footer = page.locator(angular ? '.input-strip' : '.tp-example__footer');
  const pill = page.locator(angular ? '.chat-input__pill' : '.tp-chat-input__pill');
  const mainWidth = width;
  await expect(header.getByRole('heading', { name: 'Chat messages', exact: true })).toBeVisible();
  await expect(header.getByRole('button', { name: 'New conversation', exact: true })).toBeVisible();
  await expect(page.locator('textarea')).toHaveAttribute('placeholder', 'Ask an aviation question…');
  await expect(header.locator('h1')).toHaveCSS('color', await page.locator('textarea').evaluate((element) => getComputedStyle(element).color));
  const h = await header.boundingBox(), f = await footer.boundingBox(), p = await pill.boundingBox();
  expect(h).toMatchObject({ x: 0, y: 0, width });
  await expect(panel).toHaveCount(0);
  expect(f?.height).toBeCloseTo(99, 1);
  expect(f?.y).toBeCloseTo(height - 99, 1);
  expect(p?.x).toBe((mainWidth - Math.min(768, mainWidth - 32)) / 2);
  expect(p?.width).toBe(Math.min(768, mainWidth - 32));
  expect(p?.y).toBeCloseTo((f?.y ?? 0) + 9, 1);
  await expect(footer).toHaveCSS('border-top-width', '1px');
  await expect(footer.getByRole('status').last()).toHaveCSS('font-size', '12px');
  await expect(footer.getByRole('status').last()).toHaveCSS('line-height', '18px');
  await checkAbout(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
}

/** Outer-shell parity for composed chat and the configurable input example. */
export async function expectExampleShell(page: Page, title: string, width: number, height: number, footerHeight = 99) {
  const angular = await page.locator('example-chat-layout').count() > 0;
  const header = page.locator('.ex-header');
  const panel = page.locator('.ex-inspector');
  const footer = page.locator(angular ? '.input-strip, .chat-footer-wrap' : '.tp-example__footer');
  const pill = page.locator(angular ? '.chat-input__pill' : '.tp-chat-input__pill');
  const mainWidth = (await page.locator('.ex-task').boundingBox())?.width ?? 0;
  await expect(header.getByRole('heading', { name: title, exact: true })).toBeVisible();
  expect(await header.boundingBox()).toMatchObject({ x: 0, y: 0, width });
  const f = await footer.boundingBox(), p = await pill.boundingBox();
  expect(p?.height).toBe(56);
  const switcher = page.locator('.ex-switch');
  if (width < 860) {
    expect(mainWidth).toBe(width);
    await switcher.getByRole('button').last().click();
    await expect(panel).toBeVisible();
    await expect(pill).toBeHidden();
    await switcher.getByRole('button').first().click();
  } else {
    const box = await panel.boundingBox();
    expect(box?.x).toBeCloseTo(mainWidth, 0);
    expect(box?.width).toBeCloseTo(width - mainWidth, 0);
    await page.locator('.ex-toggle').click();
    await expect(panel).toBeHidden();
    expect((await page.locator('.ex-task').boundingBox())?.width).toBe(width);
    await page.locator('.ex-toggle').click();
  }
  // Engines round the fractional hint line-height differently; the pill itself
  // is exact, while the full footer follows the matched-capture 1px tolerance.
  expect(Math.abs((f?.height ?? 0) - footerHeight)).toBeLessThanOrEqual(1);
  expect(Math.abs((f?.y ?? 0) - (height - footerHeight))).toBeLessThanOrEqual(1);
  expect(p?.width).toBeCloseTo(Math.min(768, mainWidth - 32), 0);
  const input = page.locator('textarea').first();
  await expect(header.locator('h1')).toHaveCSS('color', await input.evaluate((element) => getComputedStyle(element).color));
  expect(await input.evaluate(e => { const b=e.getBoundingClientRect(); return document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===e; })).toBe(true);
  await checkAbout(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await input.fill(Array.from({ length: 10 }, (_, index) => `Draft line ${index + 1}`).join('\n'));
  await expect(input).toHaveCSS('overflow-y', 'auto');
  expect((await input.boundingBox())?.height).toBeLessThanOrEqual(height * 0.2 + 1);
  await input.evaluate((element) => { element.scrollTop = element.scrollHeight; });
  expect(await input.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await input.fill('');
  await expect.poll(async () => (await pill.boundingBox())?.height).toBe(56);
  await expect.poll(async () => Math.abs(((await footer.boundingBox())?.height ?? 0) - footerHeight)).toBeLessThanOrEqual(1);
}
