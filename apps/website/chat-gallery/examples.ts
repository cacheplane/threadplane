import {
  completeDelivery,
  type Message,
  type Citation,
  type AgentError,
} from '@threadplane/core';
import type { FakeAgentSessionInit } from '@threadplane/core/testing';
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
} from 'lucide-react';

const groups = {
  Featured: {
    Chat: MessagesSquare,
    ChatInput: Send,
    MessageList: List,
    ApprovalCard: BadgeCheck,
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
  },
  Activity: {
    Reasoning: Lightbulb,
    Trace: Layers,
    ToolActivity: Wrench,
    ToolActivityGroup: ClipboardList,
    ToolObservation: FileJson,
    SubagentCard: Bot,
  },
  Sources: { Citations: BookOpen, CitationCard: Link },
  Feedback: {
    TypingIndicator: Ellipsis,
    GenerativeUiSkeleton: LoaderCircle,
    StatusPanel: Info,
    ChatError: CircleAlert,
    ScrollBubble: SquareArrowDown,
  },
  Navigation: {
    ThreadList: PanelsTopLeft,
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
  Select: 'select/ChatSelectComponent',
  Citations: 'citations/ChatCitationsComponent',
  CitationCard: 'citations/ChatCitationsCardComponent',
  ThreadList: 'threads/ChatThreadListComponent',
  ProjectList: 'threads/ChatProjectListComponent',
  ConfirmDialog: 'threads/ChatConfirmDialogComponent',
  TextTranscript: 'TextTranscriptComponent',
  ToolObservation: 'ToolObservationComponent',
  GenerativeUiSkeleton: 'ChatGenuiSkeletonComponent',
};
export function apiLink(name: Name, framework: 'angular' | 'react') {
  const angular =
    angularAliases[name] ??
    (name.startsWith('Chat') ? name : 'Chat' + name) + 'Component';
  return (
    '/docs/api/' +
    framework +
    '/chat/' +
    (framework === 'angular' ? angular : name)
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
