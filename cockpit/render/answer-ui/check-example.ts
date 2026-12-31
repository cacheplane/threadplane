import { test, expect, type Locator } from '@playwright/test';

// Replacing identical text in a live region can trigger another announcement.
async function watchStatus(region: Locator) {
  const read = await region.evaluateHandle((node) => {
    const changes: string[] = [];
    const observer = new MutationObserver(() =>
      changes.push(node.textContent ?? '')
    );
    observer.observe(node, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    return () => {
      observer.disconnect();
      return changes;
    };
  });
  return () => read.evaluate((finish) => finish());
}

export function checkExample(framework: string) {
  test.describe('touch emulation', () => {
    test.use({
      viewport: { width: 320, height: 640 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce',
    });

    test(
      framework + ' fits playback and a live edit on a small phone',
      async ({ page }) => {
        await page.goto('/?theme=dark');
        const restart = page.getByRole('button', { name: 'Restart' });
        await restart.tap();
        const copies = page.getByRole('slider', { name: 'Copies' });
        await expect(copies).toHaveValue('30');
        const sample = page.getByRole('combobox', { name: 'Example' });
        const font = await sample.evaluate(
          (node) => getComputedStyle(node).fontSize
        );
        expect.soft(parseFloat(font)).toBeGreaterThanOrEqual(16);
        const stop = page.getByRole('button', { name: 'Stop answer' });
        const next = page.getByRole('button', { name: 'Next' });
        for (const control of [sample, restart, next, copies, stop]) {
          const size = await control.boundingBox();
          expect
            .soft(size?.height, control.toString())
            .toBeGreaterThanOrEqual(44);
          expect
            .soft(size?.width, control.toString())
            .toBeGreaterThanOrEqual(44);
        }
        await copies.tap();
        await expect(copies).toHaveValue('55');
        await next.tap();
        await expect(
          page.getByRole('slider', { name: 'Designs' })
        ).toBeVisible();
        await expect(copies).toHaveValue('55');
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth)
        ).toBeLessThanOrEqual(320);
        await stop.tap();
        await expect(restart).toBeFocused();
        await expect(copies).toHaveCount(0);
      }
    );
  });

  test(
    framework + ' stops a streaming answer and restarts with defaults',
    async ({ page }) => {
      await page.goto('/');
      const restart = page.getByRole('button', { name: 'Restart' });
      await expect(restart).toBeEnabled();
      await restart.press('Enter');
      const copies = page.getByRole('slider', { name: 'Copies' });
      await expect(copies).toHaveValue('30');
      await expect(page.locator('#timing')).toHaveText(
        /^First frame in \d+ ms$/
      );
      await page.keyboard.press('Tab');
      await expect(copies).toBeFocused();
      await expect(copies).toHaveCSS('outline-style', 'solid');
      await page.keyboard.press('ArrowRight');
      await expect(copies).toHaveValue('31');
      await expect(copies).toBeFocused();
      const source = await page.locator('#source').innerText();
      expect(source).toContain('Copies');
      await page.keyboard.press('Tab');
      await expect(
        page.getByRole('button', { name: 'Stop answer' })
      ).toBeFocused();
      await page.keyboard.press('Space');
      await expect(restart).toBeFocused();
      await expect(restart).toHaveCSS('outline-style', 'solid');
      await expect(
        page.getByRole('status').filter({ hasText: 'Answer stopped' })
      ).toBeVisible();
      await expect(copies).toHaveCount(0);
      await expect(page.locator('#timing')).toHaveText('Runtime released');
      await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
      await expect(page.getByLabel('Example')).toBeDisabled();
      await expect(page.locator('#source')).toHaveText(source);
      await page.keyboard.press('Tab');
      await expect(page.locator('#source')).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(restart).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(copies).toHaveValue('30');
      await expect(page.locator('#status')).toHaveText('Revision 1 of 7');
      await expect(page.getByLabel('Example')).toBeEnabled();
    }
  );
  test(
    framework +
      ' preserves the last values after worker loss and recovers on restart',
    async ({ page }) => {
      await page.addInitScript(() => {
        const NativeWorker = window.Worker;
        window.Worker = class extends NativeWorker {
          override postMessage(
            request: unknown,
            options?: Transferable[] | StructuredSerializeOptions
          ) {
            if ((request as { type: string }).type === 'input') {
              queueMicrotask(() =>
                this.dispatchEvent(
                  new ErrorEvent('error', {
                    message: 'Simulated worker failure',
                  })
                )
              );
              return;
            }
            if (Array.isArray(options)) super.postMessage(request, options);
            else super.postMessage(request, options);
          }
        } as typeof Worker;
      });
      await page.goto('/');
      const restart = page.getByRole('button', { name: 'Restart' });
      await restart.click();
      const copies = page.getByRole('slider', { name: 'Copies' });
      await copies.press('ArrowRight');
      await expect(
        page.getByRole('status').filter({ hasText: 'worker-failed' })
      ).toContainText('Restart to retry');
      await expect(copies).toBeDisabled();
      await expect(copies).toHaveValue('30');
      await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
      await expect(restart).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(copies).toBeEnabled();
      await expect(page.locator('#feedback')).toBeEmpty();
      await expect(page.locator('#status')).toHaveText('Revision 1 of 7');

      // A delayed failure must leave someone reading the source in place.
      const source = page.locator('#source');
      await source.focus();
      await copies.evaluate((node: HTMLInputElement) => {
        node.valueAsNumber++;
        node.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await expect(copies).toBeDisabled();
      await expect(source).toBeFocused();
    }
  );
  test(
    framework +
      ' streams controls, preserves early edits and replays recordings',
    async ({ page }) => {
      const errors: string[] = [];
      const assets: string[] = [];
      page.on('pageerror', (err) => errors.push(err.message));
      page.on('response', (res) => {
        if (res.ok()) assets.push(new URL(res.url()).pathname);
      });
      await page.goto(
        '/?theme=dark' + (framework === 'angular' ? '&effects=effect' : '')
      );
      const restart = page.getByRole('button', { name: 'Restart' });
      await restart.click();
      const slider = page.getByRole('slider', { name: 'Copies' });
      await expect(slider).toHaveValue('30');
      await slider.press('ArrowRight');
      await expect(slider).toHaveValue('31');
      for (let i = 0; i < 6; i++)
        await page.getByRole('button', { name: 'Next' }).click();
      await expect(page.locator('.metric b')).toHaveText('$92');
      await expect(page.locator('figure')).toHaveCount(2);
      const revisionUpdates = await watchStatus(page.locator('#status'));
      await slider.press('ArrowRight');
      await expect(page.locator('.metric b')).toHaveText('$94');
      expect.soft(await revisionUpdates()).toEqual([]);
      await expect(page.locator('#changes li')).toHaveText([
        'Copies',
        'Order total',
        'Expense breakdown',
      ]);
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await page.getByLabel('Example').selectOption({ label: 'Team retreat' });
      await expect(page.locator('figure')).toHaveCount(2, { timeout: 10000 });
      await page.getByRole('checkbox').uncheck();
      await expect(page.locator('.metric b')).toHaveText('$2480');
      await expect(page.locator('#source')).toContainText('</stack>');
      await page.getByLabel('Example').selectOption({ label: 'Room planner' });
      await expect(page.locator('.metric b')).toHaveText('$300');
      await expect(page.locator('figure')).toHaveCount(1);
      const people = page.getByRole('slider', { name: /People/ });
      const rooms = page.getByRole('slider', { name: 'Rooms' });
      await people.press('Home');
      await expect(
        page.getByRole('status').filter({ hasText: 'Change undone' })
      ).toContainText('Adjust Rooms first');
      await expect(people).toHaveValue('4');
      await expect(people).toBeFocused();
      await expect(page.locator('.metric b')).toHaveText('$300');
      await rooms.press('ArrowLeft');
      await expect(page.locator('.metric b')).toHaveText('$200');
      await expect(page.locator('.bar-row b')).toHaveText([
        '$200',
        '$400',
        '$600',
      ]);
      await expect(page.locator('#feedback')).toBeEmpty();
      await people.press('Home');
      await expect(rooms).toHaveAttribute('max', '2');
      await people.evaluate((input: HTMLInputElement) => {
        for (const n of [5, 7, 8]) {
          input.valueAsNumber = n;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
      await expect(people).toHaveAccessibleName('People: 8');
      await expect(rooms).toHaveAttribute('max', '8');
      await expect(people).toBeFocused();
      await expect(page.locator('#availability')).toContainText(
        'Available · 2 rooms for 8'
      );
      await expect(page.locator('#engine')).toContainText(
        framework === 'angular' ? 'Effect' : 'Lightweight'
      );
      const hold = page.getByRole('button', { name: 'Hold for 30s' });
      await hold.click();
      await expect(hold).toBeDisabled();
      await expect(page.locator('#receipt')).toHaveText(
        'Holding 2 rooms for 8'
      );
      await expect(page.getByRole('timer')).toHaveText(/\d+s remaining/);
      const receiptUpdates = await watchStatus(page.locator('#receipt'));
      await rooms.press('ArrowLeft');
      await expect(page.locator('#availability')).toContainText('Unavailable');
      await expect(page.locator('#receipt')).toHaveText(
        'Holding 2 rooms for 8'
      );
      expect.soft(await receiptUpdates()).toEqual([]);
      await expect(hold).toBeDisabled();
      await restart.click();
      await expect(page.locator('#inventory')).toBeHidden();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      ).toBe(true);
      // The React build names its deployed folder; Angular's is set on assembly.
      const base = framework === 'react' ? '/render/answer-ui/react/' : '/';
      expect(assets).toEqual(
        expect.arrayContaining(
          ['main.js', 'samples.json'].map((file) => base + file)
        )
      );
      // The build carries the engine and its worker. Nobody copied a file.
      expect(assets.filter((path) => /\.wasm$|worker\.js$/.test(path))).toEqual(
        []
      );
      expect(errors).toEqual([]);
    }
  );
}
