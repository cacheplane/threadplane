/**
 * Every value the 0.3.0 release post's figures show. `scenario.spec.ts`
 * checks the events and results against the AG-UI adapter at the `v0.3.0`
 * tag (its reducer and its own spec fixtures), the chat template against
 * `<chat>` at the tag, today's event-mapping docs for how it works now, and
 * the post.
 */

const usage = [
  {
    provider: 'openai',
    model: 'gpt-5',
    inputTokens: 12,
    outputTokens: 3,
    totalTokens: 15,
  },
] as const;

export const release030Scenario = {
  tag: 'v0.3.0',
  peers: { before: '^0.0.59', after: '^1.0.1' },
  zod: { before: '^3.25.0', after: '^3.25.0 || ^4.0.0' },
  /** Figure 1: the run's last event, and what the adapter at v0.3.0 sets. */
  endings: [
    {
      id: 'finished',
      label: 'Finished',
      event: { type: 'RUN_FINISHED', threadId: 't', runId: 'r', usage },
      status: "'idle'",
      error: 'undefined',
      outcome: "'success'",
      usage:
        '{ entries: [{ provider: "openai", model: "gpt-5", inputTokens: 12, outputTokens: 3, totalTokens: 15 }] }',
      announcement:
        'Finished: status idle, no error, the turn settles as success, usage holds 15 tokens.',
    },
    {
      id: 'cancelled',
      label: 'Cancelled',
      event: {
        type: 'RUN_FINISHED',
        threadId: 't',
        runId: 'r',
        outcome: { type: 'cancelled' },
      },
      status: "'idle'",
      error: 'undefined',
      outcome: "'aborted'",
      usage: 'undefined',
      announcement:
        'Cancelled: status idle, no error, the turn settles as aborted.',
    },
    {
      id: 'interrupt',
      label: 'Paused for a person',
      event: {
        type: 'RUN_FINISHED',
        threadId: 't',
        runId: 'r',
        outcome: {
          type: 'interrupt',
          interrupts: [{ id: 'i1', reason: 'approval' }],
        },
      },
      status: "'idle'",
      error: 'undefined',
      outcome: "'paused'",
      usage: 'undefined',
      announcement:
        'Paused for a person: status idle, no error, the turn settles as paused and interrupt() is set.',
    },
    {
      id: 'error',
      label: 'Failed',
      event: { type: 'RUN_ERROR', message: 'provider failed' },
      status: "'error'",
      error: "{ kind: 'server', retryable: true, message: 'provider failed' }",
      outcome: "'error'",
      usage: 'undefined',
      announcement:
        'Failed: status error, a retryable server error, the turn settles as error.',
    },
  ],
  usageFixture: usage,
  /** Figure 2: an assistant turn in `<chat>` at v0.3.0, top to bottom. */
  turn: [
    { element: 'chat-reasoning', label: 'Reasoning pill', replaced: true },
    { element: 'chat-tool-calls', label: 'Tool calls', replaced: true },
    { element: 'chat-tool-views', label: 'Tool views', replaced: false },
    { element: 'chat-streaming-md', label: 'Markdown', replaced: false },
    { element: 'chat-generative-ui', label: 'Generative UI', replaced: false },
    { element: 'a2ui-surface', label: 'A2UI surfaces', replaced: false },
    {
      element: 'chat-message-actions',
      label: 'Message actions',
      replaced: false,
    },
  ],
  /** What the template receives, as `ChatActivityTemplateContext` names it. */
  context: ['$implicit', 'index', 'toolCalls', 'subagents', 'agent'],
} as const;

export type RunEnding = (typeof release030Scenario.endings)[number];
