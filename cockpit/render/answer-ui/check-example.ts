import { test, expect } from '@playwright/test';
export function checkExample(framework: string) {
  test(framework + ' stops a streaming answer and restarts with defaults', async ({ page }) => {
    await page.goto('/');
    const restart = page.getByRole('button', { name: 'Restart' });
    await restart.click();
    const copies = page.getByRole('slider', { name: 'Copies' });
    await expect(copies).toHaveValue('30');
    await expect(page.locator('#timing')).toHaveText(/^First frame in \d+ ms$/);
    await copies.press('ArrowRight');
    await expect(copies).toHaveValue('31');
    const source = await page.locator('#source').innerText();
    expect(source).toContain('Copies');
    await page.getByRole('button', { name: 'Stop answer' }).click();
    await expect(restart).toBeFocused();
    await expect(copies).toHaveCount(0);
    await expect(page.locator('#timing')).toHaveText('Runtime released');
    await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
    await expect(page.getByLabel('Example')).toBeDisabled();
    await expect(page.locator('#source')).toHaveText(source);
    await restart.click();
    await expect(copies).toHaveValue('30');
    await expect(page.locator('#status')).toHaveText('Revision 1 of 7');
    await expect(page.getByLabel('Example')).toBeEnabled();
  });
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
      await expect(page.locator('#status')).toContainText('worker-failed');
      await expect(copies).toBeDisabled();
      await expect(copies).toHaveValue('30');
      await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();
      await restart.click();
      await expect(copies).toBeEnabled();
      await expect(page.locator('#feedback')).toBeEmpty();
      await expect(page.locator('#status')).toHaveText('Revision 1 of 7');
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
      await slider.press('ArrowRight');
      await expect(page.locator('.metric b')).toHaveText('$94');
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
      await expect(page.locator('#feedback')).toContainText(
        'Adjust Rooms first'
      );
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
      await rooms.press('ArrowLeft');
      await expect(page.locator('#availability')).toContainText('Unavailable');
      await expect(page.locator('#receipt')).toHaveText(
        'Holding 2 rooms for 8'
      );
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
