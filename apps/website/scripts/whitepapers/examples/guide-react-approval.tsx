import { Chat } from '@threadplane/react/chat';

// Inside an <AgentProvider>. Chat collects one answer per pending interrupt
// and sends them together with session.resume().
export function TripPlannerChat() {
  return (
    <Chat
      renderInterrupt={(interrupt, respond) => (
        <section aria-label="Approval required" key={interrupt.id}>
          <p>The agent is waiting for your decision.</p>
          <button onClick={() => respond.resolve('approved')}>Approve</button>
          <button onClick={() => respond.resolve('denied')}>Decline</button>
        </section>
      )}
    />
  );
}
