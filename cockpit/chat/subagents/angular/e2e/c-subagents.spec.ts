import { test, expect } from '@playwright/test';
import { submitAndWaitForResponse } from '@threadplane-internal/e2e-harness';

const PROMPT = 'Plan a trip from LAX to JFK';

test('c-subagents: orchestrator dispatches task subagents, summary surfaces in bubble', async ({
  page,
}) => {
  const bubble = await submitAndWaitForResponse(page, PROMPT);

  // The orchestrator dispatches `task` subagents, each a real LangGraph
  // subgraph. With subagentToolNames:['task'] the SubagentTracker registers
  // them (from the subagent_type arg) and matches the child subgraph's
  // tools:<id> namespace, so agent.subagents() populates and each dispatch
  // renders inline AS a <chat-subagent-card> (replacing the generic chip).
  // The card PERSISTS after completion (collapsed), so it's stable to assert
  // while the orchestrator finishes its summary.
  await expect(page.locator('chat-subagent-card').first()).toBeVisible({ timeout: 30_000 });

  // One card per subagent dispatched (research/booking/itinerary), no
  // duplicates — the orchestrator calls task three times in order.
  await expect(page.locator('chat-subagent-card')).toHaveCount(3);

  // The cards themselves mention the trip, so wait for the recorded summary.
  await expect(bubble).toContainText('Trip plan ready', { useInnerText: true });
});
