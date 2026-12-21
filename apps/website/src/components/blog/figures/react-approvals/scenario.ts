/**
 * Every value the "Human-in-the-loop AI agents with React and AG-UI" figures
 * show. They come from the React AG-UI approval example
 * (`cockpit/ag-ui/interrupts/react/src/`) and its refund graph
 * (`cockpit/ag-ui/interrupts/python/src/graph.py`). `scenario.spec.ts` runs
 * the example's own application with a scripted session to prove each path,
 * and checks every string against those files and the post.
 */
export type PathId = 'approve' | 'edit' | 'cancel';

export const refundScenario = {
  request: 'Refund 40 to customer C-42 for a duplicate charge.',
  card: {
    title: 'Refund approval',
    customer: 'C-42',
    amount: '$40.00',
    reason: 'Duplicate charge',
    editLabel: 'Edited amount (USD)',
    /** The edit field starts at the drafted amount, as the example's card does. */
    drafted: '40',
    edited: '25',
  },

  /** Figure 1: two cards that look the same, for two different pauses. */
  stale: {
    old: { label: 'Card from the first conversation', identity: 'Conversation 1 · run 1 · pause 1' },
    current: { label: 'Current card', identity: 'Conversation 2 · run 2 · pause 2' },
    refused: 'Not sent. This card’s pause isn’t the current one, so resume() never runs.',
    sent: 'Sent: resume() with the current interrupt’s ID and { "approved": true }.',
  },

  /** Figure 2: the card's three answers and the resumed run's receipt. */
  paths: [
    {
      id: 'approve',
      label: 'Issue refund',
      payload: '{ "approved": true }',
      receipt: 'Refund of $40.00 issued to `C-42`. Refund ID: `re_demo_C42`.',
      record: 'Approved: Issue refund',
    },
    {
      id: 'edit',
      label: 'Edit and approve',
      payload: '{ "approved": true, "amount": 25 }',
      receipt: 'Refund of $25.00 issued to `C-42`. Refund ID: `re_demo_C42`.',
      record: 'Approved: Issue refund',
    },
    {
      id: 'cancel',
      label: "Don't refund",
      payload: '{ "approved": false }',
      receipt: 'Refund cancelled by operator. No charge issued.',
      record: 'Declined: Issue refund',
    },
  ] satisfies readonly { id: PathId; label: string; payload: string; receipt: string; record: string }[],

  /** Figure 3: what the screen says when the resumed run finishes or its stream closes early. */
  endings: [
    {
      id: 'finished',
      label: 'The resumed run finishes',
      outcome: 'success',
      transcript: 'Refund of $40.00 issued to `C-42`. Refund ID: `re_demo_C42`.',
      alert: null,
      status: 'Refund decision complete.',
      composer: 'Ready for the next message',
    },
    {
      id: 'dropped',
      label: 'The connection drops',
      outcome: 'interrupted',
      transcript: null,
      alert: 'The refund result could not be confirmed. Start a new conversation.',
      status: 'Start a new conversation to continue.',
      composer: 'Disabled until New conversation',
    },
  ],
} as const;
