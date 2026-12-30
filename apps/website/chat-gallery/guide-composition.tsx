import { lazy, useEffect, useRef, useState } from 'react';
import { createFakeAgentSession } from '@threadplane/core/testing';
import { useMessageRows } from './guide-message-rows';
import { useAgent } from '@threadplane/react';
import {
  ChatInput,
  type ChatInputHandle,
  MessageList,
  Suggestions,
} from '@threadplane/react/chat';
import { prompts, trip } from './guide-composition-data';

const AngularChat = lazy(() => import('./quickstart-angular'));
const ReactChat = lazy(() => import('./quickstart-react'));
const AngularPrimitives = lazy(() => import('./guide-composition-angular'));
const suggestions = Object.entries(prompts).map(([label, value]) => ({
  id: label,
  label,
  value,
}));

function ReactPrimitives() {
  const [session] = useState(() => createFakeAgentSession(trip).session);
  const [draft, setDraft] = useState('');
  const composer = useRef<ChatInputHandle>(null);
  const rows = useMessageRows(session);
  const { status } = useAgent(session);
  const busy = status === 'running';

  useEffect(() => () => void session.dispose(), [session]);

  return (
    <div className="native react">
      <div className="tp-chat trip-composer">
        <MessageList rows={rows} running={busy} label="Trip conversation" />
        <Suggestions
          suggestions={suggestions}
          onSelect={(text) => {
            setDraft(text);
            composer.current?.focus();
          }}
        />
        <ChatInput
          label="Trip message"
          placeholder="Ask about the trip"
          ref={composer}
          value={draft}
          onValueChange={setDraft}
          onSubmit={(text) => void session.submit(text.trim())}
          onStop={() => void session.stop()}
          busy={busy}
        />
      </div>
    </div>
  );
}

export default function Composition({
  framework,
  variant,
}: {
  framework: 'angular' | 'react';
  variant: string;
}) {
  if (variant === 'primitives') {
    return framework === 'angular' ? (
      <AngularPrimitives />
    ) : (
      <ReactPrimitives />
    );
  }
  return framework === 'angular' ? (
    <AngularChat config={{ session: trip }} />
  ) : (
    <ReactChat config={trip} />
  );
}
