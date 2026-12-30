import { richGuides } from './chat-guides-rich';
import { sessionGuides } from './chat-guides-session';
import { threadGuides } from './chat-guides-thread';

const guides = {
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
    const section = group === 'concepts' ? 'concepts' : 'guides';
    byPath.set(`chat/${section}/${slug}`, { group, slug, ...config });
  }
}

export function getChatGuide(path: string) {
  return byPath.get(path.replace(/^\/docs\/(angular|react)\//, ''));
}
