import { strandsScenario } from '../strands-tutorial/scenario';

/**
 * The LangGraph tutorial's figures. A sketch: the thread IDs, titles and
 * replies are made up. The moves are the ones the post's app makes, and
 * scenario.spec.ts checks them against the routing helper, the sidebar and
 * the real LangGraph thread directory.
 */

const juniper = '3b6f0c52-9d41-4e8a-b7f2-61c0a8e4d915';
const cat = 'c8a27e10-5f3b-4d96-a0e1-2b9d74f6c3a8';
/** A thread that was deleted, so its link is stale. */
const deleted = '7e19d4a3-b2c6-4f08-9a5d-0c6e3f81b247';

const juniperTitle = 'Juniper word memory';
const catTitle = 'Grey cat name ideas';

const juniperChat = [
  { role: 'user', text: 'Remember the word juniper.' },
  { role: 'assistant', text: 'Got it: juniper.' },
] as const;
const catChat = [
  { role: 'user', text: 'Suggest a name for a grey cat.' },
  { role: 'assistant', text: 'How about Pewter?' },
] as const;

const juniperRow = { id: juniper, title: juniperTitle } as const;
const catRow = { id: cat, title: catTitle } as const;

/** What made the step happen, which decides whether the sidebar refreshed. */
export type ThreadEvent =
  | 'mount'
  | 'run-start'
  | 'run-end'
  | 'run'
  | 'new-chat'
  | 'select'
  | 'open-link';

export type ThreadStep = {
  readonly event: ThreadEvent;
  readonly action: string;
  readonly detail: string;
  /** The path after the step, as the address bar shows it. */
  readonly url: string;
  /** `activeThread()` after the step. */
  readonly active: string | null;
  readonly status: 'idle' | 'running';
  /** The threads the server holds, with `metadata.title` when written. */
  readonly server: readonly {
    readonly id: string;
    readonly title: string | null;
  }[];
  /** The sidebar's rows, newest first. */
  readonly rows: readonly { readonly id: string; readonly title: string }[];
  readonly chat: readonly {
    readonly role: 'user' | 'assistant';
    readonly text: string;
  }[];
};

const steps: readonly ThreadStep[] = [
  {
    event: 'mount',
    action: 'Open the app',
    detail:
      'A bare URL means no thread, so the signal starts as null and the chat is empty.',
    url: '/',
    active: null,
    status: 'idle',
    server: [],
    rows: [],
    chat: [],
  },
  {
    event: 'run-start',
    action: 'Send a message',
    detail:
      'The first message creates a thread on the server. onThreadId writes its ID into the signal, and the helper writes the signal into the URL. The sidebar hasn’t refreshed yet.',
    url: `/${juniper}`,
    active: juniper,
    status: 'running',
    server: [{ id: juniper, title: null }],
    rows: [],
    chat: juniperChat,
  },
  {
    event: 'run-end',
    action: 'Let the run end',
    detail:
      'title_thread wrote metadata.title inside the run, so the refresh brings the row in with its title.',
    url: `/${juniper}`,
    active: juniper,
    status: 'idle',
    server: [juniperRow],
    rows: [juniperRow],
    chat: juniperChat,
  },
  {
    event: 'new-chat',
    action: 'New chat',
    detail:
      'Sets the signal to null. The URL goes back to /, and the chat starts empty.',
    url: '/',
    active: null,
    status: 'idle',
    server: [juniperRow],
    rows: [juniperRow],
    chat: [],
  },
  {
    event: 'run',
    action: 'Send another message',
    detail:
      'A second thread gets its own ID, its own URL and, once the run ends, its own row.',
    url: `/${cat}`,
    active: cat,
    status: 'idle',
    server: [catRow, juniperRow],
    rows: [catRow, juniperRow],
    chat: catChat,
  },
  {
    event: 'select',
    action: 'Select the first conversation',
    detail:
      'threadSelected sets the signal to its ID. The agent loads that thread’s saved messages, and the URL follows.',
    url: `/${juniper}`,
    active: juniper,
    status: 'idle',
    server: [catRow, juniperRow],
    rows: [catRow, juniperRow],
    chat: juniperChat,
  },
  {
    event: 'mount',
    action: 'Reload the page',
    detail:
      'The helper reads the ID from the URL, the agent loads that thread again, and validate() confirms it exists.',
    url: `/${juniper}`,
    active: juniper,
    status: 'idle',
    server: [catRow, juniperRow],
    rows: [catRow, juniperRow],
    chat: juniperChat,
  },
  {
    event: 'open-link',
    action: 'Open a deleted thread’s link',
    detail:
      'The link names a thread the server no longer has. validate() resolves false, so the helper replaces the URL with /, and Back skips the dead link.',
    url: '/',
    active: null,
    status: 'idle',
    server: [catRow, juniperRow],
    rows: [catRow, juniperRow],
    chat: [],
  },
];

export const langGraphScenario = {
  threadplaneVersion: strandsScenario.threadplaneVersion,
  pins: {
    langgraph: '1.3.5',
    'langchain-openai': '1.3.2',
    'langgraph-cli': '0.5.2',
  },
  origin: 'localhost:4200',
  titleFallback: 'Untitled',
  /** The sidebar's own words for an empty list. */
  emptyLabel: 'No conversations yet.',
  ids: { juniper, cat, deleted },
  steps,
  /** Figure 2: one thread, read two ways. */
  reads: {
    sidebar: {
      label: 'The sidebar reads',
      call: 'client.threads.search({ limit: 50 })',
      field: 'metadata.title',
      rows: [catTitle, juniperTitle],
    },
    chat: {
      label: 'The chat reads',
      call: 'client.threads.getHistory(threadId)',
      field: 'values.messages',
      messages: juniperChat,
    },
  },
} as const;
