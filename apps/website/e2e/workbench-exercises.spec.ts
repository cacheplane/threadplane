import { expect, test } from './fixtures/website-test';

for (const framework of ['angular', 'react']) {
  test(`${framework} Workbench connects each exercise to its observed values`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 820 });
    await page.goto(`/docs/${framework}/getting-started/workbench`);
    const shell = page.locator('[data-workspace-shell]');
    await expect(shell).toHaveAttribute('data-hydrated', 'true');
    const article = shell.locator('[data-learning-article] .docs-prose');
    const reply = article.locator(':scope > .wb-reply');
    const slider = reply.getByRole('slider');
    await slider.press('End');
    await expect(reply.locator('dl')).toContainText('idle');
    await slider.press('ArrowLeft');
    await expect(reply.locator('dl')).toContainText('running');
    await expect(reply.locator('.wb-response')).toHaveText(
      'Let’s start at Powell’s Books.'
    );

    const paris = article.locator(':scope > .wb-stream');
    await paris.getByRole('button', { name: '17', exact: true }).click();
    await expect(paris.locator('dl')).toContainText('busytrue');
    await paris.getByRole('button', { name: '18', exact: true }).click();
    await expect(paris.locator('dl')).toContainText('busyfalse');

    const tool = article.locator(':scope > .wb-cafe');
    await expect(tool.locator('.wb-card')).toContainText('Case Study Coffee');
    await tool.getByRole('button', { name: 'Next step' }).click();
    await expect(tool.locator('dl')).toContainText('call_getCafe_1');
    await tool.locator('summary').click();
    await expect(tool.locator('pre')).toContainText('"role": "tool"');
    const budget = article.locator(':scope > .wb-answer');
    await budget.scrollIntoViewIfNeeded();
    await budget.getByRole('slider', { name: /Coffees/ }).press('Home');
    for (let n = 0; n < 4; n++)
      await budget.getByRole('slider').press('ArrowRight');
    await expect(budget.locator('dl')).toContainText('$20');
    const picker = article.locator(':scope > .wb-picker');
    await picker.scrollIntoViewIfNeeded();
    await picker.getByText('10:30 AM', { exact: true }).click();
    await expect(picker.locator('dl')).toContainText('["10:30 AM"]');
    const plan = article.locator(':scope > .wb-itinerary');
    await plan.scrollIntoViewIfNeeded();
    await plan.getByRole('button', { name: 'Use Case Study Coffee' }).click();
    await expect(plan.locator('dl')).toContainText('Case Study Coffee');
    await expect(plan.locator('dl')).toContainText('Powell’s Books');
    expect(
      await article.evaluate((el) => el.scrollWidth - el.clientWidth)
    ).toBe(0);
    await article
      .getByRole('button', { name: 'Open workbench', exact: true })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Workbench' });
    const menu = dialog.getByRole('combobox', { name: 'Exercise' });
    for (const example of ['reply', 'cafe', 'answer', 'picker', 'itinerary']) {
      await menu.selectOption(example);
      const examplePanel = dialog.locator('.wb-lab');
      await expect(examplePanel.locator('dd').first()).toBeVisible();
      expect(
        await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)
      ).toBe(0);
    }
    await menu.selectOption('stream');
    await expect(
      dialog.getByRole('heading', { name: 'Follow one turn' })
    ).toBeVisible();
    await expect(dialog.locator('iframe')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
}
