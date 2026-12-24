/**
 * Every value the AG-UI approvals post's figures show. `capture.json` beside
 * this file holds recorded runs of `cockpit/ag-ui/interrupts`, which serves one
 * graph at `/agent` and `/agent/native`, with a scripted model (see
 * `apps/website/scripts/blog-capture`). `scenario.spec.ts` replays them
 * through the real `createSession` from `@threadplane/ag-ui`, and presses the
 * buttons of the post's own component.
 */
import { TUTORIAL_THREADPLANE_VERSION } from '../tutorial-release';

export type AnswerId = 'approve' | 'edit' | 'decline';
export type EndpointId = 'bridge' | 'native';

export interface Wire {
  id: EndpointId;
  path: string;
  /** The last lines of the paused run, with thread and run IDs left out. */
  pause: string;
  /** The part of the next POST that carries the answer. */
  answers: Readonly<Record<AnswerId, string>>;
}

export type PressId = 'typed' | 'edit' | 'save' | 'approve' | 'decline' | 'again';

export interface Press {
  /** What the log says the reader did. */
  label: string;
  /** The line the approval card leaves in the transcript, if it leaves one. */
  record?: string;
  /** The `value` the POST carries, or null when nothing is sent. */
  sent: string | null;
  why: string;
}

const receipts = {
  approve: 'Refund of $47.50 issued to `cus_a8x2k`. Refund ID: `re_demo__a8x2k`.',
  edit: 'Refund of $40.00 issued to `cus_a8x2k`. Refund ID: `re_demo__a8x2k`.',
  decline: 'Refund cancelled by operator. No charge issued.',
} as const satisfies Record<AnswerId, string>;

export const agUiApprovalsScenario = {
  threadplaneVersion: TUTORIAL_THREADPLANE_VERSION,
  refund: 'Refund $47.50 to customer cus_a8x2k — they were charged twice for the same order.',
  answers: [
    { id: 'approve', label: 'Issue refund' },
    { id: 'edit', label: 'Edit to $40, then Save' },
    { id: 'decline', label: 'Don’t refund' },
  ] as readonly { id: AnswerId; label: string }[],
  receipts,
  wires: [
    {
      id: 'bridge',
      path: '/agent',
      pause: `{
  "type": "CUSTOM",
  "name": "on_interrupt",
  "value": "{\\"kind\\": \\"refund_approval\\", \\"amount\\": 47.5, …}"
}`,
      answers: {
        approve: '{ "forwardedProps": { "command": { "resume": { "approved": true } } } }',
        edit: '{ "forwardedProps": { "command": { "resume": { "approved": true, "amount": 40 } } } }',
        decline: '{ "forwardedProps": { "command": { "resume": { "approved": false } } } }',
      },
    },
    {
      id: 'native',
      path: '/agent/native',
      pause: `{
  "type": "RUN_FINISHED",
  "outcome": {
    "type": "interrupt",
    "interrupts": [{
      "id": "…",
      "reason": "Charged twice for the same order.",
      "metadata": { "langgraph": { "raw": { "kind": "refund_approval", … }, … } }
    }]
  }
}`,
      answers: {
        approve: '{ "resume": [{ "interruptId": "…", "status": "resolved", "payload": { "approved": true } }] }',
        edit: '{ "resume": [{ "interruptId": "…", "status": "resolved", "payload": { "approved": true, "amount": 40 } }] }',
        decline: '{ "resume": [{ "interruptId": "…", "status": "resolved", "payload": { "approved": false } }] }',
      },
    },
  ] as readonly Wire[],
  card: {
    title: 'Issue this refund?',
    body: '$47.50 to cus_a8x2k. Charged twice for the same order.',
    editing: 'Refund cus_a8x2k: $40.00',
  },
  presses: {
    typed: {
      label: 'You typed “Yes, go ahead”',
      sent: null,
      why: 'The session holds messages back while a decision waits.',
    },
    edit: { label: 'You pressed Edit', sent: null, why: 'Editing opens the form. It isn’t an answer yet.' },
    save: { label: 'You saved $40', sent: '{ "approved": true, "amount": 40 }', why: 'The refund goes out for the new amount.' },
    approve: { label: 'You pressed Issue refund', record: 'Approved: Issue refund', sent: '{ "approved": true }', why: 'The refund goes out as drafted.' },
    decline: { label: 'You pressed Don’t refund', record: 'Declined: Issue refund', sent: '{ "approved": false }', why: 'A no is an answer too, so the run can end.' },
    again: { label: 'You answered again', sent: null, why: 'The pause was gone the moment the first answer left.' },
  } as Record<PressId, Press>,
  nothing: 'Nothing sent',
  requests: ['0 answers sent', '1 answer sent'],
} as const;
