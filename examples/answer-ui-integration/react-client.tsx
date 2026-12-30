import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { answerUi } from '@threadplane/answer-ui/react/chat';
import type { AgentSession, Message } from '@threadplane/core';
import { AgentProvider } from '@threadplane/react';
import { Chat, type MessageGenerativeUi } from '@threadplane/react/chat';

/** Authorize only this journey's fixed interactive replies. */
export async function mount(session: AgentSession, answers: readonly string[]) {
  const host = document.querySelector('app-root');
  if (!host) throw new Error('Missing Chat mount');
  const root = createRoot(host);
  const generativeUi: MessageGenerativeUi = {
    // The local fixture is fixed. Real applications must check provenance.
    answerUi: answerUi<Message>({
      accepts: (message) =>
        typeof message.content === 'string' &&
        answers.includes(message.content),
    }),
  };
  flushSync(() => {
    root.render(
      <AgentProvider createSession={async () => session}>
        <Chat generativeUi={generativeUi} />
      </AgentProvider>
    );
  });
  return () => root.unmount();
}
