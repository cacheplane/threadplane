import { expect, test } from '@playwright/test';
import { sendPromptAndWait, sendTurnAndWait } from './test-helpers';

for (const scenario of [
  {
    tool: 'request_approval',
    prompt: 'Review which archives need approval before cleanup. Ask me before making changes.',
    answer: "I haven't requested approval",
  },
  {
    tool: 'research',
    prompt: 'Ask the research assistant to summarize the history of web components.',
    answer: "I couldn't delegate that request",
  },
]) {
  test(`plain reply without ${scenario.tool} leaves the thread usable @drift`, async ({ page }) => {
    const reply = await sendPromptAndWait(page, scenario.prompt);
    await expect(reply).toContainText(scenario.answer);
    const panels = page.locator('chat-interrupt-panel, chat-subagent-card, chat-tool-call-card');
    await expect(panels).toHaveCount(0);

    await sendTurnAndWait(page, 'say hi briefly', 2);
    const replies = page.locator('chat-message[data-role="assistant"][data-streaming="false"]');
    await expect(replies).toHaveCount(2);
    await expect(replies.last()).toContainText(/hi/i);
    await expect(panels).toHaveCount(0);
  });
}
