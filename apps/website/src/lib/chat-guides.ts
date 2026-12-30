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
  render: {
    introduction: {
      label: 'Stop name',
      options: [
        ['garden', 'Garden'],
        ['books', 'Books'],
      ],
    },
    quickstart: {
      label: 'Itinerary',
      options: [
        ['one', 'One stop'],
        ['both', 'Two stops'],
      ],
    },
    installation: {
      label: 'Heading',
      options: [
        ['portland', 'Portland'],
        ['seattle', 'Seattle'],
      ],
    },
    registry: {
      label: 'Stop component',
      options: [
        ['card', 'Card'],
        ['compact', 'Compact'],
      ],
    },
    'element-rendering': {
      label: 'Child keys',
      options: [
        ['morning', 'One stop'],
        ['both', 'Two stops'],
      ],
    },
    specs: {
      label: 'Spec snapshot',
      options: [
        ['first', 'First part'],
        ['complete', 'Complete'],
      ],
    },
    'repeat-loops': {
      label: 'Repeat items',
      options: [
        ['two', 'Two stops'],
        ['three', 'Three stops'],
      ],
    },
    'computed-functions': {
      label: 'Ticket total',
      options: [
        ['one', 'One guest'],
        ['three', 'Three guests'],
      ],
    },
    'state-store': {
      label: 'Store value',
      options: [
        ['garden', 'Garden'],
        ['books', 'Books'],
      ],
    },
    events: {
      label: 'Stop action',
      options: [
        ['save', 'Save'],
        ['remove', 'Remove'],
      ],
    },
    lifecycle: {
      label: 'Element lifecycle',
      options: [
        ['show', 'Show'],
        ['hide', 'Hide'],
      ],
    },
    'json-render-vs-a2ui': {
      label: 'Renderer',
      options: [
        ['spec', 'json-render'],
        ['surface', 'A2UI'],
      ],
    },
  },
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
    if (group === 'render') {
      const section = ['introduction', 'quickstart', 'installation'].includes(
        slug
      )
        ? 'getting-started'
        : slug === 'json-render-vs-a2ui'
        ? 'concepts'
        : 'guides';
      byPath.set(`render/${section}/${slug}`, { group, slug, ...config });
      continue;
    }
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
