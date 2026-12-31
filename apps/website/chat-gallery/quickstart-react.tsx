import { answers } from '../public/quickstart/answer-ui/Stepper';
import { useEffect, useState } from 'react';
import {
  createFakeAgentSession,
  type FakeAgentSessionInit,
} from '@threadplane/core/testing';
import type { AgentSession } from '@threadplane/core';
import { useAgent } from '@threadplane/react';
import {
  Chat,
  TextTranscript,
  WelcomeSuggestion,
} from '@threadplane/react/chat';
import type { ChatView } from '../src/lib/quickstart-example';

// The editable reply is message text, even when it includes a code fence.
const generativeUi = { answerUi: false } as const;

function TripHeader({ session }: { session: AgentSession }) {
  const { messages } = useAgent(session);
  return <strong>Portland · {messages.length} messages</strong>;
}

function Transcript({ session }: { session: AgentSession }) {
  const { messages } = useAgent(session);
  return <TextTranscript messages={messages} />;
}

export default function ReactChat({
  config,
  view,
  onSession,
  renderAnswers = false,
  stepper = false,
}: {
  config: FakeAgentSessionInit;
  view?: ChatView | 'welcome';
  onSession?: (session: AgentSession) => void;
  renderAnswers?: boolean;
  stepper?: boolean;
}) {
  const [session] = useState(() => createFakeAgentSession(config).session);
  useEffect(() => () => void session.dispose(), [session]);
  useEffect(() => onSession?.(session), [session, onSession]);
  return (
    <div className="native react">
      {view === 'transcript' ? (
        <Transcript session={session} />
      ) : (
        <Chat
          session={session}
          header={
            view === 'header' || view === 'welcome' ? (
              <TripHeader session={session} />
            ) : undefined
          }
          welcome={
            view === 'welcome' && {
              suggestions: (
                <WelcomeSuggestion
                  label="Lunch in Portland"
                  value="Where can we get lunch near Powell’s Books?"
                  onSelect={(text) => void session.submit(text)}
                />
              ),
            }
          }
          conversationLabel="React conversation"
          generativeUi={stepper ? { answerUi: answers } : renderAnswers ? undefined : generativeUi}
        />
      )}
    </div>
  );
}
