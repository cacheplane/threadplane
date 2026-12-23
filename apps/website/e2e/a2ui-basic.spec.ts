import { expect, test } from '@playwright/test';

// The gallery gives each renderer the same Basic frames and an isolated model.
for (const framework of ['Angular', 'React']) {
  test(`${framework} Basic controls support keyboard editing and restore focus`, async ({
    page,
  }) => {
    await page.goto('/a2ui-gallery/index.html');
    const group = (name: string) =>
      page.getByRole('group', { name: framework + ' ' + name, exact: true });
    const tabs = group('Tabs');
    const selected = tabs.getByRole('tab', { selected: true });
    await selected.focus();
    for (const [key, name, text] of [
      ['ArrowRight', 'Dining', 'Breakfast'],
      ['End', 'Travel', 'tram 28'],
      ['ArrowRight', 'Stay', 'River view'],
      ['ArrowLeft', 'Travel', 'tram 28'],
      ['Home', 'Stay', 'River view'],
    ]) {
      await page.keyboard.press(key);
      await expect(selected).toHaveText(name);
      await expect(selected).toBeFocused();
      await expect(tabs.getByRole('tabpanel', { name })).toContainText(text);
      await expect(tabs.locator('[role="tab"][tabindex="0"]')).toHaveCount(1);
    }

    const guest = group('TextField').getByRole('textbox');
    await guest.fill('Ada');
    await guest.press('End');
    await guest.pressSequentially(' Lee');
    await expect(guest).toHaveValue('Ada Lee');
    await expect(guest).toBeFocused();
    const slider = group('Slider').getByRole('slider');
    await slider.press('End');
    await expect(slider).toHaveValue('500');
    await slider.press('Home');
    await expect(slider).toHaveValue('50');
    const breakfast = group('CheckBox').getByRole('checkbox');
    await breakfast.press('Space');
    await expect(breakfast).not.toBeChecked();
    const rooms = group('ChoicePicker');
    await rooms.getByRole('button', { name: 'Suite' }).press('Space');
    await expect(rooms.getByRole('button', { pressed: true })).toHaveText(
      'Suite'
    );
    const date = group('DateTimeInput').locator('input');
    await date.fill('2027-05-15T18:45');
    await date.press('Tab');
    await expect(date).toHaveValue('2027-05-15T18:45');

    await group('Button')
      .getByRole('button', { name: 'Reserve' })
      .press('Enter');
    await expect(page.locator('#toast')).toContainText(
      framework + ' · reserve action received'
    );
    const modal = group('Modal');
    const trigger = modal.getByRole('button', { name: 'Review stay' });
    await trigger.press('Enter');
    const dialog = modal.getByRole('dialog');
    await expect(dialog).toContainText('Lisbon');
    await expect(dialog.getByRole('button', { name: /Close/ })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(trigger).toBeFocused();
  });
}
