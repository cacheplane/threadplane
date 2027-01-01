import { test, expect } from './fixtures/website-test';

const heroUrl = 'https://demo.threadplane.ai/hero';

test.describe('homepage hero', () => {
  test('install dialog opens, is keyboard operable, and copies the visible command', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/');
    const install = page.getByRole('button', { name: 'Install Threadplane' });
    const restingColor = await install.evaluate(
      (el) => getComputedStyle(el).backgroundColor
    );
    await install.hover();
    await expect
      .poll(() =>
        install.evaluate((el) => getComputedStyle(el).backgroundColor)
      )
      .not.toBe(restingColor);
    await install.click();
    const dialog = page.getByRole('dialog', { name: 'Install Threadplane' });
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole('radio', { name: 'Try without a backend' })
    ).toHaveAttribute('aria-checked', 'true');
    await dialog.getByRole('radio', { name: 'Try without a backend' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(
      dialog.getByRole('radio', { name: 'LangGraph' })
    ).toHaveAttribute('aria-checked', 'true');
    const visible = await dialog.getByTestId('install-command').textContent();
    await dialog.getByRole('button', { name: 'Copy install command' }).click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toBe(visible);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole('button', { name: 'Install Threadplane' })
    ).toBeFocused();
  });

  test('mobile installation supports React and scrollable Angular setup with focus return', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto('/');
    const trigger = page.getByRole('button', { name: 'Install Threadplane' });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Install Threadplane' });
    await dialog.getByRole('tab', { name: 'Angular' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(dialog.getByRole('tab', { name: 'React' })).toBeFocused();
    await expect(dialog.getByRole('tab', { name: 'React' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(
      dialog.getByRole('link', { name: 'Open the React quickstart' })
    ).toHaveAttribute('href', '/docs/react/getting-started/quickstart');
    await expect(dialog.getByTestId('install-command')).toHaveText(
      'npm install --save-exact @threadplane/react@0.4.0 @threadplane/core@0.4.0 @threadplane/content@0.4.0'
    );
    await expect(dialog.getByRole('button', { name: 'Copy install command' })).toBeVisible();
    const reactFrame = dialog.locator('[data-ui="modal-frame"]');
    expect(await reactFrame.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press('ArrowLeft');
    const details = dialog.locator('details');
    await expect(details).not.toHaveAttribute('open');
    await details.locator('summary').click();
    await expect(details).toHaveAttribute('open', '');
    const frame = dialog.locator('[data-ui="modal-frame"]');
    await frame.evaluate((element) =>
      element.scrollTo({ top: element.scrollHeight, behavior: 'instant' })
    );
    expect(
      await frame.evaluate(
        (element) => element.scrollWidth <= element.clientWidth
      )
    ).toBe(true);
    const close = dialog.getByRole('button', { name: 'Close', exact: true });
    await expect(close).toBeInViewport();
    await close.click();
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('the demo cannot take keyboard focus from the mobile install dialog', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route(heroUrl, (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<input aria-label="Message"><dialog><button>Cancel</button></dialog>',
      })
    );
    await page.goto('/');
    const demo = page.locator('[data-hero-demo]');
    const frame = demo.locator('iframe').contentFrame();
    const composer = frame.locator('input');
    await composer.evaluate(
      (_, origin) => window.parent.postMessage({ type: 'tplane-hero', state: 'ready' }, origin),
      new URL(page.url()).origin
    );
    await expect(demo).toHaveAttribute('data-state', 'ready');
    const trigger = page.getByRole('button', { name: 'Install Threadplane' });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Install Threadplane' });
    const option = dialog.getByRole('radio', { name: 'LangGraph' });
    await option.click();
    await expect(demo.locator('img')).toBeVisible();

    const focusComposer = () =>
      composer.evaluate((input: HTMLInputElement) => input.focus());
    await focusComposer();
    await expect(option).toBeFocused();
    const approval = frame.locator('dialog');
    await approval.evaluate((el: HTMLDialogElement) => el.showModal());
    await expect(option).toBeFocused();
    await approval.evaluate((el: HTMLDialogElement) => el.close());
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(demo.locator('img')).toHaveCSS('transition-duration', '0s');
    await expect(demo.locator('iframe')).toBeVisible();
    await focusComposer();
    await expect(composer).toBeFocused();
  });

  test('poster renders before the frame and the frame mounts on desktop', async ({
    page,
  }) => {
    await page.goto('/');
    const demo = page.locator('[data-hero-demo]');
    await expect(demo.locator('img')).toHaveAttribute(
      'src',
      '/screenshots/hero-walkthrough-poster.webp'
    );
    // The frame mounts on a 25%-visibility threshold and the hero sits above
    // it, so scroll it in — this asserts the mount, not the fold position.
    await demo.scrollIntoViewIfNeeded();
    await expect(demo.locator('iframe')).toHaveAttribute(
      'src',
      heroUrl
    );
  });

  test('the frame mounts on a phone without scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    // No scrollIntoViewIfNeeded: the demo must meet its 25%-visibility
    // IntersectionObserver threshold on load, including the hero's CTA spacing.
    //
    // This test still does NOT defend the fold; the budget below does. The 25%
    // threshold is a proxy that only bites once the demo is pushed a long way
    // down, and it moves whenever the stage's aspect ratio changes, so it is
    // not a stable thing to reason about a fold with. Keep the two separate:
    // this asserts that a phone autoplays, the budget asserts where the demo
    // sits.
    const demo = page.locator('[data-hero-demo]');
    await expect(demo.locator('iframe')).toHaveAttribute(
      'src',
      heroUrl
    );
  });

  test('the phone poster changes theme without autoplay under reduced motion', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const demo = page.locator('[data-hero-demo]');
    await demo.getByRole('button', { name: 'Light' }).click();
    await expect(demo.locator('img')).toHaveJSProperty('currentSrc',
      new URL('/screenshots/hero-walkthrough-poster-mobile-light.webp', page.url()).href);
    await expect(demo.locator('iframe')).toHaveCount(0);
    await expect(demo.getByRole('button', { name: 'Play walkthrough' })).toBeVisible();
    expect(await demo.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });

  test('the hero fits the fold at 375x812', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    const heading = page.locator('.hero-heading');
    await expect(heading).toBeVisible();
    await expect(heading.locator('.hero-heading-line')).toHaveText([
      'The open source',
      'threadplane for agents',
    ]);
    const headingHeight = (await heading.boundingBox())!.height;
    expect(headingHeight).toBeLessThanOrEqual(90);

    // Keep enough of the demo above the fold despite the extra top padding
    // and the stacked mobile CTA and framework links.
    const demo = page.locator('[data-hero-demo]');
    await expect(demo).toBeVisible();
    const demoTop = (await demo.boundingBox())!.y;
    expect(demoTop).toBeLessThanOrEqual(480);
  });
});
