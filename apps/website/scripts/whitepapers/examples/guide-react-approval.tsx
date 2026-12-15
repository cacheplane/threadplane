import { Chat } from '@threadplane/react/chat';

// Inside an <AgentProvider>. Chat collects one answer per pending interrupt
// and sends them together with session.resume().
export function TripPlannerChat() {
  return (
    <Chat
      renderInterrupt={(interrupt, respond) => (
        <section aria-label="Approval required" key={interrupt.id}>
          <p>The agent is waiting for your decision.</p>
          {/* The value is the backend's contract. This graph reads { approved }. */}
          <button onClick={() => respond.resolve({ approved: true })}>Approve</button>
          <button onClick={() => respond.resolve({ approved: false })}>Decline</button>
        </section>
      )}
    />
  );
}
