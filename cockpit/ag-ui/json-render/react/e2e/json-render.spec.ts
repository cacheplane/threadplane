import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Shared browser checks are never bundled.
import { openParentPage } from '../../../../shared/react-parent-page';
// Backend: aimock replays cockpit/ag-ui/json-render/angular/e2e/fixtures (the
// scripted dashboard model of the Python tests) into the example's real AG-UI
// server. The recording proxy (scripts/react-cockpit/ag-ui-proxy.mjs) holds,
// fails or edits the next run; /__captures has what the server sent.
const edit = (request: APIRequestContext, ops: object[]) =>
  request.post('/__stream/edit', { data: { ops } });
/** Where each held stage stops the real stream. */
async function hold(request: APIRequestContext, stage: string) {
  const afterType = { state: 'STATE_SNAPSHOT', result: 'TOOL_CALL_RESULT', final: 'MESSAGES_SNAPSHOT' }[stage];
  await request.post('/__hold/stream', { data: { afterType } });
}
/** The final snapshot of each finished run, as the real server sent it. */
async function finals(request: APIRequestContext) {
  const captures: { events: { type: string; messages?: unknown[] }[] }[] = await (
    await request.get('/__captures')
  ).json();
  return captures.map((capture) => capture.events.findLast((event) => event.type === 'MESSAGES_SNAPSHOT')!.messages!);
}
/** Arms a fault on the next run: injected protocol shapes a correct server won't produce. */
async function fault(request: APIRequestContext, mode: string) {
  const finished = (set: object) => edit(request, [{ type: '^RUN_FINISHED$', op: 'patch', set }]);
  const snapshot = (name: string) => edit(request, [{ type: '^MESSAGES_SNAPSHOT$', op: 'snapshot', mode: name }]);
  if (mode === 'http-error') await request.post('/__fail-stream');
  if (mode === 'run-error')
    await edit(request, [
      { type: '^RUN_STARTED$', op: 'insertAfter', event: { type: 'RUN_ERROR', message: 'PRIVATE provider failure' } },
      { type: '^(?!RUN_STARTED$)', op: 'end' },
    ]);
  if (mode === 'wrong-run') await finished({ runId: 'wrong-run' });
  if (mode === 'wrong-thread') await finished({ threadId: 'wrong-thread' });
  if (mode === 'eof') await edit(request, [{ type: '^RUN_FINISHED$', op: 'drop' }]);
  if (mode === 'child')
    await edit(request, [
      { type: '^RUN_STARTED$', op: 'insertAfter', event: { type: 'SUBAGENT_STARTED', subagentRunId: 'child', name: 'worker' } },
    ]);
  if (mode === 'legacy')
    await edit(request, [
      { type: '^RUN_STARTED$', op: 'insertAfter', event: { type: 'CUSTOM', name: 'on_interrupt', value: { note: 'legacy pause' } } },
    ]);
  if (mode === 'notice-eof')
    await edit(request, [
      { type: '^RUN_FINISHED$', op: 'insertBefore', event: { type: 'CUSTOM', name: 'unsupported', value: {} } },
      { type: '^RUN_FINISHED$', op: 'end' },
    ]);
  if (mode === 'bad-state')
    await edit(request, [
      { type: '^STATE_SNAPSHOT$', op: 'setPath', path: 'snapshot.on_time', value: { value: { invalid: true }, delta: null } },
    ]);
  const snapshotModes: Record<string, string> = {
    'truncated-prefix': 'from-human',
    'duplicate-result': 'duplicate-result',
    'orphan-result': 'orphan-result',
    'missing-result': 'missing-result',
    'wrong-result-id': 'wrong-result-id',
    'unknown-tool': 'unknown-tool',
  };
  if (snapshotModes[mode]) await snapshot(snapshotModes[mode]);
  if (mode === 'malformed-spec')
    await edit(request, [
      { type: '^(TOOL_CALL_ARGS|MESSAGES_SNAPSHOT)$', op: 'replace', from: 'dashboard_grid', to: 'custom_html' },
    ]);
}
const base = '/ag-ui/json-render/react/';
const rows = (page: Page) => page.locator('[data-dashboard-message]');
async function send(page: Page, text: string) {
  await page.getByLabel('Message', { exact: true }).fill(text);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
}
test.beforeEach(async ({ request }) => {
  await request.post('/__reset');
});
test('actual compiled graph and installed SDK retain all six views, canonical batches, state updates and lazy New', async ({
  page,
  request,
}) => {
  await page.goto(base);
  expect(await (await request.get('/__requests')).json()).toEqual([]);
  let count = 0;
  const nativeIds: string[][] = [];
  for (const [mode, added] of [
    ['full', 9],
    ['filter', 5],
    ['structural', 5],
    ['zero', 3],
    ['prose', 9],
    ['rounds', 7],
    ['cap', 13],
    ['all-airlines', 5],
  ] as const) {
    await send(page, mode);
    await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
    count += added;
    await expect(rows(page)).toHaveCount(count);
    nativeIds.push(
      await rows(page).evaluateAll((elements) =>
        elements.map(
          (element) => element.getAttribute('data-dashboard-message')!
        )
      )
    );
    if (mode === 'full') {
      await expect(page.locator('[data-dashboard-view]')).toHaveCount(6);
      await expect(page.locator('.dashboard-metric')).toHaveText('84.2%');
      const chart = await page
        .locator('[data-dashboard-view="line_chart"] svg')
        .boundingBox();
      expect(chart?.width).toBeGreaterThanOrEqual(280);
      await expect(
        page.getByRole('table', { name: 'Disruptions', exact: true })
      ).toContainText('UA123');
    }
    if (mode === 'filter') {
      const table = page.getByRole('table', {
        name: 'Disruptions',
        exact: true,
      });
      await expect(table).toContainText('AA456');
      await expect(table).not.toContainText('UA123');
      await expect(page.locator('[data-dashboard-spec-owner]')).toHaveCount(1);
    }
    if (mode === 'structural') {
      await expect(page.locator('[data-dashboard-spec-owner]')).toHaveCount(2);
      await expect(
        page.getByRole('heading', { name: 'Updated flights' })
      ).toBeVisible();
    }
  }
  const requests = await (await request.get('/__requests')).json();
  expect(requests).toHaveLength(8);
  const final = await finals(request);
  expect(
    new Set(
      requests.map(
        (entry: { body: { threadId: string } }) => entry.body.threadId
      )
    ).size
  ).toBe(1);
  expect(
    new Set(
      requests.map((entry: { body: { runId: string } }) => entry.body.runId)
    ).size
  ).toBe(8);
  for (let index = 0; index < requests.length; index++) {
    const entry = requests[index];
    expect(entry.path).toBe('/ag-ui/json-render/agent');
    expect(entry.body.protocolVersion).toBe('1.0');
    expect(entry.body.tools).toEqual([]);
    const prefix = entry.body.messages.slice(0, -1);
    expect(prefix.map((message: { id: string }) => message.id)).toEqual(
      index ? nativeIds[index - 1] : []
    );
    if (index) {
      expect(prefix).toHaveLength(final[index - 1].length);
      for (const message of prefix)
        expect(message).toEqual(
          final[index - 1].find(
            (row: { id: string }) => row.id === message.id
          )
        );
      expect(prefix.slice(0, requests[index - 1].body.messages.length)).toEqual(
        requests[index - 1].body.messages
      );
    }
    const calls = new Set<string>();
    for (const message of final[index] as { role: string; id: string; toolCallId?: string; toolCalls?: { id: string }[] }[]) {
      if (message.role === 'assistant')
        for (const call of message.toolCalls ?? []) calls.add(call.id);
      if (message.role === 'tool') {
        expect(calls.has(message.toolCallId)).toBe(true);
        expect(message.id).toBe(message.toolCallId);
      }
    }
  }
  await page.getByRole('button', { name: 'New conversation' }).click();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('[data-dashboard-spec-owner]')).toHaveCount(0);
  expect(await (await request.get('/__requests')).json()).toHaveLength(8);
  await send(page, 'full');
  await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
  const after = await (await request.get('/__requests')).json();
  expect(after).toHaveLength(9);
  expect(after[8].body.threadId).not.toBe(after[0].body.threadId);
  expect(after[8].body.messages).toHaveLength(1);
});
type Wire = { body: { threadId: string; messages: { id: string; role: string; content?: string }[] } };
const ids = (page: Page) =>
  rows(page).evaluateAll((elements) =>
    elements.map((element) => element.getAttribute('data-dashboard-message')!)
  );
const status = (page: Page) => page.getByRole('status', { name: 'Conversation status' });
/** Opens the editor of the user message at `index`, checks its text and sends `text`. */
async function editMessage(page: Page, index: number, from: string, text: string) {
  await page.getByRole('button', { name: 'Edit message' }).nth(index).click();
  const editor = page.getByRole('textbox', { name: 'Message text' });
  await expect(editor).toHaveValue(from);
  await editor.fill(text);
  await editor.press('ControlOrMeta+Enter');
}
/** The user prompts in each request the model received, oldest first. */
async function modelPrompts(request: APIRequestContext) {
  const journal: { body: { messages?: { role: string; content: unknown }[] } }[] = await (
    await request.get('/__model-requests')
  ).json();
  return journal.map((entry) =>
    (entry.body.messages ?? []).filter((message) => message.role === 'user').map((message) => message.content)
  );
}
/** The shared state the real server ended its last run with. */
async function finalState(request: APIRequestContext) {
  const captures: { events: { type: string; snapshot?: Record<string, unknown> }[] }[] = await (
    await request.get('/__captures')
  ).json();
  return captures.at(-1)!.events.findLast((event) => event.type === 'STATE_SNAPSHOT')!.snapshot!;
}
test('editing the first message replaces the whole dashboard conversation here and on the server, and the next message continues from it', async ({
  page,
  request,
}) => {
  await page.goto(base);
  await send(page, 'full');
  await expect(status(page)).toHaveText('Response complete.');
  await expect(page.locator('[data-dashboard-view]')).toHaveCount(6);
  await send(page, 'filter');
  await expect(rows(page)).toHaveCount(14);
  await expect(status(page)).toHaveText('Response complete.');
  const table = page.getByRole('table', { name: 'Disruptions', exact: true });
  await expect(table).toContainText('AA456');
  await expect(page.getByRole('button', { name: 'Edit message' })).toHaveCount(2);
  const asked = (await modelPrompts(request)).length;

  await editMessage(page, 0, 'full', 'structural');
  await expect(rows(page)).toHaveCount(5);
  await expect(page.locator('[data-dashboard-spec-owner]')).toHaveCount(1);
  await expect(status(page)).toHaveText('Response complete.');
  // Only the edited turn: its rows, its one layout, and the state its history
  // produces, which holds no data. The replaced dashboard, its data and its
  // filter are gone.
  await expect(rows(page).first()).toContainText('structural');
  await expect(page.locator('[data-dashboard-spec-owner]')).toHaveCount(1);
  await expect(table).toHaveCount(0);
  await expect(page.locator('.dashboard-metric')).toHaveCount(0);
  const conversation = page.getByRole('region', { name: 'Conversation', exact: true });
  for (const gone of ['full', 'filter', 'AA456', 'UA123', '84.2%', '312'])
    await expect(conversation).not.toContainText(gone);
  const wire: Wire[] = await (await request.get('/__requests')).json();
  expect(wire).toHaveLength(3);
  expect(wire[2].body.threadId).toBe(wire[0].body.threadId);
  expect(wire[2].body.messages.map((message) => [message.role, message.content])).toEqual([
    ['user', 'structural'],
  ]);
  // What the model was asked in every call of the edited run, and the state
  // the server kept: the edited message alone, and no dashboard data.
  const prompts = (await modelPrompts(request)).slice(asked);
  expect(prompts.length).toBeGreaterThan(0);
  for (const prompt of prompts) expect(prompt).toEqual(['structural']);
  expect(Object.keys(await finalState(request))).toEqual(['messages']);
  const edited = await ids(page);

  await send(page, 'filter');
  await expect(rows(page)).toHaveCount(10);
  await expect(status(page)).toHaveText('Response complete.');
  const after: Wire[] = await (await request.get('/__requests')).json();
  expect(after).toHaveLength(4);
  expect(after[3].body.messages.slice(0, -1).map((message) => message.id)).toEqual(edited);
  expect(
    after[3].body.messages.filter((message) => message.role === 'user').map((message) => message.content)
  ).toEqual(['structural', 'filter']);
  await expect(page.locator('[data-dashboard-spec-owner]')).toHaveCount(1);
});
test('editing a later message keeps the dashboard of the turns before it and drops the state of the replaced turn', async ({
  page,
  request,
}) => {
  await page.goto(base);
  await send(page, 'full');
  await expect(status(page)).toHaveText('Response complete.');
  const kept = await ids(page);
  const table = page.getByRole('table', { name: 'Disruptions', exact: true });
  await expect(table).toContainText('UA123');
  await send(page, 'filter');
  await expect(rows(page)).toHaveCount(14);
  await expect(status(page)).toHaveText('Response complete.');
  await expect(table).not.toContainText('UA123');
  const asked = (await modelPrompts(request)).length;

  // Held before the server sends any state: the session still holds the
  // replaced turn's filtered state, and the kept layout must not show it.
  await request.post('/__hold/stream', { data: { beforeType: 'STATE_SNAPSHOT' } });
  await editMessage(page, 1, 'filter', 'structural');
  await expect.poll(async () => (await (await request.get('/__lifetime')).json()).active).toBe(true);
  await expect(rows(page).nth(kept.length)).toContainText('structural');
  await expect(table).toContainText('UA123');
  await expect(page.getByRole('button', { name: 'Edit message' }).first()).toBeDisabled();
  await request.post('/__release');
  await expect(page.getByRole('heading', { name: 'Updated flights' })).toBeVisible();
  await expect(status(page)).toHaveText('Response complete.');
  // The first turn's rows and layout stay and read its own data again: the
  // replaced turn's filter is gone. The edited turn adds its layout.
  await expect(rows(page)).toHaveCount(14);
  expect((await ids(page)).slice(0, kept.length)).toEqual(kept);
  await expect(page.locator('[data-dashboard-spec-owner]')).toHaveCount(2);
  await expect(page.locator(`[data-dashboard-spec-owner="${kept[1]}"] [data-dashboard-view]`)).toHaveCount(6);
  await expect(table).toContainText('UA123');
  await expect(table).toContainText('AA456');
  await expect(page.locator('[data-dashboard-view="stat_card"]').last()).toContainText('312');
  const conversation = page.getByRole('region', { name: 'Conversation', exact: true });
  await expect(conversation).not.toContainText('filter');
  const wire: Wire[] = await (await request.get('/__requests')).json();
  expect(wire).toHaveLength(3);
  expect(wire[2].body.messages.slice(0, -1).map((message) => message.id)).toEqual(kept);
  expect(
    wire[2].body.messages.filter((message) => message.role === 'user').map((message) => message.content)
  ).toEqual(['full', 'structural']);
  const prompts = (await modelPrompts(request)).slice(asked);
  expect(prompts.length).toBeGreaterThan(0);
  for (const prompt of prompts) expect(prompt).toEqual(['full', 'structural']);
  const disruptions = (await finalState(request)).recent_disruptions as { flight_number: string }[];
  expect(disruptions.map((row) => row.flight_number)).toContain('UA123');
});
for (const stage of ['state', 'result', 'final'])
  test(`held ${stage} cannot publish a new layout or admit another Send`, async ({
    page,
    request,
  }) => {
    await page.goto(base);
    await hold(request, stage);
    await send(page, 'full');
    await expect
      .poll(
        async () => (await (await request.get('/__lifetime')).json()).active
      )
      .toBe(true);
    await expect(
      page.getByRole('button', { name: 'Send', exact: true })
    ).toBeDisabled();
    await expect(
      page.getByRole('button', { name: 'New conversation' })
    ).toBeDisabled();
    await expect(page.locator('[data-dashboard-spec-owner]')).toHaveCount(0);
    await request.post('/__release');
    await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
    await expect(page.locator('[data-dashboard-view]')).toHaveCount(6);
    expect(await (await request.get('/__requests')).json()).toHaveLength(1);
  });
test('retained layout reads valid streamed shared-state updates while native completion remains pending', async ({
  page,
  request,
}) => {
  await page.goto(base);
  await send(page, 'full');
  await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
  const chartData = page.locator('.dashboard-chart-data').first();
  await chartData.locator('summary').click();
  const originalChart = await chartData.elementHandle();
  await hold(request, 'final');
  await send(page, 'filter');
  await expect
    .poll(async () => (await (await request.get('/__lifetime')).json()).active)
    .toBe(true);
  await expect(
    page.getByRole('table', { name: 'Disruptions', exact: true })
  ).not.toContainText('UA123');
  await expect(page.locator('[data-dashboard-spec-owner]')).toHaveCount(1);
  expect(await originalChart?.evaluate((element) => element.isConnected)).toBe(
    true
  );
  await expect(chartData).toHaveAttribute('open', '');
  await expect(
    page.getByRole('button', { name: 'Send', exact: true })
  ).toBeDisabled();
  const conversation = page.getByRole('region', {
    name: 'Conversation',
    exact: true,
  });
  await conversation.evaluate((element) => {
    element.scrollTop = 60;
    element.dispatchEvent(new Event('scroll'));
  });
  const readingPosition = await conversation.evaluate(
    (element) => element.scrollTop
  );
  expect(readingPosition).toBeGreaterThan(0);
  await request.post('/__release');
  await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
  await expect
    .poll(() => conversation.evaluate((element) => element.scrollTop))
    .toBe(readingPosition);
  await expect(chartData).toHaveAttribute('open', '');
});
for (const mode of [
  'http-error',
  'run-error',
  'wrong-run',
  'wrong-thread',
  'eof',
  'child',
  'legacy',
  'notice-eof',
  'bad-state',
  'truncated-prefix',
  'duplicate-result',
  'orphan-result',
  'missing-result',
  'wrong-result-id',
  'unknown-tool',
  'malformed-spec',
])
  test(`${mode} requires New without replay or exposing private failures`, async ({
    page,
    request,
  }) => {
    await page.goto(base);
    await send(page, 'full');
    await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
    await fault(request, mode);
    await send(page, 'full');
    await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText(
      'Start a new conversation to continue.'
    );
    await expect(
      page.getByRole('button', { name: 'Send', exact: true })
    ).toBeDisabled();
    expect(await (await request.get('/__requests')).json()).toHaveLength(2);
    await expect(page.locator('body')).not.toContainText('PRIVATE');
    await page.getByRole('button', { name: 'New conversation' }).click();
    await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText('Ready.');
    await expect(rows(page)).toHaveCount(0);
  });
for (const action of ['Stop', 'pagehide'])
  test(`${action} closes the held actual graph response and revokes late publication`, async ({
    page,
    request,
  }) => {
    await page.goto(base);
    await hold(request, 'result');
    await send(page, 'full');
    await expect
      .poll(
        async () => (await (await request.get('/__lifetime')).json()).active
      )
      .toBe(true);
    if (action === 'Stop')
      await page.getByRole('button', { name: 'Stop', exact: true }).click();
    else await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await expect
      .poll(
        async () => (await (await request.get('/__lifetime')).json()).active
      )
      .toBe(false);
    await request.post('/__release');
    expect(await (await request.get('/__requests')).json()).toHaveLength(1);
    await expect(page.locator('[data-dashboard-spec-owner]')).toHaveCount(0);
    if (action === 'Stop')
      await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText(
        'Start a new conversation to continue.'
      );
  });
test('all six views fit a narrow viewport with contained chart and table data', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(base);
  await send(page, 'full');
  await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
  const width = await page.evaluate(() => ({
    viewport: innerWidth,
    document: document.documentElement.scrollWidth,
  }));
  expect(width.document).toBeLessThanOrEqual(width.viewport);
  for (const chart of await page.locator('.dashboard-chart svg').all())
    expect((await chart.boundingBox())!.width).toBeLessThanOrEqual(358);
  await page
    .getByRole('button', { name: 'Send', exact: true })
    .scrollIntoViewIfNeeded();
  await expect(
    page.getByRole('button', { name: 'Send', exact: true })
  ).toBeVisible();
  expect(errors).toEqual([]);
  await page.screenshot({
    path: test.info().outputPath('dashboard-mobile.png'),
    fullPage: true,
  });
});
test('native human text stays literal beside the dashboard', async ({
  page,
}) => {
  await page.goto(base);
  await send(
    page,
    '<script>private markup</script> <img src=x onerror=alert(1)>'
  );
  await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
  await expect(rows(page).first()).toContainText(
    '<script>private markup</script>'
  );
  await expect(page.locator('main img, main script')).toHaveCount(0);
});
test('the authored developer endpoint routes all native requests and stays out of visible text', async ({
  page,
  request,
}) => {
  await openParentPage(page);
  await page.setContent(`<!doctype html><html><body><p id="state">Waiting</p><script>
    addEventListener('message',event=>{
      const frame=document.getElementById('pilot');
      if(event.origin!=='http://127.0.0.1:4612'||event.source!==frame.contentWindow)return;
      if(event.data.type==='tplane:runtime-child-ready')frame.contentWindow.postMessage({
        type:'tplane:runtime-configure',version:2,nonce:event.data.nonce,generation:1,
        target:{kind:'ag-ui',endpoint:'http://127.0.0.1:4612/developer-agent'}
      },event.origin);
      if(event.data.type==='tplane:runtime-configured')frame.contentWindow.postMessage({
        type:'tplane:runtime-check',version:1,nonce:'parent-health',capability:'json-render'
      },event.origin);
      if(event.data.type==='tplane:runtime-ready'&&event.data.nonce==='parent-health')document.getElementById('state').textContent='Ready';
    });</script><iframe id="pilot" title="React preview" style="width:100%;height:700px" src="http://127.0.0.1:4612/ag-ui/json-render/react/"></iframe></body></html>`);
  await expect(page.locator('#state')).toHaveText('Ready');
  const frame = page.frameLocator('#pilot');
  await frame.getByRole('button', { name: 'About this example' }).click();
  await expect(
    frame.getByRole('region', { name: 'Runtime connection' })
  ).toContainText('Developer runtime');
  await page.keyboard.press('Escape');
  await expect(frame.getByRole('dialog')).toBeHidden();
  let priorIds: string[] = [];
  for (const mode of ['full', 'filter']) {
    await frame.getByLabel('Message', { exact: true }).fill(mode);
    await frame.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(frame.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
    if (mode === 'full')
      priorIds = await frame
        .locator('[data-dashboard-message]')
        .evaluateAll((elements) =>
          elements.map(
            (element) => element.getAttribute('data-dashboard-message')!
          )
        );
  }
  const wire = await (await request.get('/__requests')).json();
  expect(wire).toHaveLength(2);
  expect(
    wire.every(
      (entry: { path: string; method: string }) =>
        entry.path === '/developer-agent' && entry.method === 'POST'
    )
  ).toBe(true);
  expect(wire[0].body.threadId).toBe(wire[1].body.threadId);
  expect(
    wire[1].body.messages
      .slice(0, -1)
      .map((message: { id: string }) => message.id)
  ).toEqual(priorIds);
  const [first] = await finals(request);
  for (const message of wire[1].body.messages.slice(0, -1))
    expect(message).toEqual(
      (first as { id: string }[]).find((row) => row.id === message.id)
    );
  await expect(frame.locator('body')).not.toContainText('/developer-agent');
});
