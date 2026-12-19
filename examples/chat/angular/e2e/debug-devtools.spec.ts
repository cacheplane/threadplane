import { test, expect, type Locator } from '@playwright/test';
import { messageInput, openChatDevtools, openDemo } from './test-helpers';

async function bounds(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`Missing layout box for ${locator}`);
  return box;
}

test('chat and navigation follow the resized devtools dock and reclaim space on close', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDemo(page, '/embed');
  const chat = page.locator('chat').first();
  await expect(chat).toBeVisible();
  const original = await chat.boundingBox();
  await openChatDevtools(page);
  const panel = page.getByRole('region', { name: 'Chat devtools' });
  const handle = panel.getByRole('separator', { name: 'Resize chat devtools' });
  for (const [dock, dx, dy, key] of [
    ['right', -40, 0, 'ArrowLeft'],
    ['left', 40, 0, 'ArrowRight'],
    ['bottom', 0, -40, 'ArrowUp'],
  ] as const) {
    await panel.getByRole('button', { name: 'Dock ' + dock }).click();
    await expect(panel).toHaveClass(new RegExp('panel--' + dock));
    await handle.hover();
    const box = await bounds(handle);
    const axis = dy ? 'height' : 'width';
    const initial = (await bounds(panel))[axis];
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy);
    await page.mouse.up();
    await expect.poll(async () => (await bounds(panel))[axis]).toBeCloseTo(initial + 40, 0);
    await handle.press(key);
    await expect.poll(async () => (await bounds(panel))[axis]).toBeCloseTo(initial + 56, 0);
    await expect.poll(async () => {
      const region = await bounds(panel);
      const main = await bounds(page.locator('.demo-shell__main'));
      if (dock === 'left') return main.x - region.width;
      if (dock === 'right') return region.x - main.x - main.width;
      return region.y - main.y - main.height;
    }).toBeCloseTo(0, 0);
    await messageInput(page).click();
    await expect(panel).toBeVisible();
    if (dock === 'left') {
      await page.setViewportSize({ width: 900, height: 800 });
      await expect(page.locator('chat-sidenav')).toHaveAttribute('data-mode', 'collapsed');
      await expect.poll(async () => (await bounds(messageInput(page))).width).toBeGreaterThan(50);
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(page.locator('chat-sidenav')).toHaveAttribute('data-mode', 'expanded');
    }
    await page.getByRole('button', { name: 'Open chat devtools' }).click({ trial: true });
  }
  await panel.getByRole('button', { name: 'Close' }).click();
  await expect.poll(() => chat.boundingBox()).toEqual(original);
});

test('Escape closes conversation search before the docked inspector', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openDemo(page, '/embed');
  await openChatDevtools(page);
  const search = page.getByRole('button', { name: 'Search conversations' });
  await search.click();
  const dialog = page.getByRole('dialog', { name: 'Search conversations' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(search).toBeFocused();
  await expect(page.getByRole('region', { name: 'Chat devtools' })).toBeVisible();
});

test('chat-debug devtools: opens from the sidenav with accessible controls and closes cleanly', async ({
  page,
}) => {
  await openDemo(page, '/embed');
  await openChatDevtools(page);

  const panel = page.getByRole('region', { name: 'Chat devtools' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('tab', { name: 'Timeline' })).toBeVisible();
  await expect(panel.getByRole('tab', { name: 'State' })).toBeVisible();

  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('chat-debug .panel')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Open chat devtools' })
  ).toBeVisible();
});

test.describe('chat-debug × chat-sidebar coexistence', () => {
  test('sidebar surface remains reachable while chat-debug is open', async ({
    page,
  }) => {
    await openDemo(page, '/sidebar');
    await expect(page.locator('chat-sidebar')).toBeAttached();

    // Sidebar mode auto-opens its panel on entry. With the panel open the
    // launcher is hidden by design (its close button on the panel handles
    // dismissal). Verify the open chat-sidebar surface stays reachable
    // (its close button is visible) while chat-debug is open.
    await openChatDevtools(page);

    // Debug auto-picks bottom dock because <chat-sidebar> is present.
    const debugPanel = page.locator('.panel.panel--bottom');
    await expect(debugPanel).toBeVisible();

    // The edge-claim attribute on <html> reflects the dock.
    await expect(page.locator('html')).toHaveAttribute(
      'data-threadplane-chat-debug',
      'bottom'
    );

    // The chat-sidebar panel is auto-opened on entry — verify it remains
    // visible (the bottom-docked debug panel did not cover or unmount it)
    // and the close button stays reachable.
    const sidebarPanel = page.locator('.chat-sidebar__panel[data-open="true"]');
    await expect(sidebarPanel).toBeVisible();
    await expect(sidebarPanel.locator('.chat-sidebar__close')).toBeVisible();

    // The edge-claim attribute reflects the open sidebar.
    await expect(page.locator('html')).toHaveAttribute(
      'data-threadplane-chat-sidebar',
      'open'
    );
  });

  test('user override survives mode switch: explicit right-dock stays right', async ({
    page,
  }) => {
    await openDemo(page, '/embed');
    await openChatDevtools(page);
    // Click right-dock explicitly — sets userDockOverride.
    await page.locator('.panel__dock-btn').nth(2).click(); // 0=left, 1=bottom, 2=right
    // Switch to sidebar mode via the demo-owned top toolbar.
    await page
      .locator('.demo-shell__segmented-button', { hasText: 'Sidebar' })
      .click();
    await openChatDevtools(page);

    // Debug stays right-docked despite chat-sidebar now being on the page.
    await expect(page.locator('.panel.panel--right')).toBeVisible();
    await expect(page.locator('.panel.panel--bottom')).not.toBeVisible();
  });
});
