import galleries from './docs-galleries.json';

export type GalleryLibrary = keyof typeof galleries;
export type GalleryCatalog = GalleryLibrary | 'foundation';

// Keep the docs navigation independent of the gallery runtimes. The order
// matches each gallery's examples, including the two distinct A2UI catalogs.
export const galleryGroups = {
  chat: {
    Featured: [
      'Chat',
      'ChatInput',
      'MessageList',
      'ApprovalCard',
      'ApprovalDialog',
      'ApprovalRecord',
    ],
    Composition: ['Welcome', 'WelcomeSuggestion', 'Suggestions', 'Select'],
    Messages: [
      'ChatMessage',
      'MessageEditor',
      'MessageActions',
      'MessageVersions',
      'TextTranscript',
      'Markdown',
      'GenerativeUi',
      'A2uiMessageSurfaces',
    ],
    Activity: [
      'Reasoning',
      'Trace',
      'ToolActivity',
      'ToolCallCard',
      'ToolCalls',
      'ToolViews',
      'ToolActivityGroup',
      'ToolObservation',
      'SubagentCard',
      'Subagents',
    ],
    Sources: ['Citations', 'CitationCard', 'CitationPreview'],
    Feedback: [
      'TypingIndicator',
      'GenerativeUiSkeleton',
      'StatusPanel',
      'Interrupt',
      'InterruptPanel',
      'ChatError',
      'ScrollBubble',
    ],
    Navigation: [
      'ChatWindow',
      'ChatSidenav',
      'ThreadList',
      'ThreadSidebar',
      'HistorySearchPalette',
      'OverflowMenu',
      'Timeline',
      'TimelineSlider',
      'ChatDebug',
      'ProjectList',
      'ConfirmDialog',
      'LauncherButton',
      'ChatPopup',
      'ChatSidebar',
    ],
  },
  a2ui: {
    Featured: ['Card', 'Button', 'TextField', 'Slider'],
    Inputs: ['CheckBox', 'ChoicePicker', 'DateTimeInput'],
    Layout: ['Tabs', 'Modal', 'List', 'Row', 'Column', 'Divider'],
    Content: ['Text', 'Icon', 'Image', 'AudioPlayer', 'Video'],
  },
  foundation: {
    Featured: ['Card', 'Button', 'TextField', 'Slider'],
    Inputs: [
      'Switch',
      'Checkbox',
      'Chips',
      'SegmentedButton',
      'RadioButton',
      'OptionSelector',
      'Search',
      'Datepicker',
      'Timepicker',
      'ButtonGroup',
      'IconButton',
    ],
    Layout: ['Dialog', 'List', 'Row', 'Column', 'Divider'],
    Content: ['Banner', 'Badge', 'ProgressIndicator', 'Text', 'Icon', 'Image'],
  },
  render: {
    Featured: ['Card', 'BarChart', 'Task', 'Button'],
    Inputs: ['TextField', 'Select', 'Checkbox', 'Stepper', 'Slider'],
    Data: ['StatCard', 'Badge', 'Progress'],
    'Content & layout': [
      'Heading',
      'PendingFallback',
      'Text',
      'Stack',
      'Divider',
    ],
  },
} as const satisfies Record<GalleryCatalog, Record<string, readonly string[]>>;

function components<Name extends string>(
  groups: Record<string, readonly Name[]>
): readonly { name: Name; group: string }[] {
  return Object.entries(groups).flatMap(([group, names]) =>
    names.map((name) => ({ name, group }))
  );
}

export const galleryCatalogs = {
  chat: components(galleryGroups.chat),
  a2ui: components(galleryGroups.a2ui),
  foundation: components(galleryGroups.foundation),
  render: components(galleryGroups.render),
};

export function galleryHref(catalog: GalleryCatalog, name: string): string {
  if (catalog === 'foundation')
    return galleries.a2ui.path + '#Foundation/' + name;
  if (catalog === 'a2ui') return galleries.a2ui.path + '#Basic/' + name;
  return galleries[catalog].path + '#' + name;
}
