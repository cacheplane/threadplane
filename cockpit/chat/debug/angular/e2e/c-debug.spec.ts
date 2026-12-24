import { test, expect, type Locator, type Page } from '@playwright/test';
import { submitAndWaitForResponse } from '@threadplane-internal/e2e-harness';

const PROMPT = 'What is a jet bridge?';

/**
 * The checkpoint rows the c-debug pipeline writes, newest first.
 *
 * Every label is structural, not model prose: `toDebugCheckpoint` reads
 * `state.next[0]` off each LangGraph checkpoint, so the list is exactly the
 * graph's wiring (`__start__` → generate → process → summarize →
 * generate_title) read backwards, plus the terminal checkpoint whose `next`
 * is empty and therefore falls back to the positional `Step 1` label.
 *
 * Asserting the whole list rather than a count is deliberate. The row set IS
 * what this capability exists to demonstrate, so a node added to or dropped
 * from the pipeline should fail here and be re-stated, not silently pass.
 */
const EXPECTED_CHECKPOINT_ROWS = [
  'Step 1',
  'generate_title',
  'summarize',
  'process',
  'generate',
  '__start__',
];

const openDock = (page: Page) =>
  page.getByRole('button', { name: /open chat devtools/i }).click();

async function bounds(locator: Locator) {
  const rect = await locator.boundingBox();
  if (!rect) throw new Error(`Expected ${locator} to be visible`);
  return rect;
}

for (const width of [1280, 844, 390]) {
  test(`c-debug: the composer stays usable beside every dock at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    const panel = page.getByRole('region', { name: 'Chat devtools' });
    const handle = panel.getByRole('separator');
    const composer = page.getByRole('textbox', { name: 'Type a message' });
    const send = page.getByRole('button', { name: 'Send message' });
    const headerAction = page.getByRole('button', { name: 'New conversation' });
    const title = page.getByRole('heading', { name: 'Chat debug', exact: true });
    const status = page.getByText('Ready.', { exact: true });
    const about = page.getByRole('button', { name: 'About this example' });
    const prompt = page.getByRole('button', { name: PROMPT, exact: true });
    await prompt.click();
    await expect(composer).toHaveValue(PROMPT);
    await expect(composer).toBeFocused();
    await composer.fill('My existing draft');
    await prompt.click();
    await expect(composer).toHaveValue('My existing draft');
    await composer.clear();
    await headerAction.click({ trial: true });
    const original = await composer.boundingBox();
    await openDock(page);
    await composer.fill('Draft');
    let sideWidth: number | undefined;
    for (const dock of ['right', 'left', 'bottom'] as const) {
      const button = panel.getByRole('button', { name: 'Dock ' + dock });
      await button.click();
      const checkLayout = async () => {
        await expect.poll(async () => {
          const box = await panel.boundingBox();
          if (!box) return false;
          for (const control of [title, composer, send, headerAction, status, about]) {
            const rect = await control.boundingBox();
            if (!rect || rect.width <= 0 || rect.x < -1 || rect.x + rect.width > width + 1) return false;
            if (dock === 'bottom' ? rect.y + rect.height > box.y + 1
              : dock === 'left' ? rect.x < box.x + box.width - 1
              : rect.x + rect.width > box.x + 1) return false;
          }
          return true;
        }).toBe(true);
        await expect.poll(() => title.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
        await expect.poll(async () => {
          const footer = await bounds(status);
          const header = await bounds(about);
          return header.y + header.height <= footer.y && footer.y + footer.height <= 801;
        }).toBe(true);
        await send.click({ trial: true });
        await composer.click();
        await expect(panel).toBeVisible();
        await expect(button).toHaveAttribute('aria-pressed', 'true');
      };
      await checkLayout();
      const axis = dock === 'bottom' ? 'height' : 'width';
      const before = (await bounds(panel))[axis];
      if (dock === 'left') expect(before).toBe(sideWidth);
      await handle.press(dock === 'bottom' ? 'ArrowUp' : dock === 'left' ? 'ArrowLeft' : 'ArrowRight');
      // At phone widths the 50vw cap takes precedence over the 300px minimum.
      if (width >= 600 || dock === 'bottom') {
        await expect.poll(async () => (await bounds(panel))[axis]).not.toBe(before);
      }
      await checkLayout();
      if (dock === 'right') sideWidth = (await bounds(panel)).width;
      if (dock === 'bottom') {
        const grip = await bounds(handle);
        await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
        await page.mouse.down();
        await page.mouse.move(width / 2, 50, { steps: 6 });
        await page.mouse.up();
        await expect.poll(async () => (await bounds(panel)).height).toBe(480);
        await checkLayout();
      }
    }
    await expect(composer).toHaveValue('Draft');
    await composer.clear();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect.poll(() => composer.boundingBox()).toEqual(original);
  });
}

test('c-debug: the Timeline tab shows its empty state before any run', async ({ page }) => {
  await page.goto('/');
  await openDock(page);

  // The dock opens on the Timeline tab. With no run on the thread there is
  // nothing to inspect, and this is the state the demo was stuck in for as
  // long as it mounted <chat-debug> with no composer beside it.
  await expect(page.locator('chat-debug-timeline-inspector')).toBeVisible();
  await expect(page.getByText('No checkpoints yet.')).toBeVisible();
  await expect(page.locator('chat-debug-checkpoint-card')).toHaveCount(0);
});

test('c-debug: a run through the composer fills the Timeline tab', async ({ page }) => {
  // Sending through <chat>'s composer is the whole point of the pairing:
  // the chat produces the run, the dock inspects it.
  await submitAndWaitForResponse(page, PROMPT);
  await openDock(page);

  const cards = page.locator('chat-debug-checkpoint-card');
  await expect(cards.first()).toBeVisible({ timeout: 30_000 });
  await expect(cards).toHaveCount(EXPECTED_CHECKPOINT_ROWS.length);
  expect((await cards.allTextContents()).map((t) => t.trim())).toEqual(
    EXPECTED_CHECKPOINT_ROWS,
  );
  await expect(page.getByText('No checkpoints yet.')).toHaveCount(0);
});

test('c-debug: selecting a checkpoint diffs that step of the run', async ({ page }) => {
  await submitAndWaitForResponse(page, PROMPT);
  await openDock(page);

  const cards = page.locator('chat-debug-checkpoint-card');
  await expect(cards.first()).toBeVisible({ timeout: 30_000 });
  await cards.first().click();

  // The newest checkpoint has no predecessor in the list, so its diff is the
  // whole of that checkpoint's values added at once. `messages` is the only
  // key on this graph's MessagesState, and it is read from the checkpoint the
  // server persisted — so a diff naming it proves the panel is rendering real
  // run state rather than a placeholder.
  const diff = page.locator('chat-debug-state-diff');
  await expect(diff).toBeVisible();
  await expect(diff).toContainText('+ messages');
});

test('c-debug: the State tab swaps in the live state inspector', async ({ page }) => {
  await submitAndWaitForResponse(page, PROMPT);
  await openDock(page);
  await expect(page.locator('chat-debug-checkpoint-card').first()).toBeVisible({
    timeout: 30_000,
  });

  await page.getByRole('tab', { name: 'State' }).click();

  const stateTab = page.locator('chat-debug-state-tab');
  await expect(stateTab).toBeVisible();
  await expect(stateTab).toContainText('Current state');
  // The tab owns the panel body — the timeline is torn down, not stacked.
  await expect(page.locator('chat-debug-checkpoint-card')).toHaveCount(0);
  // `agent.state()` is the LangGraph values bag with `messages` projected out
  // into the transcript. This graph's DebugState also carries `analysis`, the
  // metrics the `process` node computes, so the inspector has real run state
  // to print — that is what makes this tab worth opening.
  const inspector = stateTab.locator('chat-debug-state-inspector pre');
  await expect(inspector).toContainText('analysis');
  await expect(inspector).toContainText('characters');
  await expect(inspector).toContainText('words');
});
