import type {
  GalleryLibrary,
  galleryCatalogs,
} from '../src/lib/gallery-catalogs';

type ComponentName<Library extends GalleryLibrary> =
  (typeof galleryCatalogs)[Library extends 'a2ui'
    ? 'a2ui' | 'foundation'
    : Library][number]['name'];

// Basic and Foundation use different capitalization for the same control.
const breakfast = 'Let guests include breakfast in their stay.';

const descriptions = {
  chat: {
    Chat: 'Stream a reply and continue the conversation.',
    ChatInput: 'Compose and send a message to an agent.',
    MessageList: 'Display a conversation in chronological order.',
    ApprovalCard: 'Let someone review a proposed action before it runs.',
    ApprovalDialog: 'Ask for approval in a dialog before saving an itinerary.',
    ApprovalRecord: 'Show the decision on an earlier approval request.',
    Welcome: 'Invite someone to start a conversation with a first message.',
    WelcomeSuggestion: 'Offer a starter prompt with a short description.',
    Suggestions: 'Give someone a choice of prompts to try next.',
    Select: 'Choose how the agent should format its reply.',
    ChatMessage: 'Display a single message from the user.',
    MessageEditor: 'Revise a sent message or cancel the edit.',
    MessageActions: 'Let someone copy a reply or rate its usefulness.',
    MessageVersions: 'Step through earlier versions of a message.',
    TextTranscript: 'Show a conversation as a plain text transcript.',
    Markdown: 'Render tables, citations and code blocks in a reply.',
    GenerativeUi: 'Render a status panel from an agent’s UI description.',
    A2uiMessageSurfaces: 'Embed interactive A2UI controls in a message.',
    Reasoning: 'Show the thinking behind an answer.',
    Trace: 'Group the steps in a run into one expandable timeline.',
    ToolActivity: 'Show the status and result of a tool call.',
    ToolCallCard: 'Inspect a single tool call as its status changes.',
    ToolCalls: 'Track related tool calls together in a compact list.',
    ToolViews: 'Display a tool result with a custom view.',
    ToolActivityGroup:
      'Group tool calls inside a reply and retry failed steps.',
    ToolObservation: 'Inspect the arguments and result of a tool call.',
    SubagentCard: 'Show a delegated task and the subagent’s reply.',
    Subagents: 'Track the progress of several subagents at once.',
    Citations: 'Collect the sources for an answer in a collapsible list.',
    CitationCard: 'Show a source title, excerpt and link in one card.',
    CitationPreview: 'Preview a source without leaving the conversation.',
    TypingIndicator: 'Signal that the agent is preparing a reply.',
    GenerativeUiSkeleton: 'Reserve space while a generated view loads.',
    StatusPanel: 'Pair a status update with supporting details.',
    Interrupt: 'Explain why the agent paused and what it needs.',
    InterruptPanel: 'Accept, edit, answer or ignore a request from the agent.',
    ChatError: 'Explain a connection failure and offer a retry.',
    ScrollBubble: 'Offer a shortcut to the latest message.',
    ChatWindow: 'Arrange a header, messages and a composer in one window.',
    ChatSidenav: 'Open a drawer to find or start a conversation.',
    ThreadList: 'Switch between conversations and rename a thread.',
    ThreadSidebar: 'Browse pinned, recent and archived conversations.',
    HistorySearchPalette: 'Find a past conversation by title.',
    OverflowMenu: 'Keep thread actions like pin and archive in a menu.',
    Timeline: 'Browse checkpoints from a conversation.',
    TimelineSlider: 'Select a checkpoint to replay or fork a conversation.',
    ChatDebug: 'Compare the current state with an earlier checkpoint.',
    ProjectList: 'Switch between projects and rename them in place.',
    ConfirmDialog: 'Ask for confirmation before archiving a thread.',
    LauncherButton: 'Give people a compact button to open chat.',
    ChatPopup: 'Open a conversation in a floating window.',
    ChatSidebar: 'Keep a conversation open alongside the page.',
  },
  a2ui: {
    Card: 'Group a photo and stay details in a single card.',
    Button: 'Give the primary action more emphasis than the alternatives.',
    TextField: 'Bind a guest’s name to an editable text field.',
    Slider: 'Set a nightly budget within a range of prices.',
    CheckBox: breakfast,
    ChoicePicker: 'Choose one room type from a set of chips.',
    DateTimeInput: 'Enter a check-in date and time together.',
    Tabs: 'Switch between stay, dining and travel details.',
    Modal: 'Open a reservation summary without leaving the page.',
    List: 'Present related items in a vertical list.',
    Row: 'Place a route and its duration side by side.',
    Column: 'Stack a heading, dates and location vertically.',
    Divider: 'Separate the nightly rate from the total price.',
    Text: 'Format a short message with a heading and emphasis.',
    Icon: 'Show travel symbols using custom icons.',
    Image: 'Display a photo with a text alternative.',
    AudioPlayer: 'Play a boarding chime with the browser’s audio controls.',
    Video: 'Show a poster image before a video plays.',
    Switch: 'Turn price alerts on or off.',
    Checkbox: breakfast,
    Chips: 'Select several amenities to filter hotel options.',
    SegmentedButton: 'Arrange room choices as adjacent buttons.',
    RadioButton: 'Select one room type from a list of options.',
    OptionSelector: 'Choose a room type from a menu.',
    Search: 'Submit a destination search with the current query.',
    Datepicker: 'Pick arrival and departure dates as a range.',
    Timepicker: 'Enter a check-in time using a 24-hour clock.',
    ButtonGroup: 'Connect related actions in a single row of buttons.',
    IconButton: 'Mark a favorite with a heart button.',
    Dialog: 'Open a dialog to review the reservation details.',
    Banner: 'Announce a fare change and offer a next step.',
    Badge: 'Add a notification count to an icon.',
    ProgressIndicator: 'Show how much of the booking process is complete.',
  },
  render: {
    Card: 'Recalculate the total as the number of nights changes.',
    BarChart: 'Compare daily spending and select a day to see the amount.',
    Task: 'Bind each checkbox to its own task in a repeating list.',
    Button: 'Update the label and disable the button after a successful save.',
    TextField: 'Update a greeting as someone types their name.',
    Select: 'Store the selected room type in the spec’s state.',
    Checkbox: 'Show breakfast hours only when breakfast is included.',
    Stepper: 'Increase or decrease the traveler count within set limits.',
    Slider: 'Choose a numeric value within a range.',
    StatCard: 'Highlight a budget figure with a short label.',
    Badge: 'Show a booking status in a compact label.',
    Progress: 'Show how close a travel fund is to its goal.',
    Heading: 'Introduce an itinerary with a title.',
    PendingFallback: 'Show a placeholder until the fare becomes available.',
    Text: 'Display a travel tip as plain text.',
    Stack: 'Arrange a badge, route and departure time vertically.',
    Divider: 'Separate the cost breakdown from the total.',
  },
} satisfies {
  [Library in GalleryLibrary]: Record<ComponentName<Library>, string>;
};

export function galleryDescription(
  library: GalleryLibrary,
  name: string
): string {
  const entries: Record<string, string> = descriptions[library];
  return entries[name] ?? '';
}
