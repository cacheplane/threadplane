import {
  completeDelivery,
  type Message,
  type ThreadDirectory,
  type Citation,
  type AgentError,
} from '@threadplane/core';
import type { FakeAgentSessionInit } from '@threadplane/core/testing';
import { basicCatalogId, type Inbound } from '@threadplane/a2ui';
import {
  MessagesSquare,
  Send,
  MessageSquareText,
  List,
  BadgeCheck,
  Sparkles,
  PenLine,
  ThumbsUp,
  History,
  ListChecks,
  Lightbulb,
  ChevronDown,
  Layers,
  Wrench,
  FileJson,
  Bot,
  BookOpen,
  Link,
  LoaderCircle,
  Ellipsis,
  CircleAlert,
  Info,
  ScrollText,
  Folder,
  PanelsTopLeft,
  MessageSquarePlus,
  PanelRight,
  SquareArrowDown,
  CheckCheck,
  AppWindow,
  ClipboardList,
  CirclePause,
  MessageSquareWarning,
  Search,
  GitFork,
  SquareMenu,
  LayoutPanelTop,
  Bug,
} from 'lucide-react';

const groups = {
  Featured: {
    Chat: MessagesSquare,
    ChatInput: Send,
    MessageList: List,
    ApprovalCard: BadgeCheck,
    ApprovalDialog: SquareMenu,
    ApprovalRecord: CheckCheck,
  },
  Composition: {
    Welcome: Sparkles,
    WelcomeSuggestion: Lightbulb,
    Suggestions: ListChecks,
    Select: ChevronDown,
  },
  Messages: {
    ChatMessage: MessageSquareText,
    MessageEditor: PenLine,
    MessageActions: ThumbsUp,
    MessageVersions: History,
    TextTranscript: ScrollText,
    Markdown: FileJson,
    GenerativeUi: LayoutPanelTop,
    A2uiMessageSurfaces: PanelsTopLeft,
  },
  Activity: {
    Reasoning: Lightbulb,
    Trace: Layers,
    ToolActivity: Wrench,
    ToolCallCard: FileJson,
    ToolCalls: ListChecks,
    ToolViews: LayoutPanelTop,
    ToolActivityGroup: ClipboardList,
    ToolObservation: FileJson,
    SubagentCard: Bot,
    Subagents: Bot,
  },
  Sources: { Citations: BookOpen, CitationCard: Link, CitationPreview: Search },
  Feedback: {
    TypingIndicator: Ellipsis,
    GenerativeUiSkeleton: LoaderCircle,
    StatusPanel: Info,
    Interrupt: CirclePause,
    InterruptPanel: MessageSquareWarning,
    ChatError: CircleAlert,
    ScrollBubble: SquareArrowDown,
  },
  Navigation: {
    ChatWindow: LayoutPanelTop,
    ChatSidenav: PanelsTopLeft,
    ThreadList: PanelsTopLeft,
    ThreadSidebar: PanelRight,
    HistorySearchPalette: Search,
    OverflowMenu: Ellipsis,
    Timeline: History,
    TimelineSlider: GitFork,
    ChatDebug: Bug,
    ProjectList: Folder,
    ConfirmDialog: CheckCheck,
    LauncherButton: MessageSquarePlus,
    ChatPopup: AppWindow,
    ChatSidebar: PanelRight,
  },
};
export const symbols = {
  ...groups.Featured,
  ...groups.Composition,
  ...groups.Messages,
  ...groups.Activity,
  ...groups.Sources,
  ...groups.Feedback,
  ...groups.Navigation,
};
export type Name = keyof typeof symbols;
export type Example = { name: Name; group: string };
export const catalog = {
  name: 'Chat',
  examples: Object.entries(groups).flatMap(([group, items]) =>
    (Object.keys(items) as Name[]).map((name) => ({ name, group }))
  ),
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
  'The train arrives before lunch, leaving the afternoon free for a walk along the river.';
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
export const toolCall = {
  id: activity.id,
  name: activity.name,
  label: activity.label,
  args: { from: 'Lisbon', to: 'Porto' },
  result: activity.resultText,
};
export const activities = [
  activity,
  {
    id: 'seats',
    name: 'check_seats',
    label: 'Check seat availability',
    phase: 'complete',
    resultText: 'Two window seats available.',
  },
] as const;
export const toolCalls = [
  { ...toolCall, status: 'complete' },
  {
    id: 'seats',
    name: 'check_seats',
    args: { train: '09:30' },
    status: 'complete',
    result: activities[1].resultText,
  },
] as const;
export const toolLabel = (name: string) =>
  activities.find((activity) => activity.name === name)?.label;
export const toolOutcome = ({ id }: { id: string }) =>
  id === activity.id ? activity.outcome : undefined;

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
    content:
      'Start in **Alfama**. Walk down to the river, then take a break at Praça do Comércio.',
    delivery: completeDelivery('a', 'success'),
  },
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
export const childReply =
  'The direct train to Porto takes 2 hours and 50 minutes.';
export const chatSession: FakeAgentSessionInit = {
  messages,
  async onSubmit(_input, fake) {
    const stops = fake.stopCount;
    const stream = fake.stream();
    const reply =
      fake.submits.length % 2
        ? 'For the afternoon, take the tram to **Belém** and try a warm pastel de nata.'
        : 'Finish the day with a sunset walk along the Tagus.';
    for (const token of reply.split(/(?<= )/)) {
      await new Promise((resolve) => window.setTimeout(resolve, 85));
      if (fake.disposed || fake.stopCount !== stops) return 'aborted';
      stream.append(token);
    }
    stream.complete();
    return 'success';
  },
};
