import { trip } from '../threadplane/scenario';

/**
 * Every value the figures of "Building a React Agent UI with LangGraph"
 * show: the trip planner's follow-up, watched by a status header that can
 * come and go while the run is working.
 *
 * scenario.spec.ts runs the post's RunHeader with the real `useAgent()`
 * against a counting session: the labels below are what it renders, and
 * mounting and unmounting it only subscribes and releases.
 */
export const reactLangGraphScenario = {
  history: [
    { role: 'user', text: trip.questions[0] },
    { role: 'assistant', text: trip.answers[0] },
  ],
  question: trip.questions[1],
  answer: trip.answers[1],
  /** What RunHeader shows for each snapshot. */
  labels: {
    running: 'Receiving a response',
    error: 'Run failed',
    waiting: 'Waiting for your decision',
    idle: 'Idle',
  },
  controls: {
    send: 'Send',
    finish: 'Finish the run',
    header: 'Show the header',
    second: 'Show a second header',
    reset: 'Reset',
  },
  facts: {
    status: 'Session status',
    subscribers: 'Subscriptions',
    runs: 'Runs started',
  },
  /**
   * The one sentence the figure announces after each action. The facts and
   * the event log are not live regions; this says what changed.
   */
  status: {
    initial: 'One header and the message list are watching. No run has started.',
    sent: 'Run started. The headers say Receiving a response.',
    finished: 'Answer saved: Suggestion 2: Cannon Beach. Still one run.',
    headerOn: "Header subscribed. Runs started didn't change.",
    headerOnRunning: "Header subscribed and already says Receiving a response. Runs started didn't change.",
    headerOff: "Header released its subscription. Runs started didn't change.",
    secondOn: "Second header subscribed. Runs started didn't change.",
    secondOnRunning: "Second header subscribed and already says Receiving a response. Runs started didn't change.",
    secondOff: "Second header released its subscription. Runs started didn't change.",
    reset: 'Reset. One header and the message list are watching. No run has started.',
  },
  log: {
    headerOn: 'Header subscribed',
    headerOff: 'Header released its subscription',
    secondOn: 'Second header subscribed',
    secondOff: 'Second header released its subscription',
    runStarted: 'Run started',
    runFinished: 'Answer saved → Suggestion 2: Cannon Beach.',
  },
} as const;
