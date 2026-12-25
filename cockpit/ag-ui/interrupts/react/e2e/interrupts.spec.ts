import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
// eslint-disable-next-line @nx/enforce-module-boundaries -- Shared browser checks are never bundled.
import { openParentPage } from '../../../../shared/react-parent-page';
// Backend: aimock replays cockpit/ag-ui/interrupts/angular/e2e/fixtures into
// the example's real AG-UI server, whose native endpoint (/agent/native)
// pauses with an AG-UI 1.0 interrupt outcome and resumes from `resume`. The
// recording proxy (scripts/react-cockpit/ag-ui-proxy.mjs) holds, fails or
// edits the next run.
test.beforeEach(async ({ request }) => {
  await request.post('/__reset');
});
const edit = (request: APIRequestContext, ops: object[]) =>
  request.post('/__stream/edit', { data: { ops } });
const runError = [
  { type: '^(TEXT_MESSAGE_START|STEP_STARTED)$', op: 'insertBefore', event: { type: 'RUN_ERROR', message: 'PRIVATE model failure', code: 'TEST' } },
  { type: '^(TEXT_MESSAGE_START|STEP_STARTED)$', op: 'end' },
];
/** The approval the real graph pauses with, as the legacy notice carries it. */
const legacyNotice = {
  type: 'CUSTOM',
  name: 'on_interrupt',
  value: JSON.stringify([{ kind: 'refund_approval', amount: 25, customer_id: 'cus_demo', reason: 'Fictional damaged item' }]),
};
/**
 * Arms a draft-run fault. `Negative amount` is real (the extractor fixture
 * returns -1); the rest are injected protocol shapes a correct server won't
 * produce, for the client's fault handling.
 */
async function draftFault(request: APIRequestContext, mode: string) {
  if (mode === 'HTTP error') await request.post('/__fail-stream');
  if (mode === 'Run error') await edit(request, runError);
  if (mode === 'Legacy')
    await edit(request, [
      { type: '^RUN_FINISHED$', op: 'insertBefore', event: legacyNotice },
      { type: '^RUN_FINISHED$', op: 'omit', keys: ['outcome'] },
    ]);
  if (mode === 'Notice EOF')
    await edit(request, [
      { type: '^RUN_FINISHED$', op: 'insertBefore', event: legacyNotice },
      { type: '^RUN_FINISHED$', op: 'end' },
    ]);
  const outcome = { Multiple: 'multiple', Expired: 'expired', Malformed: 'malformed', 'Child interrupt': 'child' }[mode];
  if (outcome) await edit(request, [{ type: '^RUN_FINISHED$', op: 'outcome', mode: outcome }]);
  if (mode === 'Child')
    await edit(request, [
      { type: '^RUN_STARTED$', op: 'insertAfter', event: { type: 'SUBAGENT_STARTED', subagentRunId: 'child', name: 'worker' } },
    ]);
  if (mode === 'Tool') await edit(request, [{ type: '^MESSAGES_SNAPSHOT$', op: 'snapshot', mode: 'tool-call' }]);
  if (mode === 'Duplicate identity')
    await edit(request, [{ type: '^MESSAGES_SNAPSHOT$', op: 'snapshot', mode: 'duplicate-identity' }]);
  if (mode === 'Wrong terminal') await edit(request, [{ type: '^RUN_FINISHED$', op: 'patch', set: { runId: 'wrong-run' } }]);
}
/** Arms a resume-run fault (injected protocol shapes). */
async function resumeFault(request: APIRequestContext, mode: string) {
  if (mode === 'Resume error') await edit(request, runError);
  if (mode === 'Resume interrupted')
    await edit(request, [{ type: '^RUN_FINISHED$', op: 'patch', set: { outcome: { type: 'cancelled' } } }]);
  if (mode === 'Resume wrong terminal')
    await edit(request, [{ type: '^RUN_FINISHED$', op: 'patch', set: { runId: 'wrong-run' } }]);
  const snapshot = {
    'Resume truncated prefix': 'answer-only',
    'Resume old state': 'sent',
    'Resume duplicate identity': 'duplicate-identity',
  }[mode];
  if (snapshot) await edit(request, [{ type: '^MESSAGES_SNAPSHOT$', op: 'snapshot', mode: snapshot }]);
  if (mode === 'Resume second pause') {
    // The draft run's real pause, offered again after the decision.
    const [draft] = await (await request.get('/__captures')).json();
    const finished = draft.events.find((event: { type: string }) => event.type === 'RUN_FINISHED');
    await edit(request, [{ type: '^RUN_FINISHED$', op: 'patch', set: { outcome: finished.outcome } }]);
  }
}
const conversation = (page: Page) =>
  page.getByRole('region', { name: 'Conversation', exact: true });
async function send(page: Page, text: string) {
  await page.getByLabel('Message', { exact: true }).fill(text);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
}
for (const mode of [
  'HTTP error',
  'Run error',
  'Legacy',
  'Multiple',
  'Expired',
  'Malformed',
  'Negative amount',
  'Child',
  'Child interrupt',
  'Tool',
  'Duplicate identity',
  'Wrong terminal',
  'Notice EOF',
]) {
  test(`${mode} blocks native approval without replay`, async ({
    page,
    request,
  }) => {
    await page.goto('/ag-ui/interrupts/react/');
    await draftFault(request, mode);
    await send(page, mode);
    await expect(page.getByRole('status')).toHaveText(
      'Start a new conversation to continue.'
    );
    await expect(
      page.getByRole('button', { name: 'Issue refund', exact: true })
    ).toHaveCount(0);
    await expect(page.getByLabel('Message', { exact: true })).toBeDisabled();
    await expect(page.locator('body')).not.toContainText('PRIVATE');
    const before = await (await request.get('/__requests')).json();
    expect(before).toHaveLength(1);
    await page.waitForTimeout(100);
    expect(await (await request.get('/__requests')).json()).toEqual(before);
    await page.getByRole('button', { name: 'New conversation' }).click();
    await send(page, 'Fresh refund');
    await expect(page.getByRole('status')).toHaveText(
      'Awaiting your decision.'
    );
    const after: Wire[] = await (await request.get('/__requests')).json();
    expect(after[1].body.threadId).not.toBe(before[0].body.threadId);
    expect(after[1].body.messages).toHaveLength(1);
  });
}
for (const mode of [
  'Resume error',
  'Resume interrupted',
  'Resume wrong terminal',
  'Resume truncated prefix',
  'Resume old state',
  'Resume duplicate identity',
  'Resume second pause',
]) {
  test(`${mode} requires New after exactly one native response`, async ({
    page,
    request,
  }) => {
    await page.goto('/ag-ui/interrupts/react/');
    await send(page, mode);
    await expect(page.getByRole('status')).toHaveText(
      'Awaiting your decision.'
    );
    await resumeFault(request, mode);
    await page
      .getByRole('button', { name: 'Issue refund', exact: true })
      .click();
    await expect(page.getByRole('status')).toHaveText(
      'Start a new conversation to continue.'
    );
    await expect(
      page.getByRole('button', { name: 'Issue refund', exact: true })
    ).toHaveCount(0);
    const before: Wire[] = await (await request.get('/__requests')).json();
    expect(before).toHaveLength(2);
    expect(before[1].body.resume).toHaveLength(1);
    await page.waitForTimeout(100);
    expect(await (await request.get('/__requests')).json()).toEqual(before);
    await expect(page.locator('body')).not.toContainText('PRIVATE');
  });
}
for (const phase of ['draft', 'resume'])
  for (const exit of ['Stop', 'pagehide']) {
    test(`${exit} closes a held ${phase} socket and fences late completion`, async ({
      page,
      request,
    }) => {
      await page.goto('/ag-ui/interrupts/react/');
      // The draft streams in 3-character chunks: hold after the first. The
      // resume run streams no text: hold right after it starts.
      if (phase === 'draft') await request.post('/__hold/stream');
      await send(page, phase === 'draft' ? 'Hold' : 'Resume hold');
      if (phase === 'resume') {
        await expect(page.getByRole('status')).toHaveText(
          'Awaiting your decision.'
        );
        await request.post('/__hold/stream', { data: { afterType: 'RUN_STARTED' } });
        await page
          .getByRole('button', { name: 'Issue refund', exact: true })
          .click();
      } else await expect(conversation(page)).toContainText('Dra');
      await expect
        .poll(async () => (await (await request.get('/__lifetime')).json()).active)
        .toBe(true);
      if (exit === 'Stop') {
        await page.getByRole('button', { name: 'Stop', exact: true }).click();
        await expect(page.getByRole('status')).toHaveText(
          'Start a new conversation to continue.'
        );
      } else {
        await page.evaluate(() =>
          window.dispatchEvent(new PageTransitionEvent('pagehide'))
        );
        await expect(conversation(page)).toHaveCount(0);
      }
      await expect
        .poll(
          async () => (await (await request.get('/__lifetime')).json()).active
        )
        .toBe(false);
      await request.post('/__release');
      expect(await (await request.get('/__requests')).json()).toHaveLength(
        phase === 'draft' ? 1 : 2
      );
    });
  }
test('an incremental draft settles to the current pause and a held resume permits one decision only', async ({
  page,
  request,
}) => {
  await page.goto('/ag-ui/interrupts/react/');
  await request.post('/__hold/stream');
  await send(page, 'Hold');
  await expect(conversation(page)).toContainText('Dra');
  await expect(conversation(page)).not.toContainText('Draft ready.');
  await expect(
    page.getByRole('button', { name: 'Issue refund', exact: true })
  ).toHaveCount(0);
  await request.post('/__release');
  await expect(page.getByRole('status')).toHaveText('Awaiting your decision.');
  await expect(conversation(page)).toContainText('Draft ready.');
  await page.getByRole('button', { name: 'New conversation' }).click();
  await send(page, 'Resume hold');
  await expect(page.getByRole('status')).toHaveText('Awaiting your decision.');
  await request.post('/__hold/stream', { data: { afterType: 'RUN_STARTED' } });
  await page.getByRole('button', { name: 'Issue refund', exact: true }).click();
  await expect
    .poll(async () => (await (await request.get('/__lifetime')).json()).active)
    .toBe(true);
  await expect(
    page.getByRole('button', { name: 'Issue refund', exact: true })
  ).toBeDisabled();
  await page.evaluate(() => {
    const button = [...document.querySelectorAll('button')].find(
      (button) => button.textContent === 'Issue refund'
    );
    button?.click();
  });
  expect(await (await request.get('/__requests')).json()).toHaveLength(3);
  await request.post('/__release');
  await expect(page.getByRole('status')).toHaveText(
    'Refund decision complete.'
  );
  await expect(conversation(page).locator('li')).toHaveCount(3);
});
type Wire = {
  path: string;
  method: string;
  body: {
    threadId: string;
    runId: string;
    protocolVersion: string;
    messages: { id: string; role: string; content: string }[];
    resume?: { interruptId: string; status: string; payload: unknown }[];
    tools: unknown[];
    context: unknown[];
    forwardedProps: unknown;
  };
};
test('native approval text and three actions fit a narrow viewport literally', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ag-ui/interrupts/react/');
  const text = '<img src=x onerror=alert(1)> **literal**';
  await send(page, text);
  await expect(page.getByRole('status')).toHaveText('Awaiting your decision.');
  await expect(conversation(page)).toContainText(text);
  expect(await conversation(page).locator('img').count()).toBe(0);
  expect(
    await page
      .locator('body')
      .evaluate((element) => element.scrollWidth <= window.innerWidth)
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('ag-ui-interrupts-mobile.png'),
    fullPage: true,
  });
});
test('the authored developer endpoint handles submit and resume without appearing in the UI', async ({
  page,
  request,
}) => {
  await openParentPage(page);
  await page.setContent(`<!doctype html><html><body><p id="state">Waiting</p><script>
    addEventListener('message', event => {
      const frame = document.getElementById('pilot');
      if (event.origin !== 'http://127.0.0.1:4610' || event.source !== frame.contentWindow) return;
      if (event.data.type === 'tplane:runtime-child-ready') frame.contentWindow.postMessage({
        type: 'tplane:runtime-configure', version: 2, nonce: event.data.nonce, generation: 1,
        target: { kind: 'ag-ui', endpoint: 'http://127.0.0.1:4610/developer-agent' }
      }, event.origin);
      if (event.data.type === 'tplane:runtime-configured') frame.contentWindow.postMessage({
        type: 'tplane:runtime-check', version: 1, nonce: 'parent-health', capability: 'interrupts'
      }, event.origin);
      if (event.data.type === 'tplane:runtime-ready' && event.data.nonce === 'parent-health') document.getElementById('state').textContent = 'Ready';
    });</script><iframe id="pilot" title="React preview" style="width:100%;height:700px" src="http://127.0.0.1:4610/ag-ui/interrupts/react/"></iframe></body></html>`);
  await expect(page.locator('#state')).toHaveText('Ready');
  const frame = page.frameLocator('#pilot');
  await frame.getByRole('button', { name: 'About this example' }).click();
  await expect(
    frame.getByRole('region', { name: 'Runtime connection' })
  ).toContainText('Developer runtime');
  await page.keyboard.press('Escape');
  await expect(frame.getByRole('dialog')).toBeHidden();
  await frame
    .getByLabel('Message', { exact: true })
    .fill('Fictional developer refund');
  await frame.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(frame.getByRole('status')).toHaveText('Awaiting your decision.');
  await frame
    .getByRole('button', { name: "Don't refund", exact: true })
    .click();
  await expect(frame.getByRole('status')).toHaveText(
    'Refund decision complete.'
  );
  const wire: Wire[] = await (await request.get('/__requests')).json();
  expect(wire).toHaveLength(2);
  expect(
    wire.every(
      (entry) => entry.path === '/developer-agent' && entry.method === 'POST'
    )
  ).toBe(true);
  expect(wire[0].body.threadId).toBe(wire[1].body.threadId);
  await expect(frame.locator('body')).not.toContainText('/developer-agent');
});
for (const action of ['Issue refund', 'Edit and approve', "Don't refund"]) {
  test(`installed SDK executes an exact native ${action} and keeps the confirmed conversation`, async ({
    page,
    request,
  }) => {
    await page.goto('/ag-ui/interrupts/react/');
    expect(await (await request.get('/__requests')).json()).toEqual([]);
    await send(page, '  Fictional refund  ');
    await expect(page.getByRole('status')).toHaveText(
      'Awaiting your decision.'
    );
    await expect(conversation(page).locator('li')).toHaveCount(2);
    await expect(page.getByLabel('Message', { exact: true })).toBeDisabled();
    if (action === 'Edit and approve')
      await page
        .getByRole('spinbutton', { name: 'Edited amount (USD)' })
        .fill('20');
    // The pending approval sits at the end of the transcript.
    await expect(
      conversation(page).getByRole('button', { name: action, exact: true })
    ).toBeVisible();
    await page.getByRole('button', { name: action, exact: true }).click();
    await expect(page.getByRole('status')).toHaveText(
      'Refund decision complete.'
    );
    await expect(conversation(page).locator('li')).toHaveCount(3);
    // The answered approval leaves a one-line record, and focus returns to the composer.
    await expect(conversation(page).locator('.tp-approval-record')).toHaveText(
      action === "Don't refund"
        ? /Declined: Issue refund/
        : /Approved: Issue refund/
    );
    await expect(page.getByLabel('Message', { exact: true })).toBeFocused();
    await expect(conversation(page)).toContainText(
      action === "Don't refund"
        ? 'Refund cancelled'
        : action === 'Edit and approve'
        ? '$20.00'
        : '$25.00'
    );
    const before: Wire[] = await (await request.get('/__requests')).json();
    expect(before).toHaveLength(2);
    for (const entry of before) {
      expect(entry.path).toBe('/ag-ui/interrupts/agent/native');
      expect(entry.method).toBe('POST');
      expect(entry.body.protocolVersion).toBe('1.0');
      expect(entry.body.tools).toEqual([]);
      expect(entry.body.context).toEqual([]);
      expect(entry.body.forwardedProps).toEqual({});
    }
    expect(before[0].body.messages.map((message) => message.content)).toEqual([
      '  Fictional refund  ',
    ]);
    expect(before[1].body.messages.map((message) => message.content)).toEqual([
      '  Fictional refund  ',
      'Draft ready.',
    ]);
    // The real graph's interrupt id, as its draft run reported it.
    const [draft] = await (await request.get('/__captures')).json();
    const pause = draft.events.find((event: { type: string }) => event.type === 'RUN_FINISHED').outcome.interrupts[0];
    expect(before[1].body.resume).toEqual([
      {
        interruptId: pause.id,
        status: 'resolved',
        payload:
          action === "Don't refund"
            ? { approved: false }
            : action === 'Edit and approve'
            ? { approved: true, amount: 20 }
            : { approved: true },
      },
    ]);
    expect(before[0].body.threadId).toBe(before[1].body.threadId);
    expect(before[0].body.runId).not.toBe(before[1].body.runId);
    await send(page, 'Second refund');
    await expect(page.getByRole('status')).toHaveText(
      'Awaiting your decision.'
    );
    await expect(conversation(page).locator('li')).toHaveCount(5);
    const continued: Wire[] = await (await request.get('/__requests')).json();
    expect(continued[2].body.threadId).toBe(before[0].body.threadId);
    expect(continued[2].body.messages).toHaveLength(4);
    expect(
      new Set(continued[2].body.messages.map((message) => message.id)).size
    ).toBe(4);
    await page.getByRole('button', { name: 'New conversation' }).click();
    await expect(conversation(page).locator('li')).toHaveCount(0);
    await expect(conversation(page).locator('.tp-approval-record')).toHaveCount(
      0
    );
    await expect(
      page.getByRole('heading', { name: 'Refund approval' })
    ).toHaveCount(0);
    expect(await (await request.get('/__requests')).json()).toEqual(continued);
    await send(page, 'Fresh refund');
    await expect(page.getByRole('status')).toHaveText(
      'Awaiting your decision.'
    );
    const fresh: Wire[] = await (await request.get('/__requests')).json();
    expect(fresh[3].body.threadId).not.toBe(before[0].body.threadId);
    expect(fresh[3].body.messages).toHaveLength(1);
    expect(new Set(fresh.map((entry) => entry.body.runId)).size).toBe(4);
  });
}
test('editing a sent message replaces its turn and approval record here and on the server, and the next message continues from it', async ({
  page,
  request,
}) => {
  await page.goto('/ag-ui/interrupts/react/');
  const rows = conversation(page).locator('li');
  const records = conversation(page).locator('.tp-approval-record');
  const edits = conversation(page).getByRole('button', { name: 'Edit message' });
  const decide = async (name: string) => {
    await expect(page.getByRole('status')).toHaveText('Awaiting your decision.');
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Refund decision complete.');
  };
  await send(page, 'Alpha refund');
  await expect(page.getByRole('status')).toHaveText('Awaiting your decision.');
  // A pending approval admits no edit.
  await expect(edits).toBeDisabled();
  await decide('Issue refund');
  await send(page, 'Beta refund');
  await decide("Don't refund");
  await expect(rows).toHaveText([
    /Alpha refund/,
    /Draft ready\..*Approved: Issue refund/,
    /\$25\.00/,
    /Beta refund/,
    /Draft ready\..*Declined: Issue refund/,
    /Refund cancelled/,
  ]);
  await expect(edits).toHaveCount(2);

  await edits.first().click();
  const editor = conversation(page).getByRole('textbox', { name: 'Message text' });
  await expect(editor).toHaveValue('Alpha refund');
  await expect(conversation(page)).toContainText('Later messages will be removed.');
  await editor.fill('Gamma refund');
  await editor.press('ControlOrMeta+Enter');

  // The edited request pauses for its own approval. An edit that was appended
  // would leave both earlier turns and their records above it.
  await expect(page.getByRole('status')).toHaveText('Awaiting your decision.');
  await expect(rows).toHaveText([/Gamma refund/, /Draft ready\./]);
  await expect(records).toHaveCount(0);
  await expect(conversation(page)).not.toContainText('Alpha');
  await expect(conversation(page)).not.toContainText('Beta');
  await expect(conversation(page)).not.toContainText('Refund cancelled');
  await expect(page.getByRole('heading', { name: 'Refund approval' })).toHaveCount(1);
  await expect(edits).toBeDisabled();
  const wire: Wire[] = await (await request.get('/__requests')).json();
  expect(wire).toHaveLength(5);
  expect(wire[4].body.threadId).toBe(wire[0].body.threadId);
  expect(wire[4].body.resume).toBeUndefined();
  expect(wire[4].body.messages.map((message) => [message.role, message.content])).toEqual([
    ['user', 'Gamma refund'],
  ]);
  // What the model was asked: the edited message alone.
  const journal: { body: { messages?: { role: string; content: string }[] } }[] =
    await (await request.get('/__model-requests')).json();
  expect(
    journal.at(-1)?.body.messages?.filter((message) => message.role !== 'system')
      .map((message) => [message.role, message.content]),
  ).toEqual([['user', 'Gamma refund']]);

  // The decision answers the edited turn's pause, not a replaced one.
  const captures = await (await request.get('/__captures')).json();
  const pause = captures.at(-1).events.find((event: { type: string }) => event.type === 'RUN_FINISHED').outcome.interrupts[0];
  await page.getByRole('spinbutton', { name: 'Edited amount (USD)' }).fill('20');
  await decide('Edit and approve');
  await expect(rows).toHaveText([/Gamma refund/, /Draft ready\..*Approved: Issue refund/, /\$20\.00/]);
  await expect(records).toHaveCount(1);
  const resumed: Wire[] = await (await request.get('/__requests')).json();
  expect(resumed).toHaveLength(6);
  expect(resumed[5].body.resume).toEqual([
    { interruptId: pause.id, status: 'resolved', payload: { approved: true, amount: 20 } },
  ]);
  expect(resumed[5].body.messages.map((message) => message.content)).toEqual([
    'Gamma refund',
    'Draft ready.',
  ]);

  await send(page, 'Delta refund');
  await expect(page.getByRole('status')).toHaveText('Awaiting your decision.');
  await expect(rows).toHaveText([
    /Gamma refund/,
    /Draft ready\./,
    /\$20\.00/,
    /Delta refund/,
    /Draft ready\./,
  ]);
  await expect(records).toHaveCount(1);
  const after: Wire[] = await (await request.get('/__requests')).json();
  expect(after).toHaveLength(7);
  expect(after[6].body.threadId).toBe(wire[0].body.threadId);
  expect(after[6].body.messages.map((message) => message.content)).toEqual([
    'Gamma refund',
    'Draft ready.',
    expect.stringContaining('$20.00'),
    'Delta refund',
  ]);
});
