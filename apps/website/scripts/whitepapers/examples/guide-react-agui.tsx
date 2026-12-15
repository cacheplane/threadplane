import { AgentProvider } from '@threadplane/react';
import { Chat } from '@threadplane/react/chat';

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
