import { expect, test } from '@playwright/test';

test.describe('Render Spec Rendering Example', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('app-spec-rendering', { state: 'attached' });
  });

  test('renders spec picker and timeline', async ({ page }) => {
    await expect(page.locator('button', { hasText: 'Heading + Text' })).toBeVisible();
    await expect(page.locator('streaming-timeline')).toBeVisible();
  });

  test('shows streaming JSON pane', async ({ page }) => {
    await expect(page.locator('pre')).toBeVisible();
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      const accent = colorScheme === 'dark' ? 'rgb(255, 175, 0)' : 'rgb(21, 37, 62)';
      await expect(page.locator('.json-pane')).toHaveCSS('background-color', 'rgb(21, 37, 62)');
      await expect(page.locator('.tab--on')).toHaveCSS('background-color', accent);
      await expect(page.getByRole('button', { name: 'Play or pause' })).toHaveCSS('background-color', accent);
    }
  });

  test('narrow playback works from JSON and retains position on return to output', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const source = page.getByRole('complementary', { name: 'JSON' });
    const playback = page.getByRole('button', { name: 'Play or pause' });
    const picker = page.getByRole('button', { name: 'Heading + Text' });
    await expect(picker).toBeVisible();
    for (const sample of await page.locator('.tabs button').all()) {
      await expect(sample).toBeInViewport({ ratio: 1 });
    }
    expect(await page.locator('.split__header').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(source).toBeHidden();
    await page.getByRole('button', { name: 'JSON', exact: true }).click();
    await expect(picker).toBeHidden();
    await expect(source).toBeVisible();
    await expect(playback).toBeInViewport();
    const fastest = page.getByRole('button', { name: '4x' });
    await expect(fastest).toBeInViewport();
    await fastest.press('Space');
    await expect(fastest).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: '1x' })).toHaveAttribute('aria-pressed', 'false');
    const track = page.getByRole('slider', { name: 'Playback position' });
    expect((await track.boundingBox())?.width).toBeGreaterThan(100);
    await track.press('Home');
    await track.press('ArrowRight');
    await expect(track).toHaveValue('1');
    const count = page.locator('.tl__count b');
    await expect(count).toHaveText('1');
    await track.click();
    await expect(source.locator('pre')).toContainText('{');
    const position = await count.innerText();
    await page.getByRole('button', { name: 'Output', exact: true }).click();
    await expect(picker).toBeVisible();
    await expect(count).toHaveText(position);
    await playback.click();
    await expect(count).not.toHaveText(position);
    await page.getByRole('button', { name: 'Finish', exact: true }).click();
    await expect(track).toHaveValue((await track.getAttribute('max')) ?? '');
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(track).toHaveValue('0');
  });
});
