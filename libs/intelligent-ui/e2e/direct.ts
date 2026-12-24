import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import type { Direct } from '../demo/direct';

// Chromium's input protocol lets the browser generate a real pointercancel.
export async function checkTouch(page: Page, base: string) {
  page.setDefaultTimeout(10000);
  await page.goto(base + 'hooks.html?example=pad&renderer=react');
  await page.locator('#progress', { hasText: 'Local preview' }).waitFor();
  await page.fill(
    '#editor',
    `:::jsx
function Answer() {
  const [p,setP] = useState("idle")
  return <stack>
    <svg width={300} height={200} label="Phases" onKey={k=>setP(p+k)} onPointer={(x,y,p)=>setP(p)}>
      <rect x={0} y={0} width={300} height={200} fill="tint" />
    </svg>
    <text>{p}</text>
  </stack>
}
:::`
  );
  const wait = (value: string) =>
    page.locator('answer-view span', { hasText: value }).waitFor();
  await page.locator('#view').scrollIntoViewIfNeeded();
  await wait('idle');
  const svg = page.locator('answer-view svg');
  await svg.scrollIntoViewIfNeeded();
  const box = await svg.boundingBox();
  assert.ok(box);
  const session = await page.context().newCDPSession(page);
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchCancel' | 'touchEnd',
    x?: number
  ) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: x === undefined ? [] : [{ x: box.x + x, y: box.y + 50 }],
    });
  await touch('touchStart', 55);
  await wait('down');
  await touch('touchMove', 125);
  await wait('move');
  await touch('touchCancel');
  await wait('cancel');
  await touch('touchStart', 77);
  await wait('down');
  await touch('touchEnd');
  await wait('up');
  await svg.focus();
  await page.keyboard.press('a');
  await page.keyboard.press('Control+ArrowRight');
  await page.keyboard.press('ArrowUp');
  await wait('upArrowUp');
  await page.keyboard.press('Tab');
  assert.equal(await svg.evaluate((n) => document.activeElement === n), false);
}

export async function exerciseDirect(
  page: Page,
  name: Direct,
  phase: 'early' | 'complete'
) {
  const view = page.locator('answer-view');
  const svg = view.locator('svg').first();
  const circle = (i: number) => svg.locator('circle').nth(i);
  const handle = name === 'pad' ? svg : name === 'trim' ? circle(0) : circle(2);
  const at = async (x: number, y: number) =>
    svg.locator('circle[cx="' + x + '"][cy="' + y + '"]').waitFor();
  async function drag(
    from: [number, number],
    to: [number, number],
    expected: [number, number]
  ) {
    await svg.scrollIntoViewIfNeeded();
    const [a, b] = await svg.evaluate(
      (el, points) => {
        const root = el as SVGSVGElement;
        const matrix = root.getScreenCTM();
        if (!matrix) throw Error('Missing SVG transform');
        return points.map(([x, y]) => {
          const p = new DOMPoint(x, y).matrixTransform(matrix);
          return { x: p.x, y: p.y };
        });
      },
      [from, to]
    );
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    try {
      await page.mouse.move(b.x, b.y, { steps: 6 });
      // Verify a captured move before releasing the pointer.
      await at(...expected);
    } finally {
      await page.mouse.up();
    }
  }
  if (phase === 'early') {
    assert.equal(await handle.getAttribute('tabindex'), '0');
    if (name === 'pad') {
      await drag([60, 60], [243, 122], [240, 120]);
      await at(240, 120);
    } else if (name === 'trim') {
      await drag([80, 60], [121, 89], [120, 60]);
      await at(120, 60);
    } else {
      await drag([160, 40], [142, 81], [140, 80]);
      await at(140, 80);
    }
    assert.ok(
      await handle.evaluate((n) => document.activeElement === n),
      'Lost keyboard focus during drag'
    );
    await page.keyboard.press(
      name === 'pad' ? 'ArrowLeft' : name === 'trim' ? 'ArrowRight' : 'ArrowUp'
    );
    if (name === 'pad') await at(220, 120);
    if (name === 'trim') await at(130, 60);
    if (name === 'triangle') await at(140, 70);
    return;
  }
  const text = async (value: RegExp) =>
    view.locator('span', { hasText: value }).first().waitFor();
  if (name === 'pad') {
    await text(/220/);
    await text(/120/);
    await drag([220, 120], [330, 213], [300, 180]);
    await at(300, 180);
    await handle.press('Home');
    await at(160, 100);
    await handle.press('ArrowDown');
    await at(160, 120);
    await view.getByRole('button', { name: /center/i }).click();
    await at(160, 100);
  } else if (name === 'trim') {
    await text(/11/);
    await drag([240, 60], [50, 60], [150, 60]);
    await at(150, 60);
    await at(130, 60);
    await circle(1).press('ArrowRight');
    await at(160, 60);
    await text(/3/);
    await view.getByRole('button', { name: /reset/i }).click();
    await at(80, 60);
    await at(240, 60);
  } else {
    await text(/10,?800/);
    await view.locator('polygon[points*="140,70"]').waitFor();
    await page.click('#hide');
    await page.locator('#phase', { hasText: 'suspended' }).waitFor();
    await page.click('#hide');
    await page.locator('#phase', { hasText: 'active' }).waitFor();
    await handle.press('ArrowDown');
    await at(140, 80);
    await text(/9,?600/);
    await view.getByRole('button', { name: /reset/i }).click();
    await at(160, 40);
    await text(/14,?400/);
  }
}
