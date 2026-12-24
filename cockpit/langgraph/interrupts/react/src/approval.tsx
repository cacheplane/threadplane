import type { ReactNode } from 'react';
import { createSession, type LangGraphSession } from '@threadplane/langgraph';
import { AgentProvider, useAgent, useAgentSession } from '@threadplane/react';

// The smallest approval flow for this example, short enough to quote whole.
// app.tsx adds the composer, an edited amount and the stale-decision checks.
export function AgentRoot({ children }: { children: ReactNode }) {
  return (
    <AgentProvider
      createSession={async (context) =>
        createSession({ ...context, apiUrl: '/api', assistantId: 'interrupts' })
      }
    >
      {children}
    </AgentProvider>
  );
}

export function Approval() {
  const request = useAgent().interrupts?.[0];
  const agent = useAgentSession<LangGraphSession>();
  if (!request) return null;
  const answer = (approved: boolean) =>
    void agent.resume([
      { interruptId: request.id, status: 'resolved', value: { approved } },
    ]);
  return (
    <section aria-label="Approval">
      <pre>{JSON.stringify(request.value, null, 2)}</pre>
      <button onClick={() => answer(true)}>Approve</button>
      <button onClick={() => answer(false)}>Decline</button>
    </section>
  );
}
