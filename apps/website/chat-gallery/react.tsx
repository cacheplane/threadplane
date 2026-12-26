import { useEffect, useRef, useState } from 'react';
import { createFakeAgentSession } from '@threadplane/core/testing';
import { createMessageContent } from '@threadplane/content/messages';
import { createMarkdown } from '@threadplane/content/markdown';
import { Markdown } from '@threadplane/react/markdown';
import { A2uiMessageSurfaces } from '@threadplane/react/a2ui';
import { ChatDebug, type DebugSelection } from '@threadplane/react/debug';
import {
  RenderSpec,
  type ReactRenderRegistry,
} from '@threadplane/react/render';
import {
  Chat,
  ChatInput,
  MessageList,
  ApprovalCard,
  ApprovalRecord,
  Timeline,
  CitationPreview,
  OverflowMenu,
  HistorySearchPalette,
  ChatWindow,
  ChatSidenav,
  ChatSidenavScrim,
  ChatSidenavSections,
  Welcome,
  WelcomeSuggestion,
  Suggestions,
  Select,
  ChatMessage,
  MessageEditor,
  MessageActions,
  MessageRating,
  MessageVersions,
  TextTranscript,
  Reasoning,
  Trace,
  ToolActivity,
  ToolActivityGroup,
  ToolObservation,
  SubagentCard,
  Citations,
  CitationCard,
  TypingIndicator,
  GenerativeUiSkeleton,
  StatusPanel,
  ChatError,
  ScrollBubble,
  ThreadList,
  ThreadSidebar,
  ProjectList,
  ConfirmDialog,
  LauncherButton,
  ChatPopup,
  ChatSidebar,
} from '@threadplane/react/chat';
import * as data from './examples';

const registry: ReactRenderRegistry = {
  find_trains: ({ props }) => (
    <StatusPanel
      tone={props.tone === 'success' ? 'success' : 'neutral'}
      lead={String(props.lead)}
    />
  ),
};

function Conversation({
  notify,
  placeholder,
}: {
  notify: (value: string) => void;
  placeholder?: string;
}) {
  const [fake] = useState(() => createFakeAgentSession(data.chatSession));
  useEffect(
    () => () => {
      void fake.session.dispose();
    },
    [fake]
  );
  return (
    <Chat
      session={fake.session}
      conversationLabel="React conversation"
      placeholder={placeholder}
      messageActions={{
        onRate: (rating) =>
          notify(rating ? 'Rated ' + rating : 'Rating cleared'),
      }}
    />
  );
}
function Transcript() {
  const [content] = useState(() => createMessageContent());
  const [fake] = useState(() =>
    createFakeAgentSession({ messages: data.messages })
  );
  useEffect(
    () => () => {
      content.dispose();
      void fake.session.dispose();
    },
    [content, fake]
  );
  return <MessageList label="React messages" rows={content.project(fake.session.getSnapshot())} />;
}
function MarkdownExample({
  reasoning = false,
  phase = 'complete',
}: {
  reasoning?: boolean;
  phase?: 'complete' | 'streaming';
}) {
  const [owner] = useState(() =>
    createMarkdown({
      content: reasoning ? data.reasoning : data.markdown,
      phase,
      generation: 'trip',
    })
  );
  useEffect(() => () => owner.dispose(), [owner]);
  return reasoning ? (
    <Reasoning snapshot={owner.getSnapshot()} durationMs={2300} />
  ) : (
    <Markdown snapshot={owner.getSnapshot()} citationPreview />
  );
}

function Inspector({ notify }: { notify: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const [selection, select] = useState<DebugSelection>();
  const checkpoint = data.checkpoints.find(
    ({ id }) => id === selection?.rowKey
  );
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="demo-button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Inspect conversation
      </button>
      {open && (
        <ChatDebug
          launcher="none"
          defaultDock="bottom"
          defaultTab="timeline"
          open
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) trigger.current?.focus();
          }}
          contextKey="trip"
          current={{
            contextKey: 'trip',
            status: 'ready',
            values: data.tripState,
          }}
          checkpointPage={{
            contextKey: 'trip',
            pageGeneration: 1,
            truncated: false,
            rows: [...data.checkpoints].reverse().map(({ id, label }) => ({
              rowKey: id,
              label,
              inspectable: true,
            })),
          }}
          selection={selection}
          inspection={
            selection && checkpoint
              ? { status: 'ready', selection, values: checkpoint.values }
              : { status: 'idle' }
          }
          onInspect={(row) => {
            select(row);
            notify('Open State to compare the selected checkpoint.');
          }}
          onReplay={({ rowKey }) => {
            notify('Replay ' + rowKey);
          }}
          onFork={({ rowKey }) => {
            notify('Fork ' + rowKey);
          }}
        />
      )}
    </>
  );
}

function Conversations({ notify }: { notify: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState('lisbon');
  function choose(id: string) {
    setActive(id);
    setOpen(false);
    setSearch(false);
    notify(id || 'New chat');
  }
  return (
    <>
      <ChatSidenavScrim open={open} onDismiss={() => setOpen(false)} />
      <ChatSidenav
        mode="drawer"
        open={open}
        onOpenChange={setOpen}
        onModeChange={() => undefined}
        onNewChat={() => choose('')}
        searchLabel="Search"
        onSearch={() => {
          setOpen(false);
          setSearch(true);
        }}
      >
        <ChatSidenavSections
          threads={data.threads}
          activeThreadId={active}
          onThreadSelect={choose}
        />
      </ChatSidenav>
      <HistorySearchPalette
        open={search}
        query={query}
        results={data.searchThreads(query)}
        onQueryChange={setQuery}
        onSelect={choose}
        onClose={() => setSearch(false)}
      />
    </>
  );
}
function Lists({ projects }: { projects: boolean }) {
  const [threads, setThreads] = useState(data.threads);
  const [plans, setPlans] = useState(data.projects);
  const [selected, select] = useState(projects ? 'plans' : 'lisbon');
  return projects ? (
    <ProjectList
      projects={plans}
      activeProjectId={selected}
      onSelect={select}
      actions={{
        rename: (id, name) =>
          setPlans((rows) =>
            rows.map((row) => (row.id === id ? { ...row, name } : row))
          ),
      }}
    />
  ) : (
    <ThreadList
      threads={threads}
      activeThreadId={selected}
      onSelect={select}
      actions={{
        rename: (id, title) =>
          setThreads((rows) =>
            rows.map((row) => (row.id === id ? { ...row, title } : row))
          ),
      }}
    />
  );
}
function Actions({ notify }: { notify: (text: string) => void }) {
  const [rating, rate] = useState<'up' | 'down' | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(data.childReply);
      notify('Copied');
    } catch {
      notify('Select the text to copy it.');
    }
  }
  return (
    <>
      <p className="sample-text">{data.childReply}</p>
      <div className="sample-actions">
        <MessageActions
          actions={[
            {
              id: 'copy',
              label: 'Copy',
              icon: (
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="9" y="9" width="11" height="11" rx="2" />
                  <path d="M5 15V5a2 2 0 0 1 2-2h10" />
                </svg>
              ),
              iconOnly: true,
              onSelect: copy,
            },
          ]}
        />
        <MessageRating
          messageId="train"
          value={rating}
          onValueChange={(value) => {
            rate(value);
            notify(value ? 'Rated ' + value : 'Rating cleared');
          }}
        />
      </div>
    </>
  );
}
export function ReactExample({
  name,
  preview,
  changePreview,
  notify,
}: {
  name: data.Name;
  preview: data.Preview;
  changePreview: (state: data.PreviewAction) => void;
  notify: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [selection, select] = useState('');
  const [version, show] = useState(1);
  const [draft, edit] = useState(data.versions[1]);
  const panelTrigger = useRef<HTMLSpanElement>(null);
  const input = <ChatInput placeholder="Ask about Lisbon…" onSubmit={notify} />;
  switch (name) {
    case 'Chat':
      return <Conversation notify={notify} />;
    case 'ChatDebug':
      return <Inspector notify={notify} />;
    case 'ChatInput':
      return input;
    case 'MessageList':
      return <Transcript />;
    case 'ApprovalRecord':
      return <ApprovalRecord verdict="approved" label="Save itinerary" />;
    case 'Markdown':
      return <MarkdownExample />;
    case 'A2uiMessageSurfaces':
      return (
        <A2uiMessageSurfaces
          content={{ source: data.messageSource, streaming: false }}
          onAction={() => notify('09:30 train selected')}
        />
      );
    case 'ToolViews':
    case 'GenerativeUi':
      return (
        <RenderSpec
          registry={registry}
          spec={data.statusSpec(name === 'ToolViews' ? data.train : data.fare)}
        />
      );
    case 'ApprovalCard':
      return selection ? (
        <StatusPanel lead={selection} />
      ) : (
        <ApprovalCard
          autoFocus={false}
          title={data.approval}
          actions={[
            {
              id: 'approve',
              label: 'Save',
              onSelect: () => select('Saved in this preview'),
            },
            {
              id: 'cancel',
              label: 'Cancel',
              onSelect: () => select('Save canceled'),
            },
          ]}
        >
          {data.details}
        </ApprovalCard>
      );
    case 'ApprovalDialog': {
      const cancel = () => {
        setOpen(false);
        notify('Save canceled');
      };
      return (
        <>
          <button className="demo-button" onClick={() => setOpen(true)}>
            Review itinerary
          </button>
          {open && (
            <ApprovalCard
              presentation="dialog"
              title={data.approval}
              onDismiss={cancel}
              actions={[
                {
                  id: 'approve',
                  label: 'Save',
                  onSelect: () => {
                    setOpen(false);
                    notify('Saved in this preview');
                  },
                },
                {
                  id: 'cancel',
                  label: 'Cancel',
                  onSelect: cancel,
                },
              ]}
            >
              {data.details}
            </ApprovalCard>
          )}
        </>
      );
    }
    case 'Interrupt':
      return (
        <StatusPanel tone="warning" lead="Agent paused.">
          {data.review}
        </StatusPanel>
      );
    case 'InterruptPanel':
      if (selection === 'edit' || selection === 'respond') {
        return (
          <MessageEditor
            content={selection === 'edit' ? data.review : ''}
            onSend={(value) => {
              notify(value);
              select('sent');
            }}
            onCancel={() => select('')}
          />
        );
      }
      return selection ? (
        <StatusPanel lead={data.reviewResult(selection)} />
      ) : (
        <ApprovalCard
          autoFocus={false}
          lead="Agent paused. Review needed."
          actions={['Accept', 'Edit', 'Respond', 'Ignore'].map((label) => ({
            id: label.toLowerCase(),
            label,
            variant: label === 'Ignore' ? 'text' : 'outline',
            onSelect: () => select(label.toLowerCase()),
          }))}
        >
          {data.review}
        </ApprovalCard>
      );
    case 'ChatWindow':
      return (
        <ChatWindow header={<strong>Trip planner</strong>} footer={input}>
          <ChatMessage role="user">{data.messages[0].content}</ChatMessage>
        </ChatWindow>
      );
    case 'HistorySearchPalette':
      return (
        <>
          <button className="demo-button" onClick={() => setOpen(true)}>
            Search conversations
          </button>
          <HistorySearchPalette
            open={open}
            query={selection}
            results={data.searchThreads(selection)}
            onQueryChange={select}
            onSelect={(id) => {
              notify(id);
              setOpen(false);
            }}
            onClose={() => setOpen(false)}
          />
        </>
      );
    case 'OverflowMenu':
      return (
        <OverflowMenu
          label="Thread actions"
          open={open}
          items={data.menu}
          onOpenChange={setOpen}
          onSelect={notify}
        />
      );
    case 'Timeline':
    case 'TimelineSlider':
      return (
        <Timeline
          heading={name === 'TimelineSlider' ? 'Timeline' : undefined}
          items={[...data.checkpoints].reverse().map((item) => ({
            ...item,
            description: name === 'TimelineSlider' ? item.id : undefined,
          }))}
          selectedId={selection}
          onSelect={select}
          onReplay={
            name === 'TimelineSlider'
              ? (id) => notify('Replay ' + id)
              : undefined
          }
          onFork={
            name === 'TimelineSlider' ? (id) => notify('Fork ' + id) : undefined
          }
        />
      );
    case 'CitationPreview':
      return (
        <CitationPreview presentation="inline" citation={data.citations[0]} />
      );
    case 'Welcome':
      return <Welcome>{input}</Welcome>;
    case 'WelcomeSuggestion':
      return (
        <WelcomeSuggestion
          label="Explore Lisbon"
          description="Build a three-day itinerary"
          value="Explore Lisbon"
          onSelect={notify}
        />
      );
    case 'Suggestions':
      return (
        <Suggestions
          suggestions={data.suggestions.map((label) => ({
            id: label,
            label,
            value: label,
          }))}
          onSelect={notify}
        />
      );
    case 'Select':
      return (
        <Select
          label="Response style"
          options={data.options}
          value={selection || 'quick'}
          onValueChange={select}
          open={open}
          onOpenChange={setOpen}
        />
      );
    case 'ChatMessage':
      return <ChatMessage role="user">{data.messages[0].content}</ChatMessage>;
    case 'MessageEditor':
      return open ? (
        <MessageEditor
          content={draft}
          onSend={(value) => {
            edit(value);
            setOpen(false);
          }}
          onCancel={() => setOpen(false)}
        />
      ) : (
        <>
          <ChatMessage role="user">{draft}</ChatMessage>
          <button className="demo-button" onClick={() => setOpen(true)}>
            Edit message
          </button>
        </>
      );
    case 'MessageActions':
      return <Actions notify={notify} />;
    case 'MessageVersions':
      return (
        <>
          <ChatMessage role="user">{data.versions[version]}</ChatMessage>
          <MessageVersions
            count={data.versions.length}
            index={version}
            onSelect={show}
          />
        </>
      );
    case 'TextTranscript':
      return <TextTranscript label="React transcript" messages={data.transcript} />;
    case 'Reasoning':
      return <MarkdownExample reasoning phase={preview.delivery.phase} />;
    case 'Trace':
      return (
        <Trace
          state={preview.trace.state}
          label="Trip research"
          meta={preview.trace.meta}
        >
          {preview.trace.detail}
        </Trace>
      );
    case 'ToolCallCard':
      return (
        <ToolActivity
          activity={preview.compact}
          defaultExpanded={
            preview.compact.phase === 'running' ||
            preview.compact.phase === 'error'
          }
        />
      );
    case 'ToolActivity':
      return (
        <ToolActivity
          activity={preview.item}
          onRetry={() => changePreview('complete')}
        />
      );
    case 'ToolCalls':
      return <ToolActivityGroup activities={preview.compactGroup} />;
    case 'ToolActivityGroup':
      return (
        <>
          <ChatMessage role="user">{data.tripRequest}</ChatMessage>
          <ChatMessage role="assistant">
            <MarkdownExample reasoning />
            <ToolActivityGroup
              label="Trip research"
              activities={preview.group}
              defaultExpanded
              onStop={() => changePreview('stopped')}
              onRetry={() => changePreview('complete')}
            />
            <p className="trip-answer">
              {preview.item.phase === 'complete' ? (
                <>
                  Take the <strong>09:30 direct train</strong> from Lisbon. It
                  arrives in Porto at <strong>12:20</strong>, and two seats
                  together are available.
                </>
              ) : (
                <>
                  I found a direct train leaving Lisbon at{' '}
                  <strong>09:30</strong> and arriving in Porto at{' '}
                  <strong>12:20</strong>.
                </>
              )}
            </p>
          </ChatMessage>
        </>
      );
    case 'ToolObservation':
      return (
        <ToolObservation
          label="React tool observation"
          name={data.activity.name}
          argumentsText={data.activity.argumentsText}
          resultText={data.activity.resultText}
        />
      );
    case 'ChatSidenav':
      return <Conversations notify={notify} />;
    case 'Subagents':
      return (
        <>
          {data.activeChildren.map((child) => (
            <SubagentCard key={child.id} subagent={child} />
          ))}
        </>
      );
    case 'SubagentCard':
      return (
        <SubagentCard
          subagent={{
            ...data.child,
            messages: [{ id: 'train', text: data.childReply }],
          }}
        />
      );
    case 'Citations':
      return <Citations citations={data.citations} collapsible />;
    case 'CitationCard':
      return <CitationCard citation={data.citations[0]} />;
    case 'TypingIndicator':
      return <TypingIndicator active />;
    case 'GenerativeUiSkeleton':
      return <GenerativeUiSkeleton />;
    case 'StatusPanel':
      return (
        <StatusPanel tone="success" lead="Itinerary ready">
          {data.details}
        </StatusPanel>
      );
    case 'ChatError':
      return open ? (
        <StatusPanel tone="success" lead="Connected again" />
      ) : (
        <ChatError error={data.error} onRetry={() => setOpen(true)} />
      );
    case 'ScrollBubble':
      return (
        <ScrollBubble
          mode="idle"
          onClick={() => notify('Jump to latest message')}
        />
      );
    case 'ThreadSidebar':
      return (
        <ThreadSidebar
          directory={data.directory}
          activeThreadId={selection || 'lisbon'}
          onSelect={select}
          onNewChat={() => {
            select('new');
            notify('New chat');
          }}
        />
      );
    case 'ThreadList':
    case 'ProjectList':
      return <Lists projects={name === 'ProjectList'} />;
    case 'ConfirmDialog':
      return (
        <>
          <button className="demo-button" onClick={() => setOpen(true)}>
            Archive thread
          </button>
          <ConfirmDialog
            open={open}
            title="Archive thread?"
            body="You can restore it from the archive."
            confirmLabel="Archive"
            onCancel={() => setOpen(false)}
            onConfirm={() => {
              setOpen(false);
              notify('Archived in this preview');
            }}
          />
        </>
      );
    case 'LauncherButton':
    case 'ChatPopup':
    case 'ChatSidebar': {
      const Panel = name === 'ChatSidebar' ? ChatSidebar : ChatPopup;
      return (
        <>
          <span ref={panelTrigger}>
            {name === 'LauncherButton' ? (
              <LauncherButton onClick={() => setOpen(true)} expanded={open} />
            ) : (
              <button className="demo-button" onClick={() => setOpen(true)}>
                {name === 'ChatSidebar' ? 'Open sidebar' : 'Open popup'}
              </button>
            )}
          </span>
          {open && (
            <Panel
              title="Chat"
              open
              onOpenChange={(next) => {
                setOpen(next);
                if (!next) panelTrigger.current?.querySelector('button')?.focus();
              }}
            >
              <Conversation notify={notify} placeholder="Type a message..." />
            </Panel>
          )}
        </>
      );
    }
  }
}
