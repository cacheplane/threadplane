import { lazy, useState } from 'react';
import { AgentProvider, useAgent } from '@threadplane/react';
import { Chat } from '@threadplane/react/chat';
import { createTripSessions, trips } from './guide-upgrade-data';

const AngularChat = lazy(() => import('./guide-upgrade-angular'));
const generativeUi = { answerUi: false } as const;

function ThreadSummary({ threadId }: { threadId: string }) {
  const { messages } = useAgent();
  return (
    <output className="guide-upgrade-summary">
      <code>threadId: {threadId}</code>
      <span>{messages.length} messages</span>
    </output>
  );
}

export default function GuideUpgrade({
  framework,
}: {
  framework: 'react' | 'angular';
  guide: string;
  variant: string;
}) {
  const [threadId, setThreadId] = useState(trips[0].id);
  const [createSession] = useState(createTripSessions);

  return (
    <div className="guide-upgrade">
      <div className="guide-trip-list" role="group" aria-label="Saved trips">
        {trips.map(({ id, name }) => (
          <button
            type="button"
            key={id}
            aria-pressed={id === threadId}
            onClick={() => setThreadId(id)}
          >
            {name}
          </button>
        ))}
      </div>
      {framework === 'angular' ? (
        <AngularChat threadId={threadId} createSession={createSession} />
      ) : (
        <div className="native react">
          <AgentProvider threadId={threadId} createSession={createSession}>
            <Chat
              header={<ThreadSummary threadId={threadId} />}
              generativeUi={generativeUi}
            />
          </AgentProvider>
        </div>
      )}
    </div>
  );
}
