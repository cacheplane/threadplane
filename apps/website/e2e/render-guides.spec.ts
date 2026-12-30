import { expect, test } from './fixtures/website-test';
import { selectWorkspaceMode } from './fixtures/workspace-controls';

test.describe('json-render guides', () => {
  for (const framework of ['angular', 'react']) {
    test(`${framework} verifies the install and routes the starter's button presses`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 860 });
      const base = `/docs/${framework}/render/getting-started`;
      const demo = page.locator('.docs-prose .chat-guide-demo');
      const preview = demo.locator('tp-quickstart-chat');

      await page.goto(base + '/installation');
      await expect(preview.locator('strong')).toHaveText('In stock');
      await demo.getByRole('radio', { name: 'Sold out' }).check();
      await expect(preview.locator('strong')).toHaveText('Sold out');
      await expect(demo.locator('pre')).toContainText('"available": false');
      await selectWorkspaceMode(page, 'Run');
      const run = page.locator('.chat-local-run');
      await expect(run.locator('tp-quickstart-chat strong')).toHaveText(
        'In stock'
      );

      await page.goto(base + '/quickstart');
      const buttons = preview.getByRole('button');
      await expect(buttons).toHaveCount(2);
      await buttons.last().click();
      await expect(preview.locator('output')).toHaveText(
        'Selected · Powell’s Books'
      );
      await demo.getByRole('radio', { name: 'One stop' }).check();
      await expect(buttons).toHaveCount(1);
      await expect(demo.locator('pre')).not.toContainText('Powell');
      await buttons.first().click();
      await expect(preview.locator('output')).toHaveText(
        'Selected · Japanese Garden'
      );
      await demo.getByRole('button', { name: 'Reset example' }).click();
      await expect(buttons).toHaveCount(2);
      await expect(preview.locator('output')).toHaveText('Choose a stop');
      await selectWorkspaceMode(page, 'Run');
      await run.getByRole('button', { name: /Books/ }).click();
      await expect(run.locator('output')).toHaveText(
        'Selected · Powell’s Books'
      );
    });

    test(`${framework} switches charts and updates bound data without replacing the chart`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 840 });
      const open = (path: string) =>
        page.goto(`/docs/${framework}/render/${path}`);
      const demo = page.locator('.docs-prose .chat-guide-demo');
      const preview = demo.locator('tp-quickstart-chat');
      const choose = (name: string) =>
        demo.getByRole('radio', { name, exact: true }).check();

      await open('getting-started/introduction');
      await expect(preview.locator('.flight-count')).toContainText('87');
      await expect(preview.locator('svg rect')).toHaveCount(7);
      await choose('Line');
      await expect(demo.locator('pre')).toContainText('LineChart');
      await expect(preview.locator('svg circle')).toHaveCount(7);
      await expect(preview.locator('.flight-count')).toContainText('87');
      await selectWorkspaceMode(page, 'Run');
      await expect(page.locator('.chat-local-run')).toContainText(
        'Delayed flights'
      );

      await open('concepts/how-it-works');
      const diagram = page.locator('.tp-diagram-scroll');
      await expect(diagram.locator('.render-flow')).toBeVisible();
      expect(
        await diagram.evaluate((el) => el.scrollWidth - el.clientWidth)
      ).toBeLessThanOrEqual(1);
      await expect(preview.locator('.flight-count')).toContainText('87');
      await choose('Noon');
      await expect(demo.locator('pre')).toContainText("$state: '/delays'");
      await expect(preview.locator('.flight-days b').last()).toHaveText('21');
      await expect(preview.locator('.flight-count')).toContainText('99');
      await demo.getByRole('button', { name: 'Reset example' }).click();
      await expect(preview.locator('.flight-count')).toContainText('87');

      await selectWorkspaceMode(page, 'Run');
      const run = page.locator('.chat-local-run');
      await run.getByRole('radio', { name: 'Noon' }).check();
      await expect(run.locator('.flight-count')).toContainText('99');
    });

    test(`${framework} resolves partial specs and handles a missing badge`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 860 });
      const base = `/docs/${framework}/render/guides`;
      const demo = page.locator('.docs-prose .chat-guide-demo');
      const card = demo.locator('.report-card');
      const select = (name: string) =>
        demo.getByRole('radio', { name, exact: true }).check();
      await page.goto(base + '/specs');
      await expect(card).toHaveText('Checkout API');
      await expect(demo.locator('[data-waiting="true"]')).toHaveCount(2);
      await select('Status');
      await expect(card).toContainText('Investigating');
      await expect(demo.locator('[data-waiting="true"]')).toHaveCount(1);
      await select('Complete');
      await expect(card).toContainText('840 ms');
      await expect(demo.locator('pre')).toContainText('840 ms');
      await expect(demo.locator('[data-waiting="true"]')).toHaveCount(0);
      await page.goto(base + '/registry');
      await expect(card.locator('.report-badge')).toHaveText(
        'Ready for review'
      );
      await select('Missing');
      await expect(card).toContainText('12 checks passed');
      await expect(card).not.toContainText('Ready for review');
      await select('Text');
      await expect(demo.locator('pre')).toContainText('PlainBadge');
      await expect(card).toContainText('Ready for review');
      await expect(card.locator('.report-badge')).toHaveCount(0);
    });

    test(`${framework} shows a conditional child and edits a shared name`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 860 });
      const demo = page.locator('.docs-prose .chat-guide-demo');
      const preview = demo.locator('tp-quickstart-chat');
      await page.goto(`/docs/${framework}/render/guides/element-rendering`);
      await expect(preview).toContainText('Production · Live');
      await expect(preview).not.toContainText('a8f21c');
      await demo.getByRole('radio', { name: 'Details' }).check();
      await expect(preview).toContainText('a8f21c');
      await demo.getByRole('radio', { name: 'Summary' }).check();
      await expect(preview).not.toContainText('a8f21c');
      await page.goto(`/docs/${framework}/render/guides/state-store`);
      const field = preview.getByRole('textbox', { name: 'Display name' });
      await expect(field).toHaveValue('Alice');
      await field.fill('Morgan');
      await expect(preview.locator('.jr-line')).toHaveText('Morgan');
      await demo.getByRole('radio', { name: 'Sam' }).check();
      await expect(field).toHaveValue('Sam');
      await expect(preview.locator('.jr-line')).toHaveText('Sam');
    });

    test(`${framework} routes a button press to two draft handlers`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height: 840 });
      await page.goto(`/docs/${framework}/render/guides/events`);
      const demo = page.locator('.docs-prose .chat-guide-demo');
      const preview = demo.locator('tp-quickstart-chat');
      const output = preview.locator('output');
      await preview.getByRole('button', { name: 'Save draft' }).click();
      await expect(output).toHaveText('save · note-42');
      await demo.getByRole('radio', { name: 'Publish', exact: true }).check();
      await expect(output).toHaveText('No action yet');
      await preview.getByRole('button', { name: 'Publish' }).click();
      await expect(output).toHaveText('publish · note-42');
      await demo.getByRole('button', { name: 'Reset example' }).click();
      await expect(output).toHaveText('No action yet');
      await expect(
        preview.getByRole('button', { name: 'Save draft' })
      ).toBeVisible();
    });

    test(`${framework} renders a repeat, build minutes and lifecycle events`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 860 });
      const demo = page.locator('.docs-prose .chat-guide-demo');
      const preview = demo.locator('tp-quickstart-chat');
      const open = (slug: string) =>
        page.goto(`/docs/${framework}/render/guides/${slug}`);

      await open('repeat-loops');
      await expect(preview.locator('.jr-review')).toHaveCount(2);
      await demo.getByRole('radio', { name: '3 rows' }).check();
      await expect(preview.locator('.jr-review')).toHaveCount(3);
      await expect(preview).toContainText('Export history');
      const overflow = await preview
        .locator('.jr-example')
        .evaluate((el) =>
          Math.max(
            el.scrollWidth - el.clientWidth,
            el.scrollHeight - el.clientHeight
          )
        );
      expect(overflow).toBeLessThanOrEqual(1);
      await demo.getByRole('radio', { name: 'Empty' }).check();
      await expect(preview.locator('.jr-review')).toHaveCount(0);
      await expect(preview).toContainText('Review queue');

      await open('computed-functions');
      await expect(preview.locator('strong')).toHaveText('42');
      await demo.getByRole('radio', { name: '12 builds' }).check();
      await expect(preview.locator('strong')).toHaveText('72');
      await demo.getByRole('radio', { name: '0', exact: true }).check();
      await expect(preview.locator('strong')).toHaveText('0');

      await open('lifecycle');
      await expect(preview.locator('output')).toHaveText('latency · mounted');
      await expect(preview.locator('.jr-events b')).toHaveText('2');
      await demo.getByRole('radio', { name: 'Hide' }).check();
      await expect(preview.locator('output')).toHaveText('latency · destroyed');
      await expect(preview.locator('.jr-events b')).toHaveText('2');
      await expect(preview.locator('.jr-metric')).toHaveCount(0);
      await demo.getByRole('radio', { name: 'Show' }).check();
      await expect(preview.locator('output')).toHaveText('latency · mounted');
      await expect(preview.locator('.jr-events b')).toHaveText('3');
    });
  }
});
