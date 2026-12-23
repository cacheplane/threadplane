// The default renderer in a real browser: `nx run intelligent-ui:e2e-view`.
// jsdom has no layout, no pointer capture and no cascade, so the unit tests
// stub all three. This drives the package's own React and Angular renderer,
// style sheet and chat registrations in Chromium with a real mouse.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium, type Page } from 'playwright';
import { viewPointer } from '../src/view/codes';

const bundle = await build({
  entryPoints: ['e2e/view-page.ts'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  write: false,
  logLevel: 'error',
  // Every case supplies its own guest. The engine stays out of the page.
  external: ['./index.js'],
  define: { 'process.env.NODE_ENV': '"development"' },
});
const script = bundle.outputFiles[0].text;

async function check(page: Page, framework: 'react' | 'angular') {
  const scope = (name: string) =>
    page.locator('[data-case="' + framework + '-' + name + '"]');
  const style = (name: string, selector: string, property: string) =>
    scope(name)
      .locator(selector)
      .first()
      .evaluate(
        (node, key) => getComputedStyle(node).getPropertyValue(key),
        property
      );

  // Drag, in the coordinates of the SVG as the browser laid it out.
  const svg = scope('drag').locator('svg');
  await svg.waitFor();
  const box = await svg.boundingBox();
  assert.ok(box);
  // 200 by 100 units drawn 400 pixels wide: the style sheet scales it by two.
  assert.equal(Math.round(box.width), 400);
  assert.equal(Math.round(box.height), 200);
  const at = (x: number, y: number) =>
    [box.x + 2 * x + 0.5, box.y + 2 * y + 0.5] as const;
  await page.mouse.move(...at(20, 30));
  await page.mouse.down();
  await page.mouse.move(...at(100, 50), { steps: 4 });
  const moved: [number, number][] = await page.evaluate(
    (key) => (window as unknown as { sent: Record<string, [number, number][]> }).sent[key].slice(),
    framework
  );
  // Outside the drawing. The captured pointer still reports, clamped.
  await page.mouse.move(box.x + box.width + 150, box.y - 40, { steps: 2 });
  await page.mouse.up();
  const sent: [number, number][] = await page.evaluate(
    (key) => (window as unknown as { sent: Record<string, [number, number][]> }).sent[key],
    framework
  );
  assert.deepEqual(sent[0], [0, viewPointer(2, 'down', 20, 30)], framework + ' down');
  assert.deepEqual(moved.at(-1), [0, viewPointer(2, 'move', 100, 50)], framework + ' move');
  assert.ok(moved.length >= 3, framework + ' intermediate samples');
  assert.deepEqual(sent.at(-1), [0, viewPointer(2, 'up', 200, 0)], framework + ' up');
  // Released: more movement sends nothing.
  await page.mouse.move(...at(50, 50));
  assert.equal(
    await page.evaluate(
      (key) => (window as unknown as { sent: Record<string, unknown[]> }).sent[key].length,
      framework
    ),
    sent.length
  );
  assert.equal(await style('drag', 'circle', 'fill'), 'rgb(255, 175, 0)');
  assert.equal(await style('drag', 'svg', 'touch-action'), 'none');

  // The ready-made block and the packaged style sheet.
  await scope('ready').getByRole('slider', { name: 'Copies' }).waitFor();
  assert.equal(
    await style('ready', '.tp-answer-view label', 'background-color'),
    'rgb(230, 235, 242)'
  );
  assert.equal(await style('ready', '.tp-answer', 'margin-top'), '12px');
  const skeleton = scope('pending').locator('.tp-answer__skeleton');
  await skeleton.waitFor();
  assert.equal(await style('pending', '.tp-answer__skeleton', 'height'), '96px');
  assert.equal(
    await scope('pending').locator('.tp-answer').getAttribute('aria-busy'),
    'true'
  );
  await scope('failed').getByRole('button', { name: 'Again' }).waitFor();
  assert.equal(await scope('failed').getByRole('status').innerText(), 'Broken');
  assert.equal(await scope('failed').getByRole('slider').count(), 0);
  assert.equal(await style('failed', '.tp-answer__retry', 'min-height'), '44px');
  assert.equal(
    await style('failed', '.tp-answer__retry', 'background-color'),
    'rgb(255, 175, 0)'
  );

  // The chat registration: lazy renderer, feed and compiler, themed by a token.
  await scope('chat').getByRole('slider', { name: 'Count' }).waitFor();
  assert.equal(
    await style('chat', '.tp-answer-view label', 'background-color'),
    'rgb(1, 2, 3)'
  );
  assert.equal(
    await scope('chat').locator('.tp-answer').getAttribute('aria-busy'),
    'false'
  );
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 1400 } });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.setContent('<!doctype html><html><head></head><body></body></html>');
  await page.addScriptTag({ content: script, type: 'module' });
  await page.waitForFunction(() => 'mounted' in window, undefined, {
    timeout: 30000,
  });
  for (const framework of ['react', 'angular'] as const)
    await check(page, framework);
  // One style element for every block of both frameworks.
  assert.equal(await page.locator('head style[data-tp-answer]').count(), 1);
  assert.deepEqual(errors, []);
  // Nothing on the page asked the network for anything.
  assert.deepEqual(requests, []);
  console.log(
    'Default renderer passed in Chromium: drag, style sheet, ready-made block and chat registration, React and Angular'
  );
} finally {
  await browser.close();
}
