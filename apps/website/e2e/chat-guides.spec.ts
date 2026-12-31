import { covers, expect, test, type Page } from './fixtures/website-test';
import { selectWorkspaceMode } from './fixtures/workspace-controls';

async function example(page: Page, framework: string, guide: string) {
  const { demo, chat, choose } = await openExample(
    page,
    framework,
    `guides/${guide}`
  );
  await expect(chat.locator('textarea').first()).toBeVisible();
  const send = async (question: string) => {
    const input = chat.locator('textarea:visible');
    await input.fill(question);
    await input.press('Enter');
  };
  return { demo, chat, choose, send };
}

async function openExample(page: Page, framework: string, path: string) {
  await page.goto(`/docs/${framework}/chat/${path}`);
  const demo = page.locator('.docs-prose .chat-guide-demo');
  const chat = demo.locator('tp-quickstart-chat');
  const choose = (name: string) =>
    demo.getByRole('radio', { name, exact: true }).check();
  return { demo, chat, choose };
}

test.describe('chat guides', () => {
  for (const framework of ['angular', 'react']) {
    test(`${framework} keeps the editable answer in Docs and opens the cockpit directory in Run`, async ({
      page,
    }) => {
      await page.goto(`/docs/${framework}/answer-ui/guides/streaming`);
      const demo = page.locator('.docs-prose .chat-guide-demo');
      const size = demo.getByRole('slider', { name: /File size/ });
      for (let i = 0; i < 5; i++) await size.press('ArrowRight');
      await demo.getByRole('button', { name: 'Finish reply' }).click();
      await expect(demo.getByText('15', { exact: true })).toBeVisible();
      await selectWorkspaceMode(page, 'Run');
      const directory = page.locator('.docs-examples');
      await directory.getByRole('searchbox').fill('Intelligent Answer UI');
      await expect(directory.getByRole('link')).toHaveAttribute(
        'href',
        `/docs/${framework}/render/guides/answer-ui?mode=run`
      );
    });

    test(`${framework} chat upgrade restores each thread across adapter examples`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      const { chat, choose, demo } = await openExample(
        page,
        framework,
        'migrations/upgrading'
      );
      const status = chat.locator('output');
      const input = chat.locator('textarea:visible');
      await expect(demo.locator('pre')).toContainText('@threadplane/langgraph');
      await expect(status).toContainText('threadId: portland');
      await input.fill('What time does it leave?');
      await input.press('Enter');
      await expect(status).toContainText('4 messages');
      await choose('AG-UI');
      await expect(demo.locator('pre')).toContainText('httpReplay');
      await expect(chat).toContainText('8:20 AM');

      await chat.getByRole('button', { name: 'Seattle' }).click();
      await expect(status).toContainText('threadId: seattle');
      await expect(status).toContainText('2 messages');
      await expect(chat).not.toContainText('8:20 AM');
      await input.fill('What time does it leave?');
      await input.press('Enter');
      await expect(chat).toContainText('9:45 AM');
      await chat.getByRole('button', { name: 'Portland' }).click();
      const reply = chat.getByText('The train leaves at 8:20 AM.');
      await expect(reply).toHaveCount(1);
      await expect(chat).not.toContainText('9:45 AM');
      await demo.getByRole('button', { name: 'Reset conversation' }).click();
      await expect(status).toContainText('2 messages');
      await expect(chat).not.toContainText('8:20 AM');

      const task = page.getByRole('checkbox', { name: /Reload Portland/ });
      await task.check();
      await expect(task).toBeChecked();
      await selectWorkspaceMode(page, 'Run');
      await expect(page.locator('.docs-examples')).toBeVisible();
    });

    test(`${framework} suggestions fill a draft and send only the edited question`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      const { chat, choose, demo } = await openExample(
        page,
        framework,
        'concepts/primitives-vs-compositions'
      );
      const input = chat.locator('textarea');
      await expect(input).toBeVisible();
      await choose('Primitives');
      await chat.getByRole('button', { name: 'Hours' }).click();
      await expect(input).toHaveValue('When do the carts open?');
      await chat.getByRole('button', { name: 'Directions' }).click();
      await expect(input).toBeFocused();
      await expect(input).toHaveValue('How do I get there?');
      await expect(chat).not.toContainText('When do the carts open?');
      const question = 'How do I get there from Powell’s Books?';
      await input.fill(question);
      await input.press('Enter');
      await expect(chat.getByText(question, { exact: true })).toHaveCount(1);
      await expect(chat).toContainText('SW 5th Avenue');
      await expect(input).toHaveValue('');
      await demo.getByRole('button', { name: 'Reset conversation' }).click();
      await expect(chat).not.toContainText(question);
      await selectWorkspaceMode(page, 'Run');
      await expect(page.locator('.docs-examples')).toBeVisible();
    });

    test(`${framework} shows the same message with two possible delivery outcomes`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 812 });
      const { chat, demo, choose } = await openExample(
        page,
        framework,
        'concepts/message-model'
      );
      const fields = chat.locator('.trip-delivery dd');
      await expect(fields).toHaveText(['answer-1', 'trip-1', 'streaming', '—']);
      await choose('Complete');
      await expect(fields).toHaveText([
        'answer-1',
        'trip-1',
        'complete',
        'success',
      ]);
      await expect(chat).toContainText('a short walk');
      await choose('Stopped');
      await expect(fields).toHaveText([
        'answer-1',
        'trip-1',
        'complete',
        'aborted',
      ]);
      await expect(chat).toContainText('Midtown Beer Garden');
      await expect(chat).not.toContainText('a short walk');
      await expect(demo.locator('pre')).toContainText("outcome: 'aborted'");
      await choose('Streaming');
      await expect(fields).toHaveText(['answer-1', 'trip-1', 'streaming', '—']);
      await expect(chat).toContainText('Midtown Beer Garden');
      expect(
        await demo.evaluate((el) => el.scrollWidth - el.clientWidth)
      ).toBeLessThanOrEqual(1);
    });

    test(`${framework} compares the dashboard without shifting the article`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await example(page, framework, 'generative-ui');
      const board = page.getByRole('figure', {
        name: 'Airline operations dashboard',
      });
      await board.scrollIntoViewIfNeeded();
      const image = board.getByRole('img');
      await expect(image).toHaveAttribute(
        'src',
        `/screenshots/chat-guides/${framework}-airline-board.webp`
      );
      await image.evaluate((el: HTMLImageElement) => el.decode());
      const height = await board.evaluate((el) => el.clientHeight);
      await board
        .getByRole('radio', { name: 'All flights' })
        .press('ArrowRight');
      await expect(image).toHaveAttribute(
        'src',
        `/screenshots/chat-guides/${framework}-cancelled-flights.webp`
      );
      await image.evaluate((el: HTMLImageElement) => el.decode());
      expect(await board.evaluate((el) => el.clientHeight)).toBe(height);
    });

    // Preserve the original coverage identities while checking the composer
    // and replay controls in their new home in Docs.
    const composer = `${framework} keeps the composer in view in a short Run panel`;
    test(`${framework} opens the examples index from a direct Run link`, covers(composer), async ({
      page,
    }) => {
      await page.setViewportSize({ width: 844, height: 390 });
      await page.goto(
        `/docs/${framework}/chat/guides/edit-and-versions?mode=run`
      );
      const panel = page.locator('.docs-examples');
      await expect(panel.getByRole('searchbox')).toBeVisible();
      await expect(panel.locator(`a[href^="/docs/${framework}/"]`).first()).toBeVisible();
      await test.step(composer, async () => {
        await selectWorkspaceMode(page, 'Docs');
        const demo = page.locator('.docs-prose .chat-guide-demo');
        await demo.getByRole('radio', { name: 'Versions' }).check();
        const input = demo.locator('textarea:visible');
        await input.scrollIntoViewIfNeeded();
        await expect(input).toBeInViewport({ ratio: 1 });
      });
    });

    test(`${framework} changes palette and code without replacing the draft`, async ({
      page,
    }) => {
      const { demo, chat, choose } = await example(page, framework, 'theming');
      await chat.locator('textarea').fill('Where is the platform?');
      await choose('Dark');
      await expect(chat.locator('textarea')).toHaveValue(
        'Where is the platform?'
      );
      await expect(demo.locator('pre')).toContainText(
        '--tplane-chat-bg: #101827'
      );
      await expect(chat.locator('.native')).toHaveCSS(
        'background-color',
        'rgb(16, 24, 39)'
      );
    });

    const replay = `${framework} streams the card before delivery completes and replays in Run`;
    test(`${framework} streams the card before delivery completes and replays in Docs`, covers(replay), async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 820 });
      const { demo, chat, choose } = await example(
        page,
        framework,
        'streaming'
      );
      await choose('json-render');
      await expect(demo.locator('pre')).toContainText('"type":"Stop"');
      const next = chat.getByRole('button', { name: 'Next chunk' });
      await next.click();
      await expect(chat.locator('.trip-stop strong')).toHaveText('Port');
      await next.click();
      await expect(chat.locator('.trip-stop')).toContainText('9:15 AM');
      await expect(chat.getByRole('status').first()).toContainText('Streaming');
      await chat.getByRole('button', { name: 'Finish' }).click();
      await expect(chat.getByRole('status').first()).toContainText('Complete');
      await test.step(replay, async () => {
        await demo.getByRole('button', { name: 'Replay conversation' }).click();
        await expect(chat.locator('.trip-stop')).toHaveCount(0);
        await next.click();
        await expect(chat.locator('.trip-stop strong')).toHaveText('Port');
      });
      await selectWorkspaceMode(page, 'Run');
      const panel = page.getByRole('region', { name: 'Run workspace panel' });
      await expect(panel.locator('.docs-examples')).toBeVisible();
      await expect(panel.locator('tp-quickstart-chat')).toHaveCount(0);
    });

    test(`${framework} checks the existing booking without submitting it twice`, async ({
      page,
    }) => {
      const { chat, choose } = await example(page, framework, 'error-handling');
      await chat.getByRole('button', { name: 'Check status' }).click();
      await expect(chat).toContainText('Already booked. Confirmation P417.');
      await expect(
        chat.getByText('Book a room in Porto.', { exact: true })
      ).toHaveCount(1);
      await choose('Retry');
      await chat.getByRole('button', { name: 'Retry response' }).click();
      await expect(chat).toContainText('Room booked. Confirmation P417.');
      await choose('No action');
      await expect(chat).toContainText('Call the hotel');
      await expect(
        chat.getByRole('button', { name: /Check status|Retry response/ })
      ).toHaveCount(0);
    });

    test(`${framework} renders the selected Markdown source`, async ({
      page,
    }) => {
      const { chat, choose, demo } = await example(page, framework, 'markdown');
      await expect(chat.locator('table')).toContainText('MAX');
      await choose('Code');
      await expect(chat).toContainText('route.ts');
      await expect(demo.locator('.qs-example > [data-view] pre')).toContainText(
        'title="route.ts"'
      );
      await choose('List');
      await expect(chat.locator('ol ul li')).toHaveCount(2);
    });

    test(`${framework} counts sends independently of restored history`, async ({
      page,
    }) => {
      const { chat, choose, send } = await example(
        page,
        framework,
        'lifecycle'
      );
      const reading = chat.locator('.guide-session-reading strong');
      await expect(reading).toHaveText('0');
      await send('Porto');
      await expect(reading).toHaveText('1');
      await choose('Last sent');
      await expect(reading).toHaveText(/\d+:\d+/);
      await choose('Sent count');
      await expect(reading).toHaveText('1');
    });

    test(`${framework} switches between saved questions and their answers`, async ({
      page,
    }) => {
      const { chat, choose } = await example(
        page,
        framework,
        'edit-and-versions'
      );
      await choose('Versions');
      await expect(chat).toContainText('Portland Art Museum');
      await chat.getByRole('button', { name: /previous version/i }).click();
      await expect(chat).toContainText('Eastbank Esplanade');
      await expect(chat).not.toContainText('Portland Art Museum');
    });

    test(`${framework} retains the outcome as the reader switches adapter fields`, async ({
      page,
    }) => {
      const { chat, choose } = await example(
        page,
        framework,
        'writing-an-adapter'
      );
      await chat.getByRole('button', { name: /^Stop/ }).click();
      await choose('Delivery');
      await expect(chat.locator('.guide-session-reading')).toContainText(
        'aborted'
      );
    });

    test(`${framework} navigates saved trips without leaving the article`, async ({
      page,
    }) => {
      const { chat, choose } = await example(page, framework, 'thread-routing');
      const url = page.url();
      await chat.getByRole('button', { name: 'Oregon coast' }).click();
      await expect(chat.locator('output')).toHaveText('/coast');
      await choose('Nested path');
      await expect(chat.locator('output')).toHaveText('/chat/coast');
      await chat.getByRole('button', { name: 'Back' }).click();
      await expect(chat.locator('output')).toHaveText('/chat/portland');
      expect(page.url()).toBe(url);
    });

    test(`${framework} updates the catalog through the surface model`, async ({
      page,
    }) => {
      const { chat, choose } = await example(
        page,
        framework,
        'custom-catalogs'
      );
      await expect(chat.locator('.trip-party')).toHaveText('Party of 3');
      await chat.getByRole('slider').press('ArrowRight');
      await expect(chat.locator('.trip-party')).toHaveText('Party of 4');
      await choose('Basic');
      await expect(chat.locator('.trip-party')).toHaveCount(0);
      await expect(chat).toContainText('Party of 3');
    });
  }
  test('React reopens with the same session only when the provider stays mounted', async ({
    page,
  }) => {
    const { choose, chat, send } = await example(
      page,
      'react',
      'client-boundaries'
    );
    for (const keep of [true, false]) {
      if (!keep) await choose('Start over');
      await send('Porto');
      await expect(chat).toContainText('Added to your trip.');
      await chat.getByRole('button', { name: 'Close chat' }).click();
      await chat.getByRole('button', { name: 'Open chat' }).click();
      await expect(chat).toContainText('First stop, Lisbon.');
      await expect(chat.getByText('Porto', { exact: true })).toHaveCount(
        keep ? 1 : 0
      );
    }
  });
});
