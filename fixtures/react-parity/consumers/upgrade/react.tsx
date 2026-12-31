import { AgentProvider } from '@threadplane/react';
import { Chat } from '@threadplane/react/chat';
import { A2uiMessageSurfaces } from '@threadplane/react/a2ui';
import { createSession } from '@threadplane/ag-ui';
import { negotiation } from './contract.js';

export function TripChat() {
  return (
    <AgentProvider
      createSession={async (context) =>
        createSession({
          ...context,
          ...negotiation,
          url: '/api',
        })
      }
    >
      <Chat
        generativeUi={{
          renderA2ui: (content) => <A2uiMessageSurfaces content={content} />,
        }}
      />
    </AgentProvider>
  );
}
