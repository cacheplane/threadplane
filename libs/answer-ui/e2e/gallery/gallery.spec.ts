import { expect, test, type Page } from '@playwright/test';
import { readdir } from 'node:fs/promises';
import { dirname } from 'node:path';

const blocks = (page: Page) => [
  page.locator('#angular'),
  page.locator('#react .tp-answer-ui'),
];

async function open(page: Page, title: string) {
  // A fresh document cannot still contain the previous example's frame.
  await page.goto('/gallery.html?example=' + encodeURIComponent(title));
  await expect(page.locator('#name')).toHaveText(title);
  for (const block of blocks(page)) {
    await expect(block).toHaveAttribute('data-status', 'ready');
    await expect(block).toHaveAttribute('aria-busy', 'false');
    await expect(block.locator('.tp-answer-ui-view')).toBeVisible();
  }
  await page.locator('.panels').evaluate(async (node) => {
    await document.fonts.ready;
    await Promise.all(
      Array.from(node.querySelectorAll('img'), (img) => img.decode())
    );
  });
}

async function capture(page: Page, title: string, files: string[]) {
  const panels = page.locator('.panels');
  for (const [index, theme] of ['light', 'dark'].entries()) {
    await page.locator('#theme').selectOption(theme);
    await expect(page.locator('html')).toHaveCSS('color-scheme', theme);
    const file =
      title.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + theme + '.png';
    files.push(file);
    // The first locator screenshot lets mobile controls settle at capture
    // size. Re-scrolling a tall locator between subsequent captures can
    // change SVG antialiasing, so align it once and reuse a document crop.
    const clip = await panels.evaluate((node, first) => {
      if (first || node.clientHeight <= innerHeight) return null;
      node.scrollIntoView({ block: 'start', behavior: 'instant' });
      const rect = node.getBoundingClientRect();
      const x = Math.floor(rect.left + scrollX);
      const y = Math.floor(rect.top + scrollY);
      return {
        x,
        y,
        width: Math.ceil(rect.right + scrollX) - x,
        height: Math.ceil(rect.bottom + scrollY) - y,
      };
    }, index === 0);
    const options = {
      animations: 'disabled',
      threshold: 0.1,
      maxDiffPixels: 0,
    } as const;
    const description = title + ' ' + theme;
    if (clip) {
      await expect.soft(page, description).toHaveScreenshot(file, {
        ...options,
        fullPage: true,
        clip,
      });
    } else {
      await expect.soft(panels, description).toHaveScreenshot(file, options);
    }
  }
}

test('Angular and React gallery', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/gallery.html');
  const examples = page.locator('nav button');
  await expect(examples.first()).toBeVisible();
  expect(await page.evaluate(() => navigator.maxTouchPoints > 0)).toBe(
    !!info.project.use.hasTouch
  );
  const titles = await examples.allTextContents();
  expect(titles.length).toBeGreaterThanOrEqual(29);
  const catalog = await examples.evaluateAll((buttons) =>
    buttons.flatMap((button) =>
      (button.getAttribute('title') ?? '').split(', ')
    )
  );
  const required = new Set([
    ...catalog,
    'input:range',
    'input:time',
    'input:text',
    'input:number',
    'input:checkbox',
  ]);
  const files: string[] = [];

  for (const title of titles) {
    await test.step(title, async () => {
      await open(page, title);
      await capture(page, title, files);
      const [angular, react] = blocks(page);
      const tree = await angular.ariaSnapshot();
      expect.soft(await react.ariaSnapshot(), title).toEqual(tree);
      expect
        .soft(tree, title + ' needs accessible names')
        .not.toMatch(
          /- (button|radio|checkbox|slider|textbox|spinbutton|combobox)(?! ")\b/
        );
      const [left, right] = await page
        .locator('.panels .tp-answer-ui')
        .evaluateAll((nodes) =>
          nodes.map((node) => {
            const tags = [...node.querySelectorAll('[data-primitive]')]
              .filter(
                (el) => el.checkVisibility() && el.getClientRects().length
              )
              .flatMap((el) => {
                const tag = el.getAttribute('data-primitive') ?? '';
                const field = tag === 'input' && el.querySelector('input');
                return field && field.checkVisibility()
                  ? [tag, 'input:' + field.type]
                  : [tag];
              });
            return {
              tags,
              width: node.clientWidth,
              height: node.clientHeight,
              overflow: node.scrollWidth - node.clientWidth,
            };
          })
        );
      expect.soft(right, title).toEqual(left);
      expect.soft(left.overflow, title).toBeLessThanOrEqual(1);
      expect
        .soft(
          await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth
          ),
          title + ' page overflow'
        )
        .toBeLessThanOrEqual(1);
      for (const tag of left.tags) required.delete(tag);
    });
  }

  expect.soft([...required], 'Missing visible primitives').toEqual([]);
  await lifecycle(page, files);
  await interactions(page, files, !!info.project.use.hasTouch);
  expect(errors).toEqual([]);
  // Reject removed examples and filename collisions, including in update mode.
  const folder = dirname(info.snapshotPath(files[0]));
  const saved = (await readdir(folder)).filter((file) => file.endsWith('.png'));
  expect(saved.sort()).toEqual(files.sort());
});

async function lifecycle(page: Page, files: string[]) {
  await open(page, 'Recipe scaling');
  const playback = page.getByRole('combobox', { name: 'Playback' });
  for (const mode of ['waiting', 'partial', 'interrupted', 'error']) {
    await test.step(mode, async () => {
      await playback.selectOption(mode);
      for (const block of blocks(page)) {
        await expect(block).toHaveAttribute(
          'aria-busy',
          String(mode === 'waiting' || mode === 'partial')
        );
        if (mode === 'partial') {
          await expect(block).toHaveAttribute('data-status', 'streaming');
          await expect(
            block.getByRole('slider', { name: 'People' })
          ).toBeVisible();
          await expect(block.getByText('240 g flour')).toHaveCount(0);
        } else {
          await expect(block.getByRole('status')).toHaveText(
            mode === 'waiting'
              ? 'Loading interactive block'
              : mode === 'interrupted'
              ? 'This interactive block did not finish.'
              : 'This interactive block is unavailable.'
          );
          await expect(block.getByRole('slider')).toHaveCount(0);
          await expect(
            block.getByRole('button', { name: 'Retry' })
          ).toHaveCount(mode === 'error' ? 1 : 0);
        }
      }
      await capture(page, 'Playback ' + mode, files);
    });
  }
  for (const block of blocks(page)) {
    await block.getByRole('button', { name: 'Retry' }).press('Enter');
    await expect(block).toHaveAttribute('data-status', 'ready');
    await expect(block.getByText('240 g flour')).toBeVisible();
    await expect(block).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(block.getByRole('slider', { name: 'People' })).toBeFocused();
  }
}

async function interactions(page: Page, files: string[], touch: boolean) {
  await open(page, 'Workshop schedule');
  for (const block of blocks(page)) {
    const fields = block.locator('[data-primitive=row] input');
    await expect(fields).toHaveCount(2);
    const [time, duration] = await fields.evaluateAll((inputs) =>
      inputs.map((input) => {
        const { left, right, bottom } = input.getBoundingClientRect();
        return { left, right, bottom };
      })
    );
    if (time.right < duration.left)
      expect(time.bottom).toBeCloseTo(duration.bottom, 0);
    const pause = block.getByRole('checkbox', {
      name: 'Include a 15-minute break',
    });
    await pause.press('Space');
    await expect(pause).not.toBeChecked();
    await expect(block.getByText('90 min', { exact: true })).toBeVisible();
  }

  await open(page, 'Weekly totals');
  for (const block of blocks(page)) {
    const row = block.getByRole('table').getByRole('button').nth(1);
    if (touch) await row.tap();
    else await row.click();
    await expect(block.getByText('Tuesday · 5 km')).toBeVisible();
    await row.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(block.getByText('Wednesday · 4 km')).toBeVisible();
    await expect(block.getByRole('slider', { name: 'Walking' })).toHaveValue(
      '2'
    );
  }
  await capture(page, 'Linked table selection', files);

  await open(page, 'Triangle area');
  for (const block of blocks(page)) {
    const vertex = block.getByRole('slider', { name: 'Top vertex' });
    await vertex.press('End');
    await expect(vertex).toHaveAttribute('aria-valuetext', '60 px from center');
    await expect(
      block.getByRole('slider', { name: 'Top shift (px)' })
    ).toHaveValue('60');
    await expect(vertex).toBeFocused();
    await expect(vertex).toHaveCSS('outline-style', 'solid');
    await expect(block.getByText('9000 square px')).toBeVisible();
  }
  await capture(page, 'Triangle at limit', files);

  await open(page, 'Pyramid sections');
  for (const block of blocks(page)) {
    const model = block.getByRole('img', { name: /^Solid\./ });
    const original = await model.getAttribute('aria-label');
    const shape = model.locator('.slice-section');
    const points = await shape.getAttribute('points');
    if (!original || !points)
      throw Error('Missing solid description or section geometry');
    await model.press('ArrowRight');
    await expect(shape).not.toHaveAttribute('points', points);
    await expect(model).not.toHaveAttribute('aria-label', original);
    await model.press('Home');
    await expect(model).toHaveAttribute('aria-label', original);
    await expect(shape).toHaveAttribute('points', points);
    await model.press('ArrowUp');
    await block.getByRole('slider', { name: 'Cut height' }).press('End');
    await expect(
      block.getByRole('img', { name: 'True section. Point · Area 0' })
    ).toBeVisible();
    await expect(model).not.toHaveAttribute('aria-label', original);
  }
  await capture(page, 'Rotated pyramid apex', files);

  await open(page, 'Reading list');
  for (const block of blocks(page)) {
    await block.getByRole('radio', { name: 'Week' }).press('ArrowRight');
    const month = block.getByRole('radio', { name: 'Month' });
    await expect(month).toBeChecked();
    await expect(month).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(block.getByRole('combobox', { name: 'Genre' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(block.locator('summary')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(
      block.getByText('Books are counted on their completion date.')
    ).toBeVisible();
  }
  await capture(page, 'Expanded reading list', files);
}
