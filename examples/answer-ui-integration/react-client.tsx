import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { answerUi } from '@threadplane/answer-ui/react/chat';
import type { AgentSession, Message } from '@threadplane/core';
import { AgentProvider } from '@threadplane/react';
import { Chat, type MessageGenerativeUi } from '@threadplane/react/chat';

/** Mount the public Chat component for this probe's one trusted reply. */
export async function mount(session: AgentSession, slider: string) {
  const root = createRoot(document.querySelector('app-root')!);
  const generativeUi: MessageGenerativeUi = {
    // The local fixture is fixed. Real applications must check provenance.
    answerUi: answerUi<Message>({
      accepts: (message) => message.content === slider,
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
