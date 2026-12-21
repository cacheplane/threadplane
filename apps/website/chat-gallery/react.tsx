import { useEffect, useState } from 'react';
import { createFakeAgentSession } from '@threadplane/core/testing';
import { createMessageContent } from '@threadplane/content/messages';
import { createMarkdown } from '@threadplane/content/markdown';
import {
  Chat,
  ChatInput,
  MessageList,
  ApprovalCard,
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
  ProjectList,
  ConfirmDialog,
  LauncherButton,
  ChatPopup,
  ChatSidebar,
} from '@threadplane/react/chat';
import { Copy } from 'lucide-react';
import * as data from './examples';

function Conversation({ notify }: { notify: (value: string) => void }) {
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
      messageActions={{
        onRate: (rating) =>
          notify(rating ? 'Rated ' + rating : 'Rating cleared'),
      }}
    />
  );
}
function Transcript() {
  const [content] = useState(() => createMessageContent());
  const [snapshot] = useState(() =>
    createFakeAgentSession({ messages: data.messages }).session.getSnapshot()
  );
  useEffect(() => () => content.dispose(), [content]);
  return <MessageList rows={content.project(snapshot)} />;
}
function Research() {
  const [owner] = useState(() =>
    createMarkdown({
      content: data.reasoning,
      phase: 'complete',
      generation: 'trip',
    })
  );
  useEffect(() => () => owner.dispose(), [owner]);
  return <Reasoning snapshot={owner.getSnapshot()} durationMs={2300} />;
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
              icon: <Copy size={16} />,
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
  notify,
}: {
  name: data.Name;
  notify: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [selection, select] = useState('');
  const [version, show] = useState(1);
  const [draft, edit] = useState(data.versions[1]);
  const input = <ChatInput placeholder="Ask about Lisbon…" onSubmit={notify} />;
  switch (name) {
    case 'Chat':
      return <Conversation notify={notify} />;
    case 'ChatInput':
      return input;
    case 'MessageList':
      return <Transcript />;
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
      return <TextTranscript messages={data.messages} />;
    case 'Reasoning':
      return <Research />;
    case 'Trace':
      return (
        <Trace state="done" label="Trip research" meta="2 steps">
          {data.childReply}
        </Trace>
      );
    case 'ToolActivity':
      return <ToolActivity activity={data.activity} />;
    case 'ToolActivityGroup':
      return <ToolActivityGroup activities={data.activities} />;
    case 'ToolObservation':
      return (
        <ToolObservation
          name={data.activity.name}
          argumentsText={data.activity.argumentsText}
          resultText={data.activity.resultText}
        />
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
    case 'ThreadList':
      return (
        <ThreadList
          threads={data.threads}
          activeThreadId={selection || 'lisbon'}
          onSelect={select}
        />
      );
    case 'ProjectList':
      return (
        <ProjectList
          projects={data.projects}
          activeProjectId={selection || 'plans'}
          onSelect={select}
        />
      );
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
          {name === 'LauncherButton' ? (
            <LauncherButton onClick={() => setOpen(true)} expanded={open} />
          ) : (
            <button className="demo-button" onClick={() => setOpen(true)}>
              {name === 'ChatSidebar' ? 'Open sidebar' : 'Open popup'}
            </button>
          )}
          {open && (
            <Panel title="Chat" open onOpenChange={setOpen}>
              <Conversation notify={notify} />
            </Panel>
          )}
        </>
      );
    }
  }
}
