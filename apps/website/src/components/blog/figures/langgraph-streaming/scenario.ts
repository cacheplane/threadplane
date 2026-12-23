/**
 * Every value the LangGraph streaming post's figures show. `capture.json`
 * beside this file is one recorded run of `cockpit/langgraph/streaming` with a
 * scripted model (see `apps/website/scripts/blog-capture`), and
 * `scenario.spec.ts` replays it through the real `createSession` from
 * `@threadplane/langgraph` to check each step.
 */
import type { ChatRow } from '../ChatRows';
import { TUTORIAL_THREADPLANE_VERSION } from '../tutorial-release';

export interface StreamStep {
  /** The LangGraph event name, or `submit()` for the moment before the first. */
  event: string;
  detail: string;
  status: 'running' | 'idle';
  rows: readonly ChatRow[];
}

const question = 'Plan a weekend in Portland';
/** The model's six chunks, as the server streamed them. */
const chunks = ['Start at ', 'Powell’s Books ', 'on Saturday, ', 'then walk ', 'the waterfront ', 'on Sunday.'] as const;
const reply = chunks.join('');

const user: ChatRow = { role: 'user', text: question };
const both = (text: string): readonly ChatRow[] => [user, { role: 'assistant', text }];

const steps: readonly StreamStep[] = [
  { event: 'submit()', detail: '', status: 'running', rows: [user] },
  { event: 'metadata', detail: 'the run’s ID', status: 'running', rows: [user] },
  { event: 'values', detail: '1 message', status: 'running', rows: [user] },
  ...chunks.map((chunk, index) => ({
    event: 'messages',
    detail: JSON.stringify(chunk),
    status: 'running' as const,
    rows: both(chunks.slice(0, index + 1).join('')),
  })),
  { event: 'messages', detail: '"" (last chunk)', status: 'running', rows: both(reply) },
  { event: 'updates', detail: 'generate finished', status: 'running', rows: both(reply) },
  { event: 'values', detail: '2 messages', status: 'running', rows: both(reply) },
  { event: 'end', detail: 'success, then the stream closes', status: 'idle', rows: both(reply) },
];

export const streamingScenario = {
  threadplaneVersion: TUTORIAL_THREADPLANE_VERSION,
  question,
  chunks,
  reply,
  steps,
  /** What the post's component prints under the chat while a run is active. */
  receiving: 'Receiving response…',
  proxy: {
    /** Opens after the third chunk, where the two browsers differ. */
    initial: 3,
    passing: { label: 'The proxy passes chunks on' },
    buffering: { label: 'The proxy buffers the response' },
    sent: [
      'The server has sent nothing yet',
      'The server has sent 1 chunk of 6',
      'The server has sent 2 chunks of 6',
      'The server has sent 3 chunks of 6',
      'The server has sent 4 chunks of 6',
      'The server has sent 5 chunks of 6',
      'The server has sent 6 chunks of 6',
      'The server has closed the stream',
    ],
  },
} as const;
