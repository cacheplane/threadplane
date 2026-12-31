import { createFakeAgentSession } from '@threadplane/core/testing';
import { AgentProvider } from '@threadplane/react';
import { Chat } from '@threadplane/react/chat';
import '@threadplane/react/chat/styles.css';
import { replyFrom } from './scripted-reply';

const createSession = async () =>
  createFakeAgentSession({ onSubmit: replyFrom('/answer.md') }).session;

export default function App() {
  return (
    <main style={{ height: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <AgentProvider createSession={createSession}>
        <Chat placeholder="What will printing cost?" />
      </AgentProvider>
    </main>
  );
}
