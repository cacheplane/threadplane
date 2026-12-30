import { expect, test } from './fixtures/website-test';

test('both galleries use the WebM demo when H.264 is unavailable', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const canPlayType = HTMLMediaElement.prototype.canPlayType;
    HTMLMediaElement.prototype.canPlayType = function (type) {
      return type.startsWith('video/mp4') ? '' : canPlayType.call(this, type);
    };
  });
  await page.goto('/a2ui-gallery/index.html?compare');
  for (const framework of ['Angular', 'React']) {
    await expect(
      page.getByRole('group', { name: framework + ' Video' }).locator('video')
    ).toHaveAttribute('src', '/media/docs/ui-angular.webm');
  }
});

// The gallery gives each renderer the same frames and an isolated model.
for (const framework of ['Angular', 'React']) {
  test(`${framework} Foundation gallery controls update their own model`, async ({
    page,
  }) => {
    await page.goto('/a2ui-gallery/index.html?compare');
    await page.getByRole('button', { name: /Foundation/ }).click();
    const group = (name: string) =>
      page.getByRole('group', { name: framework + ' ' + name, exact: true });
    const field = group('TextField').getByRole('textbox');
    await field.fill('Ada');
    await expect(field).toHaveValue('Ada');
    const budget = group('Slider').getByRole('slider');
    await budget.first().press('ArrowRight');
    await expect(budget.first()).toHaveValue('130');
    await expect(budget.last()).toHaveValue('310');
    for (const toggle of [
      group('Checkbox').getByRole('checkbox'),
      group('Switch').getByRole('switch'),
    ]) {
      await expect(toggle).toBeChecked();
      await toggle.press('Space');
      await expect(toggle).not.toBeChecked();
    }
    for (const [name, label] of [
      ['Chips', 'Parking'],
      ['SegmentedButton', 'Suite'],
      ['List', 'Alfama'],
    ]) {
      const button = group(name).getByRole('button', { name: label });
      await button.press('Space');
      await expect(button).toHaveAttribute('aria-pressed', 'true');
    }
    const radios = group('RadioButton');
    await radios.getByRole('radio', { checked: true }).press('ArrowRight');
    const standard = radios.getByRole('radio', { name: 'Standard' });
    await expect(standard).toBeChecked();
    await expect(standard).toBeFocused();
    const room = group('OptionSelector').getByRole('combobox');
    await room.selectOption({ label: 'Suite' });
    await expect(room.locator('option:checked')).toHaveText('Suite');
    for (const [name, value] of [
      ['Datepicker', '2027-05-15'],
      ['Timepicker', '18:45'],
    ]) {
      const input = group(name).getByRole('textbox').first();
      await input.fill(value);
      await input.press('Tab');
      await expect(input).toHaveValue(value);
    }
    const search = group('Search').getByRole('searchbox');
    await search.fill('Porto');
    await search.press('Enter');
    await expect(page.locator('#toast')).toContainText(
      framework + ' · search action received'
    );
    await group('ButtonGroup')
      .getByRole('button', { name: 'Map' })
      .press('Enter');
    await expect(page.locator('#toast')).toContainText(
      framework + ' · map action received'
    );
    const banner = group('Banner');
    await banner.getByRole('button', { name: 'View flight' }).press('Enter');
    await expect(page.locator('#toast')).toContainText(
      framework + ' · flight action received'
    );
    await banner.getByRole('button', { name: 'Close' }).press('Enter');
    await expect(banner.getByText('Fare update')).toBeHidden();
  });

  test(`${framework} Basic media stays paused until requested and plays locally`, async ({
    page,
  }) => {
    await page.goto('/a2ui-gallery/index.html?compare');
    const media = (name: string, tag: string) =>
      page
        .getByRole('group', { name: framework + ' ' + name, exact: true })
        .locator(tag);
    const video = media('Video', 'video');
    const audio = media('AudioPlayer', 'audio');
    await expect(video).toHaveAccessibleName('Threadplane demo');
    await expect(video).toHaveAttribute(
      'poster',
      '/media/docs/ui-angular-poster.png'
    );
    await expect(audio).toHaveAccessibleName('Boarding chime');
    for (const player of [audio, video]) {
      await player.scrollIntoViewIfNeeded();
      await expect(player).toHaveJSProperty('paused', true);
      await expect(player).toHaveJSProperty('controls', true);
      await player.evaluate(async (element: HTMLMediaElement) => {
        element.muted = true;
        await element.play();
      });
      await expect
        .poll(() =>
          player.evaluate((element: HTMLMediaElement) => element.currentTime)
        )
        .toBeGreaterThan(0);
      await player.evaluate((element: HTMLMediaElement) => element.pause());
      await expect(player).toHaveJSProperty('paused', true);
    }
  });

  test(`${framework} Basic controls support keyboard editing and restore focus`, async ({
    page,
  }) => {
    await page.goto('/a2ui-gallery/index.html?compare');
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
