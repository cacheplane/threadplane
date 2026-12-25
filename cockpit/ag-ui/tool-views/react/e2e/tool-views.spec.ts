import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Shared browser checks are never bundled.
import { openParentPage } from '../../../../shared/react-parent-page';
// Backend: aimock replays cockpit/ag-ui/tool-views/angular/e2e/fixtures into
// the example's real AG-UI server, whose graph calls the real weather tool.
// The recording proxy (scripts/react-cockpit/ag-ui-proxy.mjs) holds, fails or
// edits the next run.
test.beforeEach(async ({ request }) => {
  await request.post('/__reset');
});
const edit = (request: APIRequestContext, ops: object[]) =>
  request.post('/__stream/edit', { data: { ops } });
/** Where each hold stops the real stream. */
const holds: Record<string, object> = {
  'Hold args': { afterType: 'TOOL_CALL_START' },
  'Hold call': { afterType: 'TOOL_CALL_END' },
  'Hold result': { afterType: 'TOOL_CALL_RESULT' },
  'Hold final': { afterType: 'MESSAGES_SNAPSHOT' },
};
/**
 * Arms a fault. `Unknown tool` and `Malformed args` are real (the model calls
 * a tool that does not exist, or the weather tool without a location); the
 * rest are injected protocol shapes a correct server won't produce.
 */
async function fault(request: APIRequestContext, mode: string) {
  const finished = (set: object) => edit(request, [{ type: '^RUN_FINISHED$', op: 'patch', set }]);
  const snapshot = (name: string) => edit(request, [{ type: '^MESSAGES_SNAPSHOT$', op: 'snapshot', mode: name }]);
  if (mode === 'HTTP error') await request.post('/__fail-stream');
  if (mode === 'Run error')
    await edit(request, [
      { type: '^TOOL_CALL_START$', op: 'insertBefore', event: { type: 'RUN_ERROR', message: 'PRIVATE model failure', code: 'TEST' } },
      { type: '^TOOL_CALL_START$', op: 'end' },
    ]);
  if (mode === 'Child')
    await edit(request, [
      { type: '^RUN_STARTED$', op: 'insertAfter', event: { type: 'SUBAGENT_STARTED', subagentRunId: 'child', name: 'worker' } },
    ]);
  if (mode === 'Decision') await finished({ outcome: { type: 'interrupt', interrupts: [{ id: 'pause', reason: 'approval' }] } });
  if (mode === 'Pending tools') await finished({ outcome: { type: 'success', pendingToolCallIds: ['unobserved'] } });
  if (mode === 'Wrong terminal') await finished({ runId: 'different-run' });
  if (mode === 'Truncated prefix') await snapshot('drop-sent');
  if (mode === 'Duplicate result') await snapshot('duplicate-result');
  if (mode === 'Orphan result') await snapshot('orphan-result');
  // The backend saves every result under another identity from then on.
  if (mode === 'Unstable result identity')
    await request.post('/__stream/edit', {
      data: { persist: true, ops: [{ type: '^MESSAGES_SNAPSHOT$', op: 'snapshot', mode: 'unstable-result' }] },
    });
  if (mode === 'Malformed weather') {
    const content = JSON.stringify({ location: 'San Francisco', temperatureF: 'hot', conditions: 'Sunny', humidity: 55, windMph: 8 });
    await edit(request, [
      { type: '^TOOL_CALL_RESULT$', op: 'patch', set: { content } },
      { type: '^MESSAGES_SNAPSHOT$', op: 'snapshot', mode: 'result-content', content },
    ]);
  }
  if (mode === 'Legacy notice')
    await edit(request, [
      { type: '^RUN_STARTED$', op: 'insertAfter', event: { type: 'CUSTOM', name: 'on_interrupt', value: { note: 'legacy pause' } } },
    ]);
  if (mode === 'Notice EOF')
    await edit(request, [
      { type: '^MESSAGES_SNAPSHOT$', op: 'insertBefore', event: { type: 'CUSTOM', name: 'unsupported', value: {} } },
      { type: '^MESSAGES_SNAPSHOT$', op: 'end' },
    ]);
  if (mode === 'EOF') await edit(request, [{ type: '^RUN_FINISHED$', op: 'end' }]);
}
const rows = (page: Page) => page.locator('[data-weather-message]');
async function send(page: Page, text: string) {
  await page.getByLabel('Message', { exact: true }).fill(text);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
}
test('actual installed SDK retains causal zero, one, batch and multiple server-tool rounds on one lazy UUID', async ({
  page,
  request,
}) => {
  await page.goto('/ag-ui/tool-views/react/');
  expect(await (await request.get('/__requests')).json()).toEqual([]);
  let count = 0;
  for (const [text, added, cards] of [
    ['Zero', 2, 0],
    ['One', 3, 1],
    ['Batch', 3, 3],
    ['Rounds', 4, 5],
  ] as const) {
    await send(page, text);
    await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
    count += added;
    await expect(rows(page)).toHaveCount(count);
    await expect(page.locator('[data-weather-tool]')).toHaveCount(cards);
    await expect(rows(page).last()).toContainText(`Reply to ${text}`);
    if (text === 'One') {
      await expect(rows(page).nth(3).locator('.weather-card')).toContainText(
        'San Francisco'
      );
      await expect(rows(page).nth(3).locator('.weather-card')).toContainText(
        '68 °F'
      );
      await expect(rows(page).nth(3).locator('.weather-card')).toContainText(
        'Sunny'
      );
      await expect(rows(page).nth(3).locator('.weather-card')).toContainText(
        '55%'
      );
      await expect(rows(page).nth(3).locator('.weather-card')).toContainText(
        '8 mph'
      );
    }
  }
  const before = await (await request.get('/__requests')).json();
  expect(before).toHaveLength(4);
  expect(
    new Set(before.map((x: { body: { threadId: string } }) => x.body.threadId))
      .size
  ).toBe(1);
  expect(
    new Set(before.map((x: { body: { runId: string } }) => x.body.runId)).size
  ).toBe(4);
  expect(
    before.map((x: { body: { messages: unknown[] } }) => x.body.messages.length)
  ).toEqual([1, 3, 7, 12]);
  for (const entry of before) {
    expect(entry.path).toBe('/ag-ui/tool-views/agent');
    expect(entry.body.protocolVersion).toBe('1.0');
    expect(entry.body.tools).toEqual([]);
  }
  const causal = before[3].body.messages;
  for (const result of causal.filter(
    (x: { role: string }) => x.role === 'tool'
  )) {
    expect(result.id).toBe(result.toolCallId);
    expect(
      causal.some((x: { toolCalls?: { id: string }[] }) =>
        x.toolCalls?.some((call) => call.id === result.toolCallId)
      )
    ).toBe(true);
  }
  await page.getByRole('button', { name: 'New conversation' }).click();
  await expect(rows(page)).toHaveCount(0);
  expect(await (await request.get('/__requests')).json()).toEqual(before);
  await send(page, 'One');
  await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
  const after = await (await request.get('/__requests')).json();
  expect(after).toHaveLength(5);
  expect(after[4].body.messages).toHaveLength(1);
  expect(after[4].body.threadId).not.toBe(before[0].body.threadId);
});
type WireMessage = {
  id: string;
  role: string;
  content?: string;
  toolCallId?: string;
  toolCalls?: { id: string }[];
};
type Wire = { body: { threadId: string; messages: WireMessage[] } };
const complete = (page: Page) =>
  expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText(
    'Response complete.'
  );
const wireRequests = async (request: APIRequestContext): Promise<Wire[]> =>
  (await request.get('/__requests')).json();
/** The last model request's messages, without the system prompt. */
async function modelMessages(request: APIRequestContext) {
  const journal: { body: { messages?: { role: string; content?: unknown }[] } }[] =
    await (await request.get('/__model-requests')).json();
  return (journal.at(-1)?.body.messages ?? []).filter(
    (message) => message.role !== 'system'
  );
}
/** Opens the editor of the nth sent message and sends `text` in its place. */
async function editMessage(page: Page, nth: number, from: string, text: string) {
  const conversation = page.locator('.weather-conversation');
  await conversation.getByRole('button', { name: 'Edit message' }).nth(nth).click();
  const editor = conversation.getByRole('textbox', { name: 'Message text' });
  await expect(editor).toHaveValue(from);
  await editor.fill(text);
  await editor.press('ControlOrMeta+Enter');
}
test('editing the first message replaces every turn and its weather cards here and on the server, and the next message continues from it', async ({
  page,
  request,
}) => {
  await page.goto('/ag-ui/tool-views/react/');
  const conversation = page.locator('.weather-conversation');
  await send(page, 'One');
  await complete(page);
  await send(page, 'Batch');
  await complete(page);
  await expect(rows(page)).toHaveCount(6);
  await expect(page.locator('[data-weather-tool]')).toHaveCount(3);

  await editMessage(page, 0, 'One', 'Zero');
  // The server streams back the history it now holds. An edit that was
  // appended would leave both turns and their cards above it.
  await expect(conversation).toContainText('Reply to Zero');
  await complete(page);
  await expect(rows(page)).toHaveText([/Zero/, /Reply to Zero/]);
  await expect(page.locator('[data-weather-tool]')).toHaveCount(0);
  await expect(page.locator('.weather-card')).toHaveCount(0);
  for (const gone of ['One', 'Batch', 'San Francisco', 'Boston'])
    await expect(conversation).not.toContainText(gone);
  const wire = await wireRequests(request);
  expect(wire).toHaveLength(3);
  expect(wire[2].body.threadId).toBe(wire[0].body.threadId);
  expect(
    wire[2].body.messages.map((message) => [message.role, message.content])
  ).toEqual([['user', 'Zero']]);
  // What the model was asked: the edited message alone, with no tool history.
  expect(
    (await modelMessages(request)).map((message) => [message.role, message.content])
  ).toEqual([['user', 'Zero']]);

  await send(page, 'One');
  await complete(page);
  await expect(rows(page)).toHaveText([
    /Zero/,
    /Reply to Zero/,
    /One/,
    /San Francisco/,
    /Reply to One/,
  ]);
  await expect(page.locator('[data-weather-tool]')).toHaveCount(1);
  const after = await wireRequests(request);
  expect(after).toHaveLength(4);
  expect(after[3].body.messages.map((message) => message.content)).toEqual([
    'Zero',
    'Reply to Zero',
    'One',
  ]);
});
test('editing a later message keeps the tool calls, results and card of the turn before it', async ({
  page,
  request,
}) => {
  await page.goto('/ag-ui/tool-views/react/');
  const conversation = page.locator('.weather-conversation');
  await send(page, 'One');
  await complete(page);
  await send(page, 'Batch');
  await complete(page);
  await expect(page.locator('[data-weather-tool]')).toHaveCount(3);

  await editMessage(page, 1, 'Batch', 'Zero');
  await expect(conversation).toContainText('Reply to Zero');
  await complete(page);
  await expect(rows(page)).toHaveText([
    /One/,
    /San Francisco/,
    /Reply to One/,
    /Zero/,
    /Reply to Zero/,
  ]);
  // The replaced turn's two cards are gone; the kept turn's card stays.
  await expect(page.locator('[data-weather-tool]')).toHaveCount(1);
  await expect(conversation).not.toContainText('Batch');
  await expect(conversation).not.toContainText('Boston');
  const wire = await wireRequests(request);
  expect(wire).toHaveLength(3);
  const sent = wire[2].body.messages;
  expect(sent.map((message) => message.role)).toEqual([
    'user',
    'assistant',
    'tool',
    'assistant',
    'user',
  ]);
  // The kept turn is the one the second request already carried.
  expect(sent.slice(0, 4)).toEqual(wire[1].body.messages.slice(0, 4));
  expect(sent[1].toolCalls?.map((call) => call.id)).toEqual([sent[2].toolCallId]);
  expect(sent[4].content).toBe('Zero');
  const asked = await modelMessages(request);
  expect(asked.map((message) => message.role)).toEqual([
    'user',
    'assistant',
    'tool',
    'assistant',
    'user',
  ]);
  expect(asked.at(-1)?.content).toBe('Zero');
  expect(JSON.stringify(asked)).not.toContain('Boston');

  await send(page, 'Batch');
  await complete(page);
  await expect(rows(page)).toHaveCount(8);
  await expect(page.locator('[data-weather-tool]')).toHaveCount(3);
  await expect(rows(page).last()).toContainText('Reply to Batch');
  expect(await wireRequests(request)).toHaveLength(4);
});
for (const mode of ['Hold args', 'Hold call', 'Hold result', 'Hold final']) {
  test(`${mode} remains current work until root completion`, async ({
    page,
    request,
  }) => {
    await page.goto('/ag-ui/tool-views/react/');
    await request.post('/__hold/stream', { data: holds[mode] });
    await send(page, mode);
    await expect
      .poll(
        async () => (await (await request.get('/__lifetime')).json()).active
      )
      .toBe(true);
    await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText(
      'Getting a weather reading…'
    );
    await expect(
      page.getByRole('button', { name: 'New conversation' })
    ).toBeDisabled();
    await expect(
      page.getByRole('button', { name: 'Send', exact: true })
    ).toBeDisabled();
    await page
      .getByRole('button', { name: 'Send', exact: true })
      .evaluate((button) => (button as HTMLButtonElement).click());
    expect(await (await request.get('/__requests')).json()).toHaveLength(1);
    await expect(page.locator('.weather-card h3')).toHaveCount(
      mode === 'Hold result' || mode === 'Hold final' ? 1 : 0
    );
    await request.post('/__release');
    await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
    await expect(rows(page)).toHaveCount(3);
    expect(await (await request.get('/__requests')).json()).toHaveLength(1);
  });
  for (const action of ['Stop', 'page exit']) {
    test(`${action} aborts ${mode} without replay`, async ({
      page,
      request,
    }) => {
      await page.goto('/ag-ui/tool-views/react/');
      await request.post('/__hold/stream', { data: holds[mode] });
      await send(page, mode);
      await expect
        .poll(
          async () => (await (await request.get('/__lifetime')).json()).active
        )
        .toBe(true);
      if (action === 'Stop')
        await page.getByRole('button', { name: 'Stop', exact: true }).click();
      else await page.goto('/');
      await expect
        .poll(
          async () => (await (await request.get('/__lifetime')).json()).active
        )
        .toBe(false);
      await request.post('/__release');
      expect(await (await request.get('/__requests')).json()).toHaveLength(1);
      if (action === 'Stop')
        await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText(
          'Start a new conversation to continue.'
        );
    });
  }
}
for (const mode of [
  'HTTP error',
  'Run error',
  'Child',
  'Decision',
  'Pending tools',
  'Wrong terminal',
  'Truncated prefix',
  'Duplicate result',
  'Orphan result',
  'Unknown tool',
  'Malformed args',
  'Malformed weather',
  'Legacy notice',
  'Notice EOF',
  'EOF',
]) {
  test(`${mode} requires New and never replays uncertain work`, async ({
    page,
    request,
  }) => {
    await page.goto('/ag-ui/tool-views/react/');
    if (mode === 'Truncated prefix') {
      await send(page, 'One');
      await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
    }
    await fault(request, mode);
    await send(page, mode);
    await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText(
      'Start a new conversation to continue.'
    );
    await expect(page.locator('main')).not.toContainText('PRIVATE');
    await expect(
      page.getByRole('button', { name: 'Send', exact: true })
    ).toBeDisabled();
    const before = await (await request.get('/__requests')).json();
    expect(before).toHaveLength(mode === 'Truncated prefix' ? 2 : 1);
    await page.getByRole('button', { name: 'New conversation' }).click();
    await expect(rows(page)).toHaveCount(0);
    expect(await (await request.get('/__requests')).json()).toEqual(before);
    await send(page, 'Zero');
    await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
  });
}
test('a result saved under another identity keeps its card and its place in the next request', async ({
  page,
  request,
}) => {
  // The stream names the result after its call; the final snapshot saves it
  // under another identifier, as graph backends do.
  await page.goto('/ag-ui/tool-views/react/');
  await fault(request, 'Unstable result identity');
  await send(page, 'Unstable result identity');
  await expect(
    page.getByRole('status', { name: 'Conversation status' })
  ).toHaveText('Response complete.');
  await expect(rows(page)).toHaveCount(3);
  await expect(page.locator('[data-weather-tool]')).toHaveCount(1);
  await expect(page.locator('.weather-card h3')).toHaveCount(1);
  await expect(rows(page).last()).toContainText(
    'Reply to Unstable result identity'
  );
  await send(page, 'Zero');
  await expect(
    page.getByRole('status', { name: 'Conversation status' })
  ).toHaveText('Response complete.');
  const requests = await (await request.get('/__requests')).json();
  expect(requests).toHaveLength(2);
  const history: {
    id: string;
    role: string;
    toolCallId?: string;
    toolCalls?: { id: string }[];
  }[] = requests[1].body.messages;
  expect(history.map((message) => message.role)).toEqual([
    'user',
    'assistant',
    'tool',
    'assistant',
    'user',
  ]);
  expect(history[2].id).toBe(`graph-${history[2].toolCallId}`);
  expect(history[1].toolCalls?.map((call) => call.id)).toEqual([
    history[2].toolCallId,
  ]);
});
test('mobile literal tool fields stay inert', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ag-ui/tool-views/react/');
  await send(page, 'Literal');
  await expect(page.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
  await expect(page.locator('[data-weather-tool]')).toContainText(
    '<img src=x onerror=alert(1)>'
  );
  await expect(rows(page).last()).toContainText(
    '<script>private markup</script>'
  );
  await expect(page.locator('main img, main script')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('127.0.0.1');
  const wire = await (await request.get('/__requests')).json();
  expect(wire[0].path).toBe('/ag-ui/tool-views/agent');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    )
  ).toBe(true);
  await page.screenshot({
    path: test.info().outputPath('weather-mobile.png'),
    fullPage: true,
  });
});

test('the authored developer AG-UI target routes every request and remains private in the UI', async ({
  page,
  request,
}) => {
  await openParentPage(page);
  await page.setContent(`<!doctype html><html><body><p id="state">Waiting</p><script>
    addEventListener('message', (event) => {
      const frame = document.getElementById('pilot');
      if (event.origin !== 'http://127.0.0.1:4611' || event.source !== frame.contentWindow) return;
      if (event.data.type === 'tplane:runtime-child-ready') frame.contentWindow.postMessage({
        type: 'tplane:runtime-configure', version: 2, nonce: event.data.nonce, generation: 1,
        target: { kind: 'ag-ui', endpoint: 'http://127.0.0.1:4611/developer-agent' }
      }, event.origin);
      if (event.data.type === 'tplane:runtime-configured') frame.contentWindow.postMessage({
        type: 'tplane:runtime-check', version: 1, nonce: 'parent-health', capability: 'tool-views'
      }, event.origin);
      if (event.data.type === 'tplane:runtime-ready' && event.data.nonce === 'parent-health') document.getElementById('state').textContent = 'Ready';
    });</script><iframe id="pilot" title="React preview" style="width:100%;height:700px" src="http://127.0.0.1:4611/ag-ui/tool-views/react/"></iframe></body></html>`);
  await expect(page.locator('#state')).toHaveText('Ready');
  const frame = page.frameLocator('#pilot');
  await frame.getByRole('button', { name: 'About this example' }).click();
  await expect(
    frame.getByRole('region', { name: 'Runtime connection' })
  ).toContainText('Developer runtime');
  await page.keyboard.press('Escape');
  await expect(frame.getByRole('dialog')).toBeHidden();
  for (const text of ['Alpha', 'Beta']) {
    await frame.getByLabel('Message', { exact: true }).fill(text);
    await frame.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(frame.getByRole('status', { name: 'Conversation status' })).toHaveText('Response complete.');
  }
  const wire: { path: string; method: string; body: { threadId: string } }[] =
    await (await request.get('/__requests')).json();
  expect(wire).toHaveLength(2);
  expect(
    wire.every((x) => x.path === '/developer-agent' && x.method === 'POST')
  ).toBe(true);
  expect(wire[0].body.threadId).toBe(wire[1].body.threadId);
  await expect(frame.locator('body')).not.toContainText('/developer-agent');
});
