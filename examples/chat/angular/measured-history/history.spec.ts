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
async function fillBeforeNavigation(page: Page, draft: string) {
  await editor(page).fill(draft);
  // Firefox can scroll the caret into view on the frame after fill().
  // Finish that scroll before starting a separate navigation.
  await settle(page);
}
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

test('the measured row observers release evicted rows and disconnect on teardown', async ({ page }) => {
  await page.addInitScript(() => {
    const observers = new Map<ResizeObserver, Set<Element>>();
    const mutations = new Set<MutationObserver>();
    window.ResizeObserver = class extends ResizeObserver {
      override observe(target: Element, options?: ResizeObserverOptions) {
        if (target.matches('chat-message-list')) observers.set(this, new Set());
        if (target.matches('chat-message,chat-message-editor')) observers.get(this)?.add(target);
        super.observe(target, options);
      }
      override unobserve(target: Element) {
        observers.get(this)?.delete(target);
        super.unobserve(target);
      }
      override disconnect() {
        observers.delete(this);
        super.disconnect();
      }
    };
    window.MutationObserver = class extends MutationObserver {
      override observe(target: Node, options?: MutationObserverInit) {
        if (target instanceof Element && target.matches('chat-message-list')) mutations.add(this);
        super.observe(target, options);
      }
      override disconnect() {
        mutations.delete(this);
        super.disconnect();
      }
    };
    Object.assign(window, {
      observations: () => ({
        count: [...observers.values()].reduce((n, rows) => n + rows.size, 0),
        resize: observers.size,
        detached: [...observers.values()].flatMap((rows) => [...rows]).filter((node) => !node.isConnected)
          .length,
        edits: mutations.size,
      }),
    });
  });
  const observations = () => page.evaluate(() => Reflect.get(window, 'observations')());
  await open(page, 'mutations');
  for (let pass = 0; pass < 3; pass++) {
    for (const ratio of [0, 0.25, 0.5, 0.75, 1]) {
      await jump(page, ratio);
      expect(await observations()).toEqual({
        count: (await mounted(page)) - 1,
        detached: 0,
        edits: 1,
        resize: 1,
      });
    }
    await mutate(page, 'hide');
    expect(await observations()).toEqual({ count: 0, detached: 0, edits: 0, resize: 0 });
    await mutate(page, 'show');
    expect(await mounted(page)).toBeLessThan(40);
  }
});

async function mutate(page: Page, name: string) {
  await page.evaluate((command) => Reflect.get(window, 'mutate')(command), name);
  await settle(page, 8);
}

for (const renderer of ['full', 'measured']) {
  const start = async (page: Page, mode = 'mutations') => {
    await page.goto(origin + '/?case=' + mode + '&' + renderer);
    await page.waitForSelector('chat-message');
    await settle(page);
  };
  const navigate = (page: Page, id: string, focus?: boolean) =>
    page.evaluate(({ id, focus }) => Reflect.get(window, 'jumpTo')(id, focus), { id, focus });

  test('late answer growth follows only while pinned in ' + renderer, async ({ page }) => {
    await start(page);
    const expand = async () => {
      await row(page, 240).evaluate((node) => {
        const extension = document.createElement('div');
        extension.style.height = '180px';
        node.appendChild(extension);
      });
      await settle(page);
    };
    await expand();
    expect(Math.abs(await gap(page))).toBeLessThanOrEqual(1);
    expect(await navigate(page, 'm120')).toBe('scrolled');
    await settle(page);
    const before = await top(page, 120);
    await expand();
    expect(Math.abs((await top(page, 120)) - before)).toBeLessThanOrEqual(1);
  });

  test('scrollToMessage reveals a search result and opts into focus in ' + renderer, async ({ page }) => {
    await start(page);
    const before = await mounted(page);
    expect(await row(page, 120).count()).toBe(renderer === 'full' ? 1 : 0);
    await scroll(page).focus();
    expect(await navigate(page, 'm120')).toBe('scrolled');
    await expect(scroll(page)).toBeFocused();
    await expect(row(page, 120)).toBeInViewport();
    await mutate(page, 'regenerate');
    await expect(row(page, 120)).toBeInViewport();
    const after = await mounted(page);
    console.log(renderer, { before, after, offset: await top(page, 120) });
    if (renderer === 'full') expect(after).toBe(241);
    else expect(after).toBeLessThan(40);
    expect(await navigate(page, 'm33', true)).toBe('scrolled');
    await expect(row(page, 33)).toBeFocused();
    await expect(row(page, 33)).toBeInViewport();
    expect(await navigate(page, 'm240', true)).toBe('scrolled');
    await expect(row(page, 240)).toBeFocused();
    await expect(row(page, 240)).toBeInViewport();
  });

  test('scrollToMessage ignores absent and hidden targets in ' + renderer, async ({ page }) => {
    await start(page, 'tools');
    await scroll(page).focus();
    const position = await gap(page);
    expect(await navigate(page, 'missing', true)).toBe('not-found');
    expect(await navigate(page, 'm1', true)).toBe('not-found');
    await expect(scroll(page)).toBeFocused();
    expect(await gap(page)).toBe(position);
  });

  test('scrollToMessage waits for a loaded page and preserves the editor in ' + renderer, async ({ page }) => {
    await start(page);
    const result = await page.evaluate(() => {
      Reflect.get(window, 'mutate')('prepend');
      return Reflect.get(window, 'jumpTo')('older0');
    });
    expect(result).toBe('scrolled');
    await expect(page.locator('[data-message-id="older0"]')).toBeInViewport();
    expect(await navigate(page, 'm121')).toBe('scrolled');
    await edit(page, 121).press('Enter');
    await fillBeforeNavigation(page, 'unfinished');
    expect(await navigate(page, 'm5')).toBe('scrolled');
    await expect(row(page, 5)).toBeInViewport();
    await expect(editor(page)).toBeFocused();
    expect(await navigate(page, 'm121', true)).toBe('scrolled');
    await expect(editor(page)).toHaveValue('unfinished');
    await expect(editor(page)).toBeInViewport();
    await expect(editor(page)).toBeFocused();
    await scroll(page).evaluate((node) => (node.style.display = 'none'));
    expect(await navigate(page, 'm5')).toBe('unavailable');
  });

  test('scrollToMessage in the frame of an editor resize stays within one observer pass in ' + renderer, async ({ page }) => {
    await start(page);
    expect(await navigate(page, 'm121')).toBe('scrolled');
    await edit(page, 121).press('Enter');
    await expect(editor(page)).toBeFocused();
    await settle(page);
    // Shrink the editor and navigate before the next frame. In WebKit both
    // reach one ResizeObserver delivery. Growing the window inside it was
    // reported as an undelivered-notifications error (checked in afterEach).
    const result = await page.evaluate(() => {
      document.querySelector<HTMLTextAreaElement>('chat-message-editor textarea')?.select();
      document.execCommand('insertText', false, 'unfinished');
      return Reflect.get(window, 'jumpTo')('m5');
    });
    expect(result).toBe('scrolled');
    await settle(page);
    // No viewport check: Firefox reveals the caret on its next refresh tick,
    // which can undo a scroll made before it. The previous test settles first.
    await expect(editor(page)).toHaveValue('unfinished');
  });

  test('scrollToMessage respects newer navigation and thread changes in ' + renderer, async ({ page }) => {
    await start(page);
    const race = (action: string) => page.evaluate((action) => {
      const go = Reflect.get(window, 'jumpTo');
      const first = go('m18', true);
      if (action === 'another') return Promise.all([first, go('m121', true)]);
      if (action === 'latest') Reflect.get(window, 'latest')();
      else Reflect.get(window, 'mutate')(action);
      return first;
    }, action);
    expect(await race('another')).toEqual(['superseded', 'scrolled']);
    await expect(row(page, 121)).toBeFocused();
    expect(await race('latest')).toBe('superseded');
    await settle(page);
    expect(Math.abs(await gap(page))).toBeLessThanOrEqual(1);
    expect(await race('switch')).toBe('superseded');
    await settle(page);
    await expect(row(page, 240)).toBeInViewport();
    expect(await race('hide')).toBe('superseded');
  });
}

for (const change of ['prepend', 'delete-earlier', 'branch', 'regenerate']) {
  test('mutation preserves the reading anchor on ' + change, async ({ page }) => {
    await open(page, 'mutations');
    await seek(page, 120, -12);
    const before = await top(page, 120);
    await mutate(page, change);
    const anchor = row(page, 120);
    await expect(anchor).toBeInViewport();
    const drift = (await top(page, 120)) - before;
    console.log(change, { drift, mounted: await mounted(page) });
    expect(Math.abs(drift)).toBeLessThanOrEqual(1);
    expect(await mounted(page)).toBeLessThan(40);
    await jump(page, change === 'prepend' || change === 'delete-earlier' ? 0 : 1);
    if (change === 'prepend') await expect(page.locator('[data-message-id="older0"]')).toBeInViewport();
    if (change === 'delete-earlier') await expect(row(page, 0)).toHaveCount(0);
    if (change === 'branch')
      await expect(page.locator('[data-message-id="other239"]')).toContainText('Other branch');
    if (change === 'regenerate') await expect(row(page, 240)).toContainText('Regenerated');
  });
}

test('deleting the current anchor continues at the next message', async ({ page }) => {
  await open(page, 'mutations');
  await seek(page, 120, -10);
  await mutate(page, 'delete-anchor');
  await expect(row(page, 120)).toHaveCount(0);
  await expect(row(page, 121)).toBeInViewport();
  expect(Math.abs(await top(page, 121))).toBeLessThanOrEqual(1);
});

test('prepending preserves a focused edit and a thread switch discards it even with reused IDs', async ({
  page,
}) => {
  await open(page, 'mutations');
  await seek(page, 121);
  await edit(page, 121).press('Enter');
  await editor(page).fill('private draft');
  await mutate(page, 'prepend');
  await expect(editor(page)).toHaveValue('private draft');
  await expect(editor(page)).toBeFocused();
  await expect(editor(page)).toBeInViewport();
  await mutate(page, 'switch');
  await expect(editor(page)).toHaveCount(0);
  await expect(scroll(page)).toBeFocused();
  await expect(row(page, 240)).toContainText('New thread');
  expect(Math.abs(await gap(page))).toBeLessThanOrEqual(1);
  await seek(page, 121);
  await expect(row(page, 121)).toContainText('New thread');
  await expect(editor(page)).toHaveCount(0);
});

test('same-length thread replacement resets reading position and disclosures', async ({ page }) => {
  await open(page, 'mutations');
  await seek(page, 120);
  await row(page, 120).locator('chat-reasoning button').click();
  await settle(page);
  await mutate(page, 'switch');
  expect(Math.abs(await gap(page))).toBeLessThanOrEqual(1);
  await expect(row(page, 240)).toContainText('New thread');
  await seek(page, 120);
  await expect(row(page, 120).locator('chat-reasoning button')).toHaveAttribute('aria-expanded', 'false');
  await expect(row(page, 120)).toContainText('New thread');
});

test('accessible history exposes absolute positions and reaches unmounted messages by keyboard', async ({
  page,
}) => {
  await open(page, 'mutations');
  const region = page.getByRole('region', { name: 'Conversation' });
  const list = region.getByRole('list').first();
  await expect(list).toBeVisible();
  await expect(row(page, 0)).toHaveCount(0);
  await region.focus();
  await page.keyboard.press('Home');
  await settle(page);
  await expect(row(page, 0)).toBeFocused();
  await expect(row(page, 0)).toHaveRole('listitem');
  await expect(row(page, 0)).toHaveAttribute('aria-posinset', '1');
  await expect(row(page, 0)).toHaveAttribute('aria-setsize', '241');
  expect(await row(page, 0).ariaSnapshot()).toMatch(/Assistant.*Answer 0/s);
  for (let i = 1; i <= 14; i++) {
    await page.keyboard.press('ArrowDown');
    await expect(row(page, i)).toBeFocused();
    await expect(row(page, i)).toBeInViewport();
  }
  await page.keyboard.press('End');
  await expect(row(page, 240)).toBeFocused();
  await expect(row(page, 240)).toHaveAttribute('aria-posinset', '241');
  await page.keyboard.press('ArrowUp');
  await expect(row(page, 239)).toBeFocused();
  await expect(row(page, 239)).toBeInViewport();
  await edit(page, 239).press('Enter');
  await editor(page).press('Home');
  await expect(editor(page)).toBeFocused();
  await expect(list.locator(':scope > div:not([aria-hidden="true"])')).toHaveCount(0);
});

test('switching versions moves focus to the replacement and announces its position', async ({ page }) => {
  await open(page, 'commands');
  await seek(page, 121);
  await row(page, 121).getByRole('button', { name: 'Next version' }).press('Enter');
  await settle(page, 8);
  const replacement = page.locator('chat-message[data-message-id="v2"]');
  await expect(replacement).toBeInViewport();
  await expect(replacement.getByRole('button', { name: 'Previous version' })).toBeFocused();
  await expect(row(page, 122)).toContainText('Alternate reply');
  await expect(page.getByRole('status').filter({ hasText: 'Showing version 2 of 2' })).toHaveCount(1);
});

test('regenerate command replaces the response with a navigable last item', async ({ page }) => {
  await open(page, 'commands');
  await row(page, 240).getByRole('button', { name: 'Regenerate response' }).press('Enter');
  await settle(page, 8);
  const response = page.locator('chat-message[data-message-id="regenerated"]');
  await expect(response).toContainText('Fresh response');
  await expect(response).toHaveRole('listitem');
  await expect(response).toHaveAttribute('aria-posinset', '241');
  expect(Math.abs(await gap(page))).toBeLessThanOrEqual(1);
});

test('keyboard positions skip hidden tool messages', async ({ page }) => {
  await open(page, 'tools');
  await scroll(page).focus();
  await page.keyboard.press('Home');
  await expect(row(page, 0)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(row(page, 2)).toBeFocused();
  await expect(row(page, 2)).toHaveAttribute('aria-posinset', '2');
  await expect(row(page, 2)).toHaveAttribute('aria-setsize', '239');
  expect(await mounted(page)).toBeLessThan(40);
});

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
  await fillBeforeNavigation(page, 'Revised draft');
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
