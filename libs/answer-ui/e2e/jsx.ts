import { still } from './still';
import assert from 'node:assert/strict';
import { chromium, type Page } from 'playwright';
import { compileAnswerUi } from '../src/compiler-api';

import { exerciseStudy } from './studies';
import { studies } from '../demo/studies';
import { direct } from '../demo/direct';
import { exerciseDirect } from './direct';
const presets = {
  pad: 'Pad',
  trim: 'Trim',
  triangle: 'Triangle',
  stepper: 'Stepper',
  bars: 'Bars',
  bounce: 'Flight',
  curve: 'Curve',
  kite: 'Kite',
  rhythm: 'Pads',
} as const;
type Preset = keyof typeof presets;

export async function checkJsx(
  page: Page,
  name: Preset,
  mode: 'live' | 'replay' | 'preset' = 'preset'
) {
  const view = page.locator('answer-view');
  const wait = async (selector: string, text: RegExp) => {
    const problem = page.locator('#problem:visible');
    await page
      .locator(selector, { hasText: text })
      .or(problem)
      .first()
      .waitFor({
        timeout: mode === 'live' && selector === '#progress' ? 50000 : 8000,
      });
    assert.equal(await problem.count(), 0, await page.innerText('#problem'));
  };
  if (mode !== 'preset') {
    if (mode === 'replay') {
      await page.click('#replay');
    } else {
      await page.check('#hold');
      await page.click('#generate');
    }
    await wait('#progress', /Rendering paused/);
    if (mode === 'replay')
      assert.doesNotMatch(await page.inputValue('#editor'), /\n:::\s*$/);
    console.log(name, 'first child', await page.innerText('#metrics'));
  } else {
    await page.click('#' + name);
    await wait('#progress', /Local preview/);
  }

  const button = (name: RegExp) =>
    view.locator('button').and(view.getByRole('button', { name }));
  const ball = view.locator('circle').first();
  const rects = view.locator('rect[role=button]');
  const study = name === 'curve' || name === 'kite' || name === 'rhythm';
  const gesture = name === 'pad' || name === 'trim' || name === 'triangle';
  if (gesture) await exerciseDirect(page, name, 'early');
  else if (study) await exerciseStudy(page, name, 'early');
  else if (name === 'stepper') {
    await button(/add seat/i).click();
    await button(/add seat/i).click();
    await wait('answer-view span', /\b5\b/);
  } else if (name === 'bars') {
    assert.equal(await rects.count(), 5);
    assert.deepEqual(
      await rects.evaluateAll((nodes) =>
        nodes.map((r) => Number(r.getAttribute('height')))
      ),
      [72, 116, 94, 132, 82]
    );
    const fourth = rects.nth(3);
    const fill = await fourth.getAttribute('fill');
    await fourth.press('Enter');
    await page.waitForFunction(
      (color) =>
        document
          .querySelectorAll('answer-view rect[role=button]')[3]
          ?.getAttribute('fill') !== color,
      fill
    );
    assert.ok(await fourth.evaluate((el) => el === document.activeElement));
  } else {
    await button(/launch/i).click();
    await wait('#clocks', /^1$/);
  }
  if (mode !== 'preset') {
    await page.click('#resume');
    await wait('#progress', /Complete/);
    console.log(name, await page.innerText('#metrics'));
  }
  const src = await page.inputValue('#editor');
  assert.match(src, new RegExp('function ' + presets[name] + '\\s*\\('));
  assert.doesNotMatch(src, /useControl\(/);
  assert.equal(compileAnswerUi(src).length, Number(await page.innerText('#rev')));
  if (gesture) await exerciseDirect(page, name, 'complete');
  else if (study) await exerciseStudy(page, name, 'complete');
  else if (name === 'stepper') {
    await wait('answer-view', /96\.00/);
    await button(/remove seat/i).click();
    await button(/remove seat/i).click();
    await wait('answer-view', /72\.00/);
  } else if (name === 'bars') {
    await wait('answer-view span', /132/);
    await rects.first().click();
    await wait('answer-view span', /72/);
  } else {
    const cy = await ball.getAttribute('cy');
    assert.ok(cy);
    await page.waitForFunction(
      (y) =>
        document.querySelector('answer-view circle')?.getAttribute('cy') !== y,
      cy
    );
    await button(/pause/i).click();
    await wait('#clocks', /^0$/);
    const paused = await still(ball, 'cy');
    await page.click('#hide');
    await wait('#phase', /suspended/);
    await page.click('#hide');
    await wait('#phase', /active/);
    assert.equal(await still(ball, 'cy'), paused);
    await button(/reset/i).click();
    await wait('answer-view span', /\b0\.00\s*m\b/i);
    if (mode === 'preset') assert.equal(await still(ball, 'cy'), '162');
  }
}
const liveStudies = process.argv.includes('--live-studies');
const liveDirect = process.argv.includes('--live-direct');
if (process.argv.includes('--live-jsx') || liveStudies || liveDirect) {
  const browser = await chromium.launch();
  try {
    const base = 'http://127.0.0.1:' + (process.env.HOOKS_PORT ?? 4328);
    const failures: unknown[] = [];
    const names = (Object.keys(presets) as Preset[]).filter(
      (name) =>
        Object.hasOwn(studies, name) === liveStudies &&
        Object.hasOwn(direct, name) === liveDirect &&
        (!process.env.JSX_EXAMPLE || process.env.JSX_EXAMPLE === name)
    );
    assert.ok(names.length, 'Unknown JSX example');
    for (const name of names) {
      const page = await browser.newPage();
      const errors: string[] = [];
      page.on('pageerror', (err) => errors.push(err.message));
      page.setDefaultTimeout(7000);
      try {
        await page.goto(
          base +
            '/hooks.html?example=' +
            name +
            (name === 'bars' || name === 'rhythm' || name === 'trim'
              ? '&renderer=react'
              : '')
        );
        await page.locator('#progress', { hasText: 'Local preview' }).waitFor();
        await checkJsx(page, name, 'live');
        assert.deepEqual(errors, []);
      } catch (err) {
        console.error(
          name,
          err,
          await page.innerText('#problem'),
          await page.inputValue('#editor')
        );
        failures.push(err);
      } finally {
        await page.close();
      }
    }
    assert.equal(failures.length, 0, 'Failed live JSX examples');
  } finally {
    await browser.close();
  }
}
