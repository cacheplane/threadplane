import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createFakeAgentSession } from '@threadplane/core/testing';
import { AgentProvider } from '@threadplane/react';
import '@threadplane/react/chat/styles.css';
import { Page } from './chat';
import { messages, pieces } from './messages';

const createSession = async () =>
  createFakeAgentSession({
    messages,
    async onSubmit(_, fake) {
      const reply = fake.stream();
      for (const piece of pieces) {
        reply.append(piece);
        await new Promise((done) => setTimeout(done, 15));
      }
      reply.complete();
    },
  }).session;

const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <StrictMode>
      <AgentProvider createSession={createSession}>
        <Page />
      </AgentProvider>
    </StrictMode>
  );
