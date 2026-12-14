import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';

const origin = 'http://localhost';
const output = resolve('dist/examples/chat/measured-history');
const errors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const messages: string[] = [];
  errors.set(page, messages);
  page.on('pageerror', (e) => messages.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') messages.push(m.text());
  });
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => Object.assign(window, { copied: text }) },
    })
  );
  // Serve only this build. No application server, backend or external network.
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (url.origin !== origin || !/^[\w.-]+\.(html|css|js)$/.test(file)) return route.abort();
    return route.fulfill({ path: resolve(output, file) });
  });
});
test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

const settle = (page: Page, frames = 5) =>
  page.evaluate(async (n) => {
    await document.fonts.ready;
    while (n--) await new Promise(requestAnimationFrame);
  }, frames);
const scroll = (page: Page) => page.locator('chat .chat-scroll');
const row = (page: Page, i: number) => page.locator(`chat-message[data-message-id="m${i}"]`);
const editor = (page: Page) => page.locator('chat-message-editor textarea');
const edit = (page: Page, i: number) =>
  row(page, i).getByRole('button', { name: 'Edit message', exact: true });
const gap = (page: Page) => scroll(page).evaluate((s) => s.scrollHeight - s.scrollTop - s.clientHeight);
const mounted = (page: Page) => page.locator('chat-message-list > chat-message').count();
const top = (page: Page, i: number) =>
  row(page, i).evaluate(
    (n) => n.getBoundingClientRect().top - n.closest('.chat-scroll')!.getBoundingClientRect().top
  );

async function open(page: Page, mode: string) {
  await page.goto(origin + '/?case=' + mode);
  await page.waitForSelector('chat-message');
  await settle(page, 8);
  expect(await mounted(page)).toBeLessThan(40);
}
async function jump(page: Page, ratio: number) {
  await scroll(page).evaluate((s, r) => (s.scrollTop = Math.round(s.scrollHeight * r)), ratio);
  await settle(page);
}
async function seek(page: Page, i: number, offset = 60) {
  if (!(await row(page, i).count())) await jump(page, i / 240);
  for (let pass = 0; pass < 8 && !(await row(page, i).count()); pass++) {
    const center = await scroll(page).evaluate((s) => {
      const r = s.getBoundingClientRect();
      const visible = Array.from(s.querySelectorAll<HTMLElement>('chat-message')).filter((n) => {
        const b = n.getBoundingClientRect();
        return b.bottom > r.top && b.top < r.bottom;
      });
      return Number(visible[0].dataset.messageId!.slice(1));
    });
    await scroll(page).evaluate((s, d) => (s.scrollTop += d), (i - center) * 180);
    await settle(page);
  }
  for (let pass = 0; pass < 3; pass++) {
    const delta = (await top(page, i)) - offset;
    if (Math.abs(delta) < 1) break;
    await scroll(page).evaluate((s, d) => (s.scrollTop += d), delta);
    await settle(page);
  }
}

test('240 expanded disclosures survive eviction without growing the mounted window', async ({ page }) => {
  // This traversal waits on 960 browser frames, including under shared CI load.
  test.setTimeout(480_000);
  await open(page, 'stress');
  const stats = await page.evaluate(async () => {
    const scroller = document.querySelector<HTMLElement>('.chat-scroll')!;
    const count = 240;
    const row = (i: number) =>
      scroller.querySelector<HTMLElement>(`chat-message[data-message-id="m${2 * i}"]`);
    const frame = () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const mounted = () => scroller.querySelectorAll('chat-message').length;
    let peak = 0;
    let opened = 0;
    let restored = 0;
    scroller.scrollTop = 0;
    await frame();
    for (const reverse of [false, true]) {
      for (let step = 0; step < count; step++) {
        const i = reverse ? count - step - 1 : step;
        const node = row(i);
        if (!node)
          throw Error('Missing adjacent row ' + 2 * i + ' on ' + (reverse ? 'return' : 'outward') + ' pass');
        const button = node.querySelector<HTMLButtonElement>('chat-reasoning button')!;
        if (reverse) {
          if (button.getAttribute('aria-expanded') === 'true' && node.querySelector('.chat-reasoning__body'))
            restored++;
        } else {
          button.click();
        }
        node.scrollIntoView({ block: reverse ? 'end' : 'start', behavior: 'instant' });
        await frame();
        if (!reverse && button.getAttribute('aria-expanded') === 'true') opened++;
        peak = Math.max(peak, mounted());
      }
    }
    return { opened, restored, peak, final: mounted() };
  });
  console.log('Disclosure traversal', stats);
  expect(stats.opened).toBe(240);
  expect(stats.restored).toBe(240);
  expect(stats.peak).toBeLessThan(40);
});

test('rich Markdown and code survive copying, wrapping and remount', async ({ page }) => {
  await open(page, 'markdown');
  await seek(page, 120, 10);
  const message = row(page, 120);
  const shape = () =>
    message.evaluate((n) => ({
      height: n.getBoundingClientRect().height,
      heading: n.querySelector('h2')?.textContent,
      bold: n.querySelector('strong')?.textContent,
      link: n.querySelector('a')?.textContent,
      items: n.querySelectorAll('li').length,
      cells: n.querySelectorAll('td').length,
      quote: n.querySelector('blockquote')?.textContent,
      inline: n.querySelector('p code')?.textContent,
      fenced: n.querySelector('pre')?.textContent,
    }));
  const first = await shape();
  expect(first).toMatchObject({
    heading: 'Result 120',
    bold: 'emphasis',
    link: 'reference',
    items: 2,
    cells: 2,
    quote: expect.stringContaining('Final note'),
    inline: 'code',
    fenced: expect.stringContaining('const row = 120;'),
  });
  await message.getByRole('button', { name: 'Copy code' }).press('Enter');
  await expect
    .poll(() => page.evaluate(() => Reflect.get(window, 'copied')?.trim()))
    .toBe(('const row = 120;\n// ' + 'wide '.repeat(50)).trim());
  await page.setViewportSize({ width: 420, height: 720 });
  await settle(page);
  const narrow = await shape();
  expect(narrow.fenced).toBe(first.fenced);
  expect(narrow.height).toBeGreaterThan(first.height);
  expect(await scroll(page).evaluate((s) => s.scrollWidth - s.clientWidth)).toBe(0);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await jump(page, 1);
  await expect(message).toHaveCount(0);
  await seek(page, 120, 10);
  const back = await shape();
  expect(Math.abs(back.height - first.height)).toBeLessThanOrEqual(1);
  expect({ ...back, height: first.height }).toEqual(first);
});

test('expanding above the viewport preserves the reader and manual overrides', async ({ page }) => {
  await open(page, 'expand');
  await seek(page, 120, 2);
  const start = await top(page, 120);
  const height = () => scroll(page).evaluate((s) => s.scrollHeight);
  const initial = await height();
  const toggleAbove = () =>
    row(page, 118)
      .locator('chat-reasoning button')
      .evaluate((b) => (b as HTMLButtonElement).click());
  await toggleAbove();
  await settle(page);
  expect((await height()) - initial).toBeGreaterThan(100);
  expect(Math.abs((await top(page, 120)) - start)).toBeLessThanOrEqual(1);
  await toggleAbove();
  await settle(page);
  expect(Math.abs((await top(page, 120)) - start)).toBeLessThanOrEqual(1);

  const message = row(page, 120);
  const header = message.locator('chat-reasoning button');
  const body = message.locator('.chat-reasoning__body');
  for (const expanded of [true, false]) {
    await header.click();
    await settle(page);
    const h = await message.evaluate((n) => n.getBoundingClientRect().height);
    await expect(header).toHaveAttribute('aria-expanded', String(expanded));
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await jump(page, 1);
    await expect(message).toHaveCount(0);
    await seek(page, 120);
    await expect(header).toHaveAttribute('aria-expanded', String(expanded));
    await expect(body).toHaveCount(Number(expanded));
    expect(
      Math.abs((await message.evaluate((n) => n.getBoundingClientRect().height)) - h)
    ).toBeLessThanOrEqual(1);
  }
});

test('late layout follows the bottom and preserves a history anchor', async ({ page }) => {
  await open(page, 'edit');
  const grow = async (i: number) => {
    await row(page, i).evaluate(async (n) => {
      await new Promise(requestAnimationFrame);
      const block = document.createElement('div');
      block.style.height = '275px';
      n.querySelector('.chat-message__assistant-body')!.append(block);
    });
    await settle(page);
  };
  await jump(page, 1);
  const initial = await scroll(page).evaluate((s) => s.scrollHeight);
  await grow(238);
  expect((await scroll(page).evaluate((s) => s.scrollHeight)) - initial).toBeGreaterThanOrEqual(275);
  expect(Math.abs(await gap(page))).toBeLessThanOrEqual(1);
  await seek(page, 120, 2);
  const start = await top(page, 120);
  await grow(118);
  expect(Math.abs((await top(page, 120)) - start)).toBeLessThanOrEqual(1);
});

async function startEdit(page: Page, mode = 'same') {
  await open(page, 'edit&' + mode);
  await seek(page, 121);
  await edit(page, 121).press('Enter');
  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toHaveValue(/Question 121/);
  await editor(page).fill('Revised draft');
}
test('editor survives a distant scroll and Escape restores focus', async ({ page }) => {
  await startEdit(page);
  await jump(page, 1);
  await expect(editor(page)).toBeFocused();
  expect(Math.abs(await gap(page))).toBeLessThanOrEqual(1);
  await jump(page, 0.505);
  await expect(editor(page)).toHaveValue('Revised draft');
  await editor(page).press('Escape');
  await expect(edit(page, 121)).toBeFocused();
});
test('resizing the editor keeps it visible and windowed', async ({ page }) => {
  await startEdit(page);
  await page.setViewportSize({ width: 420, height: 720 });
  await settle(page, 8);
  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toBeInViewport();
  await expect(editor(page)).toHaveValue('Revised draft');
  expect(await mounted(page)).toBeLessThan(40);
});
for (const mode of ['same', 'replace', 'reject']) {
  test('send edited message with ' + mode + ' outcome', async ({ page }) => {
    await startEdit(page, mode);
    await editor(page).press('Control+Enter');
    await settle(page, 8);
    expect(await page.evaluate(() => Reflect.get(window, 'edits'))).toEqual([
      { id: 'm121', text: 'Revised draft' },
    ]);
    if (mode === 'reject') {
      await expect(editor(page)).toBeFocused();
      await expect(editor(page)).toBeInViewport();
      await expect(editor(page)).toHaveValue('Revised draft');
    } else {
      const target =
        mode === 'replace' ? page.locator('chat-message[data-message-id="replaced"]') : row(page, 121);
      await expect(target).toBeFocused();
      await expect(target).toContainText('Revised draft');
    }
  });
}

test('keyboard navigation stays in order across windows and after scrolling away', async ({
  page,
  browserName,
}) => {
  await open(page, 'edit');
  // Some WebKit hosts skip buttons by default. Probe two ordinary buttons
  // outside the transcript so the test follows the host's native convention.
  let modifier = '';
  if (browserName === 'webkit') {
    await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.id = 'tab-probe';
      probe.style.position = 'fixed';
      probe.append(document.createElement('button'), document.createElement('button'));
      document.body.prepend(probe);
      probe.querySelector('button')!.focus();
    });
    await page.keyboard.press('Tab');
    if (!(await page.locator('#tab-probe button:last-child').evaluate((b) => document.activeElement === b)))
      modifier = 'Alt+';
    await page.locator('#tab-probe').evaluate((n) => n.remove());
  }
  const focus = () =>
    page.evaluate(() => document.activeElement?.closest('chat-message')?.getAttribute('data-message-id'));
  await seek(page, 121);
  await edit(page, 121).focus();
  for (const direction of [1, -1]) {
    const seen = new Set<string>();
    for (let n = 0; n < 40; n++) {
      await page.keyboard.press((direction < 0 ? 'Shift+' : '') + modifier + 'Tab');
      await settle(page, 2);
      const id = await focus();
      expect(id).toBeTruthy();
      seen.add(id!);
      if (id === (direction > 0 ? 'm131' : 'm121')) break;
    }
    expect([...seen]).toEqual(
      Array.from({ length: 10 }, (_, i) => 'm' + (direction > 0 ? 122 + i : 130 - i))
    );
  }
  await seek(page, 121);
  await edit(page, 121).focus();
  await jump(page, 1);
  expect(Math.abs(await gap(page))).toBeLessThanOrEqual(1);
  await expect(edit(page, 121)).toBeFocused();
  await page.keyboard.press(modifier + 'Tab');
  await settle(page);
  expect(await focus()).toBe('m122');
  await expect(row(page, 122)).toBeInViewport();
});
