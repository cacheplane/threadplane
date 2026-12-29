import { still } from './still';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';

export async function checkPlayground(
  page: Page,
  base: string,
  renderer: string
) {
  const messages: string[] = [];
  page.on('pageerror', (e) => messages.push(e.message));
  page.setDefaultTimeout(10000);
  await page.goto(base + '?renderer=' + renderer);
  const view = page.locator('answer-view');
  const progress = (text: string) =>
    page.locator('#progress', { hasText: text }).waitFor();
  await progress('Local preview');
  const code = await page.inputValue('#editor');
  assert.match(code, /^function Answer/);
  assert.doesNotMatch(code, /:::/);
  assert.equal(await page.locator('#examples button').count(), 3);
  const move = view.getByRole('slider').first();
  await move.press('ArrowRight');
  await view.locator('circle[cx="141"]').waitFor();
  await page.fill('#editor', code.replace('area = base', 'area = missing'));
  await progress('Draft incomplete');
  assert.match(await page.innerText('#problem'), /missing.*line/);
  assert.equal(await still(view.locator('circle'), 'cx'), '141');
  await page.fill('#editor', code.replace('height = 100', 'height = 90'));
  await view.getByText('8100 square px').waitFor();
  await page.click('#pancakes');
  await view.getByText('240 g flour', { exact: true }).waitFor();
  await page.click('#replay');
  await progress('Rendering paused');
  await move.press('ArrowRight');
  await page.locator('#resume').click();
  await progress('Complete');
  await view.getByText('300 g flour', { exact: true }).waitFor();
  const draft = await page.inputValue('#editor');
  for (const name of [
    renderer === 'angular' ? 'React' : 'Angular',
    renderer === 'angular' ? 'Angular' : 'React',
  ]) {
    await page.getByRole('link', { name }).click();
    await page
      .locator('nav a[aria-current="page"]', { hasText: name })
      .waitFor();
    await view.getByText('300 g flour', { exact: true }).waitFor();
    assert.equal(await page.inputValue('#editor'), draft);
    await move.press('ArrowRight');
    await view.getByText('360 g flour', { exact: true }).waitFor();
    await move.press('ArrowLeft');
    await view.getByText('300 g flour', { exact: true }).waitFor();
  }
  await page.click('#growth');
  await view.getByText(/dollars after compounding/).waitFor();
  const checkWidth = async () =>
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Horizontal overflow at ' + page.url()
    );
  await checkWidth();
  if (renderer === 'angular') {
    await page.goto(new URL('gallery.html', base).href);
    await page.getByRole('button', { name: 'Recipe scaling' }).click();
    for (const id of ['#angular', '#react']) {
      const panel = page.locator(id);
      await panel.getByRole('slider', { name: 'People' }).press('ArrowRight');
      await panel.getByText('300 g flour', { exact: true }).waitFor();
    }
    await page.locator('#phase').selectOption('error');
    for (const id of ['#angular', '#react']) {
      const panel = page.locator(id);
      await panel.getByRole('button', { name: 'Retry' }).click();
      await panel.getByText('240 g flour', { exact: true }).waitFor();
    }
    await page.locator('#phase').selectOption('ready');
    await page.getByRole('button', { name: 'Weekly totals' }).click();
    for (const id of ['#angular', '#react']) {
      const panel = page.locator(id);
      const rows = panel.getByRole('table').getByRole('button');
      await rows.first().press('ArrowDown');
      assert.ok(await rows.nth(1).evaluate(el => el === document.activeElement));
      await page.keyboard.press('Enter');
      await panel.getByText('Tuesday · 5 km', { exact: true }).waitFor();
    }
    await page.getByRole('button', { name: 'Tide cycle' }).click();
    for (const id of ['#angular', '#react']) {
      const player = page.locator(id + ' .player');
      await player.locator('.player-at').waitFor();
      assert.ok(await player.evaluate(el => {
        const count = el.querySelector('.player-at')?.getBoundingClientRect();
        if (!count?.width) return false;
        return Array.from(el.querySelectorAll('.player-button')).every(button => {
          const r = button.getBoundingClientRect();
          return !r.width || r.left >= count.right || r.right <= count.left ||
            r.bottom <= count.top || r.top >= count.bottom;
        });
      }), 'Player buttons leave the step number visible');
    }
    await checkWidth();
  }
  assert.deepEqual(messages, []);
}
