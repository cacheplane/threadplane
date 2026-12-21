import { trip } from '../threadplane/scenario';

/**
 * Every value the figures of "One Agent Backend, Two Frontends" show: the
 * trip planner serving an Angular app and a React app at once.
 *
 * The answers are what the quickstart's graph returns for the nth question in
 * a thread, so the same words get a different answer in a different thread.
 * scenario.spec.ts checks each line against that rule and the code samples
 * against the React and Angular quickstarts they come from.
 */
export const twoFrontendsScenario = {
  angular: {
    label: 'Angular app',
    thread: 'thread 1',
    question: trip.questions[0],
    answer: trip.answers[0],
    reload: 'Load thread 1 again',
  },
  react: {
    label: 'React app',
    question: trip.questions[1],
    send: 'Send',
    choiceLabel: 'What React opens',
    choices: [
      { id: 'shared', label: 'Thread 1', thread: 'thread 1', answer: trip.answers[1] },
      { id: 'new', label: 'A new thread', thread: 'thread 2', answer: trip.answers[0] },
    ],
  },
  /** Reset keeps focus on its button, so this is announced instead. */
  resetStatus: "Reset. Angular has asked its first question on thread 1, and React hasn't sent anything.",
  log: {
    angularSent: "Angular · thread 1 · question 1 → Suggestion 1: Powell's Books.",
    reactRead: 'React · read thread 1 → 2 messages',
    reactShared: 'React · thread 1 · question 2 → Suggestion 2: Cannon Beach.',
    reactNew: "React · thread 2 · question 1 → Suggestion 1: Powell's Books.",
    angularReadShared: 'Angular · read thread 1 → 4 messages',
    angularReadAlone: 'Angular · read thread 1 → 2 messages',
  },
} as const;

export type ThreadChoice = (typeof twoFrontendsScenario.react.choices)[number];
