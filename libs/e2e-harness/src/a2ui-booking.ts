import { expect, type Page } from '@playwright/test';

const current = (page: Page) =>
  page.locator('.a2ui-surface[data-surface-id]').last();
const field = (page: Page, id: string) =>
  current(page).locator(`[data-a2ui-id="${id}"] input`);
const choice = (page: Page, id: string, label: string) =>
  current(page)
    .locator(`[data-a2ui-id="${id}"]`)
    .getByLabel(label, { exact: true });
const run = /\/(?:agent\/?|runs\/stream)(?:\?.*)?$/;

async function edit(page: Page) {
  await choice(page, 'origin', 'SFO').check();
  await choice(page, 'dest', 'SEA').check();
  await field(page, 'date').fill('2027-02-17');
  await field(page, 'passengers').fill('3');
  await choice(page, 'fare', 'Business').check();
}

// Both Angular examples use the same flight graph. Check what crossed the
// adapter boundary as well as the next server-authored surface.
export async function completeA2uiBooking(page: Page) {
  const actions: unknown[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'POST' || !run.test(request.url())) return;
    const body = request.postDataJSON();
    const messages = body.input?.messages ?? body.messages;
    const text = messages?.at(-1)?.content;
    if (typeof text === 'string' && text.startsWith('{'))
      actions.push(JSON.parse(text));
  });
  await edit(page);
  const button = (name: string) =>
    current(page).getByRole('button', { name, exact: true });
  await button('Search flights').click();
  await expect(current(page)).toContainText('UA204', { timeout: 15000 });
  await button('Select').click();
  await expect(current(page)).toContainText('3 passengers', { timeout: 15000 });
  await button('Modify search').click();
  await expect(page.locator('[data-surface-id="booking"]')).toHaveCount(2, {
    timeout: 15000,
  });
  await expect(field(page, 'passengers')).toHaveValue('3');
  await expect(field(page, 'date')).toHaveValue('2027-02-17');
  await expect(choice(page, 'origin', 'SFO')).toBeChecked();
  await expect(choice(page, 'dest', 'SEA')).toBeChecked();
  await expect(choice(page, 'fare', 'Business')).toBeChecked();
  expect(actions).toMatchObject([
    {
      version: '1.0',
      action: {
        name: 'bookingSubmit',
        surfaceId: 'booking',
        context: {
          origin: ['SFO'],
          dest: ['SEA'],
          passengers: '3',
          fare_class: ['Business'],
          date: '2027-02-17',
        },
      },
    },
    {
      version: '1.0',
      action: { name: 'flightSelect', context: { flightId: 'UA204' } },
    },
    { version: '1.0', action: { name: 'modifySearch' } },
  ]);
}

export async function cancelA2uiBooking(page: Page) {
  await edit(page);
  const pending = page.waitForRequest(
    (request) => request.method() === 'POST' && run.test(request.url())
  );
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(
    run,
    async (route) => {
      await gate;
      await route.abort();
    },
    { times: 1 }
  );
  try {
    await current(page).getByRole('button', { name: 'Search flights' }).click();
    await pending;
    await page.getByRole('button', { name: /stop generating/i }).click();
    await expect(page.getByText('Ready.', { exact: true })).toBeVisible();
  } finally {
    release();
  }
  await expect(field(page, 'passengers')).toHaveValue('3');
  await expect(page.locator('[data-surface-id="results"]')).toHaveCount(0);
}
