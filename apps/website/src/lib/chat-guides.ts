import { activityComponents } from './chat-components-activity';
import { controlsComponents } from './chat-components-controls';
import { inspectionComponents } from './chat-components-inspection';
import { richGuides } from './chat-guides-rich';
import { sessionGuides } from './chat-guides-session';
import { threadGuides } from './chat-guides-thread';

const componentGroups = {
  shell: {
    chat: {
      label: 'Start a conversation',
      options: [
        ['welcome', 'Welcome'],
        ['header', 'Conversation'],
      ],
    },
  },
  panels: {
    'chat-popup': {
      label: 'Open the trip planner',
      options: [
        ['launcher', 'Launcher'],
        ['action', 'Page button'],
      ],
    },
    'chat-sidebar': {
      label: 'Position the chat panel',
      options: [
        ['push', 'Push content'],
        ['overlay', 'Overlay'],
      ],
    },
    'chat-sidenav': {
      label: 'Organize conversations',
      options: [
        ['recent', 'Recent'],
        ['archive', 'With archive'],
      ],
    },
  },
  controls: controlsComponents,
  activity: activityComponents,
  inspection: inspectionComponents,
} as const;

const guides = {
  ...componentGroups,
  migrations: {
    upgrading: {
      label: 'Session adapter',
      options: [
        ['langgraph', 'LangGraph'],
        ['ag-ui', 'AG-UI'],
      ],
    },
  },
  a2ui: {
    overview: {
      label: 'Flight search',
      options: [
        ['chat', 'Chat'],
        ['message', 'Message'],
        ['action', 'Action'],
      ],
    },
    'surface-component': {
      label: 'Booking surface',
      options: [
        ['live', 'Live'],
        ['snapshot', 'Read-only'],
      ],
    },
    'surface-store': {
      label: 'Update the booking',
      options: [
        ['update', 'Gate change'],
        ['delete', 'Remove'],
      ],
    },
    catalog: {
      label: 'Flight preferences',
      options: [
        ['basic', 'Basic'],
        ['custom', 'Override'],
        ['foundation', 'Foundation'],
      ],
    },
  },
  concepts: {
    'primitives-vs-compositions': {
      label: 'How to build the conversation',
      options: [
        ['chat', 'Chat'],
        ['primitives', 'Primitives'],
      ],
    },
    'message-model': {
      label: 'Assistant message delivery',
      options: [
        ['streaming', 'Streaming'],
        ['complete', 'Complete'],
        ['stopped', 'Stopped'],
      ],
    },
  },
  presentation: {
    theming: {
      label: 'Chat theme',
      options: [
        ['light', 'Light'],
        ['dark', 'Dark'],
        ['ocean', 'Ocean'],
      ],
    },
    markdown: {
      label: 'Markdown example',
      options: [
        ['table', 'Table'],
        ['code', 'Code'],
        ['list', 'List'],
      ],
    },
    streaming: {
      label: 'Stream a reply',
      options: [
        ['markdown', 'Markdown'],
        ['spec', 'json-render'],
      ],
    },
  },
  rich: richGuides,
  session: sessionGuides,
  thread: threadGuides,
  props: {
    'render-props': {
      label: 'Render prop',
      options: [
        ['default', 'Default'],
        ['result', 'Tool result'],
        ['call', 'Tool call'],
        ['activity', 'Activity'],
      ],
    },
  },
} as const;

export interface ChatGuide {
  group: keyof typeof guides;
  slug: string;
  label: string;
  options: readonly (readonly [string, string])[];
}

const byPath = new Map<string, ChatGuide>();
for (const group of Object.keys(guides) as ChatGuide['group'][]) {
  for (const [slug, config] of Object.entries(guides[group])) {
    const section =
      group in componentGroups
        ? 'components'
        : group === 'concepts' || group === 'a2ui' || group === 'migrations'
        ? group
        : 'guides';
    byPath.set(`chat/${section}/${slug}`, { group, slug, ...config });
  }
}

export function getChatGuide(path: string) {
  return byPath.get(path.replace(/^\/docs\/(angular|react)\//, ''));
}
