/**
 * Every value the AG-UI reading-list tutorial's figures show.
 * `scenario.spec.ts` drives a real `@threadplane/ag-ui` session through the
 * same conversation and checks the runs, the catalog each one carries and the
 * results the browser sends back. It also checks the tool lines against the
 * registry fence in the post.
 *
 * The user's words and the model's choices are one way the conversation can
 * go. The runs follow from the code: a browser tool call ends a run, and its
 * result starts the next one.
 */
import { strandsScenario } from '../strands-tutorial/scenario';

export const catalog = ['add_link', 'link_card', 'confirm_clear'] as const;
export type ToolName = (typeof catalog)[number];

export interface Run {
  /** What this POST added to the conversation. */
  sent: string;
  /** How the run ended. */
  ended: string;
}

export const agUiScenario = {
  threadplaneVersion: strandsScenario.threadplaneVersion,
  pins: {
    'ag-ui-langgraph': '0.1.0',
    langgraph: '1.3.5',
    'langchain-openai': '1.2.2',
    'threadplane-middleware': '0.2.0',
    fastapi: '0.136.3',
    uvicorn: '0.49.0',
  },
  link: {
    title: 'Signals',
    url: 'https://angular.dev/guide/signals',
    why: 'The official guide to signals, computed values and effects.',
  },
  save: {
    ask: 'Save https://angular.dev/guide/signals for later.',
    ran: 'add_link ran in the browser. Saved links: 1',
    shown: 'link_card rendered in the transcript.',
    reply: 'Saved the Signals guide to your reading list.',
  },
  clear: {
    ask: 'Clear my reading list.',
    title: 'Clear the reading list?',
    reason: 'You asked to start over. (1 saved)',
    approve: 'Clear',
    cancel: 'Keep them',
    record: {
      cleared: 'Approved: Clear the reading list',
      kept: 'Declined: Clear the reading list',
    },
    result: {
      cleared: { cleared: true, removed: 1 },
      kept: { cleared: false, removed: 0 },
    },
    reply: {
      cleared: 'Your reading list is empty.',
      kept: 'Okay, I kept your saved link.',
    },
  },
  /** Every POST the session sends, in order; each carries all three tools. */
  runs: [
    {
      sent: 'Save https://angular.dev/guide/signals for later.',
      ended: 'Asked for add_link',
    },
    { sent: 'add_link result {"saved":1}', ended: 'Asked for link_card' },
    { sent: 'link_card result {"shown":true}', ended: 'Replied' },
    { sent: 'Clear my reading list.', ended: 'Asked for confirm_clear' },
  ] as readonly Run[],
  /** The fifth run, once the person answers. */
  lastRun: {
    cleared: {
      sent: 'confirm_clear result {"cleared":true,"removed":1}',
      ended: 'Replied',
    },
    kept: {
      sent: 'confirm_clear result {"cleared":false,"removed":0}',
      ended: 'Replied',
    },
  },
  toolsLabel: 'tools: add_link, link_card, confirm_clear',
  /** Figure 2: the registry fence, one case per tool. Lines are 1-based. */
  tools: [
    {
      id: 'add_link',
      label: 'add_link',
      kind: 'action()',
      lines: [6, 7, 8, 9, 10],
      source: 'The handler’s return value',
      result: '{ "saved": 1 }',
      next: 'Sent at once, and the next run starts.',
    },
    {
      id: 'link_card',
      label: 'link_card',
      kind: 'view()',
      lines: [11, 12, 13, 14, 15],
      source: 'The component rendering in the transcript',
      result: '{ "shown": true }',
      next: 'Sent when the card renders, and the next run starts.',
    },
    {
      id: 'confirm_clear',
      label: 'confirm_clear',
      kind: 'ask()',
      lines: [16, 17, 18, 19, 20],
      source: 'The person’s answer, through injectRenderHost().result()',
      result: '{ "cleared": true, "removed": 1 }',
      next: 'Sent when the person answers. Until then the run stays ended.',
    },
  ],
} as const;
