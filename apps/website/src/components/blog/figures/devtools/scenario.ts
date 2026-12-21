/**
 * Every value the DevTools post's figure shows.
 *
 * The run is a sketch: a runtime that streams a short message, starts a
 * `search_flights` call and throws partway through it. `scenario.spec.ts`
 * runs the post's two Express handlers against that runtime, then checks
 * what `verifyEvents()` from `@ag-ui/client` and Threadplane's real AG-UI
 * session make of each stream.
 *
 * The issue lines are the AG-UI DevTools validator's own wording (v0.2.0,
 * `packages/devtools/src/core/validator/index.ts`); the spec checks the
 * condition each one names.
 */
export type Endpoint = 'before' | 'after';

export const devtoolsScenario = {
  threadId: 'thread-1',
  runId: 'run-1',
  failure: 'Provider timed out',
  /** What the sketched runtime yields before it throws. */
  chunks: [
    { type: 'TEXT_MESSAGE_START', messageId: 'msg_1', role: 'assistant' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'msg_1', delta: 'Searching flights to Portland.' },
    { type: 'TEXT_MESSAGE_END', messageId: 'msg_1' },
    { type: 'TOOL_CALL_START', toolCallId: 'tc_1', toolCallName: 'search_flights' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 'tc_1', delta: '{"to":"PDX"}' },
  ],
  endpoints: [
    { id: 'before', label: 'The endpoint as written' },
    { id: 'after', label: 'With the fix' },
  ] satisfies { id: Endpoint; label: string }[],
  wire: {
    before: [
      'RUN_STARTED',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TEXT_MESSAGE_END',
      'TOOL_CALL_START',
      'TOOL_CALL_ARGS',
    ],
    after: [
      'RUN_STARTED',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TEXT_MESSAGE_END',
      'TOOL_CALL_START',
      'TOOL_CALL_ARGS',
      'TOOL_CALL_END',
      'RUN_ERROR',
    ],
  },
  closed: 'Connection closed',
  panel: {
    before: {
      outcome: 'aborted',
      issues: [
        { severity: 'Error', code: 'run-never-terminated', message: 'Connection closed without RUN_FINISHED or RUN_ERROR' },
        { severity: 'Warning', code: 'unclosed-tool-call', message: 'Tool call "tc_1" was never closed with TOOL_CALL_END' },
      ],
    },
    after: { outcome: 'error', issues: [] },
  },
  noIssues: 'No issues',
  verify: {
    before: 'Accepts all 6 events',
    after: 'Accepts all 8 events',
  },
  chat: {
    before: {
      kind: 'interrupted',
      message: 'The connection dropped. We could not confirm whether the request completed.',
      detail: 'Trying again could repeat it.',
      action: 'No retry offered',
    },
    after: {
      kind: 'server',
      message: 'Provider timed out',
      detail: '',
      action: 'Retry response',
    },
  },
  headings: {
    wire: 'On the wire',
    panel: 'AG-UI DevTools',
    verify: 'verifyEvents()',
    chat: 'Threadplane’s chat',
  },
  outcomeLabel: { before: 'Run outcome: aborted', after: 'Run outcome: error' },
} as const;

export type DevtoolsScenario = typeof devtoolsScenario;
