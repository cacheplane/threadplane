import { expect, test, type Page } from '@playwright/test';
import {
  apiRequests,
  choose,
  modelCalls,
  open,
  runs,
  send,
  sentModes,
  settled,
} from './support';

// The result as it is drawn. A screen reader's announcement repeats its words.
const drawn = (page: Page, text: string) =>
  page.locator('[data-primitive=text]').getByText(text);

// The Angular example's prompts and recorded answers: see serve.mjs.
const ALERT = 'Set up a flight alert form for UA 328 to Denver.';
const DASHBOARD =
  "Show an operations dashboard for today's departures, with a way to filter to delayed flights only.";
// The dashboard's departures: the filter hides the ones that are on time.
const DELAYED_ROWS = [
  'UA 1187 to Chicago: delayed 40 min',
  'UA 77 to Boston: delayed 15 min',
];
const ON_TIME_ROWS = [
  'UA 512 to Newark: on time',
  'UA 1440 to Seattle: on time',
  'UA 903 to Phoenix: on time',
];

/** The departures the dashboard lists now, in order. */
const departures = (page: Page) =>
  page
    .locator('.tp-chat-generative-ui[data-kind="spec"]')
    .getByText(/^UA \d+ to /);
const SIMULATOR = 'What happens to my Denver connection if UA 328 leaves late?';
const QUOTED = 'Paste the source of a delay simulator block so I can read it.';

const delay = (page: Page) =>
  page.getByRole('slider', { name: 'Departure delay (minutes)' });

/** The three surfaces, each still working. Used live and after a reload. */
async function expectAllThreeWork(page: Page, typed: string): Promise<void> {
  // A2UI: the form holds what is typed into it.
  await expect(
    page.getByRole('textbox', { name: 'Flight number' })
  ).toHaveValue('UA 328');
  const phone = page.getByRole('textbox', { name: 'Mobile number' });
  await phone.fill(typed);
  await expect(phone).toHaveValue(typed);

  // JSON Render: the dashboard is drawn from the same registry, and its
  // filter and its note write to the dashboard's own state.
  await expect(page.getByText('On-time departures: 87%')).toBeVisible();
  await expect(page.getByText('Delayed flights: 6 of 46')).toBeVisible();
  const delayedOnly = page.getByRole('checkbox', {
    name: 'Show delayed flights only',
  });
  const before = await delayedOnly.isChecked();
  await delayedOnly.click();
  await expect(delayedOnly).toBeChecked({ checked: !before });
  const note = page.getByRole('textbox', { name: 'Shift note' });
  await note.fill(typed);
  await expect(note).toHaveValue(typed);

  // Answer UI: the simulator starts from the authored delay, as
  // controls and not as its program text.
  await expect(delay(page)).toHaveValue('20');
  await expect(drawn(page, 'Buffer at the gate: 10 min')).toBeVisible();
  await expect(drawn(page, 'Connection: Comfortable')).toBeVisible();
  await expect(page.locator('pre', { hasText: 'function Answer' })).toHaveCount(
    0
  );
}

test('a form, a dashboard and a simulator share one conversation', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await open(page);

  // Turn 1, A2UI (the default): a flight-alert form.
  await send(page, ALERT);
  await expect(
    page.getByRole('heading', { name: 'Flight alert' })
  ).toBeVisible();
  await settled(page);

  // Turn 2, JSON Render: an operations dashboard.
  await choose(page, 'JSON Render');
  await send(page, DASHBOARD);
  await expect(page.getByRole('heading', { name: 'Operations dashboard' })).toBeVisible();
  await settled(page);

  // Turn 3, Answer UI: a connection-delay simulator.
  await choose(page, 'Answer UI');
  await send(page, SIMULATOR);
  await expect(delay(page)).toBeVisible();
  await settled(page);

  expect(sentModes(await apiRequests(page))).toEqual([
    'a2ui',
    'json-render',
    'answer-ui',
  ]);
  await expectAllThreeWork(page, '555 0100');

  // The simulator answers the keyboard and the pointer, and neither reaches
  // the server.
  const before = (await apiRequests(page)).length;
  const calls = await modelCalls(page);
  await delay(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(delay(page)).toHaveValue('25');
  await expect(drawn(page, 'Buffer at the gate: 5 min')).toBeVisible();
  await expect(drawn(page, 'Connection: Tight')).toBeVisible();
  // A revision does not take the focus from the control in use.
  await expect(delay(page)).toBeFocused();
  const box = await delay(page).boundingBox();
  if (!box) throw new Error('The delay slider has no box');
  await page.mouse.click(box.x + box.width - 2, box.y + box.height / 2);
  await expect(delay(page)).toHaveValue('90');
  await expect(drawn(page, 'Buffer at the gate: -60 min')).toBeVisible();
  await expect(drawn(page, 'Connection: Missed')).toBeVisible();
  await page.getByRole('button', { name: 'Reset to 20 minutes' }).click();
  await expect(delay(page)).toHaveValue('20');
  await expect(drawn(page, 'Connection: Comfortable')).toBeVisible();
  expect((await apiRequests(page)).length).toBe(before);
  expect(await modelCalls(page)).toBe(calls);

  // The form's button sends exactly one action, as one user turn.
  await page.getByRole('button', { name: 'Preview alert' }).click();
  await expect(page.getByText('Preview ready')).toBeVisible();
  await settled(page);
  const requests = await apiRequests(page);
  const started = runs(requests);
  expect(started).toHaveLength(4);
  // One conversation: Strict Mode's second mount created no second thread.
  expect(
    requests.filter(
      (request) =>
        request.method === 'POST' && /\/threads\/?$/.test(request.path)
    )
  ).toHaveLength(1);
  const action = JSON.stringify(started[3].body);
  expect(action).toContain('preview_alert');
  expect(action).toContain('555 0100');

  // Reload: the conversation comes back from the server's history and
  // nothing asks the model again.
  const served = await modelCalls(page);
  await page.request.post('/__reset');
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Flight alert' })
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Operations dashboard' })).toBeVisible();
  await expectAllThreeWork(page, '555 0122');
  await delay(page).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(delay(page)).toHaveValue('15');
  await expect(drawn(page, 'Buffer at the gate: 15 min')).toBeVisible();
  expect(runs(await apiRequests(page))).toEqual([]);
  expect(await modelCalls(page)).toBe(served);
  expect(errors).toEqual([]);
});

test('a block from a turn sent in another mode stays inert code', async ({
  page,
}) => {
  await open(page);

  // The answer carries the simulator's block, but the shell asked for A2UI,
  // so nothing authorizes it: not the fence, not the thread.
  await send(page, QUOTED);
  await expect(page.getByText('Here is the block as text.')).toBeVisible();
  await settled(page);
  expect(sentModes(await apiRequests(page))).toEqual(['a2ui']);

  const code = page.locator('pre', { hasText: 'function Answer()' });
  await expect(code).toBeVisible();
  await expect(code).toContainText('useState(20)');
  await expect(page.getByRole('slider')).toHaveCount(0);
  await expect(page.locator('.tp-answer-ui')).toHaveCount(0);

  // Still code after a reload: the graph did not mark the answer either.
  const served = await modelCalls(page);
  await page.request.post('/__reset');
  await page.reload();
  await expect(code).toBeVisible();
  await expect(page.getByRole('slider')).toHaveCount(0);
  await expect(page.locator('.tp-answer-ui')).toHaveCount(0);
  expect(runs(await apiRequests(page))).toEqual([]);
  expect(await modelCalls(page)).toBe(served);
});

test('filtering updates the existing dashboard without a request', async ({
  page,
}) => {
  await open(page);
  await choose(page, 'JSON Render');
  await send(page, DASHBOARD);
  await expect(page.getByText('On-time departures: 87%')).toBeVisible();
  await settled(page);
  const requests = (await apiRequests(page)).length;
  const calls = await modelCalls(page);

  // Mark the surface and its controls, to tell an update from a replacement.
  const surface = page.locator('.tp-chat-generative-ui[data-kind="spec"]');
  await expect(surface).toHaveCount(1);
  const delayedOnly = page.getByRole('checkbox', {
    name: 'Show delayed flights only',
  });
  const note = page.getByRole('textbox', { name: 'Shift note' });
  const stays = page.getByText(DELAYED_ROWS[0]);
  const marks = [surface, delayedOnly, note, stays];
  for (const marked of marks)
    await marked.evaluate((element) =>
      element.setAttribute('data-e2e-instance', 'first')
    );
  const all = [
    DELAYED_ROWS[0],
    ON_TIME_ROWS[0],
    DELAYED_ROWS[1],
    ON_TIME_ROWS[1],
    ON_TIME_ROWS[2],
  ];

  // Unchecked: every departure is listed.
  await expect(delayedOnly).toBeEnabled();
  await expect(delayedOnly).not.toBeChecked();
  await expect(departures(page)).toHaveText(all);

  // Checked: the on-time departures are gone, not merely restyled.
  await delayedOnly.click();
  await expect(delayedOnly).toBeChecked();
  await expect(departures(page)).toHaveText(DELAYED_ROWS);
  for (const row of ON_TIME_ROWS)
    await expect(page.getByText(row)).toHaveCount(0);
  await note.fill('Gate change at B7');
  await expect(note).toHaveValue('Gate change at B7');

  // Unchecked again: they return, in their places.
  await delayedOnly.click();
  await expect(delayedOnly).not.toBeChecked();
  await expect(departures(page)).toHaveText(all);
  await delayedOnly.click();
  await expect(delayedOnly).toBeChecked();
  await expect(departures(page)).toHaveText(DELAYED_ROWS);

  // The same dashboard took the edits: one surface, the marked elements.
  await expect(surface).toHaveCount(1);
  for (const marked of marks)
    await expect(marked).toHaveAttribute('data-e2e-instance', 'first');
  await expect(note).toHaveValue('Gate change at B7');
  await expect(page.getByText('On-time departures: 87%')).toBeVisible();

  // Nothing left the page, so nothing reached the model.
  expect((await apiRequests(page)).length).toBe(requests);
  expect(await modelCalls(page)).toBe(calls);
});
