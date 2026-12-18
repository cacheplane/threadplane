import { AgentProvider } from '@threadplane/react';
import { Chat } from '@threadplane/react/chat';
import '@threadplane/react/chat/styles.css';

export function TripPlanner() {
  return (
    <AgentProvider
      createSession={(context) =>
        import('@threadplane/ag-ui').then(({ createSession }) =>
          createSession({ ...context, url: '/agent' })
        )
      }
    >
      <Chat />
    </AgentProvider>
  );
}
