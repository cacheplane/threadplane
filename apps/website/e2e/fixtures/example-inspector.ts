import { expect, type FrameLocator } from '@playwright/test';

/** A narrow frame shows one pane at a time, even on a wide docs page. */
export async function selectExampleView(
  frame: FrameLocator,
  name: 'Chat' | 'Output' | 'JSON' | 'Schedule' | 'Expense' | 'Theme'
) {
  const views = frame.getByRole('group', { name: 'Example view' });
  if (await views.isVisible()) {
    const button = views.getByRole('button', { name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
}

export async function expectEmptySource(frame: FrameLocator) {
  await selectExampleView(frame, 'JSON');
  await expect(
    frame.getByRole('region', { name: 'Streaming JSON' }).locator('pre')
  ).toHaveText('');
  await selectExampleView(frame, 'Output');
}

export async function expectSharedRuntime(frame: FrameLocator) {
  const about = frame.getByRole('button', { name: 'About this example' });
  await about.click();
  const dialog = frame.getByRole('dialog', { name: 'About this example' });
  await expect(
    dialog.getByRole('region', { name: 'Runtime connection' })
  ).toContainText('Shared runtime');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
}
