import { lazy, useEffect, useRef, useState } from 'react';
import type { AgentError, AgentSession } from '@threadplane/core';
import { createFakeAgentSession } from '@threadplane/core/testing';
import type { MessageRow } from '@threadplane/content/messages';
import { useAgent } from '@threadplane/react';
import {
  ChatError,
  ChatInput,
  ChatMessage,
  isTyping,
  MessageActions,
  MessageList,
  type MessageListRowContext,
  ScrollBubble,
  Select,
  TypingIndicator,
} from '@threadplane/react/chat';
import { useMessageRows } from './guide-message-rows';
import { answer, initialState, picker, question } from './guide-controls-data';

const AngularControls = lazy(() => import('./guide-controls-angular'));

function Composer({
  session,
  variant,
}: {
  session: AgentSession;
  variant: string;
}) {
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);
  const choice =
    variant === 'model' || variant === 'pace' ? picker(variant) : null;
  const [values, setValues] = useState<Record<string, string>>({});
  const selected = values[variant] ?? choice?.options[0].value;
  const { status } = useAgent(session);
  return (
    <ChatInput
      placeholder={choice ? 'Ask…' : 'Ask about the trip'}
      value={draft}
      onValueChange={setDraft}
      busy={status === 'running'}
      submitOnEnter={variant !== 'newline'}
      onSubmit={(text) => void session.submit(text.trim())}
      onStop={() => void session.stop()}
      trailing={
        choice && (
          <Select
            label={choice.label}
            options={choice.options}
            value={selected}
            onValueChange={(value) =>
              setValues({ ...values, [variant]: value })
            }
            open={open}
            onOpenChange={setOpen}
          />
        )
      }
      footer={
        choice && (
          <output className="trip-selection">
            {variant}: "{selected}"
          </output>
        )
      }
    />
  );
}

const errors: Record<string, AgentError> = {
  retry: {
    kind: 'connection',
    message: 'Your question didn’t reach the guide.',
    retryable: true,
    recovery: 'retry',
  },
  check: {
    kind: 'connection',
    message: 'Connection lost after sending.',
    detail: 'The answer may already be saved.',
    retryable: false,
    recovery: 'check',
  },
  none: {
    kind: 'auth',
    message: 'Your session expired.',
    detail: 'Sign in to continue planning.',
    retryable: false,
    recovery: 'none',
  },
};

function Recovery({ variant }: { variant: string }) {
  const [reply, setReply] = useState('');
  return (
    <>
      <ChatMessage role="user">{question}</ChatMessage>
      {reply ? (
        <ChatMessage role="assistant">{reply}</ChatMessage>
      ) : (
        <ChatError
          error={errors[variant]}
          onRetry={() => setReply(answer)}
          onCheckStatus={() => setReply('Saved reply: ' + answer)}
        />
      )}
    </>
  );
}

function Answer({ variant }: { variant: string }) {
  const [feedback, setFeedback] = useState('Copy answer');
  const streaming = variant === 'streaming';
  async function copy() {
    try {
      await navigator.clipboard.writeText(answer);
      setFeedback('Copied');
    } catch {
      setFeedback('Copy failed. Try again');
    }
  }
  return (
    <>
      <ChatMessage role="user">{question}</ChatMessage>
      <ChatMessage
        role="assistant"
        speaker="Guide"
        label="Guide answer"
        current
        streaming={streaming}
        controls={
          !streaming && (
            <MessageActions
              actions={[{ id: 'copy', label: feedback, onSelect: copy }]}
            />
          )
        }
      >
        {streaming ? 'Try the Midtown Beer Garden' : answer}
      </ChatMessage>
    </>
  );
}

function plainText(row: MessageRow, context: MessageListRowContext) {
  return (
    <ChatMessage
      role={row.role}
      prevRole={context.prevRole}
      current={context.current}
      streaming={row.message.delivery.phase === 'streaming'}
    >
      {row.message.content}
    </ChatMessage>
  );
}

function Transcript({ guide, variant }: { guide: string; variant: string }) {
  const [session] = useState(
    () => createFakeAgentSession(initialState(guide, variant)).session
  );
  const rows = useMessageRows(session);
  const snapshot = useAgent(session);
  const container = useRef<HTMLDivElement>(null);
  const scrolling = guide === 'scroll-bubble';
  const typing = guide === 'typing-indicator';

  useEffect(() => () => void session.dispose(), [session]);
  useEffect(() => {
    // Start the example with the reader looking back at the first turn.
    if (!scrolling || !rows.length) return;
    const list = container.current?.querySelector('.tp-chat-list');
    if (list) {
      list.scrollTop = 0;
      // Release the pin before the next resize observation can follow the end.
      list.dispatchEvent(new Event('scroll'));
    }
  }, [scrolling, rows]);

  return (
    <div className="tp-chat trip-controls" ref={container}>
      <MessageList
        rows={rows}
        label="Trip conversation"
        renderMessage={variant === 'text' ? plainText : undefined}
        renderScrollControl={
          scrolling
            ? (controls) =>
                controls.pinned ? null : (
                  <ScrollBubble
                    mode={variant === 'streaming' ? 'streaming' : 'idle'}
                    onClick={() => {
                      controls.scrollToLatest();
                      controls.focus();
                    }}
                  />
                )
            : undefined
        }
      >
        {typing && (
          <TypingIndicator
            active={isTyping(snapshot)}
            label="Finding a lunch spot"
          />
        )}
      </MessageList>
      {(guide === 'chat-input' || guide === 'chat-select') && (
        <Composer session={session} variant={variant} />
      )}
    </div>
  );
}

export default function Controls({
  framework,
  guide,
  variant,
}: {
  framework: 'angular' | 'react';
  guide: string;
  variant: string;
}) {
  if (framework === 'angular') return <AngularControls variant={variant} />;
  return (
    <div className="native react">
      {guide === 'chat-error' || guide === 'chat-message' ? (
        <div className="tp-chat trip-answer">
          {guide === 'chat-error' ? (
            <Recovery key={variant} variant={variant} />
          ) : (
            <Answer key={variant} variant={variant} />
          )}
        </div>
      ) : (
        <Transcript
          key={
            guide === 'chat-input' || guide === 'chat-select' ? guide : variant
          }
          guide={guide}
          variant={variant}
        />
      )}
    </div>
  );
}
