import assert from 'node:assert/strict';
import type { Browser, Page } from 'playwright';
import { limits } from '../src/clock';
import { leaveEvidence } from './evidence';

async function visit(page: Page, id: number) {
  const card = page.locator('#order-' + id);
  await card.evaluate((el) => el.scrollIntoView());
  await card.locator('polyline').waitFor({ timeout: 5000 });
  return card;
}

export async function checkPool(browser: Browser, url: string) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 850 },
  });
  try {
    await page.goto(url + 'workers.html?count=5&pool=2');
    const first = await visit(page, 1);
    await first.getByRole('checkbox').check();
    await first.getByText('$115', { exact: true }).waitFor({ timeout: 5000 });
    await visit(page, 2);
    const third = await visit(page, 3);
    await third.getByText('$90', { exact: true }).waitFor({ timeout: 5000 });
    await page
      .locator('#order-1[data-phase=suspended]')
      .waitFor({ timeout: 5000 });
    await first.evaluate((el) => el.scrollIntoView());
    await page
      .locator('#order-1[data-restore][data-phase=active]')
      .waitFor({ timeout: 5000 });
    await first.getByRole('slider', { name: 'Copies' }).press('End');
    await first.getByText('$255', { exact: true }).waitFor({ timeout: 5000 });
    assert.equal(
      await page.locator('#workers').getAttribute('data-workers'),
      '2'
    );
    await page.locator('footer').evaluate((el) => el.scrollIntoView());
    await page.waitForFunction(
      () => document.querySelectorAll('[data-phase=suspended]').length === 3,
      null,
      { timeout: 5000 }
    );
    if (browser.browserType().name() === 'chromium') {
      assert.equal(page.workers().length, 2);
      await page
        .locator('#workers[data-workers="0"]')
        .waitFor({ timeout: 13000 });
      await first.evaluate((el) => el.scrollIntoView());
      await page
        .locator('#order-1[data-phase=active]')
        .waitFor({ timeout: 5000 });
      await first.getByRole('checkbox').uncheck();
      console.log(
        'Replay after idle eviction (ms)',
        await first.getAttribute('data-restore')
      );
      await first.getByText('$230', { exact: true }).waitFor({ timeout: 5000 });
      assert.equal(page.workers().length, 1);
    }
  } catch (error) {
    await leaveEvidence(page, 'pool');
    throw error;
  } finally {
    await page.close();
  }
}

// Test-only fault injection before the fourth answer reaches QuickJS. Submit edits
// to one sibling and one independent worker while the fourth guest is running.
export async function checkPoolFaults(browser: Browser, url: string) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 850 },
  });
  try {
    await page.addInitScript(() => {
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (packet, ...rest: unknown[]) {
        if (
          packet?.type !== 'pool' ||
          packet.id !== 4 ||
          packet.request.type !== 'install'
        )
          return Reflect.apply(send, this, [packet, ...rest]);
        packet.request.program = {
          kind: 'full',
          revision: 1,
          source: '()=>{while(true){}}',
        };
        Reflect.apply(send, this, [packet, ...rest]);
        for (const id of [1, 2]) {
          const card = document.querySelector('#order-' + id);
          const slider =
            card?.querySelector<HTMLInputElement>('input[type=range]');
          const metric = card?.querySelector('.metric b');
          if (!(card instanceof HTMLElement) || !slider || !metric)
            throw Error('Missing calculator');
          const start = performance.now();
          const observer = new MutationObserver(() => {
            if (metric.textContent === '$130') {
              card.dataset.delay = String(performance.now() - start);
              observer.disconnect();
            }
          });
          observer.observe(metric, {
            childList: true,
            characterData: true,
            subtree: true,
          });
          slider.valueAsNumber = 50;
          slider.dispatchEvent(new Event('input', { bubbles: true }));
        }
      };
    });
    await page.goto(url + 'workers.html?count=5&policy=always&pool=2');
    const first = await visit(page, 1);
    const physical = page.workers()[0];
    const second = await visit(page, 2);
    await visit(page, 3);
    await page.locator('#order-4').evaluate((el) => el.scrollIntoView());
    // The first reply of a shared worker may take 10 seconds by design, and a
    // busy computer needs some of them to use up the loop's allowance of work.
    await page
      .locator('#order-4[data-phase=disposed]')
      .waitFor({ timeout: 15_000 });
    await page.waitForFunction(
      () => document.querySelectorAll('[data-delay]').length === 2,
      null,
      { timeout: 5000 }
    );
    console.log(
      'During guest timeout, independent / sibling edits (ms)',
      await first.getAttribute('data-delay'),
      await second.getAttribute('data-delay')
    );
    assert.equal(await page.locator('[data-phase=active]').count(), 3);
    assert.equal(page.workers().length, 2);

    // Simulate a silent worker exit. An edit must hit the host deadline and
    // stop the requesting answer. Its neighbor should recover with its state.
    const third = page.locator('#order-3');
    await third.getByRole('checkbox').check();
    await third.getByText('$115', { exact: true }).waitFor({ timeout: 5000 });
    const closed = physical.waitForEvent('close', { timeout: 5000 });
    await physical.evaluate(() => {
      setTimeout(() => self.close(), 0);
    });
    await closed;
    await first.getByRole('slider', { name: 'Copies' }).press('End');
    await page
      .locator('#order-1[data-phase=disposed]')
      .waitFor({ timeout: limits.shared.replyMs + 5000 });
    assert.ok(
      await first
        .locator('answer-view')
        .evaluate((el) => (el as HTMLElement).inert)
    );
    await page
      .locator('#order-3[data-phase=active][data-restore]')
      .waitFor({ timeout: 5000 });
    await third.getByRole('slider', { name: 'Copies' }).press('End');
    await third.getByText('$255', { exact: true }).waitFor({ timeout: 5000 });
    await second.getByRole('slider', { name: 'Copies' }).press('End');
    await second.getByText('$230', { exact: true }).waitFor({ timeout: 5000 });
    const fifth = await visit(page, 5);
    await fifth.getByText('$90', { exact: true }).waitFor({ timeout: 5000 });
    assert.equal(page.workers().length, 2);
  } catch (error) {
    await leaveEvidence(page, 'pool faults');
    throw error;
  } finally {
    await page.close();
  }
}
