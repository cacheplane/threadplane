/**
 * Every value the full-stack AG-UI post's figures show. `capture.json` beside
 * this file is one recorded run of `cockpit/ag-ui/streaming` with a scripted
 * model (see `apps/website/scripts/blog-capture`). `scenario.spec.ts` replays
 * it through the real `createSession` from `@threadplane/ag-ui`, as recorded
 * and with each server mistake, and checks what the session holds.
 */
import { TUTORIAL_THREADPLANE_VERSION } from '../tutorial-release';

const question = 'Plan a weekend in Portland';
const reply = 'Start at Powell’s Books on Saturday, then walk the waterfront on Sunday.';

export interface Stop {
  id: string;
  where: 'Browser' | 'Network' | 'Server';
  label: string;
  language: string;
  code: string;
  note: string;
}

const stops: readonly Stop[] = [
  {
    id: 'submit',
    where: 'Browser',
    label: 'The chat submits',
    language: 'TypeScript',
    code: "agent.submit('Plan a weekend in Portland');",
    note: 'The question is in `agent.messages()` and `agent.status()` is `running` before anything reaches the network.',
  },
  {
    id: 'post',
    where: 'Network',
    label: 'The session sends a POST',
    language: 'JSON',
    code: `{
  "threadId": "3c0611df-f341-4918-b554-3f66b8c00b1c",
  "runId": "936ea1b9-8a46-4000-9530-2facbbcbb173",
  "protocolVersion": "1.0",
  "state": {},
  "messages": [
    {
      "id": "31e3c73f-64a8-4537-b70e-2691fcad9cf2",
      "role": "user",
      "content": "Plan a weekend in Portland"
    }
  ],
  "tools": [],
  "context": [],
  "forwardedProps": {}
}`,
    note: 'The browser names the thread, the run and the message. There’s no model name and no key in here.',
  },
  {
    id: 'graph',
    where: 'Server',
    label: 'The graph answers',
    language: 'Python',
    code: `async def generate(state: MessagesState) -> dict:
    system_prompt = (PROMPTS_DIR / "streaming.md").read_text()
    messages = [SystemMessage(content=system_prompt)] + state["messages"]
    response = await llm.ainvoke(messages)
    return {"messages": [response]}`,
    note: 'FastAPI hands the request to the graph. Nothing in this function is about AG-UI or Angular.',
  },
  {
    id: 'events',
    where: 'Network',
    label: 'The bridge streams events',
    language: 'Server-sent events',
    code: `RUN_STARTED
STEP_STARTED          generate
TEXT_MESSAGE_START    assistant
TEXT_MESSAGE_CONTENT  "Start at "
TEXT_MESSAGE_CONTENT  "Powell’s Books "
TEXT_MESSAGE_CONTENT  "on Saturday, "
TEXT_MESSAGE_CONTENT  "then walk "
TEXT_MESSAGE_CONTENT  "the waterfront "
TEXT_MESSAGE_CONTENT  "on Sunday."
TEXT_MESSAGE_END
STATE_SNAPSHOT
STEP_FINISHED         generate
STATE_SNAPSHOT
MESSAGES_SNAPSHOT     2 messages
RUN_FINISHED`,
    note: 'All eight text events carry one message ID, and so does the reply in the snapshot. The server has `emit_raw_events` off, so these are all the events there are.',
  },
  {
    id: 'signals',
    where: 'Browser',
    label: 'The signals settle',
    language: 'TypeScript',
    code: `agent.status();            // 'idle'
agent.messages().length;   // 2
agent.messages()[1].content;
// 'Start at Powell’s Books on Saturday, then walk the waterfront on Sunday.'`,
    note: '`submit()` resolves with `success` when `RUN_FINISHED` arrives and the stream closes.',
  },
];

export type MistakeId = 'recorded' | 'ids' | 'order' | 'start' | 'finish';

export interface Screen {
  /** The chat's rows after the user's own message. */
  rows: readonly string[];
  /** The error the chat shows, if there is one. */
  error: string | null;
}

export interface Mistake {
  id: MistakeId;
  label: string;
  /** What this server gets wrong, in a sentence. */
  what: string;
  /** Text events as this server sends them; `wrong` marks the mistake. */
  events: readonly { event: string; detail: string; wrong?: boolean }[];
  streaming: Screen;
  ended: Screen;
}

const FAILED = 'The agent request failed.';
const DROPPED = 'The connection dropped. We could not confirm whether the request completed.';

const mistakes: readonly Mistake[] = [
  {
    id: 'recorded',
    label: 'As recorded',
    what: 'One ID, in order, with an ending.',
    events: [
      { event: 'TEXT_MESSAGE_START', detail: 'reply' },
      { event: 'TEXT_MESSAGE_CONTENT', detail: 'reply "Start at "' },
      { event: 'TEXT_MESSAGE_CONTENT', detail: 'reply "Powell’s Books "' },
      { event: 'MESSAGES_SNAPSHOT', detail: 'reply' },
      { event: 'RUN_FINISHED', detail: '' },
    ],
    streaming: { rows: [reply], error: null },
    ended: { rows: [reply], error: null },
  },
  {
    id: 'ids',
    label: 'A new ID for every chunk',
    what: 'The server makes an ID each time it sends text.',
    events: [
      { event: 'TEXT_MESSAGE_START', detail: 'reply-1', wrong: true },
      { event: 'TEXT_MESSAGE_CONTENT', detail: 'reply-1 "Start at "', wrong: true },
      { event: 'TEXT_MESSAGE_START', detail: 'reply-2', wrong: true },
      { event: 'TEXT_MESSAGE_CONTENT', detail: 'reply-2 "Powell’s Books "', wrong: true },
      { event: 'MESSAGES_SNAPSHOT', detail: 'reply' },
      { event: 'RUN_FINISHED', detail: '' },
    ],
    streaming: {
      rows: ['Start at ', 'Powell’s Books ', 'on Saturday, ', 'then walk ', 'the waterfront ', 'on Sunday.'],
      error: null,
    },
    ended: { rows: [reply], error: null },
  },
  {
    id: 'order',
    label: 'Chunks out of order',
    what: 'Two chunks swap places on their way out of the server.',
    events: [
      { event: 'TEXT_MESSAGE_START', detail: 'reply' },
      { event: 'TEXT_MESSAGE_CONTENT', detail: 'reply "Powell’s Books "', wrong: true },
      { event: 'TEXT_MESSAGE_CONTENT', detail: 'reply "Start at "', wrong: true },
      { event: 'MESSAGES_SNAPSHOT', detail: 'reply' },
      { event: 'RUN_FINISHED', detail: '' },
    ],
    streaming: {
      rows: ['Powell’s Books Start at on Saturday, then walk the waterfront on Sunday.'],
      error: null,
    },
    ended: { rows: [reply], error: null },
  },
  {
    id: 'start',
    label: 'Text with no start',
    what: 'The server sends text without announcing the message first.',
    events: [
      { event: 'TEXT_MESSAGE_CONTENT', detail: 'reply "Start at "', wrong: true },
      { event: 'TEXT_MESSAGE_CONTENT', detail: 'reply "Powell’s Books "' },
      { event: 'MESSAGES_SNAPSHOT', detail: 'reply' },
      { event: 'RUN_FINISHED', detail: '' },
    ],
    streaming: { rows: [], error: FAILED },
    ended: { rows: [], error: FAILED },
  },
  {
    id: 'finish',
    label: 'No ending',
    what: 'The server closes the stream without RUN_FINISHED.',
    events: [
      { event: 'TEXT_MESSAGE_START', detail: 'reply' },
      { event: 'TEXT_MESSAGE_CONTENT', detail: 'reply "Start at "' },
      { event: 'TEXT_MESSAGE_CONTENT', detail: 'reply "Powell’s Books "' },
      { event: 'MESSAGES_SNAPSHOT', detail: 'reply' },
      { event: 'stream closes', detail: '', wrong: true },
    ],
    streaming: { rows: [reply], error: null },
    ended: { rows: [reply], error: DROPPED },
  },
];

export const fullstackScenario = {
  threadplaneVersion: TUTORIAL_THREADPLANE_VERSION,
  question,
  reply,
  stops,
  mistakes,
  /** The mistake the figure opens on: the one that hides best. */
  opens: 1,
} as const;
