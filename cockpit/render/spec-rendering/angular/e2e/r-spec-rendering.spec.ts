import { expect, test } from '@playwright/test';

test.describe('Render Spec Rendering Example', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('app-spec-rendering', { state: 'attached' });
  });

  test('renders the sample picker and timeline', async ({ page }) => {
    const picker = page.getByRole('combobox', { name: 'Sample' });
    await expect(picker).toBeVisible();
    await expect(picker.locator('option:checked')).toHaveText('Heading + Text');
    await expect(page.locator('streaming-timeline')).toBeVisible();
  });

  test('keeps keyboard sample selection when switching views', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.getByRole('button', { name: 'JSON', exact: true }).click();
    const picker = page.getByRole('combobox', { name: 'Sample' });
    await picker.press('Space');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(picker).toBeFocused();
    await expect(page.getByRole('status')).toHaveText('Paused · 0 characters');
    await expect(picker.locator('option:checked')).toHaveText('Card + Badge');
    await picker.press('Space');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Output', exact: true }).click();
    await expect(picker.locator('option:checked')).toHaveText('Card + Badge');
  });

  test('shows streaming JSON pane', async ({ page }) => {
    await expect(page.locator('pre')).toBeVisible();
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      const accent = colorScheme === 'dark' ? 'rgb(255, 175, 0)' : 'rgb(21, 37, 62)';
      await expect(page.locator('.json-pane')).toHaveCSS('background-color', 'rgb(21, 37, 62)');
      await expect(page.getByRole('button', { name: 'Play', exact: true })).toHaveCSS('background-color', accent);
    }
  });

  test('narrow playback works from JSON and retains position on return to output', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const source = page.getByRole('complementary', { name: 'JSON' });
    const playback = page.getByRole('button', { name: 'Play', exact: true });
    const picker = page.getByRole('combobox', { name: 'Sample' });
    await expect(picker).toBeInViewport({ ratio: 1 });
    expect(await page.locator('.ex-header').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(source).toBeHidden();
    await page.getByRole('button', { name: 'JSON', exact: true }).click();
    await expect(picker).toBeVisible();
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
    const count = page.getByRole('status');
    await expect(count).toHaveText('Paused · 1 character');
    await track.click();
    // The slider updates before Angular paints the new position in both panes.
    await expect(track).not.toHaveValue('1');
    const position = await track.inputValue();
    const paused = `Paused · ${position} characters`;
    await expect(count).toHaveText(paused);
    await expect(source.locator('pre')).toContainText('{');
    await page.getByRole('button', { name: 'Output', exact: true }).click();
    await expect(picker).toBeVisible();
    await expect(track).toHaveValue(position);
    await expect(count).toHaveText(paused);
    await playback.click();
    await expect(track).not.toHaveValue(position);
    await page.getByRole('button', { name: 'Finish', exact: true }).click();
    await expect(track).toHaveValue((await track.getAttribute('max')) ?? '');
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(track).toHaveValue('0');
  });
});
