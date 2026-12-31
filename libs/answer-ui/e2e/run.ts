import { still } from './still';
import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import { preview } from 'vite';
import { checkPool, checkPoolFaults } from './pool';
import { checkHooks } from './hooks';
import { checkPlayground } from './playground';
import { checkTouch } from './direct';
import { leaveEvidence } from './evidence';

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
try {
  for (const browserType of [chromium, firefox, webkit]) {
    const browser = await browserType.launch();
    try {
      if (browserType === chromium) {
        const url = server.resolvedUrls?.local[0];
        assert.ok(url);
        const page = await browser.newPage({
          viewport: { width: 390, height: 844 },
          hasTouch: true,
        });
        try {
          await checkTouch(page, url);
          console.log('Chromium touch and keyboard filtering passed');
        } catch (error) {
          await leaveEvidence(page, 'touch');
          throw error;
        } finally {
          await page.close();
        }
      }
      for (const renderer of ['angular', 'react']) {
        const page = await browser.newPage({
          viewport: { width: 390, height: 844 },
        });
        const errors: string[] = [];
        // A crashed WebKit page may have no DOM or console left to capture.
        // Keep the last navigation and worker transitions in the runner.
        const recent: string[] = [];
        const note = (event: string) => {
          recent.push(event);
          if (recent.length > 12) recent.shift();
        };
        page.on('framenavigated', (frame) => {
          if (frame === page.mainFrame()) note(frame.url());
        });
        page.on('worker', (worker) => {
          note('worker started');
          worker.on('close', () => note('worker closed'));
        });
        page.on('crash', () => {
          console.error(
            'Recording page crashed',
            browserType.name(),
            browser.version(),
            renderer,
            recent
          );
        });
        page.on('pageerror', (e) => {
          console.error(e);
          errors.push(e.message);
        });
        page.on('console', (message) => {
          if (message.type() === 'error') console.error(message.text());
        });
        page.on('requestfailed', (request) =>
          console.error(request.url(), request.failure())
        );
        const url = server.resolvedUrls?.local[0];
        assert.ok(url);
        const hooks = await browser.newPage({
          viewport: { width: 390, height: 844 },
        });
        try {
          await checkPlayground(hooks, url, renderer);
          await checkHooks(hooks, url, renderer);
        } catch (error) {
          await leaveEvidence(hooks, 'playground ' + renderer);
          throw error;
        } finally {
          await hooks.close();
        }
        await page.goto(
          url + 'recordings.html?renderer=' + renderer + '&wasm=compact&pool=2'
        );
        const slider = page.getByRole('slider', { name: 'Servings' });
        await slider.waitFor({ timeout: 8000 }).catch(async (error) => {
          console.error(page.url(), await page.locator('body').innerText());
          throw error;
        });
        const original = await slider.elementHandle();
        assert.equal(
          await page.locator('.recipe').getAttribute('data-wasm'),
          'compact'
        );
        assert.ok(original);
        assert.equal(await slider.inputValue(), '3');
        assert.equal(await page.getByRole('table').count(), 0);
        await slider.focus();
        for (let i = 0; i < 4; i++) await slider.press('ArrowRight');
        await page.waitForFunction(
          () => document.querySelector('output')?.textContent?.trim() === '7',
          undefined,
          { timeout: 5000 }
        );
        await page.context().setOffline(true);
        // Programmatic activation preserves slider focus during this assertion.
        await page
          .getByRole('button', { name: 'Continue stream' })
          .evaluate((el) => (el as HTMLButtonElement).click());
        const flour = page.getByRole('cell').first();
        await flour.waitFor({ timeout: 5000 });
        assert.equal(await flour.innerText(), '525 g');
        assert.ok(
          await original.evaluate(
            (el) => el.isConnected && document.activeElement === el
          )
        );
        await slider.press('ArrowRight');
        await page
          .getByRole('cell', { name: '600 g' })
          .waitFor({ timeout: 5000 });
        await page.getByText('Total dough · 1116 g').waitFor({ timeout: 5000 });
        await slider.press('ArrowLeft');
        await page.getByText('Total dough · 977 g').waitFor({ timeout: 5000 });
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth
          )
        );
        // Restart resets the guest even when the worker stays warm.
        await page.context().setOffline(false);
        note('restart recipe online');
        await page.getByRole('button', { name: 'Restart' }).click();
        await page.waitForFunction(
          () => document.querySelector('output')?.textContent?.trim() === '3'
        );
        assert.equal(await page.getByRole('table').count(), 0);
        note('open Team retreat');
        await page.getByRole('link', { name: 'Team retreat' }).click();
        const people = page.getByRole('slider', { name: 'People' });
        await people.waitFor({ timeout: 8000 });
        note('press End on People');
        await people.press('End');
        await page.waitForFunction(
          () => document.querySelector('output')?.textContent?.trim() === '24',
          undefined,
          { timeout: 5000 }
        );
        note('People updated');
        assert.doesNotMatch(
          await page.locator('pre').innerText(),
          /const fare/
        );
        await page.context().setOffline(true);
        await page.getByRole('button', { name: 'Continue stream' }).click();
        const travel = page.getByRole('combobox', { name: 'Transport' });
        await travel.selectOption({ label: 'Coach' });
        const lunch = page.getByRole('checkbox', { name: 'Include lunch' });
        await lunch.uncheck();
        await lunch.focus();
        await page
          .getByText('$7056', { exact: true })
          .waitFor({ timeout: 5000 });
        const firstBar = await page
          .locator('.track span')
          .first()
          .elementHandle();
        assert.ok(firstBar);
        await page
          .getByText('Complete', { exact: true })
          .waitFor({ timeout: 6000 });
        assert.equal(
          await lunch.evaluate((el) => document.activeElement === el),
          true
        );
        assert.equal(await page.locator('figure').count(), 2);
        assert.match(await page.locator('pre').innerText(), /const fare/);
        assert.ok(await firstBar.evaluate((el) => el.isConnected));
        await page
          .getByRole('button', { name: 'Program', exact: true })
          .click();
        const part = page.getByRole('combobox', { name: 'Compiled revision' });
        assert.equal(await part.locator('option').count(), 8);
        await part.selectOption('1');
        assert.match(await page.locator('pre').innerText(), /useState/);
        await part.selectOption('6');
        const update = await page.locator('pre').innerText();
        assert.match(update, /Total by trip length/);
        assert.doesNotMatch(update, /useState|Three-day costs/);
        await page.getByRole('button', { name: 'Frame', exact: true }).click();
        assert.deepEqual(await page.locator('.bars b').allTextContents(), [
          '6,480',
          '576',
          '0',
        ]);
        const line = page.locator('polyline');
        const initial = await still(line, 'points');
        assert.ok(initial && !initial.includes('NaN'));
        await page.locator('summary').click();
        const cells = page.locator('details td');
        assert.deepEqual(await cells.allTextContents(), [
          '2,736',
          '4,896',
          '7,056',
          '9,216',
          '11,376',
        ]);
        await lunch.check();
        await page
          .getByText('$8208', { exact: true })
          .waitFor({ timeout: 5000 });
        assert.notEqual(await still(line, 'points'), initial);
        assert.equal(await cells.nth(2).innerText(), '8,208');
        assert.equal(
          await page
            .locator('details')
            .evaluate((el) => el.hasAttribute('open')),
          true
        );
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth
          ),
          true
        );
        await page.context().setOffline(false);
        note('open Print studio');
        await page.getByRole('link', { name: 'Print studio' }).click();
        // The first frame enables Continue before the framework paints the
        // slider above it. Wait for that layout before targeting the button.
        const copies = page.getByRole('slider', { name: 'Copies' });
        await copies.waitFor({ timeout: 8000 });
        assert.equal(await copies.inputValue(), '30');
        const status = page.locator('#status');
        assert.equal(await status.innerText(), 'Paused');
        note('continue Print studio');
        await page.getByRole('button', { name: 'Continue stream' }).click();
        await status.filter({ hasText: /^(Streaming|Complete)$/ }).waitFor({
          timeout: 5000,
        });
        await page
          .getByText('Complete', { exact: true })
          .waitFor({ timeout: 10000 });
        const curve = await page.locator('polyline').elementHandle();
        assert.ok(curve);
        await copies.press('End');
        await page
          .getByText('$230', { exact: true })
          .waitFor({ timeout: 5000 });
        assert.match(
          await page.locator('#updates').innerText(),
          /3 of 7 updated/
        );
        assert.ok(await curve.evaluate((el) => el.isConnected));
        await page
          .getByRole('combobox', { name: 'Paper' })
          .selectOption({ label: 'Gloss' });
        await page
          .getByText('$330', { exact: true })
          .waitFor({ timeout: 5000 });
        assert.match(
          await page.locator('#updates').innerText(),
          /4 of 7 updated/
        );
        assert.ok(!(await curve.evaluate((el) => el.isConnected)));
        await page.addInitScript(() =>
          Object.defineProperty(window, 'Worker', { value: undefined })
        );
        await page.reload();
        await page.locator('#fallback').waitFor({ timeout: 5000 });
        assert.equal(await page.getByRole('slider').count(), 0);
        assert.deepEqual(errors, []);
        console.log(browserType.name(), renderer, 'passed');
        await page.close();
      }
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
      });
      let wasmFetches = 0;
      page.on('request', (request) => {
        if (new URL(request.url()).pathname.endsWith('.wasm')) wasmFetches++;
      });
      await page.goto(server.resolvedUrls?.local[0] + 'workers.html?count=5');
      const first = page.locator('#order-1');
      const second = page.locator('#order-2');
      await first.locator('polyline').waitFor({ timeout: 5000 });
      assert.equal(await page.locator('[data-phase=idle]').count(), 4);
      await first.getByRole('slider', { name: 'Copies' }).press('End');
      await first.getByRole('combobox').selectOption({ label: 'Gloss' });
      await first.getByRole('checkbox').check();
      await first.getByText('$355', { exact: true }).waitFor({ timeout: 5000 });
      const chart = await first.locator('polyline').elementHandle();
      assert.ok(chart);
      await second.evaluate((el) => el.scrollIntoView());
      await page
        .locator('#order-1[data-phase=suspended]')
        .waitFor({ timeout: 5000 });
      await second.getByText('$90', { exact: true }).waitFor({ timeout: 5000 });
      await first.evaluate((el) => el.scrollIntoView());
      await page
        .locator('#order-1[data-phase=active]')
        .waitFor({ timeout: 5000 });
      assert.ok(await chart.evaluate((el) => el.isConnected));
      assert.equal(await first.getByRole('checkbox').isChecked(), true);
      assert.equal(
        await first.locator('option:checked').textContent(),
        'Gloss'
      );
      await first.getByRole('slider', { name: 'Designs' }).press('End');
      await first.getByText('$400', { exact: true }).waitFor({ timeout: 5000 });
      assert.ok(!(await chart.evaluate((el) => el.isConnected)));
      assert.equal(
        await first.locator('.bar-row b').nth(1).textContent(),
        '75'
      );
      await page
        .locator('#order-2[data-phase=suspended]')
        .waitFor({ timeout: 5000 });
      await page.locator('footer').evaluate((el) => el.scrollIntoView());
      await page
        .locator('#order-1[data-phase=suspended]')
        .waitFor({ timeout: 5000 });
      assert.equal(await page.locator('[data-phase=active]').count(), 0);
      assert.equal(wasmFetches, 1);
      assert.equal(await page.locator('[data-wasm=shared]').count(), 2);
      assert.equal(await page.locator('[data-mib="16"]').count(), 2);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        )
      );
      await page.close();
      console.log(browserType.name(), 'worker lifecycle passed');
      const retry = await browser.newPage();
      await retry.route('**/*.wasm', (route) => route.abort(), { times: 1 });
      await retry.goto(server.resolvedUrls?.local[0] + 'workers.html?count=5');
      await retry
        .locator('#order-1')
        .getByText('Unavailable')
        .waitFor({ timeout: 5000 });
      await retry.locator('#order-2').evaluate((el) => el.scrollIntoView());
      await retry
        .locator('#order-2[data-wasm=shared] polyline')
        .waitFor({ timeout: 5000 });
      await retry.close();
      console.log(browserType.name(), 'a failed engine request is not kept');
      const compact = await browser.newPage({
        viewport: { width: 390, height: 844 },
      });
      await compact.goto(
        server.resolvedUrls?.local[0] + 'workers.html?count=5&wasm=compact'
      );
      const order = compact.locator('#order-1');
      await order.locator('polyline').waitFor({ timeout: 5000 });
      assert.equal(await order.getAttribute('data-mib'), '8');
      await order.getByRole('combobox').selectOption({ label: 'Gloss' });
      await order.getByText('$120', { exact: true }).waitFor({ timeout: 5000 });
      await compact.locator('#order-2').evaluate((el) => el.scrollIntoView());
      await compact
        .locator('#order-1[data-phase=suspended]')
        .waitFor({ timeout: 5000 });
      await compact
        .locator('#order-2')
        .getByText('$90', { exact: true })
        .waitFor({ timeout: 5000 });
      await order.evaluate((el) => el.scrollIntoView());
      await compact
        .locator('#order-1[data-restore][data-phase=active]')
        .waitFor({ timeout: 5000 });
      await order.getByRole('checkbox').check();
      await order.getByText('$145', { exact: true }).waitFor({ timeout: 5000 });
      assert.equal(
        await compact.locator('[data-wasm=compact][data-mib="8"]').count(),
        2
      );
      await compact.close();
      console.log(browserType.name(), '8 MiB worker lifecycle passed');
      const root = server.resolvedUrls?.local[0];
      assert.ok(root);
      await checkPool(browser, root);
      console.log(browserType.name(), 'pool lifecycle passed');
      if (browserType === chromium) {
        await checkPoolFaults(browser, root);
        console.log('chromium pooled failure propagation passed');
      }
    } catch (error) {
      // The pages that were still open: the others left theirs on closing.
      const open = browser.contexts().flatMap((context) => context.pages());
      for (const [i, page] of open.entries())
        await leaveEvidence(page, 'page ' + (i + 1));
      throw error;
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
