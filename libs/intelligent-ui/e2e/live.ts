// Explicitly opt in with the verify-live target. Uses two paid generations on
// an already running local server. The ordinary e2e target runs offline fixtures.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createCompiler } from '../src/compiler';
import { createRuntime } from '../src/runtime';
import { validateFrame, type Program } from '../src/protocol';

const engine = await createRuntime();
function compile(source: string, mode: 'live' | 'live-all') {
  const programs: Program[] = [];
  const compiler = createCompiler((p) => programs.push(p), mode);
  for (const ch of source) compiler.push(ch);
  compiler.finish();
  return programs;
}

function compare(source: string) {
  const full = compile(source, 'live-all');
  const patches = compile(source, 'live');
  const baseline = engine.open();
  const incremental = engine.open();
  let edits = 0;
  let rebuilt = 0,
    eligible = 0;
  try {
    assert.equal(patches.length, full.length);
    for (const [i, part] of patches.entries()) {
      const original = baseline.install(full[i]);
      let prior = incremental.install(part);
      assert.deepEqual(prior, original);
      for (const [index, node] of original.nodes.entries()) {
        const values =
          node.type === 'slider'
            ? [node.min, node.max]
            : node.type === 'toggle'
            ? [1, 0]
            : node.type === 'select'
            ? node.options.map((_, i) => i)
            : [];
        for (const value of values) {
          const next = incremental.input(i + 1, index, value);
          assert.deepEqual(next, baseline.input(i + 1, index, value));
          rebuilt += next.nodes.filter(
            (component, j) => component !== prior.nodes[j]
          ).length;
          eligible += next.nodes.length;
          prior = next;
          edits++;
        }
      }
    }
    const bytes = (items: Program[]) =>
      items.reduce((sum, p) => sum + Buffer.byteLength(p.source), 0);
    return {
      revisions: patches.length,
      edits,
      rebuilt,
      eligible,
      previousBytes: bytes(full),
      incrementalBytes: bytes(patches),
    };
  } finally {
    baseline.dispose();
    incremental.dispose();
  }
}

const browser = await chromium.launch();
try {
  for (const [renderer, example] of [
    ['angular', 'retreat'],
    ['react', 'studio'],
  ] as const) {
    const retreat = example === 'retreat';
    const page = await browser.newPage({
      viewport: retreat
        ? { width: 1280, height: 900 }
        : { width: 390, height: 844 },
    });
    page.setDefaultTimeout(50000);
    let posts = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST') posts++;
    });
    await page.goto(
      `http://127.0.0.1:4328/recordings.html?mode=live&renderer=${renderer}&example=${example}`,
      { waitUntil: 'networkidle' }
    );
    assert.equal(await page.inputValue('#preset'), example);
    if (retreat) await page.check('#hold');
    await page.click('#generate');
    const failure = page.locator('#problem:visible');
    const slider = page.getByRole('slider').first();
    await slider.or(failure).waitFor();
    assert.ok(
      !(await failure.count()),
      (await page.locator('#problem').textContent()) ?? ''
    );
    await slider.press('End');
    await page.waitForFunction(
      () =>
        document.querySelector('output')?.textContent ===
        document.querySelector<HTMLInputElement>('input[type=range]')?.max
    );
    const inspector = page.locator('pre');
    const editedBeforeFormulas =
      ((await inspector.textContent()) ?? '').split(':::logic').length === 2;
    if (retreat)
      await page.getByRole('button', { name: 'Resume rendering' }).click();
    await page.waitForFunction(() =>
      ['Complete', 'Failed'].includes(
        document.querySelector('#status')?.textContent ?? ''
      )
    );
    assert.equal(
      await page.locator('#status').textContent(),
      'Complete',
      (await page.locator('#problem').textContent()) ?? ''
    );
    const source = (await inspector.textContent()) ?? '';
    const stats = compare(source);
    console.log(example, await page.locator('#metrics').innerText(), {
      ...stats,
      editedBeforeFormulas:
        editedBeforeFormulas && source.split(':::logic').length > 2,
    });
    const view = page.locator('answer-view');
    if (!retreat) await page.getByRole('slider').nth(1).press('End');
    const choice = view.locator('select');
    const options = await choice.locator('option').allTextContents();
    const index = options.findIndex((label) =>
      (retreat ? /coach/i : /gloss/i).test(label)
    );
    assert.ok(index >= 0);
    await choice.selectOption({ index });
    await view.getByRole('checkbox').setChecked(!retreat);
    await page.getByRole('button', { name: 'Frame', exact: true }).click();
    await page.waitForFunction(
      (total) =>
        document
          .querySelector('.metric b')
          ?.textContent?.replace(/,/g, '')
          .includes(total),
      retreat ? '7056' : '400',
      { timeout: 4000 }
    );
    const { nodes } = validateFrame(JSON.parse(await inspector.innerText()));
    const points = (kind: string) => {
      const chart = nodes.find((n) => n.type === 'chart' && n.kind === kind);
      assert.ok(chart?.type === 'chart');
      return chart.points.map(([, v]) => v);
    };
    assert.deepEqual(
      points('bar').sort((a, b) => a - b),
      retreat ? [0, 576, 6480] : [25, 75, 300]
    );
    assert.deepEqual(
      points('line'),
      retreat ? [2736, 4896, 7056, 9216, 11376] : [130, 190, 250, 310, 400]
    );
    assert.equal(await view.locator('figure').count(), 2);
    assert.equal(posts, 1);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await page.close();
  }
} finally {
  await browser.close();
}
