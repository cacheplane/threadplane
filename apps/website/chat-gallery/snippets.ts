import type { Usage } from '../galleries/usage';
import { messageFrame, type Name } from './examples';

// Keep the public bindings. Sessions, data and event handlers belong to the host app.
export const snippets = {
  Chat: {
    angular: '<chat [agent]="agent" />',
    react: '<Chat session={session} />',
  },
  ChatInput: {
    angular: `<chat-input
  [agent]="agent"
  placeholder="Ask about Lisbon…"
/>`,
    react: `<ChatInput
  onSubmit={sendMessage}
  placeholder="Ask about Lisbon…"
/>`,
  },
  MessageList: {
    angular: `<chat-message-list [agent]="agent">
  <ng-template chatMessageTemplate="human" let-message>
    <chat-message role="user">{{ message.content }}</chat-message>
  </ng-template>
  <ng-template chatMessageTemplate="ai" let-message>
    <chat-message role="assistant">{{ message.content }}</chat-message>
  </ng-template>
</chat-message-list>`,
    react: '<MessageList rows={content.project(snapshot)} />',
  },
  ApprovalCard: {
    angular: `<chat-approval-card
  [agent]="agent"
  [request]="request"
  presentation="inline"
  title="Save this itinerary?"
  approveLabel="Save"
  cancelLabel="Cancel"
  [autoFocus]="false"
  (action)="decide($event)"
>
  <ng-template #body>{{ details }}</ng-template>
</chat-approval-card>`,
    react: `<ApprovalCard
  title="Save this itinerary?"
  autoFocus={false}
  actions={actions}
>
  {details}
</ApprovalCard>`,
  },
  ApprovalDialog: {
    angular: `<chat-approval-card
  [agent]="agent"
  [request]="request"
  presentation="dialog"
  title="Save this itinerary?"
  (action)="decide($event)"
>
  <ng-template #body>{{ details }}</ng-template>
</chat-approval-card>`,
    react: `<ApprovalCard
  presentation="dialog"
  title="Save this itinerary?"
  actions={actions}
  onDismiss={close}
>
  {details}
</ApprovalCard>`,
  },
  ApprovalRecord: {
    angular:
      '<chat-approval-record verdict="approved" label="Save itinerary" />',
    react: '<ApprovalRecord verdict="approved" label="Save itinerary" />',
  },
  Markdown: {
    angular: '<chat-streaming-md [document]="document" />',
    react: '<Markdown snapshot={snapshot} citationPreview />',
  },
  A2uiMessageSurfaces: {
    json: {
      value: messageFrame,
      hint: 'For one complete message, use JSON.stringify(frame) as source and set streaming to false.',
    },
    angular: `<a2ui-message-surfaces
  [source]="source"
  [streaming]="false"
  [submitAction]="selectTrain"
/>`,
    react: `<A2uiMessageSurfaces
  content={{ source, streaming: false }}
  onAction={selectTrain}
/>`,
  },
  ChatDebug: {
    angular: `<chat-debug
  [agent]="agent"
  dock="bottom"
  storageKey=""
  (replayRequested)="replay($event)"
  (forkRequested)="fork($event)"
/>`,
    react: `<ChatDebug
  contextKey={contextKey}
  current={current}
  checkpointPage={checkpoints}
  selection={selection}
  inspection={inspection}
  onInspect={inspect}
  defaultDock="bottom"
  defaultTab="timeline"
/>`,
  },
  ToolViews: {
    angular: '<chat-tool-views [agent]="agent" [views]="views" />',
    react: '<RenderSpec spec={toolResultSpec} registry={registry} />',
  },
  GenerativeUi: {
    angular: '<chat-generative-ui [spec]="spec" [registry]="registry" />',
    react: '<RenderSpec spec={spec} registry={registry} />',
  },
  Interrupt: {
    angular: '<chat-interrupt [agent]="agent" />',
    react:
      '<StatusPanel tone="warning" lead="Agent paused.">{reason}</StatusPanel>',
  },
  InterruptPanel: {
    angular: `<chat-interrupt-panel
  [agent]="agent"
  (action)="review($event)"
/>`,
    react: `<ApprovalCard
  lead="Agent paused. Review needed."
  actions={['Accept', 'Edit', 'Respond', 'Ignore'].map(label => ({
    id: label.toLowerCase(),
    label,
    variant: label === 'Ignore' ? 'text' : 'outline',
    onSelect: () => review(label.toLowerCase()),
  }))}
>
  {reason}
</ApprovalCard>`,
  },
  ToolCalls: {
    angular:
      '<chat-tool-calls [agent]="agent" [toolLabel]="toolLabel" [toolOutcome]="toolOutcome" />',
    react: '<ToolActivityGroup activities={activities} />',
  },
  Subagents: {
    angular: '<chat-subagents [agent]="agent" />',
    react: `{activeChildren.map(child => (
  <SubagentCard key={child.id} subagent={child} />
))}`,
  },
  ChatSidenav: {
    angular: `<chat-sidenav-scrim [open]="open()" (dismiss)="open.set(false)" />
<chat-sidenav
  mode="drawer"
  [open]="open()"
  (openChange)="open.set($event)"
  [threads]="threads"
  (threadSelected)="selectThread($event)"
  (newChat)="newChat()"
  (searchOpened)="search()"
/>`,
    react: `<>
  <ChatSidenavScrim open={open} onDismiss={() => setOpen(false)} />
  <ChatSidenav
    mode="drawer"
    open={open}
    onOpenChange={setOpen}
    onModeChange={setMode}
    onNewChat={newChat}
    onSearch={search}
  >
    <ChatSidenavSections threads={threads} onThreadSelect={selectThread} />
  </ChatSidenav>
</>`,
  },
  ChatWindow: {
    angular: `<chat-window>
  <strong chatHeader>Trip planner</strong>
  <chat-message chatBody role="user">{{ question }}</chat-message>
  <chat-input chatFooter [agent]="agent" />
</chat-window>`,
    react: `<ChatWindow
  header={<strong>Trip planner</strong>}
  footer={<ChatInput onSubmit={sendMessage} />}
>
  <ChatMessage role="user">{question}</ChatMessage>
</ChatWindow>`,
  },
  HistorySearchPalette: {
    angular: `<chat-history-search-palette
  [open]="open()"
  (closed)="open.set(false)"
  [(query)]="query"
  [results]="searchThreads(query())"
  (threadSelected)="selectThread($event)"
/>`,
    react: `<HistorySearchPalette
  open={open}
  query={query}
  results={searchThreads(query)}
  onSelect={selectThread}
  onQueryChange={setQuery}
  onClose={() => setOpen(false)}
/>`,
  },
  OverflowMenu: {
    angular: `<button
  #trigger
  type="button"
  aria-label="Thread actions"
  aria-haspopup="menu"
  [attr.aria-expanded]="open()"
  (click)="open.set(!open())"
>⋯</button>
<chat-overflow-menu
  label="Thread actions"
  [anchor]="trigger"
  [open]="open()"
  [items]="items"
  (itemSelected)="choose($event)"
  (closed)="open.set(false)"
/>`,
    react: `<OverflowMenu
  label="Thread actions"
  open={open}
  items={items}
  onOpenChange={setOpen}
  onSelect={choose}
/>`,
  },
  Timeline: {
    angular: `<chat-timeline
  [agent]="agent"
  [selectedId]="selected()"
  (checkpointSelected)="selected.set($event.id ?? '')"
/>`,
    react:
      '<Timeline items={checkpoints} selectedId={selected} onSelect={select} />',
  },
  TimelineSlider: {
    angular: `<chat-timeline-slider
  [agent]="agent"
  (replayRequested)="replay($event)"
  (forkRequested)="fork($event)"
/>`,
    react: `<Timeline
  heading="Timeline"
  items={checkpoints}
  selectedId={selected}
  onSelect={select}
  onReplay={replay}
  onFork={fork}
/>`,
  },
  ToolCallCard: {
    angular: '<chat-tool-call-card [toolCall]="toolCall" />',
    react: `<ToolActivity
  activity={activity}
  defaultExpanded={activity.phase === 'running' || activity.phase === 'error'}
/>`,
  },
  CitationPreview: {
    angular: '<chat-citation-preview [citation]="citation" />',
    react: '<CitationPreview citation={citation} presentation="inline" />',
  },
  Welcome: {
    angular: `<chat-welcome>
  <chat-input chatWelcomeInput [agent]="agent" />
</chat-welcome>`,
    react: `<Welcome>
  <ChatInput onSubmit={sendMessage} />
</Welcome>`,
  },
  WelcomeSuggestion: {
    angular: `<chat-welcome-suggestion
  label="Explore Lisbon"
  value="Explore Lisbon"
  (selected)="sendMessage($event)"
/>`,
    react: `<WelcomeSuggestion
  label="Explore Lisbon"
  value="Explore Lisbon"
  onSelect={sendMessage}
/>`,
  },
  Suggestions: {
    angular: `<chat-suggestions
  [suggestions]="suggestions"
  (selected)="sendMessage($event)"
/>`,
    react: `<Suggestions
  suggestions={suggestions}
  onSelect={sendMessage}
/>`,
  },
  Select: {
    angular: `<chat-select
  menuLabel="Response style"
  [options]="options"
  [(value)]="style"
/>`,
    react: `<Select
  label="Response style"
  options={options}
  value={style}
  onValueChange={setStyle}
  open={open}
  onOpenChange={setOpen}
/>`,
  },
  ChatMessage: {
    angular: '<chat-message role="user">{{ text }}</chat-message>',
    react: '<ChatMessage role="user">{text}</ChatMessage>',
  },
  MessageEditor: {
    angular: `<chat-message-editor
  [content]="draft"
  (send)="save($event)"
  (cancel)="cancel()"
/>`,
    react: `<MessageEditor
  content={draft}
  onSend={save}
  onCancel={cancel}
/>`,
  },
  MessageActions: {
    angular: `<chat-message-actions
  [content]="reply"
  [canRegenerate]="false"
  (ratingChange)="rate($event)"
/>`,
    react: `<>
  <MessageActions actions={actions} />
  <MessageRating messageId={id} value={rating} onValueChange={rate} />
</>`,
  },
  MessageVersions: {
    angular: `<chat-message-versions
  [index]="version()"
  [count]="versions.length"
  (select)="version.set($event)"
/>`,
    react: `<MessageVersions
  index={version}
  count={versions.length}
  onSelect={setVersion}
/>`,
  },
  TextTranscript: {
    angular: '<threadplane-text-transcript [messages]="messages" />',
    react: '<TextTranscript messages={messages} />',
  },
  Reasoning: {
    angular: `<chat-reasoning
  [content]="reasoning"
  [delivery]="delivery"
  [durationMs]="2300"
/>`,
    react: '<Reasoning snapshot={snapshot} durationMs={2300} />',
  },
  Trace: {
    angular: `<chat-trace [state]="state">
  <span traceLabel>Trip research</span>
  <span traceMeta>{{ meta }}</span>
  {{ summary }}
</chat-trace>`,
    react: `<Trace state={state} label="Trip research" meta={meta}>
  {summary}
</Trace>`,
  },
  ToolActivity: {
    angular:
      '<chat-tool-activity [activity]="activity" (toolRetry)="retry($event)" />',
    react: '<ToolActivity activity={activity} onRetry={retry} />',
  },
  ToolActivityGroup: {
    angular: `<chat-reasoning
  [content]="reasoning"
  [delivery]="delivery"
  [durationMs]="2300"
/>
<chat-tool-activity-group
  label="Trip research"
  [activities]="activities"
  [defaultExpanded]="true"
  [stoppable]="true"
  (stop)="stop()"
  (toolRetry)="retry($event)"
/>`,
    react: `<>
  <Reasoning snapshot={snapshot} durationMs={2300} />
  <ToolActivityGroup
    label="Trip research"
    activities={activities}
    defaultExpanded
    onStop={stop}
    onRetry={retry}
  />
</>`,
  },
  ToolObservation: {
    angular: `<threadplane-tool-observation
  [name]="activity.name"
  [argumentsText]="activity.argumentsText"
  [resultText]="activity.resultText"
/>`,
    react: `<ToolObservation
  name={activity.name}
  argumentsText={activity.argumentsText}
  resultText={activity.resultText}
/>`,
  },
  SubagentCard: {
    angular: '<chat-subagent-card [subagent]="subagent" />',
    react: '<SubagentCard subagent={subagent} />',
  },
  Citations: {
    angular: '<chat-citations [message]="message" />',
    react: '<Citations citations={citations} collapsible />',
  },
  CitationCard: {
    angular: '<chat-citations-card [citation]="citation" />',
    react: '<CitationCard citation={citation} />',
  },
  TypingIndicator: {
    angular: '<chat-typing-indicator [agent]="agent" />',
    react: '<TypingIndicator active={busy} />',
  },
  GenerativeUiSkeleton: {
    angular: '<chat-genui-skeleton />',
    react: '<GenerativeUiSkeleton />',
  },
  StatusPanel: {
    angular: `<chat-status-panel tone="success" lead="Itinerary ready">
  {{ details }}
</chat-status-panel>`,
    react: `<StatusPanel tone="success" lead="Itinerary ready">
  {details}
</StatusPanel>`,
  },
  ChatError: {
    angular: '<chat-error [agent]="agent" />',
    react: '<ChatError error={error} onRetry={retry} />',
  },
  ScrollBubble: {
    angular:
      '<chat-scroll-bubble mode="idle" position="inline" (clicked)="scrollToEnd()" />',
    react: '<ScrollBubble mode="idle" onClick={scrollToEnd} />',
  },
  ThreadSidebar: {
    angular: `<chat-thread-sidebar
  [directory]="directory"
  [activeThreadId]="activeThread()"
  (threadSelected)="activeThread.set($event)"
  (newChat)="newChat()"
/>`,
    react: `<ThreadSidebar
  directory={directory}
  activeThreadId={activeThread}
  onSelect={setActiveThread}
  onNewChat={newChat}
/>`,
  },
  ThreadList: {
    angular: `<chat-thread-list
  [threads]="threads()"
  [actions]="threadActions"
  [activeThreadId]="threadId()"
  [showNewThreadButton]="false"
  (threadSelected)="threadId.set($event)"
/>`,
    react: `<ThreadList
  threads={threads}
  actions={threadActions}
  activeThreadId={threadId}
  onSelect={setThreadId}
/>`,
  },
  ProjectList: {
    angular: `<chat-project-list
  [projects]="projects"
  [actions]="projectActions"
  [activeProjectId]="projectId()"
  (projectSelected)="projectId.set($event)"
/>`,
    react: `<ProjectList
  projects={projects}
  actions={projectActions}
  activeProjectId={projectId}
  onSelect={setProjectId}
/>`,
  },
  ConfirmDialog: {
    angular: `<chat-confirm-dialog
  [open]="open()"
  title="Archive thread?"
  (confirmed)="archive()"
  (cancelled)="open.set(false)"
/>`,
    react: `<ConfirmDialog
  open={open}
  title="Archive thread?"
  onConfirm={archive}
  onCancel={() => setOpen(false)}
/>`,
  },
  LauncherButton: {
    angular: '<chat-launcher-button (clicked)="open.set(true)" />',
    react: '<LauncherButton onClick={() => setOpen(true)} expanded={open} />',
  },
  ChatPopup: {
    angular: '<chat-popup [(open)]="open" [agent]="agent" />',
    react: `<ChatPopup title="Chat" open={open} onOpenChange={setOpen}>
  <Chat session={session} />
</ChatPopup>`,
  },
  ChatSidebar: {
    angular: '<chat-sidebar [(open)]="open" [agent]="agent" />',
    react: `<ChatSidebar title="Chat" open={open} onOpenChange={setOpen}>
  <Chat session={session} />
</ChatSidebar>`,
  },
} satisfies Record<Name, Usage>;
