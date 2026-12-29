import { expect, test } from '@playwright/test';
import {
  INSTALL_COMMANDS,
  REACT_INSTALL_COMMANDS,
} from '../src/lib/installation';
import { QUESTION, REPLY } from '../src/lib/quickstart-example';
import { selectFramework } from './fixtures/framework-controls';
import { documentationModes } from './fixtures/workspace-controls';

test('Run keeps the quickstart open and switches the streaming app with the framework', async ({
  page,
}) => {
  const angular = '/docs/angular/getting-started/quickstart';
  const react = '/docs/react/getting-started/quickstart';
  await page.goto(angular);
  const modes = documentationModes(page);
  const frame = page.locator('iframe');
  await expect(frame).toHaveCount(0);
  await modes.getByRole('button', { name: /^Run(?:,|$)/ }).click();
  await expect(page).toHaveURL(angular + '?mode=run');
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute(
    'src',
    /(?:localhost:4321|ag-ui\/streaming)(?:[/?#]|$)/
  );
  await selectFramework(page, 'react');
  await expect(page).toHaveURL(react + '?mode=run');
  await expect(frame).toHaveAttribute(
    'src',
    /(?:localhost:4609|ag-ui\/streaming\/react)/
  );
  await modes.getByRole('button', { name: 'Docs', exact: true }).click();
  await expect(page).toHaveURL(react);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('React');
});

for (const framework of ['angular', 'react'] as const) {
  test(`${framework} quickstart sends, edits, stops and resets a scripted reply`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 900 });
    await page.goto(`/docs/${framework}/getting-started/quickstart`);
    const preview = page.locator('[data-workspace-shell] .qs-live');
    const chat = preview.locator('tp-quickstart-chat');
    await expect(chat).toHaveAttribute('data-framework', framework);
    await expect(chat).toContainText(QUESTION);
    await expect(chat).toContainText(REPLY);
    const conversation = await preview
      .locator('.qs-conversation')
      .boundingBox();
    const script = await preview.locator('.qs-script').boundingBox();
    if (!conversation || !script) throw new Error('Missing chat or script');
    expect(script.y).toBe(conversation.y);
    expect(script.x).toBeGreaterThan(conversation.x);
    expect(script.width).toBe(conversation.width);
    const input = chat.locator('textarea');
    const stop = chat.getByRole('button', { name: /^Stop/ });
    await input.fill('Where can I get coffee nearby?');
    await input.press('Enter');
    await expect(chat.getByText(REPLY, { exact: true })).toHaveCount(2);
    await expect(stop).toHaveCount(0);

    const next = 'Try the café inside Powell’s.';
    const editor = preview.getByLabel('Change the next reply');
    await editor.fill(next);
    await expect(preview.locator('.qs-excerpt')).toContainText('café');
    await expect(chat).not.toContainText(next);
    await input.fill('Another suggestion?');
    await input.press('Enter');
    await expect(chat).toContainText(next);
    await expect(stop).toHaveCount(0);
    await expect(chat.getByText(REPLY, { exact: true })).toHaveCount(2);

    await editor.fill('Here is a longer reply to stop before it ends.');
    await input.fill('What else?');
    await input.press('Enter');
    await stop.click();
    await expect(stop).toHaveCount(0);
    await expect(chat).not.toContainText('before it ends.');
    await preview.getByRole('button', { name: 'Reset' }).click();
    await expect(editor).toHaveValue(REPLY);
    await expect(chat.getByText(REPLY, { exact: true })).toHaveCount(1);
    await expect(chat).not.toContainText(next);
  });

  test(`${framework} quickstart steps through a turn and keeps the selected adapter copyable`, async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/docs/${framework}/getting-started/quickstart`);
    const article = page.locator('[data-workspace-shell] article').first();
    const install = article.locator('pre[data-language="sh"]').first();
    await expect(install).toBeVisible();
    expect(
      await install.evaluate((el) => el.scrollWidth - el.clientWidth)
    ).toBe(0);
    const commands =
      framework === 'angular' ? INSTALL_COMMANDS : REACT_INSTALL_COMMANDS;
    await article.getByRole('button', { name: 'Copy code' }).first().click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(commands.fake);
    const replay = article.locator('.qs-turn');
    await replay.getByRole('button', { name: /Send/ }).click();
    await expect(replay.locator('.qs-turn-state strong').nth(1)).toHaveText(
      '1'
    );
    await replay.getByRole('button', { name: /Complete/ }).click();
    await expect(replay).toContainText(REPLY);
    await expect(replay.locator('.qs-turn-state strong').nth(1)).toHaveText(
      '2'
    );

    const adapters = article.locator('.mdx-tabs');
    const panel = adapters.getByRole('tabpanel');
    await expect(panel).toContainText('http://127.0.0.1:8000/agent');
    await adapters.getByRole('tab', { name: 'LangGraph' }).click();
    await expect(panel).toContainText('@threadplane/langgraph');
    await adapters.getByRole('tab', { name: 'AG-UI' }).click();
    await expect(panel).not.toContainText('@threadplane/langgraph');
    await panel.getByRole('button', { name: 'Copy code' }).last().click();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain("import('@threadplane/ag-ui')");
    expect(copied).toContain('...context');
    expect(copied).toMatch(/^import /);
    await adapters.getByRole('tab', { name: 'Scripted' }).click();
    await expect(panel).toContainText('/testing');
    await expect(panel).not.toContainText('@threadplane/ag-ui');
    const layout = page.locator('[data-workspace-shell] [data-quickstart]');
    expect(await layout.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(
      0
    );
  });

  test(`${framework} quickstart shows the recorded chat, tool and interactive answer`, async ({
    page,
  }) => {
    await page.goto(`/docs/${framework}/getting-started/quickstart`);
    // The workspace replaces the server-rendered article during hydration.
    const article = page.locator(
      '[data-workspace-shell][data-hydrated="true"] [data-quickstart] .docs-prose'
    );
    const download = page.waitForEvent('download');
    await article.getByRole('link', { name: 'Download agent.py' }).click();
    expect((await download).suggestedFilename()).toBe('agent.py');

    const recording = article.locator('.qs-recording');
    await recording.getByRole('button', { name: 'Play message' }).click();
    await expect(
      recording.getByRole('button', { name: 'Replay message' })
    ).toBeVisible();
    await expect(recording.locator('img')).toHaveAttribute(
      'src',
      `/screenshots/quickstart/${framework}-model.gif`
    );
    for (const image of await article
      .locator('.qs-recording img, .qs-example > img')
      .all()) {
      await image.scrollIntoViewIfNeeded();
      await expect
        .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
    }

    const answer = article.locator('.qs-answer');
    await answer.scrollIntoViewIfNeeded();
    const slider = answer.getByRole('slider', { name: /Coffees/ });
    await expect(answer).toContainText('$8');
    await slider.press('ArrowRight');
    await expect(answer).toContainText('$12');
    await slider.press('End');
    await expect(answer).toContainText('$32');
    await expect(article.getByRole('table').getByRole('row')).toHaveCount(5);
  });
}

test.describe('Quickstart layout on touch screens', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 740 } });

  for (const framework of ['angular', 'react']) {
    test(`${framework} keeps code and controls readable across the column break`, async ({
      page,
    }) => {
      await page.goto(`/docs/${framework}/getting-started/quickstart`);
      const doc = page.locator(
        '[data-workspace-shell] [data-quickstart] .docs-prose'
      );
      await expect(doc.locator('tp-quickstart-chat textarea')).toBeVisible();
      await doc.getByRole('button', { name: 'Play message' }).tap();
      await expect(
        doc.getByRole('button', { name: 'Replay message' })
      ).toBeVisible();

      for (const width of [320, 390, 768, 1024]) {
        await page.setViewportSize({ width, height: 900 });
        const issues = await doc.evaluate(async (article) => {
          await document.fonts.ready;
          const failures: string[] = [];
          const columns = article.clientWidth >= 680 ? 2 : 1;
          for (const panel of article.querySelectorAll(
            '.qs-live, .qs-pair, .qs-example, .qs-turn-body'
          )) {
            const tracks =
              getComputedStyle(panel).gridTemplateColumns.split(' ');
            if (tracks.length !== columns || new Set(tracks).size !== 1) {
              failures.push(panel.className);
            }
          }
          for (const element of [
            article,
            ...article.querySelectorAll('pre, .mdx-tabs-bar, .qs-bar'),
          ]) {
            if (element.scrollWidth > element.clientWidth + 1)
              failures.push(element.className);
          }
          for (const control of article.querySelectorAll(
            '.qs-bar button, .mdx-tab-button, .mdx-pre-copy'
          )) {
            if (control.clientHeight < 42 || control.clientHeight > 48)
              failures.push(control.className);
          }
          for (const title of article.querySelectorAll(
            '[data-rehype-pretty-code-title]'
          )) {
            const figure = title.parentElement;
            const button = figure
              ?.querySelector('button')
              ?.getBoundingClientRect();
            const code = figure?.querySelector('pre')?.getBoundingClientRect();
            if (!button || !code || button.bottom > code.top)
              failures.push(title.textContent ?? 'code');
          }
          return failures;
        });
        expect(issues, `Layout at ${width}px`).toEqual([]);
      }
    });
  }
});
