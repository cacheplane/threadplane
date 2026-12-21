/**
 * The trip planner the four concept posts share, and every value the figures
 * of "What Is a Threadplane for AI Agents?" show.
 *
 * The graph is the one in the React LangGraph quickstart
 * (apps/website/content/docs/react/langgraph/getting-started/quickstart.mdx).
 * It counts the questions in its thread and answers without a model, so each
 * answer below is what that graph returns for that question in a thread.
 * scenario.spec.ts runs the graph's rule against these values, and checks the
 * ownership facts and the contract excerpt against the docs and libs/core.
 */
export const trip = {
  assistantId: 'trip',
  apiUrl: 'http://localhost:2024',
  questions: ['Plan a weekend in Portland.', 'Can we spend Sunday at the coast?'],
  answers: ["Suggestion 1: Powell's Books.", 'Suggestion 2: Cannon Beach.'],
} as const;

export type LayerId = 'backend' | 'session' | 'app';

export const threadplaneScenario = {
  layers: [
    { id: 'backend', label: 'Agent backend', detail: 'Threads, runs, checkpoints and pauses' },
    { id: 'session', label: 'Session', detail: 'One per thread, published as a snapshot' },
    { id: 'app', label: 'Your app', detail: 'Drafts, addresses and screens' },
  ],
  items: [
    {
      id: 'draft',
      label: 'Your draft',
      example: 'Can we spend Sunday at the coast?',
      owners: ['app'],
      keptBy: 'Your component, until you press Send.',
      field: null,
      reload: 'Gone, unless your app saves it.',
    },
    {
      id: 'thread',
      label: 'Thread ID',
      example: 'The ID onThreadId reported',
      owners: ['backend', 'app'],
      keptBy: 'The backend creates the thread. Your app keeps its address.',
      field: null,
      reload: 'Kept if your app stored it, as the React guide does in sessionStorage.',
    },
    {
      id: 'answers',
      label: 'Answers',
      example: "Suggestion 1: Powell's Books.",
      owners: ['backend', 'session'],
      keptBy: 'The backend, in the thread’s checkpoints.',
      field: 'messages',
      reload: 'Read back by load(). The graph still counts both questions.',
    },
    {
      id: 'status',
      label: 'Run status',
      example: 'running',
      owners: ['session'],
      keptBy: 'The session, while it follows a run it started.',
      field: 'status',
      reload: 'A new session starts idle. Following a run that’s still going takes joinStream(), a LangGraph command.',
    },
    {
      id: 'decision',
      label: 'Pending decision',
      example: 'An approval a run paused for',
      owners: ['backend', 'session'],
      keptBy: 'The backend, as an interrupt in the latest checkpoint.',
      field: 'interrupts',
      reload: 'Restored from the latest checkpoint, then answered with resume().',
    },
  ],
  /** Figure 2: the members of the core contract the post shows, and what each case highlights. */
  contract: {
    members: ['getSnapshot', 'subscribe', 'submit', 'stop', 'resume?', 'checkStatus?', 'retry?', 'dispose'],
    cases: [
      {
        id: 'watch',
        label: 'Watch',
        lines: [2, 3],
        result:
          'A component reads getSnapshot() and subscribes for changes. React’s useAgent(session) and Angular’s observeAgent(session) do just that, and unmounting releases only that subscription.',
      },
      {
        id: 'ask',
        label: 'Ask',
        lines: [4, 5],
        result:
          'submit() sends a message and resolves with how the run ended: success, error, aborted, interrupted or paused. stop() ends the run you’re watching.',
      },
      {
        id: 'answer',
        label: 'Answer',
        lines: [6],
        result:
          'resume() answers the interrupts the snapshot lists. It’s optional: a session over a backend that can’t pause leaves it out.',
      },
      {
        id: 'recover',
        label: 'Recover',
        lines: [7, 8],
        result:
          'checkStatus() reads what happened without sending anything. retry() sends the last failed submission again, and only when the failure says that’s safe.',
      },
      {
        id: 'release',
        label: 'Release',
        lines: [9],
        result:
          'dispose() belongs to whoever created the session: your app, AgentProvider or provideAgent. A component never calls it.',
      },
    ],
  },
} as const;

export type OwnershipItem = (typeof threadplaneScenario.items)[number];
