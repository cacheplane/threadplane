import { expect, test, type Page } from './fixtures/website-test';

async function openGuide(page: Page, framework: string, guide: string) {
  await page.goto(`/docs/${framework}/chat/a2ui/${guide}`);
  const demo = page.locator('.docs-prose .chat-guide-demo');
  const preview = demo.locator('tp-quickstart-chat');
  const choose = (name: string) =>
    demo.getByRole('radio', { name, exact: true }).check();
  return { demo, preview, choose };
}

test.describe('A2UI in chat', () => {
  for (const framework of ['angular', 'react']) {
    test(`${framework} keeps the flight search and its action across snippets until reset`, async ({
      page,
    }) => {
      const { demo, preview, choose } = await openGuide(
        page,
        framework,
        'overview'
      );
      const nonstop = preview.getByRole('checkbox', { name: 'Nonstop only' });
      const search = preview.getByRole('button', { name: 'Search flights' });
      const output = preview.locator('output');
      await expect(nonstop).toBeChecked();
      await nonstop.uncheck();
      await choose('Message');
      await expect(demo.locator('[data-view="message"] pre')).toBeVisible();
      await expect(nonstop).not.toBeChecked();
      await expect(output).toHaveText('No action sent yet');
      await search.click();
      await expect(output.locator('strong')).toHaveText('searchFlights');
      const context = '{"from":"SFO","to":"PDX","nonstop":false}';
      await expect(output).toContainText(context);
      await choose('Action');
      await expect(demo.locator('[data-view="action"] pre')).toBeVisible();
      await expect(output).toContainText(context);
      await expect(nonstop).not.toBeChecked();
      await nonstop.check();
      await expect(output).toContainText(context);
      await search.click();
      await expect(output).toContainText('"nonstop":true');
      await nonstop.uncheck();
      await demo.getByRole('button', { name: 'Reset conversation' }).click();
      await expect(nonstop).toBeChecked();
      await expect(output).toHaveText('No action sent yet');
    });

    test(`${framework} preserves seat edits on gate changes and restores a fresh form`, async ({
      page,
    }) => {
      const { preview, choose } = await openGuide(
        page,
        framework,
        'surface-store'
      );
      const seats = preview.getByRole('slider', { name: /^Seats/ });
      const output = preview.locator('output');
      await expect(seats).toHaveValue('2');
      await seats.press('ArrowRight');
      await expect(output).toContainText('"seats":3');
      await preview.getByRole('button', { name: 'Move to gate C8' }).click();
      await expect(preview.getByText('Gate C8', { exact: true })).toBeVisible();
      await expect(seats).toHaveValue('3');
      await expect(output).toContainText('"gate":"C8"');
      await expect(output).toContainText('"seats":3');

      await choose('Remove');
      await expect(seats).toHaveValue('2');
      await seats.press('ArrowRight');
      await expect(output).toContainText('"seats":3');
      await preview.getByRole('button', { name: 'Remove form' }).click();
      await expect(seats).toHaveCount(0);
      await expect(output).toContainText('No live surface');
      await preview.getByRole('button', { name: 'Restore form' }).click();
      await expect(seats).toHaveValue('2');
      await expect(preview.getByText('Gate B4', { exact: true })).toBeVisible();
    });

    test(`${framework} shows the last live seat edit in a read-only snapshot`, async ({
      page,
    }) => {
      const { preview, choose } = await openGuide(
        page,
        framework,
        'surface-component'
      );
      const seats = preview.getByRole('slider', { name: /^Seats/ });
      const review = preview.getByRole('button', { name: 'Review seats' });
      const output = preview.locator('output');
      await seats.press('ArrowRight');
      await expect(seats).toHaveValue('3');
      await review.click();
      await expect(output).toContainText('reviewSeats {"seats":3}');
      await choose('Read-only');
      await expect(output).toContainText('Saved snapshot');
      await expect(seats).toHaveValue('3');
      await expect(seats).toBeDisabled();
      await expect(review).toBeDisabled();
      await choose('Live');
      await expect(seats).toBeEnabled();
      await expect(seats).toHaveValue('3');
      await expect(review).toBeEnabled();
    });

    test(`${framework} updates the custom fare summary and toggles the Foundation switch`, async ({
      page,
    }) => {
      const { preview, choose } = await openGuide(page, framework, 'catalog');
      const summary = preview.locator('.fare-summary');
      const checkbox = preview.getByRole('checkbox', { name: 'Price alerts' });
      await expect(checkbox).toBeChecked();
      await expect(summary).toHaveCount(0);
      await choose('Override');
      await expect(summary).toHaveText('SFO → PDX · $240 or less');
      await preview
        .getByRole('slider', { name: /^Max fare/ })
        .press('ArrowRight');
      await expect(summary).toHaveText('SFO → PDX · $250 or less');
      await choose('Foundation');
      const alerts = preview.getByRole('switch', { name: 'Price alerts' });
      await expect(alerts).toBeChecked();
      await expect(checkbox).toHaveCount(0);
      await expect(summary).toHaveCount(0);
      await alerts.press('Space');
      await expect(alerts).not.toBeChecked();
    });
  }
});
