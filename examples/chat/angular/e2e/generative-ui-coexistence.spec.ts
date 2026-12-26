import { test, expect, type Locator, type Page } from '@playwright/test';
import {
  activeThreadIdFromUrl,
  closeChatDevtools,
  modelRequestCount,
  openDemo,
  selectToolbarOption,
  sendTurnAndWait,
  toolbarSelect,
} from './test-helpers';

// One airline conversation on the stock <chat>, three turns, three formats.
// The Gen UI preference changes between turns; every answer keeps the format
// it was produced in. Fixtures: fixtures/generative-ui.json.
const ALERT_PROMPT = 'Set up a flight alert form for UA 328 to Denver.';
const DASHBOARD_PROMPT =
  "Show an operations dashboard for today's departures, with a way to filter to delayed flights only.";
// The dashboard's departures: the filter hides the ones that are on time.
const DELAYED_ROWS = ['UA 1187 to Chicago: delayed 40 min', 'UA 77 to Boston: delayed 15 min'];
const ON_TIME_ROWS = ['UA 512 to Newark: on time', 'UA 1440 to Seattle: on time', 'UA 903 to Phoenix: on time'];
const SIMULATOR_PROMPT = 'What happens to my Denver connection if UA 328 leaves late?';
const QUOTED_PROMPT = 'Paste the source of a delay simulator block so I can read it.';

const DELAY = 'Departure delay (minutes)';

// The result as it is drawn. A screen reader's announcement repeats its words.
const drawn = (within: Locator, text: string) =>
  within.locator('[data-primitive=text]').getByText(text);

interface Surfaces {
  /** Turn 1: the A2UI flight-alert form. */
  readonly alert: Locator;
  /** Turn 2: the JSON Render operations dashboard. */
  readonly dashboard: Locator;
  /** Turn 3: the Answer UI connection-delay simulator. */
  readonly simulator: Locator;
}

function surfaces(page: Page, within: Locator = page.locator('body')): Surfaces {
  const answers = within.locator('chat-message[data-role="assistant"]');
  return {
    alert: answers.filter({ has: page.locator('.a2ui-surface[data-surface-id="flight-alert"]') }),
    dashboard: answers.filter({ hasText: 'Operations dashboard' }),
    simulator: answers.filter({ hasText: 'UA 328 is scheduled into Denver' }),
  };
}

async function expectAllRendered({ alert, dashboard, simulator }: Surfaces): Promise<void> {
  await expect(alert.getByRole('textbox', { name: 'Flight number' })).toHaveValue('UA 328', { timeout: 30_000 });
  await expect(alert.getByRole('button', { name: 'Preview alert' })).toBeVisible();
  await expect(dashboard.getByText('On-time departures: 87%')).toBeVisible({ timeout: 30_000 });
  await expect(dashboard.getByRole('checkbox', { name: 'Show delayed flights only' })).toBeVisible();
  await expect(simulator.getByRole('slider', { name: DELAY })).toHaveValue('20', { timeout: 30_000 });
  await expect(drawn(simulator, 'Buffer at the gate: 10 min')).toBeVisible();
  // The block is controls, not its program text.
  await expect(simulator.locator('pre')).toHaveCount(0);
  await expect(simulator).not.toContainText('function Answer');
}

/** The simulator answers the keyboard and the pointer, from its authored defaults. */
async function exerciseSimulator(page: Page, simulator: Locator): Promise<void> {
  const delay = simulator.getByRole('slider', { name: DELAY });
  await expect(delay).toHaveValue('20');
  await delay.focus();
  await page.keyboard.press('ArrowRight');
  await expect(delay).toHaveValue('25');
  await expect(drawn(simulator, 'Buffer at the gate: 5 min')).toBeVisible();
  await expect(drawn(simulator, 'Connection: Tight')).toBeVisible();
  await page.keyboard.press('End');
  await expect(drawn(simulator, 'Buffer at the gate: -60 min')).toBeVisible();
  await expect(drawn(simulator, 'Connection: Missed')).toBeVisible();
  // A revision must not take the focus away from the control being used.
  await expect(delay).toBeFocused();
  await simulator.getByRole('button', { name: 'Reset to 20 minutes' }).click();
  await expect(delay).toHaveValue('20');
  await expect(drawn(simulator, 'Buffer at the gate: 10 min')).toBeVisible();
  await expect(drawn(simulator, 'Connection: Comfortable')).toBeVisible();
}

/** The two earlier surfaces still take input. Values typed here are local. */
async function exerciseEarlierSurfaces({ alert, dashboard }: Surfaces, note: string): Promise<void> {
  const phone = alert.getByRole('textbox', { name: 'Mobile number' });
  await phone.fill(note);
  await expect(phone).toHaveValue(note);
  const delayedOnly = dashboard.getByRole('checkbox', { name: 'Show delayed flights only' });
  const before = await delayedOnly.isChecked();
  await delayedOnly.click();
  await expect(delayedOnly).toBeChecked({ checked: !before });
  const shift = dashboard.getByRole('textbox', { name: 'Shift note' });
  await shift.fill(note);
  await expect(shift).toHaveValue(note);
}

/** The text of every human message in the thread's saved state, in order. */
async function humanMessages(threadId: string | null): Promise<string[]> {
  const state = await fetch(`http://localhost:2024/threads/${threadId}/state`).then((response) =>
    response.json() as Promise<{ values?: { messages?: { type?: string; content?: unknown }[] } }>,
  );
  return (state.values?.messages ?? [])
    .filter((message) => message.type === 'human')
    .map((message) => (typeof message.content === 'string' ? message.content : JSON.stringify(message.content)));
}

test('generative ui: A2UI, JSON Render and Answer UI share one conversation', async ({ page }) => {
  test.setTimeout(180_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await openDemo(page, '/embed');
  const all = surfaces(page);

  // Turn 1, in the default format.
  await expect(toolbarSelect(page, 'Gen UI')).toHaveText(/A2UI/);
  await sendTurnAndWait(page, ALERT_PROMPT, 1);
  await expect(all.alert.getByRole('textbox', { name: 'Flight number' })).toHaveValue('UA 328', { timeout: 45_000 });

  // Turn 2: the preference moves on; the form stays what it is.
  await selectToolbarOption(page, 'Gen UI', 'json-render');
  await sendTurnAndWait(page, DASHBOARD_PROMPT, 2);
  await expect(all.dashboard.getByText('On-time departures: 87%')).toBeVisible({ timeout: 45_000 });
  await exerciseEarlierSurfaces(all, '555 0100');

  // Turn 3.
  await selectToolbarOption(page, 'Gen UI', 'Answer UI');
  await sendTurnAndWait(page, SIMULATOR_PROMPT, 3);
  await expectAllRendered(all);
  // What the reader typed into the earlier surfaces survived the later turns.
  await expect(all.alert.getByRole('textbox', { name: 'Mobile number' })).toHaveValue('555 0100');
  await expect(all.dashboard.getByRole('textbox', { name: 'Shift note' })).toHaveValue('555 0100');

  // Everything above cost model requests. Nothing below may.
  const requests = await modelRequestCount();
  expect(requests).toBeGreaterThanOrEqual(4);

  await exerciseSimulator(page, all.simulator);
  await exerciseEarlierSurfaces(all, '555 0111');
  expect(await modelRequestCount()).toBe(requests);

  // Switching the next-turn preference touches no earlier answer.
  await selectToolbarOption(page, 'Gen UI', 'A2UI');
  await expectAllRendered(all);
  await exerciseSimulator(page, all.simulator);
  expect(await modelRequestCount()).toBe(requests);

  await expect(page).toHaveURL(/\/embed\/[A-Za-z0-9-]+/);
  const threadId = await activeThreadIdFromUrl(page);
  expect(threadId).toBeTruthy();

  // The form's button sends exactly one action: one user turn that carries
  // what the form holds, answered by one model request.
  const users = page.locator('chat-message[data-role="user"]');
  await expect(users).toHaveCount(3);
  await all.alert.getByRole('button', { name: 'Preview alert' }).click();
  await expect(page.getByText('Preview ready: one text message if UA 328 is delayed.')).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('chat-message[data-streaming="true"]')).toHaveCount(0, { timeout: 45_000 });
  await expect(page.getByRole('button', { name: 'Stop generating' })).toHaveCount(0, { timeout: 45_000 });
  await expect(users).toHaveCount(4);
  const sent = await humanMessages(threadId);
  expect(sent).toHaveLength(4);
  expect(sent[3]).toContain('preview_alert');
  expect(sent[3]).toContain('UA 328');
  expect(sent[3]).toContain('555 0111');
  expect(sent.filter((content) => content.includes('preview_alert'))).toHaveLength(1);
  expect(await modelRequestCount()).toBe(requests + 1);
  const afterAction = requests + 1;
  // The action is a turn like any other: the three surfaces are untouched.
  await expectAllRendered(all);

  // Reload: the thread is restored from the server. All three come back, the
  // simulator from its authored defaults, with no request to a model.
  await page.reload();
  await expectAllRendered(all);
  await exerciseSimulator(page, all.simulator);
  await exerciseEarlierSurfaces(all, '555 0122');
  expect(await modelRequestCount()).toBe(afterAction);

  // Remount in another stock host: <chat-popup> gets the same registration.
  await page.goto(`/popup/${threadId}`);
  await closeChatDevtools(page);
  await page.locator('.chat-popup__launcher button.chat-launcher-button').click();
  const popup = surfaces(page, page.getByRole('dialog'));
  await expectAllRendered(popup);
  await exerciseSimulator(page, popup.simulator);
  expect(await modelRequestCount()).toBe(afterAction);

  // The same thread in an application that does not authorize its answers:
  // the Answer UI turn is inert code, and the other two are untouched.
  await page.addInitScript(() => localStorage.setItem('THREADPLANE_E2E_ANSWER_UI', 'refuse'));
  await page.goto(`/embed/${threadId}`);
  await expect(all.alert.getByRole('textbox', { name: 'Flight number' })).toHaveValue('UA 328', { timeout: 30_000 });
  await expect(all.dashboard.getByText('On-time departures: 87%')).toBeVisible();
  await expect(all.simulator.locator('pre')).toContainText('function Answer()');
  await expect(all.simulator.locator('pre')).toContainText('useState(20)');
  await expect(all.simulator.getByRole('slider')).toHaveCount(0);
  await expect(all.simulator.getByRole('button', { name: 'Reset to 20 minutes' })).toHaveCount(0);
  await expect(page.locator('.tp-answer-ui')).toHaveCount(0);
  expect(await modelRequestCount()).toBe(afterAction);

  expect(pageErrors).toEqual([]);
});

test('generative ui: a block in an answer the shell did not ask for stays code', async ({ page }) => {
  await openDemo(page, '/embed');
  // A2UI is the preference, so this turn is not an Answer UI turn, and
  // the graph does not mark its answer. The fence alone authorizes nothing.
  await expect(toolbarSelect(page, 'Gen UI')).toHaveText(/A2UI/);
  await sendTurnAndWait(page, QUOTED_PROMPT, 1);

  const answer = page.locator('chat-message[data-role="assistant"]').filter({ hasText: 'Here is the block as text.' });
  await expect(answer.locator('pre')).toContainText('function Answer()', { timeout: 30_000 });
  await expect(answer.getByRole('slider')).toHaveCount(0);
  await expect(page.locator('.tp-answer-ui')).toHaveCount(0);

  // Choosing Answer UI afterwards does not reach back and authorize it,
  await selectToolbarOption(page, 'Gen UI', 'Answer UI');
  await expect(answer.locator('pre')).toContainText('function Answer()');
  await expect(page.locator('.tp-answer-ui')).toHaveCount(0);
  // and neither does a reload with that preference stored.
  await page.reload();
  await expect(toolbarSelect(page, 'Gen UI')).toHaveText(/Answer UI/);
  await expect(answer.locator('pre')).toContainText('function Answer()', { timeout: 30_000 });
  await expect(page.locator('.tp-answer-ui')).toHaveCount(0);
});

test('generative ui: filtering updates the existing dashboard without a model request', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  // Every request the page sends to the graph, to prove the filter sends none.
  const graphRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).port === '2024') graphRequests.push(`${request.method()} ${request.url()}`);
  });

  await openDemo(page, '/embed');
  await selectToolbarOption(page, 'Gen UI', 'json-render');
  await sendTurnAndWait(page, DASHBOARD_PROMPT, 1);
  const { dashboard } = surfaces(page);
  await expect(dashboard.getByText('On-time departures: 87%')).toBeVisible({ timeout: 45_000 });
  await expect(page.locator('chat-message[data-streaming="true"]')).toHaveCount(0, { timeout: 45_000 });
  await expect(page.getByRole('button', { name: 'Stop generating' })).toHaveCount(0, { timeout: 45_000 });

  const surface = dashboard.locator('chat-generative-ui');
  await expect(surface).toHaveCount(1);
  const delayedOnly = dashboard.getByRole('checkbox', { name: 'Show delayed flights only' });
  const departures = surface.getByText(/^UA \d+ to /);
  const stays = dashboard.getByText(DELAYED_ROWS[0]);
  // Mark the surface and what must survive, to tell an update from a replacement.
  const marks = [surface, delayedOnly, stays];
  for (const marked of marks) await marked.evaluate((element) => element.setAttribute('data-e2e-instance', 'first'));
  const all = [DELAYED_ROWS[0], ON_TIME_ROWS[0], DELAYED_ROWS[1], ON_TIME_ROWS[1], ON_TIME_ROWS[2]];

  const modelRequests = await modelRequestCount();
  expect(modelRequests).toBeGreaterThanOrEqual(2);
  const sent = graphRequests.length;
  // The listener sees the graph: the turn above was sent to it.
  expect(sent).toBeGreaterThan(0);

  // Unchecked: every departure is listed.
  await expect(delayedOnly).not.toBeChecked();
  await expect(departures).toHaveText(all);

  // Checked: the on-time departures are gone, not merely restyled.
  await delayedOnly.click();
  await expect(delayedOnly).toBeChecked();
  await expect(departures).toHaveText(DELAYED_ROWS);
  for (const row of ON_TIME_ROWS) await expect(dashboard.getByText(row)).toHaveCount(0);

  // Unchecked again: they return, in their places.
  await delayedOnly.click();
  await expect(delayedOnly).not.toBeChecked();
  await expect(departures).toHaveText(all);
  await delayedOnly.click();
  await expect(departures).toHaveText(DELAYED_ROWS);

  // The same dashboard took the edits: one surface, the marked nodes.
  await expect(surface).toHaveCount(1);
  for (const marked of marks) await expect(marked).toHaveAttribute('data-e2e-instance', 'first');

  // Nothing left the page, so nothing reached the model.
  expect(graphRequests.slice(sent)).toEqual([]);
  expect(await modelRequestCount()).toBe(modelRequests);
  expect(pageErrors).toEqual([]);
});
