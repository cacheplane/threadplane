import { useAgent } from '@threadplane/react';

// Inside an <AgentProvider>. The snapshot is immutable, and a new reference
// arrives only when the session publishes a change.
export function RunStatus() {
  const agent = useAgent();
  if (agent.status === 'error') return <p role="alert">{agent.error?.message}</p>;
  return (
    <p role="status">
      {agent.status === 'running' ? 'Working' : `${agent.messages.length} messages`}
    </p>
  );
}
