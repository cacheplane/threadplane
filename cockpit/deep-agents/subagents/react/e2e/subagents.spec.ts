import {
  test,
  expect,
  type Page,
  type APIRequestContext,
  type TestInfo,
} from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
const base = '/deep-agents/subagents/react/';
// Backend: aimock replays cockpit/deep-agents/subagents/angular/e2e/fixtures
// (shared with the Angular example; React scenarios are tagged prompts, listed
// first so they win over the recorded prompts they contain) into a real
// `langgraph dev`, whose real child graphs run each dispatched specialist. The
// proxy records requests and holds or fails the next call
// (scripts/react-cockpit/langgraph-proxy.mjs).
let scenario = 'single';
async function configure(
  request: APIRequestContext,
  next = 'single',
  extra: Record<string, boolean> = {}
) {
  const control = async (path: string, data: object = {}) =>
    expect((await request.post(path, { data })).ok()).toBe(true);
  scenario = next;
  // The saved-conversation confirmation reads the exact checkpoint.
  if (extra.holdCheckpoint) await control('/__hold/state');
  if (extra.holdStream) await control('/__hold/stream', { immediate: true });
  if (extra.failStream) await control('/__fail-stream');
  await control(extra.failCheckpoint ? '/__state/failure' : '/__state/safe');
}
async function release(request: APIRequestContext) {
  await request.post('/__release-state');
  await request.post('/__release');
}
test.beforeEach(async ({ request }) => {
  await request.post('/__reset');
  scenario = 'single';
});
async function send(page: Page, text = 'What is the field data for KSFO?') {
  // The scenario tag selects the scripted model turns (shared fixtures).
  await page
    .getByRole('textbox', { name: 'Message' })
    .fill(`${text} [scenario:${scenario}]`);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
}
/** The application's own status under the composer; Chat's tool rows keep their own. */
const status = (page: Page) =>
  page.locator('.tp-chat-input__footer').getByRole('status');
async function saved(page: Page) {
  await expect(status(page)).toHaveText('Response saved.', {
    timeout: 45000,
  });
}
async function proof(
  request: APIRequestContext,
  name: string,
  testInfo: TestInfo
) {
  mkdirSync(testInfo.outputDir, { recursive: true });
  for (const endpoint of ['requests', 'captures'])
    writeFileSync(
      testInfo.outputPath(`${name}-${endpoint}.json`),
      JSON.stringify(
        await (await request.get(`/__${endpoint}`)).json(),
        null,
        2
      )
    );
}
async function canonicalCards(page: Page, request: APIRequestContext) {
  // The root messages the real server saved for the latest run.
  const runs = (await (await request.get('/__captures')).json()) as {
    savedMessages: {
      id: string;
      type: string;
      content: string;
      tool_call_id?: string;
      tool_calls?: { id: string; name: string; args: unknown }[];
    }[];
  }[];
  const messages = runs.at(-1)?.savedMessages;
  if (!messages?.length) throw Error('Missing actual root messages');
  const calls = messages.flatMap((m) => m.tool_calls ?? []);
  // Chat's default rows: a subagent card in place of each task call, a tool row for any other.
  expect(
    await page
      .locator('.tp-subagent-card, .tp-tool-activity')
      .evaluateAll((rows) =>
        rows.map(
          (row) =>
            row.getAttribute('data-subagent-id') ??
            row.getAttribute('data-tool-id')
        )
      )
  ).toEqual(calls.map((c) => c.id));
  for (const call of calls) {
    const result = messages.find(
      (m) => m.type === 'tool' && m.tool_call_id === call.id
    );
    if (result && call.name === 'task')
      await expect(
        page.locator(
          `.tp-subagent-card[data-subagent-id="${call.id}"] .tp-subagent-card__text`
        )
      ).toHaveText(result.content);
  }
}
test('actual compiled single dispatch from an inert mount and its welcome suggestion', async ({
  page,
  request,
}, testInfo) => {
  await configure(request);
  const before = await (await request.get('/__requests')).json();
  await page.goto(base);
  await expect(page.getByRole('textbox')).toBeEnabled();
  expect(await (await request.get('/__requests')).json()).toEqual(before);
  await page.getByRole('button', { name: 'Field data for KSFO' }).click();
  await saved(page);
  // The suggestion left with the welcome state once the run began.
  await expect(
    page.getByRole('button', { name: 'Field data for KSFO' })
  ).toHaveCount(0);
  await expect(page.getByLabel('Observed dispatch count')).toHaveText(
    '1 observed task dispatches'
  );
  await expect(page.locator('.tp-subagent-card')).toHaveCount(1);
  await expect(page.locator('.tp-subagent-card')).toContainText('KSFO');
  await page.getByText('Child response observations', { exact: true }).click();
  await expect(page.locator('.child-observations section')).toHaveCount(1);
  await expect(page.locator('.child-observations')).toContainText('user');
  await expect(page.locator('.child-observations')).toContainText('tool');
  await canonicalCards(page, request);
  await proof(request, 'single', testInfo);
  await page.screenshot({
    path: testInfo.outputPath('single-desktop.png'),
    fullPage: true,
  });
});
test('parallel actual native observations survive canonical load and followup', async ({
  page,
  request,
}, testInfo) => {
  await configure(request, 'parallel');
  await page.goto(base);
  await send(
    page,
    'Brief me on KASE and KDEN: I need field data for both and the current weather at both.'
  );
  await saved(page);
  await expect(page.getByLabel('Observed dispatch count')).toHaveText(
    '4 observed task dispatches'
  );
  await expect(page.locator('.tp-subagent-card')).toHaveCount(4);
  await page.getByText('Child response observations', { exact: true }).click();
  await expect(page.locator('.child-observations section')).toHaveCount(4);
  await expect(page.locator('.child-observations')).toContainText(
    'Observed response'
  );
  await page.screenshot({
    path: testInfo.outputPath('parallel-desktop.png'),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Specialists', exact: true }).click();
  await expect(page.locator('.child-observations section').first()).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('parallel-mobile.png'),
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await send(page, 'Brief me on KASE and KDEN again.');
  await saved(page);
  await page.getByRole('button', { name: 'Specialists', exact: true }).click();
  await expect(page.getByLabel('Observed dispatch count')).toHaveText(
    '8 observed task dispatches'
  );
  await expect(page.locator('.child-observations section')).toHaveCount(8);
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  await canonicalCards(page, request);
  await proof(request, 'canonical-followup', testInfo);
});
for (const [scenario, count] of [
  ['duplicates', 4],
  ['no-task', 0],
  ['general-purpose', 1],
  ['default-tool', 0],
  ['root-tool-error', 1],
  ['tool-error', 1],
] as const) {
  test(`actual ${scenario} preserves resolved authority and literal fields`, async ({
    page,
    request,
  }, testInfo) => {
    await configure(request, scenario);
    await page.goto(base);
    await send(page, 'Dispatch request.');
    await saved(page);
    await expect(page.getByLabel('Observed dispatch count')).toHaveText(
      `${count} observed task dispatches`
    );
    if (scenario === 'root-tool-error') {
      await page.screenshot({
        path: testInfo.outputPath('root-tool-error-desktop.png'),
        fullPage: true,
      });
      const failed = page.locator('.tp-subagent-card[data-status="error"]');
      await expect(failed).toHaveCount(1);
      await expect(failed).toContainText('Task fields unavailable');
      await expect(
        failed.getByText('The specialist returned an error.')
      ).toBeVisible();
    }
    if (scenario === 'tool-error') {
      await expect(page.locator('.tp-subagent-card')).toContainText(
        "Error invoking tool 'lookup_field_elevation'"
      );
      await page
        .getByText('Child response observations', { exact: true })
        .click();
      await expect(page.locator('.child-observations')).toContainText(
        'airport: Field required'
      );
      await expect(page.locator('.child-observations')).toContainText(
        'Observed response'
      );
      await expect(page.locator('.child-observations')).not.toContainText(
        'Saved'
      );
      await page.screenshot({
        path: testInfo.outputPath('child-tool-error-desktop.png'),
        fullPage: true,
      });
    }
    if (scenario === 'duplicates')
      await expect(page.locator('.tp-subagent-card')).toHaveCount(4);
    await canonicalCards(page, request);
    await proof(request, scenario, testInfo);
  });
}
test('Stop and New invalidate held delivery without hidden replay', async ({
  page,
  request,
}, testInfo) => {
  await configure(request, 'parallel', { holdStream: true });
  await page.goto(base);
  const before = (await (await request.get('/__requests')).json()).length;
  await send(page, 'Dispatch request.');
  await expect(
    page.getByRole('button', { name: 'Stop', exact: true })
  ).toBeVisible();
  // Stop is already visible during thread creation, before the proxy holds the stream.
  await expect
    .poll(
      async () => (await (await request.get('/__lifetime')).json()).activeStream
    )
    .toBe(true);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(status(page)).toContainText('stopped');
  await page.getByRole('button', { name: 'New conversation' }).click();
  await expect(page.getByRole('textbox')).toBeEnabled();
  await release(request);
  await expect(page.locator('.tp-subagent-card')).toHaveCount(0);
  const requests = (await (await request.get('/__requests')).json()).slice(
    before
  );
  expect(
    requests.filter((r: { path: string }) => r.path.endsWith('/runs/stream'))
  ).toHaveLength(1);
  await proof(request, 'stop-new', testInfo);
});
test('exact checkpoint transport failure blocks followup', async ({
  page,
  request,
}, testInfo) => {
  await configure(request, 'single', { failCheckpoint: true });
  await page.goto(base);
  await send(page);
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 45000 });
  await expect(page.getByRole('textbox')).toBeDisabled();
  await proof(request, 'checkpoint-failure', testInfo);
});

test('active New isolates a held saved checkpoint and cannot resurrect it', async ({
  page,
  request,
}, testInfo) => {
  await configure(request, 'single', { holdCheckpoint: true });
  await page.goto(base);
  await send(page);
  await expect(status(page)).toHaveText(
    'Confirming saved conversation…'
  );
  await page.getByRole('button', { name: 'New conversation' }).click();
  await expect(page.getByRole('textbox')).toBeEnabled();
  await release(request);
  await expect(page.locator('.tp-subagent-card')).toHaveCount(0);
  await expect(status(page)).toHaveText('Ready.');
  await proof(request, 'new-pending-checkpoint', testInfo);
});
test('oversized literal draft is rejected without a backend thread', async ({
  page,
  request,
}) => {
  await configure(request);
  const before = (await (await request.get('/__requests')).json()).length;
  await page.goto(base);
  await send(page, '<img src=x onerror=alert(1)>'.repeat(3000));
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('textbox')).toBeDisabled();
  expect((await (await request.get('/__requests')).json()).length).toBe(before);
  expect(await page.locator('img').count()).toBe(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);
});

test('duplicate Send and transport failure cannot cause automatic replay', async ({
  page,
  request,
}, testInfo) => {
  await configure(request, 'single', { failStream: true });
  await page.goto(base);
  const before = (await (await request.get('/__requests')).json()).length;
  await page
    .getByRole('textbox')
    .fill(`What is the field data for KSFO? [scenario:${scenario}]`);
  await page
    .getByRole('button', { name: 'Send', exact: true })
    .evaluate((element) => {
      const button = element as HTMLButtonElement;
      button.click();
      button.click();
    });
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('textbox')).toBeDisabled();
  const requests = (await (await request.get('/__requests')).json()).slice(
    before
  );
  expect(
    requests.filter((r: { path: string }) => r.path.endsWith('/runs/stream'))
  ).toHaveLength(1);
  await proof(request, 'duplicate-send-transport-failure', testInfo);
});
