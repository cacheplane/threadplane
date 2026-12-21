import { createRoot } from 'react-dom/client';
import {
  AgentProvider,
  type AgentSessionFactoryContext,
} from '@threadplane/react';
import { Chat } from '@threadplane/react/chat';
import '@threadplane/react/chat/styles.css';

async function createSession(context: AgentSessionFactoryContext) {
  const adapter = await import('@threadplane/ag-ui');
  return adapter.createSession({ ...context, url: '/agent' });
}

createRoot(document.getElementById('root')!).render(
  <AgentProvider createSession={createSession}>
    <Chat
      welcome={{ title: <h1>Where would you like to go?</h1> }}
      placeholder="Ask about a destination…"
    />
  </AgentProvider>
);
