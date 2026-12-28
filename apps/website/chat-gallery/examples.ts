import {
  completeDelivery,
  streamingDelivery,
  type ToolCallStatus,
  type Message,
  type ThreadDirectory,
  type Citation,
  type AgentError,
} from '@threadplane/core';
import type {
  ToolActivityInfo,
  ToolActivityPhase,
  TraceState,
} from '@threadplane/react/chat';
import type { FakeAgentSessionInit } from '@threadplane/core/testing';
import { basicCatalogId, type Inbound } from '@threadplane/a2ui';
import { galleryCatalogs } from '../src/lib/gallery-catalogs';

export type Example = (typeof galleryCatalogs.chat)[number];
export type Name = Example['name'];
export const catalog = {
  name: 'Chat',
  examples: galleryCatalogs.chat,
  providers: [],
};
const angularAliases: Partial<Record<Name, string>> = {
  ChatDebug: 'debug/ChatDebugComponent',
  Markdown: 'ChatStreamingMdComponent',
  ApprovalDialog: 'ChatApprovalCardComponent',
  OverflowMenu: 'threads/ChatOverflowMenuComponent',
  CitationPreview: 'citations/ChatCitationPreviewComponent',
  Select: 'select/ChatSelectComponent',
  Citations: 'citations/ChatCitationsComponent',
  CitationCard: 'citations/ChatCitationsCardComponent',
  ChatSidenav: 'threads/ChatSidenavComponent',
  ThreadList: 'threads/ChatThreadListComponent',
  ThreadSidebar: 'threads/ChatThreadSidebarComponent',
  ProjectList: 'threads/ChatProjectListComponent',
  ConfirmDialog: 'threads/ChatConfirmDialogComponent',
  TextTranscript: 'TextTranscriptComponent',
  ToolObservation: 'ToolObservationComponent',
  GenerativeUiSkeleton: 'ChatGenuiSkeletonComponent',
};
// Some Angular agent-bound views are composed from controlled components in React.
const reactAliases: Partial<Record<Name, string>> = {
  ApprovalDialog: 'ApprovalCard',
  Interrupt: 'StatusPanel',
  InterruptPanel: 'ApprovalCard',
  TimelineSlider: 'Timeline',
  ToolCallCard: 'ToolActivity',
  ToolCalls: 'ToolActivityGroup',
  Subagents: 'SubagentCard',
};
export function apiLink(name: Name, framework: 'angular' | 'react') {
  if (name === 'A2uiMessageSurfaces')
    return framework === 'angular'
      ? '/docs/api/angular/a2ui/A2uiMessageSurfacesComponent'
      : '/docs/api/react/a2ui/A2uiMessageSurfaces';
  if (framework === 'react') {
    if (name === 'ChatDebug') return '/docs/api/react/debug/ChatDebug';
    if (name === 'Markdown') return '/docs/api/react/markdown/Markdown';
    if (name === 'GenerativeUi' || name === 'ToolViews')
      return '/docs/api/react/render/RenderSpec';
  }
  const angular =
    angularAliases[name] ??
    (name.startsWith('Chat') ? name : 'Chat' + name) + 'Component';
  return (
    '/docs/api/' +
    framework +
    '/chat/' +
    (framework === 'angular' ? angular : reactAliases[name] ?? name)
  );
}

export const suggestions = [
  'Plan a day in Lisbon',
  'Find a quiet café',
  'Compare train tickets',
];
export const options = [
  { value: 'quick', label: 'Quick response' },
  { value: 'detailed', label: 'Detailed itinerary' },
  { value: 'budget', label: 'Budget planner' },
];
export const threads = [
  { id: 'lisbon', title: 'A weekend in Lisbon' },
  { id: 'porto', title: 'Trains to Porto' },
  { id: 'sintra', title: 'A day in Sintra' },
];
// Static, read-only directory. Each preview owns its current selection.
const directorySnapshot = {
  status: 'idle',
  threads: threads.map((thread, index) => ({
    ...thread,
    pinned: index === 0,
    archived: false,
    projectId: null,
  })),
  archived: [
    {
      id: 'belem',
      title: 'An afternoon in Belém',
      pinned: false,
      archived: true,
      projectId: null,
    },
  ],
} as const;
export const directory: ThreadDirectory = {
  getSnapshot: () => directorySnapshot,
  subscribe: () => () => undefined,
  refresh: async () => undefined,
  dispose: () => undefined,
};
export function searchThreads(query: string) {
  const term = query.trim().toLowerCase();
  return threads.filter((thread) => thread.title.toLowerCase().includes(term));
}
export const menu = [
  { id: 'pin', label: 'Pin conversation' },
  { id: 'archive', label: 'Archive conversation' },
];
export const tripState = { destination: 'Porto', seats: 2 };
export const checkpoints = [
  { id: 'route', label: 'Found a route', values: { ...tripState, seats: 0 } },
  { id: 'seats', label: 'Checked seats', values: tripState },
];
export const review = 'Reserve two seats on the 09:30 train to Porto?';
export function reviewResult(decision: string) {
  if (decision === 'accept') return 'Accepted in this preview.';
  if (decision === 'ignore') return 'Request ignored.';
  return 'Response sent in this preview.';
}
export const projects = [
  { id: 'plans', name: 'Travel plans' },
  { id: 'notes', name: 'Field notes' },
];
export const versions = [
  'What can I see in Lisbon?',
  'Plan a day in Lisbon.',
  'Plan a walking tour of Lisbon.',
];
export const approval = 'Save this itinerary?';
export const details = 'Lisbon · 3 days · 2 travelers';
export const reasoning =
  'A direct train before 10 am leaves the afternoon free in Porto. I’ll check departures first, then look for two seats together.';
export const tripRequest = 'Find a morning train from Lisbon to Porto for two.';
export const activity = {
  id: 'route',
  name: 'find_trains',
  label: 'Find trains to Porto',
  phase: 'complete',
  durationMs: 830,
  argumentsText: '{"from":"Lisbon","to":"Porto"}',
  resultText: '09:30 departure · 2 h 50 min',
  outcome: { text: 'Found a direct train at 09:30.' },
} as const;
export const trainCall = {
  id: activity.id,
  name: activity.name,
  status: 'complete',
  args: { from: 'Lisbon', to: 'Porto' },
  result: activity.resultText,
} as const;
const seat = {
  id: 'seats',
  name: 'check_seats',
  args: { train: 'IC 621', seats: 2 },
};
export const toolLabel = (name: string) =>
  name === seat.name
    ? 'Check seat availability'
    : name === activity.name
    ? activity.label
    : undefined;
export const toolOutcome = ({ id }: { id: string }) =>
  id === activity.id ? activity.outcome : undefined;

const callStates = ['complete', 'pending', 'running', 'error'] as const;
const activityStates = [
  ...callStates,
  'waiting',
  'stopped',
  'unknown',
  'receipt',
] as const;
export type PreviewState =
  | ToolActivityPhase
  | TraceState
  | 'streaming'
  | 'receipt';
export const previewStates: Partial<Record<Name, readonly PreviewState[]>> = {
  Reasoning: ['complete', 'streaming'],
  Trace: ['done', 'pending', 'running', 'error'],
  ToolCallCard: callStates,
  ToolCalls: callStates,
  ToolActivity: activityStates,
  ToolActivityGroup: activityStates,
};
const traces = {
  done: {
    meta: '2 steps',
    detail: 'The direct train to Porto takes 2 hours and 50 minutes.',
  },
  pending: { meta: 'Pending', detail: 'Waiting to check morning departures.' },
  running: {
    meta: '1 of 2 steps',
    detail: 'Checking the seat map for the 09:30 train…',
  },
  error: {
    meta: '1 failed',
    detail: 'The seat map didn’t load. Availability is unconfirmed.',
  },
};
const seatResult = 'Two adjacent seats available.';
const seatError = 'Seat lookup timed out.';
function seatCall(status: ToolCallStatus) {
  if (status === 'complete')
    return { ...seat, status, result: seatResult } as const;
  if (status === 'error') return { ...seat, status, error: seatError } as const;
  return { ...seat, status } as const;
}

// The compact examples mirror the agent's evidence. The activity examples
// also supply application-owned timing, retry actions and confirmed outcomes.
export function previewFor(state: PreviewState) {
  const trace: TraceState =
    state === 'pending' || state === 'running' || state === 'error'
      ? state
      : 'done';
  const call = seatCall(trace === 'done' ? 'complete' : trace);
  const phase =
    state === 'receipt' || state === 'streaming' || state === 'done'
      ? 'complete'
      : state;
  const compact: ToolActivityInfo = {
    id: seat.id,
    name: seat.name,
    label: toolLabel(seat.name),
    phase: call.status,
    argumentsText: JSON.stringify(seat.args, null, 2),
    resultText: call.status === 'complete' ? call.result : undefined,
    errorText: call.status === 'error' ? call.error : undefined,
  };
  const failure = 'Couldn’t confirm two seats together.';
  const item: ToolActivityInfo = {
    id: seat.id,
    name: seat.name,
    label: phase === 'running' ? 'Checking seats' : compact.label,
    argumentsText: JSON.stringify(seat.args),
    phase,
    ...(phase === 'complete' && { durationMs: 410, resultText: seatResult }),
    ...(phase === 'error' && {
      errorText: seatError,
      errorSummary: failure,
      outcome: { status: 'failed', text: failure, retry: { label: 'Retry' } },
    }),
    ...(state === 'receipt' && {
      name: 'hold_seats',
      label: 'Hold two seats',
      resultText: 'Seat hold IC-621-B15-B16 confirmed.',
      outcome: {
        status: 'receipt',
        lead: 'Two seats held.',
        text: 'Carriage B, seats 15 and 16.',
      },
    }),
  };
  return {
    delivery:
      state === 'streaming'
        ? streamingDelivery('trip')
        : completeDelivery('trip', 'success'),
    trace: { state: trace, ...traces[trace] },
    card: { ...call, label: compact.label },
    calls: [trainCall, call],
    compact,
    compactGroup: [
      {
        ...activity,
        durationMs: undefined,
        argumentsText: JSON.stringify(trainCall.args, null, 2),
      },
      compact,
    ],
    item,
    group: [{ ...activity, outcome: undefined }, item],
  };
}
export type Preview = ReturnType<typeof previewFor>;
export type PreviewAction = 'complete' | 'stopped';

export const markdown = [
  '### Lisbon to Porto',
  '**Intercity** · *direct service*[^rail]',
  '| Depart | Arrive | Fare |',
  '| :--- | :--- | ---: |',
  '| 09:30 | 12:20 | €32 |',
  '',
  '> Show your ticket before boarding.',
  '',
  '1. Find carriage `B`.',
  '2. Take seat ~~14~~ 16.',
  '',
  '---',
  '',
  '~~~json',
  '{"train": "IC 621", "seat": 16}',
  '~~~',
  '',
  '[Plan your visit](https://www.visitlisboa.com/)  ',
  'Train schedules at <https://www.cp.pt/>.',
  '',
  '[^rail]: Comboios de Portugal [Timetables](https://www.cp.pt/) Train routes in Portugal.',
  '',
].join('\n');

export const messageFrame = {
  version: '1.0',
  createSurface: {
    catalogId: basicCatalogId,
    surfaceId: 'train',
    components: [
      { id: 'root', component: 'Column', children: ['trip', 'choose'] },
      {
        id: 'trip',
        component: 'Text',
        text: '**Lisbon → Porto** · 09:30 – 12:20',
      },
      {
        id: 'choose',
        component: 'Button',
        child: 'label',
        action: { event: { name: 'selectTrain' } },
      },
      { id: 'label', component: 'Text', text: 'Choose this train' },
    ],
  },
} satisfies Inbound;
export const messageSource = JSON.stringify(messageFrame);
export const fare = { lead: 'Lisbon → Porto', tone: 'success' };
export const train = { lead: activity.outcome.text, tone: 'success' };
export function statusSpec(props: typeof fare) {
  return { root: 'trip', elements: { trip: { type: 'find_trains', props } } };
}
export const citations: Citation[] = [
  {
    id: 'lisbon',
    index: 1,
    title: 'Visit Lisboa',
    url: 'https://www.visitlisboa.com/',
    snippet: 'Explore the neighborhoods of Lisbon.',
  },
  {
    id: 'rail',
    index: 2,
    title: 'Comboios de Portugal',
    url: 'https://www.cp.pt/',
    snippet: 'Train routes and timetables in Portugal.',
  },
];
export const error: AgentError = {
  kind: 'connection',
  message: 'The connection dropped.',
  retryable: true,
};
const walk = 'Walk down to the river, then take a break at Praça do Comércio.';
export const messages: Message[] = [
  {
    id: 'q',
    role: 'user',
    content: 'Where should I start in Lisbon?',
    delivery: completeDelivery('q', 'success'),
  },
  {
    id: 'a',
    role: 'assistant',
    content: `Start in **Alfama**. ${walk}`,
    delivery: completeDelivery('a', 'success'),
  },
];
export const transcript: Message[] = [
  messages[0],
  { ...messages[1], content: `Start in Alfama. ${walk}` },
];
export const sourced = { ...messages[1], citations };
export const child = {
  id: 'route',
  name: 'Travel planner',
  description: 'Compare train routes',
  status: 'complete',
} as const;
export const activeChildren = [
  { ...child, status: 'running', messages: [] },
  {
    id: 'hotels',
    name: 'Hotel finder',
    description: 'Find rooms near the station',
    status: 'pending',
    messages: [],
  },
] as const;
export const childReply = traces.done.detail;
export const replies = [
  'For the afternoon, take the tram to **Belém** and try a warm pastel de nata.',
  'Finish the day with a sunset walk along the Tagus.',
];
export const tokenDelay = 85;
export const chatSession: FakeAgentSessionInit = {
  messages,
  async onSubmit(_input, fake) {
    const stops = fake.stopCount;
    const stream = fake.stream();
    const reply = replies[(fake.submits.length - 1) % replies.length];
    for (const token of reply.split(/(?<= )/)) {
      await new Promise((resolve) => window.setTimeout(resolve, tokenDelay));
      if (fake.disposed || fake.stopCount !== stops) return 'aborted';
      stream.append(token);
    }
    stream.complete();
    return 'success';
  },
};
