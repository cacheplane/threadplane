import type { ReactNode } from 'react';
import { createSession, type Session } from '@threadplane/ag-ui';
import { AgentProvider, useAgent, useAgentSession } from '@threadplane/react';

// The smallest approval flow for this example, short enough to quote whole.
// app.tsx adds the composer, the transcript and the stale-decision checks.
export function AgentRoot({ children }: { children: ReactNode }) {
  return (
    <AgentProvider
      createSession={async (context) =>
        createSession({
          ...context,
          url: '/runtimes/mastra/agent',
          // Mastra announces a suspended tool in its own way.
          interruptTransport: 'mastra-command',
        })
      }
    >
      {children}
    </AgentProvider>
  );
}

export function Approval() {
  const request = useAgent().interrupts?.[0];
  const agent = useAgentSession<Session>();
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
