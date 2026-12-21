import { trip } from '../threadplane/scenario';

/**
 * Every value the figures of "Durable Agent Interfaces: What Happens After a
 * Refresh?" show: the trip planner's second question, dropped at four
 * points.
 *
 * Each case is what `createSession()` from @threadplane/langgraph does there.
 * scenario.spec.ts drives the real session through each one (the default
 * transport with `fetch` stubbed for the first, a scripted transport for the
 * rest) and checks the copy, the commands offered, the answer and how many
 * runs the server saw.
 */
export const durableScenario = {
  question: trip.questions[1],
  answer: trip.answers[1],
  cases: [
    {
      id: 'unsent',
      label: 'Before it arrived',
      summary: 'The request never reached the server.',
      announce: "The request never reached the server. The screen says: Can't reach the server. Check your connection and try again.",
      error: {
        message: "Can't reach the server. Check your connection and try again.",
        detail: null,
      },
      action: 'Retry',
      before: ['Read the thread: question not saved'],
      after: [
        'Read the thread: question not saved',
        'Read the thread: question not saved',
        'Run → Suggestion 2: Cannon Beach.',
      ],
      runsBefore: 0,
      runsAfter: 1,
    },
    {
      id: 'running',
      label: 'Mid-run',
      summary: 'The server was still running the graph.',
      announce:
        'The server was still running the graph. The screen says: The connection dropped. The request may still have completed on the server. Checking will tell you whether it did.',
      error: {
        message: 'The connection dropped. The request may still have completed on the server.',
        detail: 'Checking will tell you whether it did.',
      },
      action: 'Check status',
      before: ['Run started', 'Run status: running'],
      after: ['Run started', 'Run status: running', 'Run status: success', 'Read the thread: answer saved'],
      runsBefore: 1,
      runsAfter: 1,
    },
    {
      id: 'saved',
      label: 'After it saved',
      summary: 'The answer was saved before the stream closed.',
      announce: 'The answer was saved before the stream closed. The screen shows it: Suggestion 2: Cannon Beach.',
      error: null,
      action: null,
      before: ['Run → Suggestion 2: Cannon Beach.', 'Run status: success', 'Read the thread: answer saved'],
      after: ['Run → Suggestion 2: Cannon Beach.', 'Run status: success', 'Read the thread: answer saved'],
      runsBefore: 1,
      runsAfter: 1,
    },
    {
      id: 'failed',
      label: 'Run failed',
      summary: 'The server reported that the run failed.',
      announce: 'The server reported that the run failed. The screen says: The LangGraph run did not complete successfully.',
      error: {
        message: 'The LangGraph run did not complete successfully.',
        detail: null,
      },
      action: 'Retry',
      before: ['Run started', 'Run status: error'],
      after: ['Run started', 'Run status: error', 'Run again → Suggestion 2: Cannon Beach.'],
      runsBefore: 1,
      runsAfter: 2,
    },
  ],
  /** How the figure labels the run count, by count. */
  runLabels: { 0: 'Runs for this question: 0', 1: 'Runs for this question: 1', 2: 'Runs for this question: 2' },
} as const;

export type DropCase = (typeof durableScenario.cases)[number];
