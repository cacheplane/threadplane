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
      label: 'Chart type',
      options: [
        ['bars', 'Bars'],
        ['line', 'Line'],
      ],
    },
    'how-it-works': {
      label: 'Report time',
      options: [
        ['morning', '9 AM'],
        ['noon', 'Noon'],
      ],
    },
    quickstart: {
      label: 'Itinerary',
      options: [
        ['both', 'Two stops'],
        ['one', 'One stop'],
      ],
    },
    installation: {
      label: 'Availability',
      options: [
        ['available', 'In stock'],
        ['sold', 'Sold out'],
      ],
    },
    registry: {
      label: 'Badge registration',
      options: [
        ['registered', 'Badge'],
        ['missing', 'Missing'],
        ['plain', 'Text'],
      ],
    },
    'element-rendering': {
      label: 'Deployment details',
      options: [
        ['summary', 'Summary'],
        ['detail', 'Details'],
      ],
    },
    specs: {
      label: 'Spec snapshot',
      options: [
        ['card', 'Card'],
        ['status', 'Status'],
        ['complete', 'Complete'],
      ],
    },
    'repeat-loops': {
      label: 'Review queue',
      options: [
        ['two', '2 rows'],
        ['three', '3 rows'],
        ['empty', 'Empty'],
      ],
    },
    'computed-functions': {
      label: 'Build count',
      options: [
        ['seven', '7 builds'],
        ['twelve', '12 builds'],
        ['zero', '0'],
      ],
    },
    'state-store': {
      label: 'Profile name',
      options: [
        ['alice', 'Alice'],
        ['sam', 'Sam'],
      ],
    },
    events: {
      label: 'Draft action',
      options: [
        ['save', 'Save'],
        ['publish', 'Publish'],
      ],
    },
    lifecycle: {
      label: 'Metric visibility',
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
  'answer-ui': {
    introduction: {
      section: 'getting-started',
      label: 'Interactive replies',
      options: [
        ['context', 'Token budget'],
        ['schedule', 'Schedule'],
      ],
    },
    quickstart: {
      section: 'getting-started',
      label: 'Printing estimate',
      options: [
        ['answer', 'Standard'],
        ['rush', 'Rush pickup'],
      ],
    },
    'installation': {
      section: 'getting-started',
      label: 'Installation',
      options: [
        ['temperature', 'Enabled'],
        ['disabled', 'Disabled'],
      ],
    },
    'message-format': {
      section: 'guides',
      label: 'Markdown and blocks',
      options: [
        ['distance', 'One block'],
        ['split', 'Two blocks'],
      ],
    },
    'controls-and-state': {
      section: 'guides',
      label: 'Controls and state',
      options: [
        ['plan', 'Plan'],
        ['reset', 'Reset'],
      ],
    },
    'charts-and-diagrams': {
      section: 'guides',
      label: 'Charts and diagrams',
      options: [
        ['latency', 'Latency'],
        ['sequence', 'Request path'],
      ],
    },
    'streaming': {
      section: 'guides',
      label: 'Streaming',
      options: [
        ['stream', 'Finish'],
        ['cut', 'Interrupt'],
      ],
    },
    'chat-history': {
      section: 'guides',
      label: 'Chat and history',
      options: [
        ['shipping', 'New reply'],
        ['saved', 'Saved thread'],
      ],
    },
    'custom-renderers': {
      section: 'guides',
      label: 'Custom renderers',
      options: [
        ['stepper', 'Stepper'],
        ['seats', 'Slider'],
      ],
    },
    'prompting-and-validation': {
      section: 'guides',
      label: 'Prompting and validation',
      options: [
        ['boxes', 'Correct'],
        ['wrong', 'Wrong total'],
      ],
    },
    'primitives': {
      section: 'reference',
      label: 'Primitive reference',
      options: [
        ['tokens', 'Tokens'],
        ['meter', 'Meter'],
        ['table', 'Table'],
      ],
    },
    'runtime-and-limits': {
      section: 'reference',
      label: 'Runtime and limits',
      options: [
        ['capacity', 'Complete'],
        ['truncated', 'Incomplete'],
      ],
    },
  },
  a2ui: {
    introduction: {
      section: 'getting-started',
      label: 'Build notifications',
      options: [
        ['create', 'Create'],
        ['update', 'Update'],
      ],
    },
    quickstart: {
      section: 'getting-started',
      label: 'Guest form',
      options: [
        ['empty', 'Empty'],
        ['prefilled', 'Prefilled'],
      ],
    },
    'message-protocol': {
      section: 'guides',
      label: 'Worker pool',
      options: [
        ['create', 'Create'],
        ['button', 'Button'],
        ['update', 'Update'],
      ],
    },
    'data-model': {
      section: 'guides',
      label: 'Reviewers',
      options: [
        ['list', 'List'],
        ['edit-one', 'Edit one'],
        ['replace-all', 'Replace all'],
      ],
    },
    'adapters-and-validation': {
      section: 'guides',
      label: 'Pickup date',
      options: [
        ['out-of-range', 'Out of range'],
        ['last-day', 'Last day'],
      ],
    },
    schema: {
      section: 'reference',
      label: 'Email preferences',
      options: [
        ['literal', 'Literal'],
        ['binding', 'Binding'],
      ],
    },
    'parser-resolver-guards': {
      section: 'reference',
      label: 'Message inspector',
      options: [
        ['missing-child', 'Missing child'],
        ['complete', 'Complete'],
      ],
    },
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
  section?: 'getting-started' | 'guides' | 'reference';
  group: keyof typeof guides;
  slug: string;
  label: string;
  options: readonly (readonly [string, string])[];
}

const byPath = new Map<string, ChatGuide>();
for (const group of Object.keys(guides) as ChatGuide['group'][]) {
  for (const [slug, config] of Object.entries(guides[group])) {
    if ((group === 'answer-ui' || group === 'a2ui') && 'section' in config) {
      byPath.set(`${group}/${config.section}/${slug}`, { group, slug, ...config });
      continue;
    }
    if (group === 'render') {
      const section = ['introduction', 'quickstart', 'installation'].includes(
        slug
      )
        ? 'getting-started'
        : slug === 'json-render-vs-a2ui' || slug === 'how-it-works'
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
