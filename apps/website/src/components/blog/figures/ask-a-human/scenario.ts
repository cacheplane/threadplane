/**
 * Every value the "When should an agent stop and ask a human?" figures show.
 *
 * The backup cleanup is the chat demo's real one
 * (`examples/chat/python/src/backups.py`), and the conversation is its
 * recording (`examples/chat/angular/public/hero-replay.json`).
 * `scenario.spec.ts` checks every string here against those files, against
 * the frameworks' example files, and against the post.
 *
 * Copy is spelled out as whole literals so the public-copy scan can read it.
 * A span in backticks renders as code (see `inline-code.tsx`).
 */

export interface Backup {
  readonly id: string;
  readonly created: string;
  readonly sizeGb: number;
  readonly retain?: true;
}

/** The demo's inventory, newest first, as `_SEED` lists it. */
const inventory: readonly Backup[] = [
  { id: 'bk-2026-08-30-prod', created: '2026-08-30', sizeGb: 41.2 },
  { id: 'bk-2026-08-16-prod', created: '2026-08-16', sizeGb: 40.7 },
  { id: 'bk-2026-07-05-prod', created: '2026-07-05', sizeGb: 39.1 },
  { id: 'bk-2026-05-28-prod', created: '2026-05-28', sizeGb: 37.8 },
  { id: 'bk-2026-04-30-prod', created: '2026-04-30', sizeGb: 36.4 },
  { id: 'bk-2026-03-15-prod', created: '2026-03-15', sizeGb: 35.0, retain: true },
  { id: 'bk-2026-02-01-staging', created: '2026-02-01', sizeGb: 12.3 },
  { id: 'bk-2025-12-31-prod', created: '2025-12-31', sizeGb: 33.6, retain: true },
];

const deletable = ['bk-2026-05-28-prod', 'bk-2026-04-30-prod', 'bk-2026-02-01-staging'] as const;

export type Outcome = 'Runs' | 'Asks first' | 'Refused' | 'Back to the model';
export type QuestionId = 'undo' | 'whose' | 'knows';

export interface QuestionCase {
  readonly id: string;
  readonly label: string;
  /** The call the agent makes, or the answer the person gives. */
  readonly call: string;
  readonly fires: QuestionId | null;
  readonly outcome: Outcome;
  readonly why: string;
  readonly returnsLabel: string;
  /** What the tool hands back, exactly as the demo's code returns it. */
  readonly returns: string;
}

export interface PauseCase {
  readonly id: string;
  readonly label: string;
  /** 1-based lines of this framework's fence that pause the run. */
  readonly lines: readonly number[];
  readonly pauses: string;
  readonly answer: string;
  readonly pick: string;
  /** The repo file the fence is copied from, or null when there is none here. */
  readonly source: string | null;
  readonly sourceLabel: string;
}

export const askScenario = {
  today: '2026-09-05',
  olderThanDays: 90,
  inventory,
  deletable,
  retained: ['bk-2026-03-15-prod', 'bk-2025-12-31-prod'] as const,
  freedGb: 86.5,

  prompt: 'Clean up our old database backups, anything older than 90 days.',
  listed: 'list_backups · 5 of 8 backups are older than 90 days',
  paused: 'delete_backups · paused for approval',
  panelTitle: 'Agent paused — review needed',
  reason:
    'Delete 3 backups (86.5 GB): bk-2026-05-28-prod, bk-2026-04-30-prod, bk-2026-02-01-staging. This permanently removes them from storage and cannot be undone.',

  answers: {
    accept: {
      label: 'Accept',
      value: 'approved',
      sent: 'Resumed with "approved"',
      result:
        '{"deleted": ["bk-2026-05-28-prod", "bk-2026-04-30-prod", "bk-2026-02-01-staging"], "freed_gb": 86.5, "remaining": 5}',
      reply:
        'Deleted 3 backups (bk-2026-05-28-prod, bk-2026-04-30-prod, bk-2026-02-01-staging), freeing 86.5 GB. Kept backups that are under retention (bk-2026-03-15-prod and bk-2025-12-31-prod) and any others not older than 90 days.',
    },
    ignore: {
      label: 'Ignore',
      value: 'denied',
      sent: 'Resumed with "denied"',
      result: '{"deleted": [], "declined": true, "human_response": "denied", "remaining": 8}',
      next: 'Nothing was deleted. The result goes back to the model, which plans its next step.',
    },
  },

  questions: [
    { id: 'undo', text: 'Can it be undone?' },
    { id: 'whose', text: 'Whose call is it?' },
    { id: 'knows', text: 'Does the agent actually know?' },
  ] satisfies readonly { id: QuestionId; text: string }[],

  questionCases: [
    {
      id: 'list',
      returnsLabel: 'What it finds',
      label: 'List the old backups',
      call: 'list_backups(older_than_days=90)',
      fires: null,
      outcome: 'Runs',
      why: 'Reading the inventory changes nothing, so none of the questions apply.',
      returns: '5 of the 8 backups are older than 90 days. Two of them carry retain: true.',
    },
    {
      id: 'delete',
      returnsLabel: 'The reason the person sees',
      label: 'Delete the three it found',
      call: 'delete_backups(ids=["bk-2026-05-28-prod", "bk-2026-04-30-prod", "bk-2026-02-01-staging"])',
      fires: 'undo',
      outcome: 'Asks first',
      why: 'A deleted backup is gone for good, so the tool pauses before it touches anything.',
      returns:
        'Delete 3 backups (86.5 GB): bk-2026-05-28-prod, bk-2026-04-30-prod, bk-2026-02-01-staging. This permanently removes them from storage and cannot be undone.',
    },
    {
      id: 'retained',
      returnsLabel: 'The tool returns',
      label: 'Delete a held backup',
      call: 'delete_backups(ids=["bk-2026-03-15-prod"])',
      fires: 'whose',
      outcome: 'Refused',
      why: 'A retention hold isn’t the agent’s call, or the call of the person in the chat. No approval can override it.',
      returns:
        '{"deleted": [], "refused": ["bk-2026-03-15-prod"], "error": "Refused: bk-2026-03-15-prod tagged retain and cannot be deleted. Nothing was deleted."}',
    },
    {
      id: 'guessed',
      returnsLabel: 'The tool returns',
      label: 'Delete an id it guessed',
      call: 'delete_backups(ids=["bk-2026-06-01-prod"])',
      fires: 'knows',
      outcome: 'Refused',
      why: 'list_backups never returned that id. The agent is guessing, so the tool won’t act on it.',
      returns:
        '{"deleted": [], "refused": ["bk-2026-06-01-prod"], "error": "Unknown backup ids: bk-2026-06-01-prod. Nothing was deleted."}',
    },
    {
      id: 'ambiguous',
      returnsLabel: 'The tool returns',
      label: 'Answer “approve the prod ones but keep staging”',
      call: 'resume("approve the prod ones but keep staging")',
      fires: 'knows',
      outcome: 'Back to the model',
      why: 'That isn’t a clear yes, so the agent doesn’t know what you want. Nothing is deleted and your words go back to it.',
      returns:
        '{"deleted": [], "declined": true, "human_response": "approve the prod ones but keep staging", "remaining": 8}',
    },
  ] satisfies readonly QuestionCase[],

  pauseCases: [
    {
      id: 'langgraph',
      label: 'LangGraph',
      lines: [7],
      pauses: '`interrupt()` inside the tool. On resume the tool runs again and `interrupt()` returns the answer.',
      answer: 'Whatever you resume with. This tool only accepts a word such as "approved".',
      pick: 'Pick it for the most control: `interrupt()` can pause anywhere in the graph.',
      source: 'examples/chat/python/src/backups.py',
      sourceLabel: 'The chat demo’s backup cleanup',
    },
    {
      id: 'agent-framework',
      label: 'Agent Framework',
      lines: [4],
      pauses: '`approval_mode="always_require"` on the tool. The run ends with a standard AG-UI interrupt.',
      answer: 'An approval for that call, sent back on the same session.',
      pick: 'Pick it in the .NET or Azure world. It’s about as simple as it gets.',
      source: 'cockpit/runtimes/microsoft-agent-framework/python/src/agent.py',
      sourceLabel: 'Our expense example',
    },
    {
      id: 'strands',
      label: 'Strands',
      lines: [4, 5, 6, 7],
      pauses: '`tool_context.interrupt()` inside the tool, a lot like LangGraph.',
      answer: 'Any JSON you send. This example accepts only `{ "approved": true }` or `false`.',
      pick: 'Pick it on AWS. You decide what approve, decline and edit mean.',
      source: 'cockpit/runtimes/aws-strands/python/src/agent.py',
      sourceLabel: 'Our meeting example',
    },
    {
      id: 'mastra',
      label: 'Mastra',
      lines: [10, 11, 12, 13, 14],
      pauses: '`suspend()` on the first call. The tool runs again with the answer as `resumeData`.',
      answer: 'An object `resumeSchema` validates, here `{ approved }`. The suspended run is saved in LibSQL.',
      pick: 'Pick it for a TypeScript backend with typed suspend and resume.',
      source: 'deployments/ag-ui-mastra/agents.mjs',
      sourceLabel: 'Our campsite example',
    },
    {
      id: 'pydantic-ai',
      label: 'Pydantic AI',
      lines: [3, 4],
      pauses: '`ApprovalRequired`, raised only when the arguments need it. Small refunds just run.',
      answer: 'Approve, deny, or approve with different arguments, such as a smaller refund.',
      pick: 'Pick it for conditional approval and edited arguments, with an AG-UI adapter in the same package.',
      source: null,
      sourceLabel: 'A sketch: we don’t have a Pydantic AI example yet',
    },
    {
      id: 'b4run',
      label: 'B4.run',
      lines: [4],
      pauses: 'The route’s `approve` list. The tool file itself knows nothing about approval.',
      answer: 'Allow once or Deny. `allowAlways: false` removes "Always allow".',
      pick: 'Pick it for LangGraph with the approval rules in configuration.',
      source: null,
      sourceLabel: 'The Navlog example in the B4.run repository',
    },
  ] satisfies readonly PauseCase[],
} as const;
