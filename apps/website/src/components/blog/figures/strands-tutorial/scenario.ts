/**
 * Every value the Strands tutorial's figures show. `scenario.spec.ts` replays
 * both streams through the real `createSession` from `@threadplane/ag-ui` and
 * checks each step below against what the session holds after that event.
 *
 * `recorded` is a recorded reply from a Strands agent, kept with the AG-UI
 * adapter's fixtures. `tool` is `word-count.sse` in this folder: the post's
 * `server.py` on ag-ui-strands 1.2.0 and strands-agents 1.70.0, answering the
 * post's `curl` request with a scripted model in place of Bedrock (the same
 * kind of model `examples/strands` uses), captured once by
 * `capture-word-count.py` beside it.
 */

import { TUTORIAL_THREADPLANE_VERSION } from '../tutorial-release';

export type StreamStatus = 'running' | 'idle';

export type StreamItem =
  | { kind: 'user' | 'assistant'; text: string }
  | {
      kind: 'tool';
      name: string;
      args: string;
      status: 'running' | 'complete';
      result?: string;
    };

export interface StreamStep {
  /** The AG-UI event type, or `submit()` for the moment before the first event. */
  event: string;
  /** The event's payload in short, as the figure prints it. */
  detail: string;
  status: StreamStatus;
  /** What the chat shows from `agent.messages()` and `agent.toolCalls()`. */
  items: readonly StreamItem[];
}

export const strandsScenario = {
  threadplaneVersion: TUTORIAL_THREADPLANE_VERSION,
  pins: {
    'strands-agents': '1.70.0',
    'ag-ui-strands': '1.2.0',
    'ag-ui-a2ui-toolkit': '0.0.6',
    'ag-ui-protocol': '1.0.0',
    fastapi: '0.139.2',
    uvicorn: '0.52.4',
  },
  streams: [
    {
      id: 'recorded',
      label: 'Recorded reply',
      fixture: 'libs/ag-ui/fixtures/runtime-transcripts/strands-plain-chat.sse',
      steps: [
        {
          event: 'submit()',
          detail: '',
          status: 'running',
          items: [{ kind: 'user', text: 'Hello! What is 2+2?' }],
        },
        {
          event: 'RUN_STARTED',
          detail: '',
          status: 'running',
          items: [{ kind: 'user', text: 'Hello! What is 2+2?' }],
        },
        {
          event: 'STATE_SNAPSHOT',
          detail: '',
          status: 'running',
          items: [{ kind: 'user', text: 'Hello! What is 2+2?' }],
        },
        {
          event: 'MESSAGES_SNAPSHOT',
          detail: '1 message',
          status: 'running',
          items: [{ kind: 'user', text: 'Hello! What is 2+2?' }],
        },
        {
          event: 'TEXT_MESSAGE_START',
          detail: 'assistant',
          status: 'running',
          items: [{ kind: 'user', text: 'Hello! What is 2+2?' }],
        },
        {
          event: 'TEXT_MESSAGE_CONTENT',
          detail: '"2"',
          status: 'running',
          items: [
            { kind: 'user', text: 'Hello! What is 2+2?' },
            { kind: 'assistant', text: '2' },
          ],
        },
        {
          event: 'TEXT_MESSAGE_CONTENT',
          detail: '"+"',
          status: 'running',
          items: [
            { kind: 'user', text: 'Hello! What is 2+2?' },
            { kind: 'assistant', text: '2+' },
          ],
        },
        {
          event: 'TEXT_MESSAGE_CONTENT',
          detail: '"2"',
          status: 'running',
          items: [
            { kind: 'user', text: 'Hello! What is 2+2?' },
            { kind: 'assistant', text: '2+2' },
          ],
        },
        {
          event: 'TEXT_MESSAGE_CONTENT',
          detail: '" equals"',
          status: 'running',
          items: [
            { kind: 'user', text: 'Hello! What is 2+2?' },
            { kind: 'assistant', text: '2+2 equals' },
          ],
        },
        {
          event: 'TEXT_MESSAGE_CONTENT',
          detail: '" "',
          status: 'running',
          items: [
            { kind: 'user', text: 'Hello! What is 2+2?' },
            { kind: 'assistant', text: '2+2 equals ' },
          ],
        },
        {
          event: 'TEXT_MESSAGE_CONTENT',
          detail: '"4"',
          status: 'running',
          items: [
            { kind: 'user', text: 'Hello! What is 2+2?' },
            { kind: 'assistant', text: '2+2 equals 4' },
          ],
        },
        {
          event: 'TEXT_MESSAGE_CONTENT',
          detail: '"."',
          status: 'running',
          items: [
            { kind: 'user', text: 'Hello! What is 2+2?' },
            { kind: 'assistant', text: '2+2 equals 4.' },
          ],
        },
        {
          event: 'TEXT_MESSAGE_END',
          detail: '',
          status: 'running',
          items: [
            { kind: 'user', text: 'Hello! What is 2+2?' },
            { kind: 'assistant', text: '2+2 equals 4.' },
          ],
        },
        {
          event: 'MESSAGES_SNAPSHOT',
          detail: '2 messages',
          status: 'running',
          items: [
            { kind: 'user', text: 'Hello! What is 2+2?' },
            { kind: 'assistant', text: '2+2 equals 4.' },
          ],
        },
        {
          event: 'STATE_SNAPSHOT',
          detail: '',
          status: 'running',
          items: [
            { kind: 'user', text: 'Hello! What is 2+2?' },
            { kind: 'assistant', text: '2+2 equals 4.' },
          ],
        },
        {
          event: 'RUN_FINISHED',
          detail: 'success',
          status: 'idle',
          items: [
            { kind: 'user', text: 'Hello! What is 2+2?' },
            { kind: 'assistant', text: '2+2 equals 4.' },
          ],
        },
      ] as readonly StreamStep[],
    },
    {
      id: 'tool',
      label: 'word_count tool',
      fixture:
        'apps/website/src/components/blog/figures/strands-tutorial/word-count.sse',
      steps: [
        {
          event: 'submit()',
          detail: '',
          status: 'running',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
          ],
        },
        {
          event: 'RUN_STARTED',
          detail: '',
          status: 'running',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
          ],
        },
        {
          event: 'STATE_SNAPSHOT',
          detail: '',
          status: 'running',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
          ],
        },
        {
          event: 'MESSAGES_SNAPSHOT',
          detail: '1 message',
          status: 'running',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
          ],
        },
        {
          event: 'TOOL_CALL_START',
          detail: 'word_count',
          status: 'running',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
          ],
        },
        {
          event: 'TOOL_CALL_ARGS',
          detail: '{"text": "Angular agents need a clear protocol boundary."}',
          status: 'running',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
            {
              kind: 'tool',
              name: 'word_count',
              args: '{"text": "Angular agents need a clear protocol boundary."}',
              status: 'running',
            },
          ],
        },
        {
          event: 'TOOL_CALL_END',
          detail: '',
          status: 'running',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
            {
              kind: 'tool',
              name: 'word_count',
              args: '{"text": "Angular agents need a clear protocol boundary."}',
              status: 'running',
            },
          ],
        },
        {
          event: 'MESSAGES_SNAPSHOT',
          detail: '2 messages',
          status: 'running',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
            {
              kind: 'tool',
              name: 'word_count',
              args: '{"text": "Angular agents need a clear protocol boundary."}',
              status: 'running',
            },
          ],
        },
        {
          event: 'TOOL_CALL_RESULT',
          detail: '"7"',
          status: 'running',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
            {
              kind: 'tool',
              name: 'word_count',
              args: '{"text": "Angular agents need a clear protocol boundary."}',
              status: 'complete',
              result: '7',
            },
          ],
        },
        {
          event: 'MESSAGES_SNAPSHOT',
          detail: '3 messages',
          status: 'running',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
            {
              kind: 'tool',
              name: 'word_count',
              args: '{"text": "Angular agents need a clear protocol boundary."}',
              status: 'complete',
              result: '7',
            },
          ],
        },
        {
          event: 'TEXT_MESSAGE_START',
          detail: 'assistant',
          status: 'running',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
            {
              kind: 'tool',
              name: 'word_count',
              args: '{"text": "Angular agents need a clear protocol boundary."}',
              status: 'complete',
              result: '7',
            },
          ],
        },
        {
          event: 'TEXT_MESSAGE_CONTENT',
          detail: '"That sentence has 7 words."',
          status: 'running',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
            {
              kind: 'tool',
              name: 'word_count',
              args: '{"text": "Angular agents need a clear protocol boundary."}',
              status: 'complete',
              result: '7',
            },
            { kind: 'assistant', text: 'That sentence has 7 words.' },
          ],
        },
        {
          event: 'TEXT_MESSAGE_END',
          detail: '',
          status: 'running',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
            {
              kind: 'tool',
              name: 'word_count',
              args: '{"text": "Angular agents need a clear protocol boundary."}',
              status: 'complete',
              result: '7',
            },
            { kind: 'assistant', text: 'That sentence has 7 words.' },
          ],
        },
        {
          event: 'MESSAGES_SNAPSHOT',
          detail: '4 messages',
          status: 'running',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
            {
              kind: 'tool',
              name: 'word_count',
              args: '{"text": "Angular agents need a clear protocol boundary."}',
              status: 'complete',
              result: '7',
            },
            { kind: 'assistant', text: 'That sentence has 7 words.' },
          ],
        },
        {
          event: 'STATE_SNAPSHOT',
          detail: '',
          status: 'running',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
            {
              kind: 'tool',
              name: 'word_count',
              args: '{"text": "Angular agents need a clear protocol boundary."}',
              status: 'complete',
              result: '7',
            },
            { kind: 'assistant', text: 'That sentence has 7 words.' },
          ],
        },
        {
          event: 'RUN_FINISHED',
          detail: 'success',
          status: 'idle',
          items: [
            {
              kind: 'user',
              text: 'Count the words in: Angular agents need a clear protocol boundary.',
            },
            {
              kind: 'tool',
              name: 'word_count',
              args: '{"text": "Angular agents need a clear protocol boundary."}',
              status: 'complete',
              result: '7',
            },
            { kind: 'assistant', text: 'That sentence has 7 words.' },
          ],
        },
      ] as readonly StreamStep[],
    },
  ],
  agentCore: {
    local: {
      label: 'On your machine',
      browserUrl: "url: 'http://localhost:8080/invocations'",
      hops: [
        'Angular calls the FastAPI server directly.',
        'The server answers POST /invocations and GET /ping on port 8080.',
        'AWS credentials stay in the Python process.',
      ],
    },
    hosted: {
      label: 'On AgentCore',
      browserUrl: "url: '/api/strands'",
      hops: [
        'Angular calls a route on your own origin.',
        'Your route checks the user, signs the request and adds the runtime session header.',
        'AgentCore runs the same container: POST /invocations and GET /ping on port 8080.',
      ],
    },
  },
} as const;
