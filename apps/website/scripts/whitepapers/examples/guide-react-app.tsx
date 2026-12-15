import { useState } from 'react';
import { AgentProvider } from '@threadplane/react';
import { Chat } from '@threadplane/react/chat';
import '@threadplane/react/chat/styles.css';

const THREAD_KEY = 'trip-planner.thread';

export function TripPlanner() {
  const [threadId, setThreadId] = useState(() => localStorage.getItem(THREAD_KEY));

  return (
    <AgentProvider
      threadId={threadId}
      onThreadId={(id) => {
        localStorage.setItem(THREAD_KEY, id);
        setThreadId(id);
      }}
      // Runs once per thread; the provider disposes each session it creates.
      createSession={(context) =>
        import('@threadplane/langgraph').then(({ createSession }) =>
          createSession({ ...context, apiUrl: '/api', assistantId: 'chat' })
        )
      }
    >
      <Chat welcome={{ title: 'Where are you going?' }} />
    </AgentProvider>
  );
}
