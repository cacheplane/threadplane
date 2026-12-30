import { createRoot } from 'react-dom/client';
import { answerUi } from '@threadplane/answer-ui/react/chat';
import type { Message } from '@threadplane/core';
import {
  AgentProvider,
  type AgentSessionFactoryContext,
} from '@threadplane/react';
import { Chat, type MessageGenerativeUi } from '@threadplane/react/chat';
import '@threadplane/react/chat/styles.css';
import { answerUiProvenance } from '../../answer-ui-provenance';

// This demo selects one mode for the whole session at startup. The URL
// requests a format. Only replies observed on that session can run a block.
const mode =
  new URLSearchParams(location.search).get('genui') === 'answer-ui'
    ? 'answer-ui'
    : undefined;
let accepts: (message: Message) => boolean = () => false;
const generativeUi: MessageGenerativeUi = {
  answerUi: mode
    ? answerUi<Message>({
        accepts: (message) => accepts(message),
        syncControls: false,
      })
    : false,
};

// A fork can restore an older state document. The AG-UI bridge also reads
// the current preference from forwardedProps on edits and regenerations.
const sendAnswerUi: typeof fetch = (input, init) => {
  if (init?.method !== 'POST' || typeof init.body !== 'string')
    return fetch(input, init);
  const body = JSON.parse(init.body);
  body.state = { ...body.state, gen_ui_mode: mode };
  body.forwardedProps = { ...body.forwardedProps, gen_ui_mode: mode };
  return fetch(input, { ...init, body: JSON.stringify(body) });
};

async function createSession(context: AgentSessionFactoryContext) {
  const adapter = await import('@threadplane/ag-ui');
  const session = adapter.createSession({
    ...context,
    url: '/agent',
    ...(mode && { fetch: sendAnswerUi }),
  });
  if (mode) accepts = answerUiProvenance(session, () => mode);
  return session;
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing chat mount');
createRoot(root).render(
  <AgentProvider createSession={createSession}>
    <Chat
      generativeUi={generativeUi}
      welcome={{ title: <h1>Where would you like to go?</h1> }}
      placeholder="Ask about a destination…"
    />
  </AgentProvider>
);
