import type { AgentSession } from '@threadplane/core';
import {
  createFakeAgentSession,
  type FakeMessageInput,
} from '@threadplane/core/testing';

export const trips = [
  {
    id: 'portland',
    name: 'Portland',
    route: 'Take the train from Seattle.',
    departure: 'The train leaves at 8:20 AM.',
  },
  {
    id: 'seattle',
    name: 'Seattle',
    route: 'Take the ferry from Bainbridge Island.',
    departure: 'The ferry leaves at 9:45 AM.',
  },
];

// Session providers dispose the previous session on a thread switch. Keep
// the transcripts outside those sessions, scoped to one preview mount.
export function createTripSessions() {
  const saved = new Map<string, FakeMessageInput[]>();

  return async ({
    threadId,
  }: {
    threadId: string | null;
  }): Promise<AgentSession> => {
    const trip = trips.find(({ id }) => id === threadId) ?? trips[0];
    return createFakeAgentSession({
      messages: saved.get(trip.id) ?? [
        { role: 'user', content: `How do I get to ${trip.name}?` },
        { role: 'assistant', content: trip.route },
      ],
      onSubmit(_, fake) {
        fake.push({ role: 'assistant', content: trip.departure });
        saved.set(
          trip.id,
          fake.session
            .getSnapshot()
            .messages.map(({ role, content }) => ({ role, content }))
        );
      },
    }).session;
  };
}
