import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright';
import { compileAnswerUi } from '../src/compiler-api';

const cases = {
  angular:
    'Build a gear rental estimate with exactly four components. First a Days slider 1 to 10 initially 2, then an Include camera toggle initially off, then a Total metric (digits only) and a bar chart of base versus camera costs. Inside useRental declare const cameraCost = enabled ? days * 25 : 0 and const total = 120 + cameraCost. Return both with the controls. Use 120 as the flat base.',
  react:
    'Build a savings forecast with exactly three components. First a Monthly slider 1 to 100 initially 10, then a Years slider 1 to 30 initially 3, then a Total metric (digits only). Inside useForecast declare const annual = monthly * 12 and const total = annual * years. Return both with the controls. No interest.',
  print:
    'Quote a small print job with four components. First a Paper dropdown with Matte (default) and Gloss. Then a Rush toggle initially off. Then a Copies slider 1 to 100 initially 10. Finish with a Total metric in plain digits. Matte costs $3 per copy, Gloss costs $4 per copy. Rush adds $18 to the entire job.',
};
async function exercise(page: Page, renderer: keyof typeof cases) {
  const port = Number(process.env.HOOKS_PORT ?? 4328);
  const view = page.locator('answer-view');
  const sliders = view.getByRole('slider');
  const metric = async (value: number, derived: number) => {
    await view
      .locator('.metric b', { hasText: new RegExp('^' + value + '$') })
      .waitFor();
    assert.equal(await page.innerText('#formulas'), derived + ' of 2');
  };
  const wait = async (selector: string, text: string) => {
    const failure = page.locator('#problem:visible');
    await page
      .locator(selector, { hasText: text })
      .or(failure)
      .first()
      .waitFor({ timeout: 50000 });
    assert.equal(await failure.count(), 0, await page.innerText('#problem'));
  };
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let posts = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST') posts++;
  });
  page.setDefaultTimeout(8000);
  await page.goto(
    'http://127.0.0.1:' +
      port +
      '/hooks.html?fixtures&renderer=' +
      (renderer === 'print' ? 'react' : renderer) +
      (renderer === 'react' ? '&dedicated' : '')
  );
  await wait('#progress', 'Local preview');
  await page.fill('#prompt', cases[renderer]);
  await page.check('#hold');
  await page.click('#generate');
  // Observe revision one at frame cadence. Locator backoff can exceed the
  // entire interval between the first slider and the closing delimiter.
  await page.waitForFunction(
    () =>
      document.getElementById('progress')?.textContent === 'Rendering paused' ||
      document.getElementById('problem')?.hidden === false,
    undefined,
    { timeout: 50000 }
  );
  assert.equal(await page.innerText('#problem'), '');
  assert.match(
    await page.inputValue('#editor'),
    /useControl\(/,
    'Expected an early control'
  );
  assert.equal(await page.innerText('#formulas'), '0 of 0');
  const beforeHookEnd = !/\n\s*:::\s*\n/.test(await page.inputValue('#editor'));
  if (renderer === 'print') {
    const paper = view.getByRole('combobox');
    await paper.selectOption({ label: 'Gloss' });
    const rush = view.getByRole('checkbox');
    await rush.check();
    await sliders.fill('40');
    await view.locator('output', { hasText: '40' }).waitFor();
    await page.click('#resume');
    await wait('#progress', 'Complete');
    const src = await page.inputValue('#editor');
    assert.equal(src.match(/useControl\(/g)?.length, 3);
    assert.equal(compileAnswerUi(src).length, 4);
    const total = (value: number) =>
      view
        .locator('.metric b', { hasText: new RegExp('^' + value + '$') })
        .waitFor();
    await total(178);
    await paper.selectOption({ label: 'Matte' });
    await total(138);
    await rush.uncheck();
    await total(120);
    assert.deepEqual(errors, []);
    assert.equal(posts, 1);
    console.log(
      renderer,
      { beforeHookEnd },
      await page.innerText('#metrics'),
      src
    );
    return;
  }
  const rental = renderer === 'angular';
  await sliders.first().fill(rental ? '4' : '15');
  await view.locator('output', { hasText: rental ? '4' : '15' }).waitFor();
  console.log(renderer, {
    beforeHookEnd,
    editedBeforeHookEnd: !/\n\s*:::\s*\n/.test(
      await page.inputValue('#editor')
    ),
  });
  await page.click('#resume');
  await wait('#progress', 'Complete');
  const src = await page.inputValue('#editor');
  assert.doesNotMatch(src, /:::logic/);
  assert.match(src, /:::hooks/);
  assert.equal(src.match(/useControl\(/g)?.length, 2);
  assert.equal(compileAnswerUi(src).length, rental ? 4 : 3);
  assert.match(await page.innerText('#engine'), /Effect Atom/);
  await metric(rental ? 120 : 540, 0);
  if (rental) {
    const toggle = view.getByRole('checkbox');
    await toggle.check();
    await metric(220, 2);
    await sliders.fill('6');
    await metric(270, 2);
    await toggle.uncheck();
    await metric(120, 2);
    await sliders.fill('7');
    await view.locator('output', { hasText: '7' }).waitFor();
    await metric(120, 0);
  } else {
    await sliders.nth(1).fill('4');
    await metric(720, 1);
    await page.click('#hide');
    await wait('#phase', 'suspended');
    await page.click('#hide');
    await wait('#phase', 'active');
    await sliders.nth(1).fill('2');
    await metric(360, 1);
  }
  assert.equal(posts, 1);
  assert.deepEqual(errors, []);
  console.log(
    renderer,
    await page.innerText('#metrics'),
    await page.innerText('#engine'),
    src
  );
}
const browser = await chromium.launch();
try {
  for (const name of ['angular', 'react', 'print'] as const) {
    const page = await browser.newPage();
    try {
      await exercise(page, name);
    } catch (error) {
      console.error(
        name,
        await page.innerText('#problem'),
        await page.inputValue('#editor'),
        await page.innerText('#formulas')
      );
      throw error;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
