/**
 * Every value the LangGraph approvals post's figures show.
 *
 * Figure 1 counts come from `placement.json`, written by
 * `capture-placement.py` beside it: the refund graph built three ways on
 * LangGraph's own checkpointer. Figure 2 comes from `capture.json`, recorded
 * runs of `cockpit/langgraph/interrupts` with a scripted model (see
 * `apps/website/scripts/blog-capture`). `scenario.spec.ts` replays them
 * through the real `createSession` from `@threadplane/langgraph`.
 */
import type { ChatRow } from '../ChatRows';
import { TUTORIAL_THREADPLANE_VERSION } from '../tutorial-release';

export type PlacementId = 'before' | 'after' | 'next';

export interface Placement {
  id: PlacementId;
  label: string;
  /** The graph's code. The line that moves money is marked in the figure. */
  code: readonly { text: string; refund?: boolean }[];
  /** Refunds issued for each of `outcomes`, in order. */
  refunds: readonly [number, number, number];
  verdict: string;
}

const refund = 'Refund $47.50 to customer cus_a8x2k — they were charged twice for the same order.';
const drafted: ChatRow = { role: 'assistant', text: 'I’ve drafted the refund. It needs your approval.' };
const asked: ChatRow = { role: 'user', text: refund };

export type ReturnId = 'reload' | 'lost' | 'late' | 'typed';

export interface Return {
  id: ReturnId;
  label: string;
  rows: readonly ChatRow[];
  /** Whether the approval card shows. */
  card: boolean;
  server: string;
  verdict: string;
}

export const approvalsScenario = {
  threadplaneVersion: TUTORIAL_THREADPLANE_VERSION,
  outcomes: ['You approve', 'You decline', 'You approve, and the node pauses a second time'],
  /** Indexed by the number of refunds. */
  counts: ['No refund', '1 refund', '2 refunds', '3 refunds'],
  /** How many refunds each outcome should issue. */
  wanted: [1, 0, 1],
  placements: [
    {
      id: 'before',
      label: 'Before the pause',
      code: [
        { text: 'def request_approval(state):' },
        { text: '    refund(state)', refund: true },
        { text: '    decision = interrupt(draft(state))' },
        { text: '    return {"approved": decision["approved"]}' },
      ],
      refunds: [2, 2, 3],
      verdict: 'The money moves before anyone answers, and moves again every time the node resumes.',
    },
    {
      id: 'after',
      label: 'After the pause',
      code: [
        { text: 'def request_approval(state):' },
        { text: '    decision = interrupt(draft(state))' },
        { text: '    if decision["approved"]:' },
        { text: '        refund(state)', refund: true },
        { text: '    return {"approved": decision["approved"]}' },
      ],
      refunds: [1, 0, 2],
      verdict: 'Right today. Add a second `interrupt()` below the refund and the refund is back above a pause.',
    },
    {
      id: 'next',
      label: 'In the next node',
      code: [
        { text: 'def request_approval(state):' },
        { text: '    decision = interrupt(draft(state))' },
        { text: '    return {"approved": decision["approved"]}' },
        { text: '' },
        { text: 'def issue(state):' },
        { text: '    refund(state)', refund: true },
        { text: '    return {}' },
      ],
      refunds: [1, 0, 1],
      verdict: 'The node that pauses can run as often as it likes. The refund runs once, after it.',
    },
  ] as readonly Placement[],
  refund,
  returns: [
    {
      id: 'reload',
      label: 'You reload, with the thread ID in the URL',
      rows: [asked, drafted],
      card: true,
      server: 'Paused in `request_approval`',
      verdict: 'The same question comes back with the same interrupt ID, so the card works as it did before.',
    },
    {
      id: 'lost',
      label: 'You reload, and the thread ID is gone',
      rows: [],
      card: false,
      server: 'Paused in `request_approval`',
      verdict: 'The server still holds the refund. This page has no way to find it.',
    },
    {
      id: 'late',
      label: 'You decline after a colleague approved',
      rows: [asked, { ...drafted, record: 'Declined: Issue refund' }, { role: 'assistant', text: 'Refund of $47.50 issued to `cus_a8x2k`. Refund ID: `re_demo__a8x2k`.' }],
      card: false,
      server: 'Finished, and the refund was issued',
      verdict: '`resume()` resolves with `success`, because the run did finish. The card’s own line says what you pressed. The message below it says what happened.',
    },
    {
      id: 'typed',
      label: 'You type “Yes, go ahead”',
      rows: [asked, drafted, { role: 'user', text: 'Yes, go ahead' }, drafted],
      card: true,
      server: 'Paused in `request_approval` again',
      verdict: 'A message is a new turn, so the graph starts over, drafts again and asks again.',
    },
  ] as readonly Return[],
  card: { title: 'Issue this refund?', body: '$47.50 to cus_a8x2k', approve: 'Issue refund', decline: 'Don’t refund' },
  empty: 'A new, empty conversation',
  /** The return the figure opens on: the one that surprises. */
  opens: 2,
} as const;
