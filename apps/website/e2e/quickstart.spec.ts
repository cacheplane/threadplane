import { expect, test } from './fixtures/website-test';
import {
  INSTALL_COMMANDS,
  REACT_INSTALL_COMMANDS,
} from '../src/lib/installation';
import { QUESTION, REPLY } from '../src/lib/quickstart-example';
import { COFFEE_REPLY } from '../src/lib/quickstart-answer';
import { expectDownload } from './fixtures/download';
import { selectFramework } from './fixtures/framework-controls';
import {
  documentationModes,
  selectWorkspaceMode,
} from './fixtures/workspace-controls';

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

test('React render props change tool activity without replacing the answer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/docs/react/chat/guides/render-props');
  const demo = page.getByRole('figure', { name: 'React render props' });
  const mode = (name: string) => demo.getByRole('radio', { name });
  const code = demo.locator('pre:visible');
  const chat = demo.locator('tp-quickstart-chat');
  const group = chat.locator('.tp-tool-activity-group');
  const forecast = chat.locator('.trip-forecast');
  const answer = chat.getByText(/Bring a light jacket/);
  await expect(mode('Tool result')).toBeChecked();
  await expect(code).toContainText('renderToolResult');
  await expect(group).toContainText('Used 2 tools');
  await expect(forecast).toContainText('64°F');
  await forecast.getByRole('button', { name: 'Show Celsius' }).click();
  await expect(forecast).toContainText('18°C');
  await expect(answer).toBeVisible();

  await mode('Tool call').check();
  await expect(code).toContainText('renderToolCall');
  await expect(group).toContainText('Used 1 tool');
  await expect(forecast).toBeVisible();

  await mode('Activity').check();
  await expect(code).toContainText('renderMessageActivity');
  await expect(group).toHaveCount(0);
  await expect(forecast).toHaveCount(0);
  await expect(answer).toBeVisible();

  await mode('Default').check();
  await expect(group).toContainText('Used 2 tools');
  await expect(forecast).toHaveCount(0);
  await expect(answer).toBeVisible();

  await mode('Tool result').check();
  await demo.getByRole('button', { name: 'Replay conversation' }).click();
  await expect(answer).toHaveCount(0);
  await forecast.getByRole('button', { name: 'Show Celsius' }).click();
  await expect(chat.getByText(/morning walk in Portland/)).toBeVisible();
  await expect(forecast).toContainText('18°C');
  for (const filename of ['weather.ts', 'forecast.css']) {
    await expectDownload(
      page,
      page.getByRole('link', { name: 'Download ' + filename }),
      filename
    );
  }
});

test('React render props resume a forecast and open Run on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 840 });
  await page.goto('/docs/react/chat/guides/render-props');
  const choice = page.getByRole('figure', { name: 'Choose a forecast' });
  const chat = choice.locator('tp-quickstart-chat');
  const bend = chat.getByRole('button', { name: 'Bend' });
  await expect(chat.getByRole('button', { name: 'Portland' })).toBeVisible();
  await bend.click();
  await expect(chat.getByText('Checking the forecast…')).toBeVisible();
  await expect(chat.locator('.trip-forecast')).toContainText('55°F');
  await expect(chat).toContainText('Bend');
  await choice.getByRole('button', { name: 'Reset conversation' }).click();
  await expect(bend).toBeEnabled();

  await selectWorkspaceMode(page, 'Run');
  const panel = page.getByRole('region', { name: 'Run workspace panel' });
  const demo = panel.getByRole('figure', { name: 'React render props' });
  await expect(demo.locator('.trip-forecast')).toBeVisible();
  await expect(demo.locator('pre:visible')).toHaveCount(0);
  await demo.getByRole('radio', { name: 'Activity' }).check();
  await expect(demo.locator('.trip-forecast')).toHaveCount(0);
  await expect(demo.getByText(/Bring a light jacket/)).toBeVisible();
});

for (const framework of ['angular', 'react'] as const) {
  test(`${framework} chat overview keeps the conversation visible when switching views`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 840 });
    await page.goto(`/docs/${framework}/chat/getting-started/introduction`);
    const demo = page.getByRole('figure', {
      name: 'One conversation in three views',
    });
    const chat = demo.locator('tp-quickstart-chat');
    await expect(chat.locator('textarea')).toBeVisible();
    const targets = await demo
      .getByRole('radio')
      .evaluateAll((options) =>
        options.map((option) =>
          Math.min(option.clientWidth, option.clientHeight)
        )
      );
    expect(targets).toHaveLength(3);
    expect(Math.min(...targets)).toBeGreaterThanOrEqual(44);

    await demo
      .getByRole('radio', { name: 'Chat', exact: true })
      .press('ArrowRight');
    await expect(chat).toContainText('Portland · 2 messages');
    await expect(chat.getByText(QUESTION)).toBeInViewport({ ratio: 0.99 });
    await chat.locator('textarea').fill('Where can I get coffee nearby?');
    await chat.locator('textarea').press('Enter');
    await demo
      .getByRole('radio', { name: 'Custom header' })
      .press('ArrowRight');
    await expect(chat.locator('textarea')).toHaveCount(0);
    await expect(chat).toContainText('a short walk from Powell’s.');
    await demo.getByRole('radio', { name: 'Transcript' }).press('ArrowLeft');
    await expect(chat).toContainText('Portland · 4 messages');
  });

  test(`${framework} chat layout modes preserve a streaming reply on mobile`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 840 });
    await page.goto(`/docs/${framework}/chat/guides/layout-modes`);
    const demo = page.locator('.chat-layout-demo');
    const trip = demo.frameLocator('iframe');
    const code = demo.locator('pre');
    const angular = framework === 'angular';
    const layout = (name: string) => demo.getByRole('radio', { name });
    await expect(layout('Sidebar')).toBeChecked();
    await expect(code).toContainText(
      angular ? '<chat-sidebar' : '<ChatSidebar'
    );
    await expect(trip.getByText('Saturday in Portland')).toBeVisible();
    const bar = demo.locator('.qs-bar');
    expect(
      await bar.evaluate((el) => el.scrollWidth - el.clientWidth)
    ).toBeLessThanOrEqual(1);

    await layout('Embedded').check();
    await expect(code).toContainText(angular ? '<chat [agent]' : '<Chat />');
    const input = trip.locator('textarea');
    await input.fill('Where should we eat?');
    await input.press('Enter');
    await expect(trip.getByText(/Midtown Beer Garden/)).toBeVisible();
    await layout('Popup').check();
    await expect(code).toContainText(angular ? '<chat-popup' : '<ChatPopup');
    await expect(trip.getByText('Saturday in Portland')).toBeVisible();
    await expect(trip.getByText(/walk there from the bookstore/)).toBeVisible();

    await layout('Sidenav').check();
    await expect(code).toContainText(
      angular ? '<chat-sidenav' : '<ChatSidenav'
    );
    await trip.getByRole('button', { name: 'Trips', exact: true }).click();
    await trip.getByRole('button', { name: 'Oregon coast' }).click();
    await expect(trip.getByText(/Haystack Rock/)).toBeVisible();

    await selectWorkspaceMode(page, 'Run');
    const panel = page.getByRole('region', { name: 'Run workspace panel' });
    await expect(panel.locator('iframe')).toHaveAttribute(
      'data-framework',
      framework
    );
    await panel.getByRole('radio', { name: 'Embedded' }).check();
    await expect(
      panel.frameLocator('iframe').locator('textarea')
    ).toBeVisible();
  });

  test(`${framework} chat layout modes keep drafts on close and show the selected itinerary`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto(`/docs/${framework}/chat/guides/layout-modes`);
    const demo = page.locator('.chat-layout-demo');
    const trip = demo.frameLocator('iframe');
    const input = trip.locator('textarea');
    await input.fill('Where should we eat?');
    await input.press('Escape');
    await trip.getByRole('button', { name: /^(Open chat|Chat)$/ }).click();
    await expect(input).toHaveValue('Where should we eat?');

    await demo.getByRole('radio', { name: 'Sidebar' }).press('ArrowRight');
    await trip.getByRole('button', { name: 'Oregon coast' }).click();
    await expect(trip.getByText(/Haystack Rock/)).toBeVisible();
    await demo.getByRole('radio', { name: 'Sidebar' }).check();
    await expect(
      trip.getByRole('heading', { name: 'Sunday at the coast' })
    ).toBeVisible();
    await expect(input).toHaveValue('');
    await demo.getByRole('button', { name: 'Reset conversations' }).click();
    await expect(
      trip.getByRole('heading', { name: 'Saturday in Portland' })
    ).toBeVisible();
  });

  test(`${framework} chat changelog runs a new answer and waits on saved history`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 840 });
    await page.goto(`/docs/${framework}/chat/getting-started/changelog`);
    const demo = page.getByRole('figure', {
      name: 'Answer UI in new and saved replies',
    });
    await expect(demo.locator('pre')).toHaveText(COFFEE_REPLY);
    const chat = demo.locator('tp-quickstart-chat');
    const slider = chat.getByRole('slider', { name: /Coffees/ });
    await expect(chat).toContainText('$8');
    for (let i = 0; i < 3; i++) await slider.press('ArrowRight');
    await expect(chat).toContainText('$20');
    await demo.getByRole('radio', { name: 'Saved thread' }).check();
    const run = chat.getByRole('button', { name: 'Run', exact: true });
    await expect(run).toBeVisible();
    await expect(slider).toHaveCount(0);
    await run.click();
    await expect(chat).toContainText('$8');
    await demo.getByRole('button', { name: 'Reset conversation' }).click();
    await expect(run).toBeVisible();
    await selectWorkspaceMode(page, 'Run');
    const panel = page.getByRole('region', { name: 'Run workspace panel' });
    await expect(panel.getByRole('slider', { name: /Coffees/ })).toBeVisible();
  });

  test(`${framework} chat installation keeps the commands and app in sync`, async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/docs/${framework}/chat/getting-started/installation`);
    const commands =
      framework === 'angular' ? INSTALL_COMMANDS : REACT_INSTALL_COMMANDS;
    const picker = page.locator('.chat-install');
    const example = page.locator('[data-install-path] .qs-example:visible');
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    const local =
      framework === 'angular' ? 'provideFakeAgent' : 'createFakeAgentSession';
    await expect(picker.getByRole('radio', { name: 'Local' })).toBeChecked();
    for (const [setup, install, source] of [
      ['LangGraph', commands.langgraph, '@threadplane/langgraph'],
      ['AG-UI', commands.ag_ui, '@threadplane/ag-ui'],
      ['Local', commands.fake, local],
    ]) {
      await picker.getByRole('radio', { name: setup }).check();
      const packages = install.match(/@threadplane\/[a-z-]+/g);
      const copy = picker.getByRole('button', { name: 'Copy code' });
      await expect(copy).toHaveCount(2);
      for (const button of await copy.all()) {
        const offset = await button.evaluate((element) => {
          const title = element.closest('figure')?.querySelector('figcaption');
          if (!title) throw new Error('Missing command title');
          const midline = (el: Element) => {
            const { y, height } = el.getBoundingClientRect();
            return y + height / 2;
          };
          return Math.abs(midline(element) - midline(title));
        });
        expect(offset).toBeLessThanOrEqual(1);
      }
      await copy.first().click();
      await expect.poll(clipboard).toBe(install);
      await copy.last().click();
      await expect.poll(clipboard).toBe(`npm ls ${packages?.join(' ')}`);
      await expect(example.locator('pre')).toContainText(source);
    }
    const chat = example.locator('tp-quickstart-chat');
    await chat.getByRole('button', { name: 'Plan a day in Portland' }).click();
    await expect(chat).toContainText(
      'Start at Powell’s Books. Walk to the food carts.'
    );
    await expect(
      chat.getByRole('status', { name: 'Session state' })
    ).toContainText('success');
    await example.getByRole('button', { name: 'Reset conversation' }).click();
    await expect(
      chat.getByRole('status', { name: 'Session state' })
    ).toContainText('idle');
    await selectWorkspaceMode(page, 'Run');
    const run = page.getByRole('region', { name: 'Run workspace panel' });
    await expect(run.getByRole('radio', { name: 'Instant' })).toBeChecked();
  });

  test(`${framework} coding agent prompts match the exported walkthrough and chat`, async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const path = `${framework}/chat/getting-started/coding-agents`;
    const response = await page.request.get(`/api/markdown/${path}`);
    expect(response.ok()).toBeTruthy();
    const prompts = Array.from(
      (await response.text()).matchAll(/^```text\n([\s\S]*?)\n```/gm),
      ([, text]) => text
    );
    expect(prompts).toHaveLength(5);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/docs/${path}`);
    const demo = page.getByRole('figure', {
      name: 'Coding agent prompts and live chat',
    });
    const chat = demo.locator('tp-quickstart-chat');
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    const tasks = [
      ['Build chat', 'instant'],
      ['Test Stop', 'slow'],
      ['Test errors', 'error'],
    ] as const;
    for (const [i, [label, reply]] of tasks.entries()) {
      await demo.getByRole('radio', { name: label }).check();
      await expect(chat).toHaveAttribute('data-scenario', reply);
      await demo.getByRole('button', { name: 'Copy prompt' }).click();
      await expect.poll(clipboard).toBe(prompts[i]);
    }
    for (const [i, adapter] of ['LangGraph', 'AG-UI'].entries()) {
      await page.getByRole('tab', { name: adapter }).click();
      await page
        .getByRole('tabpanel')
        .getByRole('button', { name: 'Copy prompt' })
        .click();
      await expect.poll(clipboard).toBe(prompts[i + tasks.length]);
    }
    await selectWorkspaceMode(page, 'Run');
    const run = page.getByRole('region', { name: 'Run workspace panel' });
    await expect(run.getByRole('radio', { name: 'Instant' })).toBeChecked();
    await expect(run.locator('tp-quickstart-chat')).toHaveAttribute(
      'data-framework',
      framework
    );
  });

  test(`${framework} chat without a backend shows stopped, complete and failed replies`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(
      `/docs/${framework}/chat/getting-started/try-without-a-backend`
    );
    const demo = page.getByRole('figure', { name: 'Try a scripted reply' });
    const chat = demo.locator('tp-quickstart-chat');
    const state = chat.getByRole('status', { name: 'Session state' });
    const send = chat.getByRole('button', { name: 'Plan a day in Portland' });

    await send.click();
    await chat.getByRole('button', { name: /^Stop/ }).click();
    await expect(state).toContainText('aborted');
    await expect(chat).toContainText('Start at Powell’s Books.');
    await expect(chat).not.toContainText('food carts');

    await demo.getByRole('radio', { name: 'Instant' }).check();
    await send.click();
    await expect(state).toContainText('success');
    await expect(chat).toContainText(
      'Start at Powell’s Books. Walk to the food carts.'
    );

    await demo.getByRole('radio', { name: 'Error' }).check();
    await send.click();
    await expect(state).toContainText('error');
    await expect(chat).toContainText('The trip planner is offline.');
    await demo.getByRole('button', { name: 'Reset conversation' }).click();
    await expect(state).toContainText('idle');
    await expect(send).toBeVisible();

    await selectWorkspaceMode(page, 'Run');
    const run = page.getByRole('region', { name: 'Run workspace panel' });
    await expect(run.locator('tp-quickstart-chat')).toHaveAttribute(
      'data-framework',
      framework
    );
    await run.getByRole('radio', { name: 'Instant' }).check();
    await run.getByRole('button', { name: 'Plan a day in Portland' }).click();
    await expect(
      run.getByRole('status', { name: 'Session state' })
    ).toContainText('success');
    await expect(run.locator('iframe')).toHaveCount(0);
  });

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
    await expectDownload(
      page,
      article.getByRole('link', { name: 'Download agent.py' }),
      'agent.py'
    );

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
