/**
 * Every value the runtime-swap post's figures show, and the facts its sister
 * posts (what changes when the runtime changes, why agent UI libraries require
 * a runtime) read from it. `scenario.spec.ts` checks each one against its
 * source: the wire transcripts recorded on 2026-08-31 in
 * `libs/ag-ui/fixtures/runtime-transcripts/`, the replay of two of them through
 * the adapter as it was before #888 (`pre-888-replay.json`), the runtime
 * examples under `cockpit/runtimes/`, and the post's text. Figure 2's values are
 * illustrative, in the shape the Strands example's booking hook returns.
 */

export type RuntimeId = 'strands' | 'maf' | 'mastra';
export type AdapterState = 'before' | 'after';
export type Tone = 'ok' | 'warn';

/** One row of a recorded event stream; consecutive repeats are counted. */
export interface WireRow {
  readonly type: string;
  /** How many times the event repeats in a row, when more than once. */
  readonly repeat?: string;
  /** The CUSTOM event's name, or the RUN_FINISHED outcome. */
  readonly detail?: string;
  /** The event that tells the client the run paused for a person. */
  readonly pause?: true;
}

export interface Result {
  readonly status: string;
  readonly tone: Tone;
  readonly detail: string;
  /** Recorded evidence: a request body or a reply, verbatim from a fixture. */
  readonly evidenceLabel?: string;
  readonly evidence?: string;
  /** Set when the result was replayed rather than recorded: how it was replayed. */
  readonly replayedThrough?: string;
  readonly fixture: string;
}

export interface MeasuredRuntime {
  readonly id: RuntimeId;
  readonly name: string;
  readonly language: 'Python' | 'TypeScript';
  readonly example: string;
  readonly fixture: string;
  readonly signal: string;
  readonly wire: readonly WireRow[];
  readonly results: Readonly<Record<AdapterState, Result>>;
}

const strandsRequest = `{
  "resume": [
    {
      "interruptId": "v1:tool_call:call_A9ckGX1LrvO82OhqZinzDsom:340a4daa-b874-5aad-8309-a63b92d507dd",
      "status": "resolved",
      "payload": { "chosen_label": "Tuesday 10:00" }
    }
  ]
}`;

const mastraRequest = `{
  "forwardedProps": {
    "command": {
      "resume": { "chosen_time": "2026-09-01T10:00" },
      "interruptEvent": {
        "toolCallId": "call_MYPy83hJNJl68Qe2HuX24UqT",
        "runId": "run-hitl-2"
      }
    }
  }
}`;

/** Replayed, not recorded: see `pre-888-replay.json`. */
const missedPause: Omit<Result, 'fixture'> = {
  status: 'Finished as a success',
  tone: 'warn',
  detail:
    'No approval card. The old adapter only listened for on_interrupt, so it read RUN_FINISHED as the end of a normal run. The agent was still waiting for an approval nobody was asked for.',
  replayedThrough: 'Replayed through the adapter as it was before #888:',
};

const runtimes: readonly MeasuredRuntime[] = [
  {
    id: 'strands',
    name: 'AWS Strands',
    language: 'Python',
    example: 'cockpit/runtimes/aws-strands',
    fixture: 'strands-interrupt.sse',
    signal: 'RUN_FINISHED carries an interrupt outcome',
    wire: [
      { type: 'RUN_STARTED' },
      { type: 'STATE_SNAPSHOT' },
      { type: 'MESSAGES_SNAPSHOT' },
      { type: 'TOOL_CALL_START' },
      { type: 'TOOL_CALL_ARGS', repeat: '×12' },
      { type: 'TOOL_CALL_END' },
      { type: 'MESSAGES_SNAPSHOT' },
      { type: 'STATE_SNAPSHOT' },
      { type: 'RUN_FINISHED', detail: 'outcome: interrupt', pause: true },
    ],
    results: {
      before: { ...missedPause, fixture: 'strands-interrupt.sse' },
      after: {
        status: 'Paused for approval',
        tone: 'ok',
        detail: 'The card appears. Approve sends one top-level resume entry that names the pending interrupt.',
        evidenceLabel: 'Approve sends',
        evidence: strandsRequest,
        fixture: 'strands-resume.request.json',
      },
    },
  },
  {
    id: 'maf',
    name: 'Microsoft Agent Framework',
    language: 'Python',
    example: 'cockpit/runtimes/microsoft-agent-framework',
    fixture: 'maf-hitl-interrupt.sse',
    signal: 'RUN_FINISHED carries an interrupt outcome',
    wire: [
      { type: 'RUN_STARTED' },
      { type: 'TEXT_MESSAGE_START' },
      { type: 'TOOL_CALL_START' },
      { type: 'TOOL_CALL_ARGS', repeat: '×103' },
      { type: 'CUSTOM', detail: 'usage' },
      { type: 'TOOL_CALL_END' },
      { type: 'CUSTOM', detail: 'function_approval_request' },
      { type: 'TOOL_CALL_START' },
      { type: 'TOOL_CALL_ARGS' },
      { type: 'TOOL_CALL_END' },
      { type: 'TEXT_MESSAGE_END' },
      { type: 'MESSAGES_SNAPSHOT' },
      { type: 'RUN_FINISHED', detail: 'outcome: interrupt', pause: true },
    ],
    results: {
      before: { ...missedPause, fixture: 'maf-hitl-interrupt.sse' },
      after: {
        status: 'Paused for approval',
        tone: 'ok',
        detail: 'The card appears. After Approve, the resumed run returns the tool result and finishes the reply.',
        evidenceLabel: 'The resumed run replies',
        evidence: 'The plan has been created with 10 steps selected.',
        fixture: 'maf-hitl-resume.sse',
      },
    },
  },
  {
    id: 'mastra',
    name: 'Mastra',
    language: 'TypeScript',
    example: 'cockpit/runtimes/mastra',
    fixture: 'mastra-interrupt.sse',
    signal: 'Both: on_interrupt, then an interrupt outcome',
    wire: [
      { type: 'RUN_STARTED' },
      { type: 'CUSTOM', detail: 'on_interrupt', pause: true },
      { type: 'RUN_FINISHED', detail: 'outcome: interrupt', pause: true },
    ],
    results: {
      before: {
        status: 'Paused, then paused again',
        tone: 'warn',
        detail:
          'The card appears, because Mastra also sends on_interrupt. Approve sent the value alone, without the tool call and run it belongs to, so Mastra couldn’t find the suspended tool and paused again.',
        fixture: 'mastra-reinterrupt.sse',
      },
      after: {
        status: 'Paused for approval',
        tone: 'ok',
        detail: 'The card appears. Approve sends the value with the suspended tool call and its run.',
        evidenceLabel: 'Approve sends (recorded answering the second pause, run-hitl-2)',
        evidence: mastraRequest,
        fixture: 'mastra-resume-correct.request.json',
      },
    },
  },
];

export const runtimeSwapScenario = {
  measuredOn: '2026-08-31',
  /** The AG-UI examples whose `src/app/app.config.ts` is the same file, byte for byte. */
  sharedConfig: [
    'cockpit/ag-ui/streaming/angular',
    'cockpit/runtimes/aws-strands/angular',
    'cockpit/runtimes/microsoft-agent-framework/angular',
    'cockpit/runtimes/mastra/angular',
  ],
  adapterStates: [
    { id: 'before', label: 'Before the fixes' },
    { id: 'after', label: 'After the fixes (Aug 31)' },
  ] as const,
  runtimes,
  /**
   * Figure 2: the Strands example's schedule state, before and after a booking
   * hook. The keys and the schedule are the example's own; the booking's values
   * are illustrative, since the recorded Strands run used a different example.
   */
  snapshot: {
    tool: 'book_meeting',
    hook: 'state_from_args',
    prior: {
      availability: { day: 'Tuesday', slots: ['10:00', '15:00'] },
      booking: null,
    },
    booking: {
      topic: 'Design review',
      slot: 'Tuesday 10:00',
      decisionId: '<the tool call’s id>',
      status: 'pending',
    },
  },
  /** The measured support table, as `apps/website/content/docs/choosing-an-adapter/index.mdx` publishes it. */
  matrix: [
    { runtime: 'LangGraph (via the AG-UI bridge)', cells: ['Yes', 'Yes', 'Yes', 'Yes', 'Yes'] },
    { runtime: 'AWS Strands (Python)', cells: ['Yes', 'Yes', 'Partial', 'Yes', 'Yes'] },
    { runtime: 'Microsoft Agent Framework (Python)', cells: ['Yes', 'Yes', 'Yes', 'Yes', 'Yes'] },
    { runtime: 'Mastra (TypeScript)', cells: ['Yes', 'Yes', 'Yes', 'Yes', 'Yes'] },
  ],
  fixes: { detect: 888, identity: 889, topLevelResume: 891 },
} as const;
