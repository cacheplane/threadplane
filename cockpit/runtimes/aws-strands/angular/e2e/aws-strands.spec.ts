import { test, expect, type Page } from '@playwright/test';
import { submitAndWaitForResponse } from '@threadplane-internal/e2e-harness';

function agentRequests(page: Page) {
  const posts: {
    threadId: string;
    runId: string;
    resume?: { interruptId: string; status: string; payload: { approved: boolean } }[];
  }[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/agent')
      posts.push(request.postDataJSON());
  });
  return posts;
}

// Second proof outside unit tests that the neutral Agent contract's
// interrupt path works against a genuinely non-LangGraph AG-UI backend: the
// AWS Strands bridge signals interrupts via the protocol-standard
// RUN_FINISHED outcome (never CUSTOM on_interrupt), and resume goes out as
// the top-level `resume` entry array keyed by interruptId.
test.describe('cockpit runtimes/aws-strands: meeting booking approval', () => {
  test('approval card displays the pending book_meeting call', async ({ page }) => {
    await page.goto('/');
    await page.getByText('Book the Q3 roadmap review').click();
    const panel = page.locator('.chat-approval-card--inline');
    await expect(panel).toBeVisible({ timeout: 30_000 });
    await expect(panel).toContainText('Booking approval required');
    await expect(panel).toContainText('Q3 roadmap review');
    await expect(panel).toContainText('Tuesday 10:00');
    await expect(page.getByRole('region', { name: 'Booking receipt' })).toHaveCount(0);
  });

  test('shared state panel snapshots availability and the pending booking', async ({ page }) => {
    await page.goto('/');
    await page.getByText('Book the Q3 roadmap review').click();
    const panel = page.getByTestId('schedule-state');
    // From check_availability's state_from_result snapshot.
    await expect(panel).toContainText('Tuesday', { timeout: 30_000 });
    await expect(panel).toContainText('10:00');
    // From book_meeting's state_from_args snapshot (fires before the interrupt).
    await expect(panel.getByTestId('booking-state')).toContainText('pending', { timeout: 30_000 });
  });

  test('Approve resumes the run and the meeting is booked', async ({ page }) => {
    const posts = agentRequests(page);
    await page.goto('/');
    await page.getByText('Book the Q3 roadmap review').click();
    const panel = page.locator('.chat-approval-card--inline');
    await expect(panel).toBeVisible({ timeout: 30_000 });
    await panel.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByText(/is booked for Tuesday 10:00/i)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.example-submission-status')).toHaveText('Meeting booked.');
    // book_meeting's state_from_result snapshot replaces the pending one.
    await expect(page.getByTestId('booking-state')).toContainText('booked', { timeout: 30_000 });
    const receipt = page.getByRole('region', { name: 'Booking receipt' });
    await expect(receipt).toBeVisible();
    await expect(receipt.locator('dd')).toHaveText([
      'booked', 'Q3 roadmap review', 'Tuesday 10:00', /\S+/, /^demo-\S+/,
    ]);
    const fields = await receipt.locator('dd').allTextContents();
    expect(fields[4]).toBe('demo-' + fields[3]);
    await expect(page.getByRole('button', { name: 'Edit message' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Regenerate response' })).toHaveCount(0);
    expect(posts).toHaveLength(2);
    expect(posts[1].threadId).toBe(posts[0].threadId);
    expect(posts[1].runId).not.toBe(posts[0].runId);
    expect(posts[1].resume).toEqual([
      { interruptId: expect.any(String), status: 'resolved', payload: { approved: true } },
    ]);
  });
  test('Cancel sends an explicit decline and verifies its receipt', async ({ page }) => {
    const posts = agentRequests(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const input = page.getByRole('textbox', { name: 'Type a message' });
    await input.fill('Book a Q3 roadmap review meeting with the platform team on Tuesday. [scenario:batch]');
    await input.press('Enter');
    const cancel = page.locator('.chat-approval-card--inline').getByRole('button', { name: 'Cancel' });
    await cancel.press('Enter');
    await expect(page.locator('.example-submission-status')).toHaveText('Meeting declined.');
    await page.getByRole('button', { name: 'Schedule', exact: true }).click();
    await expect(page.getByTestId('booking-state')).toContainText('declined');
    const receipt = page.getByRole('region', { name: 'Booking receipt' });
    await expect(receipt).toBeVisible();
    await expect(receipt.locator('dd')).toHaveText([
      'declined', 'Q3 roadmap review', 'Tuesday 10:00', /\S+/, 'None',
    ]);
    expect(await receipt.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(posts).toHaveLength(2);
    expect(posts[1].resume).toEqual([
      { interruptId: expect.any(String), status: 'resolved', payload: { approved: false } },
    ]);
  });

  for (const interruption of ['stop', 'error'] as const) {
    test(`a new booking retains the prior chat after ${interruption}`, async ({ page }) => {
      const posts = agentRequests(page);
      let release!: () => void;
      const held = new Promise<void>(resolve => { release = resolve; });
      await page.route('**/agent', async route => {
        if (interruption === 'stop') await held;
        await route.fulfill({
          contentType: 'text/event-stream',
          body: 'data: {"type":"RUN_ERROR","message":"Busy"}\\n\\n',
        });
      }, { times: 1 });
      await page.goto('/');
      const input = page.getByRole('textbox', { name: 'Type a message' });
      await input.fill('Check availability first');
      await input.press('Enter');
      try {
        await expect.poll(() => posts.length).toBe(1);
        if (interruption === 'stop')
          await page.getByRole('button', { name: 'Stop generating' }).click();
        await expect(page.locator('.example-submission-status')).toHaveText(
          interruption === 'stop' ? 'Ready.' : 'Response failed.'
        );
      } finally {
        release();
      }
      await input.fill('Book a Q3 roadmap review meeting with the platform team on Tuesday. [scenario:batch]');
      await input.press('Enter');
      await expect(page.locator('.chat-approval-card--inline')).toBeVisible({ timeout: 15000 });
      await page.getByRole('button', { name: 'Approve', exact: true }).click();
      await expect(page.locator('.example-submission-status')).toHaveText('Meeting booked.');
      expect(posts).toHaveLength(3);
      expect(posts.every(post => post.threadId === posts[0].threadId)).toBe(true);
    });
  }

  test('a different slot in the interrupt cannot authorize the tool call', async ({ page }) => {
    const posts = agentRequests(page);
    await page.route('**/agent', async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace(/^data: *(\{.*\})\s*$/gm, (line, json) => {
        const event = JSON.parse(json);
        if (event.type !== 'RUN_FINISHED' || event.outcome?.type !== 'interrupt') return line;
        event.outcome.interrupts[0].metadata.reason.slot = 'Tuesday 15:00';
        return line.replace(json, JSON.stringify(event));
      });
      return route.fulfill({ response, body });
    });
    await page.goto('/');
    await page.getByText('Book the Q3 roadmap review').click();
    await expect(page.locator('.example-submission-status')).toContainText('Unable to verify');
    await expect(page.locator('.chat-approval-card--inline')).toHaveCount(0);
    expect(posts).toHaveLength(1);
  });

  for (const fault of ['refused', 'lost', 'wrong receipt'] as const) {
    test(`a ${fault} reply locks the decision and cannot be retried`, async ({ page }) => {
      const posts = agentRequests(page);
      let changed = false;
      await page.route('**/agent', async route => {
        if (!route.request().postDataJSON().resume?.length) return route.continue();
        if (fault === 'refused') {
          // Before RUN_STARTED the native session permits retrying this answer.
          return route.fulfill({
            contentType: 'text/event-stream',
            body: 'data: {"type":"RUN_ERROR","message":"Busy"}\n\n',
          });
        }
        const response = await route.fetch();
        if (fault === 'lost') return route.abort();
        // Preserve the successful terminal and the server's booked snapshot.
        const body = (await response.text()).replace(/^data: *(\{.*\})\s*$/gm, (line, json) => {
          const event = JSON.parse(json);
          if (event.type !== 'TOOL_CALL_RESULT' || !event.content.includes('decisionId')) return line;
          changed = true;
          event.content = JSON.stringify({ ...JSON.parse(event.content), decisionId: 'another-call' });
          return line.replace(json, JSON.stringify(event));
        });
        return route.fulfill({ response, body });
      });
      await page.goto('/');
      await page.getByText('Book the Q3 roadmap review').click();
      await page.getByRole('button', { name: 'Approve', exact: true }).click();
      await expect(page.locator('.example-submission-status')).toContainText('Outcome unknown.');
      if (fault === 'wrong receipt') {
        expect(changed).toBe(true);
        await expect(page.getByTestId('booking-state')).toContainText('booked');
      }
      await expect(page.getByRole('region', { name: 'Booking receipt' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Retry response' })).toHaveCount(0);
      await expect(page.locator('.chat-approval-card--inline')).toHaveCount(0);
      const input = page.getByRole('textbox', { name: 'Type a message' });
      await input.fill('Do not send this');
      await input.press('Enter');
      await expect(page.getByRole('button', { name: 'Send message' })).toBeDisabled();
      expect(posts).toHaveLength(2);
      await page.getByRole('button', { name: 'New conversation' }).click();
      await expect(input).toHaveValue('');
      await page.getByText('Book the Q3 roadmap review').click();
      await expect(page.locator('.chat-approval-card--inline')).toBeVisible();
      expect(posts).toHaveLength(3);
      expect(posts[2].threadId).not.toBe(posts[0].threadId);
      expect(posts[2].resume?.length ?? 0).toBe(0);
    });
  }

  test('a second click and a thread switch cannot reuse a pending answer', async ({ page }) => {
    const posts = agentRequests(page);
    let answered = false;
    let release!: () => void;
    const delayed = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/agent', async route => {
      if (!route.request().postDataJSON().resume?.length) return route.continue();
      const response = await route.fetch();
      answered = true;
      await delayed;
      await route.fulfill({ response });
    });
    await page.goto('/');
    await page.getByText('Book the Q3 roadmap review').click();
    try {
      await page.getByRole('button', { name: 'Approve', exact: true }).evaluate(button => {
        (button as HTMLButtonElement).click();
        (button as HTMLButtonElement).click();
      });
      await expect.poll(() => answered).toBe(true);
      expect(posts).toHaveLength(2);
      await page.getByRole('button', { name: 'New conversation' }).click();
      await expect(page.getByText('Book the Q3 roadmap review')).toBeVisible();
    } finally {
      release();
    }
    await page.getByText('Book the Q3 roadmap review').click();
    await expect(page.locator('.chat-approval-card--inline')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Booking receipt' })).toHaveCount(0);
    expect(posts).toHaveLength(3);
    expect(posts.filter(post => post.resume?.length)).toHaveLength(1);
  });
});

// Delegation over the same non-LangGraph bridge: the orchestrator's
// `research_availability` async-generator tool re-yields the specialist's
// stream, and the per-tool ToolBehavior handler (src/subagent_emitter.py)
// translates it into SUBAGENT_STARTED / attributed TEXT_MESSAGE_* /
// SUBAGENT_FINISHED wire events. The @threadplane/ag-ui session keys the
// subagent to its spawning toolCallId, so <chat-tool-calls> renders the
// delegation inline as a <chat-subagent-card> instead of a tool-call chip.
test.describe('cockpit runtimes/aws-strands: subagent delegation', () => {
  test('rt-strands: delegated availability research renders a streaming subagent card', async ({ page }) => {
    const bubble = await submitAndWaitForResponse(
      page,
      'Find a slot for Ada and Grace next week — research their availability first',
    );
    await expect(page.locator('chat-subagent-card')).toHaveCount(1);
    await expect(page.locator('chat-subagent-card')).toContainText('availability_researcher');
    await expect(bubble).toContainText(/slot|available/i);
  });
});
