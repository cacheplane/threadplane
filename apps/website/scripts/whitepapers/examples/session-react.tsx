import { useAgent } from '@threadplane/react';
import type { AgentSession } from '@threadplane/core';

// The application owns the session.
export function AgentStatus({ session }: { session: AgentSession }) {
  // Unmounting releases this subscription.
  const snapshot = useAgent(session);
  return <p>Run status: {snapshot.status}</p>;
}
