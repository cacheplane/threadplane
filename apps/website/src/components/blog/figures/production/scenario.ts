/**
 * Every value the production patterns post's figures show.
 *
 * Figure 1 steps through one AG-UI run of the backup cleanup in
 * `examples/ag-ui`, using that example's prompt and its recorded
 * `request_approval` call, and shows what the agent's signals hold after each
 * event. Figure 2 shows how the session reports seven ways a run can end
 * badly. `scenario.spec.ts` replays both through the real
 * `@threadplane/ag-ui` session and compares every field shown here.
 *
 * The event list is abbreviated to the events that change those signals.
 */

/** The prompt `examples/ag-ui/angular/e2e/interrupt-approval.spec.ts` sends. */
const prompt =
  'I want to clean up old database backups older than 90 days. Walk me through what you would delete, and call request_approval before doing anything destructive so I can review your plan.';

/** The reason the example's recorded fixture passes to request_approval. */
const reason =
  'Requesting approval to delete database backups older than 90 days across configured storage locations. Planned actions: 1) inventory existing backups (S3/GCS/Azure/local/RDS/EBS/manual snapshots/backup DB table), 2) run dry-run listing of items matching backup patterns older than 90 days for your review, 3) after final confirmation, delete the identified objects/snapshots (or move to quarantine/archive) and record audit logs. Please approve or deny; describe any exclusions or storage locations to omit.';

export interface RunStep {
  id: string;
  /** The event, as a short line. */
  event: string;
  /** What the agent's signals hold after it. */
  status: 'idle' | 'running';
  messages: string;
  toolCalls: string;
  interrupts: string;
  /** What a screen built on those signals would show. */
  screen: string;
}

export const productionScenario = {
  prompt,
  reason,
  toolName: 'request_approval',
  steps: [
    {
      id: 'submit',
      event: 'agent.submit(prompt)',
      status: 'running',
      messages: 'user',
      toolCalls: 'none',
      interrupts: 'none',
      screen: 'Your message, and a stop button.',
    },
    {
      id: 'started',
      event: 'RUN_STARTED',
      status: 'running',
      messages: 'user',
      toolCalls: 'none',
      interrupts: 'none',
      screen: 'Nothing new. The run was already running.',
    },
    {
      id: 'tool-start',
      event: 'TOOL_CALL_START · request_approval',
      status: 'running',
      messages: 'user',
      toolCalls: 'none yet (streaming)',
      interrupts: 'none',
      screen: 'A card for the tool call, filling in as its arguments arrive.',
    },
    {
      id: 'tool-args',
      event: 'TOOL_CALL_ARGS · {"reason": "Requesting approval to delete…"}',
      status: 'running',
      messages: 'user, assistant',
      toolCalls: 'request_approval · running',
      interrupts: 'none',
      screen: 'The tool call, with the plan the agent wants approved.',
    },
    {
      id: 'tool-end',
      event: 'TOOL_CALL_END',
      status: 'running',
      messages: 'user, assistant',
      toolCalls: 'request_approval · running',
      interrupts: 'none',
      screen: 'No change. The arguments were already complete.',
    },
    {
      id: 'interrupt',
      event: 'CUSTOM · on_interrupt',
      status: 'running',
      messages: 'user, assistant',
      toolCalls: 'request_approval · running',
      interrupts: '1 · input blocked for a decision',
      screen: 'An approval card. The composer waits for your answer.',
    },
    {
      id: 'finished',
      event: 'RUN_FINISHED',
      status: 'idle',
      messages: 'user, assistant',
      toolCalls: 'request_approval · pending',
      interrupts: '1 · input blocked for a decision',
      screen: 'Still the approval card. The spinner is gone, but the work isn’t done.',
    },
  ] satisfies RunStep[],
  /** What `agent.submit()` resolves with when the run pauses. */
  outcome: 'paused',
  failures: [
    {
      id: 'run-error',
      label: 'The backend reports an error',
      outcome: 'error',
      kind: 'server',
      message: 'Model provider timed out.',
      detail: null,
      retryable: true,
      recovery: 'retry',
      kept: 'Your message',
      offer: 'The message and a Retry response button',
    },
    {
      id: 'dropped-early',
      label: 'The stream closes before any event',
      outcome: 'interrupted',
      kind: 'interrupted',
      message: 'The response was interrupted before it started. Try again.',
      detail: null,
      retryable: true,
      recovery: 'retry',
      kept: 'Your message',
      offer: 'The message and a Retry response button',
    },
    {
      id: 'dropped-mid',
      label: 'The stream closes mid-reply',
      outcome: 'interrupted',
      kind: 'interrupted',
      message: 'The connection dropped. We could not confirm whether the request completed.',
      detail: 'Trying again could repeat it.',
      retryable: false,
      recovery: 'none',
      kept: 'Your message and the partial reply',
      offer: 'The message and its detail, with no button',
    },
    {
      id: 'auth',
      label: 'The server answers 401',
      outcome: 'error',
      kind: 'auth',
      message: 'Authentication failed. Check your credentials.',
      detail: null,
      retryable: false,
      recovery: 'none',
      kept: 'Your message',
      offer: 'The message, with no button',
    },
    {
      id: 'server-500',
      label: 'The server answers 500',
      outcome: 'error',
      kind: 'server',
      message: 'The agent request failed.',
      detail: null,
      retryable: false,
      recovery: 'none',
      kept: 'Your message',
      offer: 'The message, with no button',
    },
    {
      id: 'unreachable',
      label: 'The server can’t be reached',
      outcome: 'error',
      kind: 'connection',
      message: "Can't reach the server. Check your connection and try again.",
      detail: null,
      retryable: false,
      recovery: 'none',
      kept: 'Your message',
      offer: 'The message, with no button',
    },
    {
      id: 'stop',
      label: 'You press Stop',
      outcome: 'aborted',
      kind: null,
      message: null,
      detail: null,
      retryable: null,
      recovery: null,
      kept: 'Your message and the partial reply',
      offer: 'Nothing. A stop isn’t an error.',
    },
  ],
  /** The partial reply in the two failures that keep one. */
  partial: 'I found three backups',
} as const;

export type ProductionScenario = typeof productionScenario;
export type Failure = ProductionScenario['failures'][number];
