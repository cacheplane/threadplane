import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright';
import { compileAnswerUi } from '../src/compiler-api';
import { checkJsx } from './jsx';

/** Also exercised by the offline browser suite using the bundled fixture. */
export async function checkHooks(
  page: Page,
  base: string,
  renderer: string,
  live = false
) {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  const dedicated = renderer === 'react';
  const view = page.locator('answer-view');
  const failure = page.locator('#problem:visible');
  let posts = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST') posts++;
  });
  page.setDefaultTimeout(12000);
  await page.goto(
    base +
      'hooks.html?fixtures&renderer=' +
      renderer +
      (dedicated ? '&dedicated' : '')
  );
  await page.locator('#progress', { hasText: 'Local preview' }).waitFor();
  async function expectText(
    sel: string,
    text: string | RegExp,
    timeout = 7000
  ) {
    try {
      await page
        .locator(sel, { hasText: text })
        .or(failure)
        .first()
        .waitFor({ timeout });
    } catch (e) {
      console.error(
        renderer,
        await page.innerText('#progress'),
        await page.innerText('#metrics'),
        await page.innerText('#phase'),
        { posts, errors }
      );
      throw e;
    }
    assert.equal(
      await failure.count(),
      0,
      (await page.locator('#problem').textContent()) ?? ''
    );
  }
  if (live) {
    if (dedicated)
      await page.fill(
        '#prompt',
        'Make a 200ms interval counter from zero with a Start / Pause button first, a numeric Count metric, Reset button and a fixed explanatory text. No other controls. Use a custom hook.'
      );
    await page.check('#hold');
    await page.click('#generate');
    await expectText('#progress', 'Rendering paused', 50000);
    assert.equal(await page.innerText('#rev'), '1');
  }
  const toggle = view.locator('button').first();
  await toggle.click();
  await expectText('#clocks', '1');
  await expectText('#engine', 'Effect Atom');
  if (live) {
    await page.click('#resume');
    await expectText('#progress', 'Complete', 50000);
    const programs = compileAnswerUi(await page.inputValue('#editor'));
    assert.ok(programs[0].kind === 'init' && programs[0].atoms);
    assert.equal(programs.length, Number(await page.innerText('#rev')));
  }
  await expectText('answer-view .metric b', /[1-9]/);
  const metric = view.locator('.metric b');
  const count = Number(await page.innerText('#rev'));
  await expectText('#kept', count - 1 + ' of ' + count);
  if (!dedicated || !live) {
    await view.getByRole('button', { name: /^lap$/i }).click();
    await expectText('answer-view strong', /[1-9]/);
  }
  await page.click('#hide');
  await expectText('#phase', 'suspended');
  assert.equal(await page.innerText('#clocks'), '0');
  const held = await metric.textContent();
  const lap = await view.locator('strong').allTextContents();
  await page.waitForTimeout(350);
  assert.equal(await metric.textContent(), held);
  await page.click('#hide');
  await expectText('#phase', 'active');
  await expectText('#clocks', '1');
  await page.waitForFunction(
    (v) => document.querySelector('answer-view .metric b')?.textContent !== v,
    held
  );
  assert.deepEqual(await view.locator('strong').allTextContents(), lap);
  await toggle.click();
  await expectText('#clocks', '0');
  const paused = await metric.textContent();
  await page.waitForTimeout(320);
  assert.equal(await metric.textContent(), paused);
  console.log(renderer, await page.innerText('#metrics'), {
    held,
    paused,
    lap,
    posts,
  });
  await view.getByRole('button', { name: /reset/i }).click();
  await expectText('answer-view .metric b', /^0/);
  if (!live) {
    const source = await page.inputValue('#editor');
    await page.fill('#editor', source + '\n<bad />');
    await failure.waitFor();
    assert.equal(await toggle.innerText(), 'Start');
    await page.fill('#editor', source.replace('"Elapsed"', '"Duration"'));
    // On a phone the editor is below the preview. A fresh answer doesn't
    // lease a worker until its target intersects the viewport.
    await view.scrollIntoViewIfNeeded();
    await expectText('answer-view .metric', 'Duration');
    await page.click('#savings');
    await expectText('answer-view .metric', 'Saved');
    await view.getByRole('slider').fill('35');
    await expectText('#kept', '5 of 6');
    await view.getByRole('button', { name: 'Add' }).click();
    await expectText('answer-view .metric b', '35');
    await expectText('answer-view .bar-row b', '35');
    await expectText('#kept', '4 of 6');
    await expectText('#evaluated', '3, 4');
    await page.click('#projection');
    await expectText('answer-view .metric', 'Forecast');
    await view.getByRole('slider').fill('47');
    await expectText('#kept', '3 of 4');
    await expectText('#formulas', '0 of 2');
    await view.getByRole('checkbox').check();
    await expectText('#formulas', '2 of 2');
    await expectText('answer-view .metric b', '564');
    await view.getByRole('slider').fill('48');
    await expectText('answer-view .metric b', '576');
    await page.click('#score');
    await expectText('answer-view .metric', 'Score');
    await view.getByRole('button', { name: 'Home +1' }).click();
    await expectText('answer-view .metric b', '1 – 0');
    await view.getByRole('button', { name: 'Undo' }).click();
    await expectText('answer-view .metric b', '0 – 0');
    assert.ok(await view.getByRole('button', { name: 'Undo' }).isDisabled());
    await page.click('#early');
    await expectText('#progress', 'Rendering paused');
    assert.doesNotMatch(await page.inputValue('#editor'), /<stack>/);
    const copies = view.getByRole('slider');
    const control = await copies.elementHandle();
    await copies.fill('40');
    await expectText('answer-view output', '40');
    const paper = view.getByRole('combobox');
    await paper.selectOption({ label: 'Gloss' });
    await view.getByRole('checkbox').check();
    await expectText('#engine', '3 state slots');
    await expectText('#formulas', '0 of 0');
    await page.click('#resume');
    await view.scrollIntoViewIfNeeded();
    await expectText('answer-view .metric b', '$178');
    assert.ok(
      await copies.evaluate((node, original) => node === original, control)
    );
    await view.getByRole('checkbox').uncheck();
    await expectText('answer-view .metric b', '$160');
    await expectText('#formulas', '2 of 3');
    await view.getByRole('button', { name: 'Reset' }).click();
    await expectText('answer-view .metric b', '$30');
    for (const name of [
      'stepper',
      'bars',
      'bounce',
      'curve',
      'rhythm',
      'kite',
      'pad',
      'trim',
      'triangle',
    ] as const) {
      await checkJsx(page, name);
      await checkJsx(page, name, 'replay');
    }
  }
  assert.deepEqual(errors, []);
  assert.equal(posts, live ? 1 : 0);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  );
}
async function liveSavings(page: Page, base: string) {
  const view = page.locator('answer-view');
  await page.goto(base + 'hooks.html?fixtures&renderer=react');
  await page.locator('#progress', { hasText: 'Local preview' }).waitFor();
  await page.fill(
    '#prompt',
    'Build a savings tracker, starting at zero. Use exactly six components in order. An Add button first, a Deposit slider 1 to 100 initially 10, a Saved metric, a two-bar chart comparing saved with 500, a Reset button, a fixed text. Add increases saved by the current deposit. No timer.'
  );
  await page.check('#hold');
  await page.click('#generate');
  async function progress(status: string) {
    const failure = page.locator('#problem:visible');
    await page
      .locator('#progress', { hasText: status })
      .or(failure)
      .first()
      .waitFor({ timeout: 50000 });
    assert.equal(await failure.count(), 0, await page.innerText('#problem'));
  }
  await progress('Rendering paused');
  const add = view.getByRole('button', { name: /add/i });
  await add.click();
  await page.locator('#kept', { hasText: '1 of 1' }).waitFor();
  await page.click('#resume');
  await progress('Complete');
  assert.match(await page.innerText('#engine'), /Effect Atom/);
  const metric = (v: number) =>
    view
      .locator('.metric b', { hasText: String(v) })
      .waitFor({ timeout: 5000 });
  await metric(10);
  await view.getByRole('slider').fill('35');
  await page.locator('#kept', { hasText: '5 of 6' }).waitFor({ timeout: 5000 });
  await add.click();
  await metric(45);
  await view
    .locator('.bar-row b', { hasText: '45' })
    .waitFor({ timeout: 5000 });
  assert.equal(await page.innerText('#kept'), '4 of 6');
  await page.click('#hide');
  await page.locator('#phase', { hasText: 'suspended' }).waitFor();
  await page.click('#hide');
  await page.locator('#phase', { hasText: 'active' }).waitFor();
  await add.click();
  await metric(80);
  console.log(
    'Savings',
    await page.innerText('#metrics'),
    await page.innerText('#engine'),
    await page.innerText('#kept')
  );
}
if (process.argv.includes('--live-hooks')) {
  const browser = await chromium.launch();
  try {
    const port = Number(process.env.HOOKS_PORT ?? 4328);
    for (const name of ['angular', 'react']) {
      const page = await browser.newPage({
        viewport: { width: name === 'react' ? 390 : 1280, height: 900 },
      });
      try {
        await checkHooks(page, 'http://127.0.0.1:' + port + '/', name, true);
        if (name === 'react')
          await liveSavings(page, 'http://127.0.0.1:' + port + '/');
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}
