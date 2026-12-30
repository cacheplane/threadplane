import { expect, test } from './fixtures/website-test';
import { selectWorkspaceMode } from './fixtures/workspace-controls';

test.describe('json-render guides', () => {
  for (const framework of ['angular', 'react']) {
    test(`${framework} follows the same stop from JSON to a saved action`, async ({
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
      await expect(preview).toContainText('Portland Japanese Garden');
      await choose('Books');
      await expect(demo.locator('pre')).toContainText('Powell’s Books');
      await expect(preview).toContainText('Powell’s Books');
      await selectWorkspaceMode(page, 'Run');
      await expect(page.locator('.chat-local-run')).toContainText(
        'Portland Japanese Garden'
      );

      await open('guides/events');
      const output = preview.locator('output');
      await preview.getByRole('button', { name: 'Save stop' }).click();
      await expect(output).toHaveText('save · Portland Japanese Garden');
      await choose('Remove');
      await preview.getByRole('button', { name: 'Remove stop' }).click();
      await expect(output).toHaveText('remove · Portland Japanese Garden');
      await demo.getByRole('button', { name: 'Reset example' }).click();
      await expect(output).toHaveText('No action yet');
      await expect(
        preview.getByRole('button', { name: 'Save stop' })
      ).toBeVisible();
    });

    test(`${framework} renders a repeat, a computed price and lifecycle events`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 860 });
      const demo = page.locator('.docs-prose .chat-guide-demo');
      const preview = demo.locator('tp-quickstart-chat');
      const open = (slug: string) =>
        page.goto(`/docs/${framework}/render/guides/${slug}`);

      await open('repeat-loops');
      await expect(preview.locator('time')).toHaveCount(2);
      await demo.getByRole('radio', { name: 'Three stops' }).check();
      await expect(preview.locator('time')).toHaveCount(3);
      await expect(preview).toContainText('Lan Su Chinese Garden');
      const overflow = await preview
        .locator('.trip-preview')
        .evaluate((el) =>
          Math.max(
            el.scrollWidth - el.clientWidth,
            el.scrollHeight - el.clientHeight
          )
        );
      expect(overflow).toBeLessThanOrEqual(1);

      await open('computed-functions');
      await expect(preview).toContainText('$12');
      await demo.getByRole('radio', { name: 'Three guests' }).check();
      await expect(preview).toContainText('$36');

      await open('lifecycle');
      await expect(preview.locator('output')).toHaveText('morning · mounted');
      await demo.getByRole('radio', { name: 'Hide' }).check();
      await expect(preview.locator('output')).toHaveText('morning · destroyed');
      await demo.getByRole('radio', { name: 'Show' }).check();
      await expect(preview.locator('output')).toHaveText('morning · mounted');
    });
  }
});
