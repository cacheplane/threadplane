import type { AgentError, AgentSession } from '@threadplane/core';
import { createFakeAgentSession } from '@threadplane/core/testing';
import { createEchoSession } from './guide-session-echo';

export type SessionView = {
  guide: string;
  variant: string;
};

const failures: Record<string, AgentError> = {
  check: {
    kind: 'interrupted',
    message: 'Connection lost.',
    detail: 'The hotel may have received your booking.',
    recovery: 'check',
    retryable: false,
  },
  retry: {
    kind: 'connection',
    message: 'Booking request never sent.',
    recovery: 'retry',
    retryable: true,
  },
  none: {
    kind: 'interrupted',
    message: 'Booking unconfirmed.',
    detail: 'Call the hotel before you book again.',
    recovery: 'none',
    retryable: false,
  },
};

export async function createPreviewSession({
  guide,
  variant,
}: SessionView): Promise<AgentSession> {
  if (guide === 'writing-an-adapter') {
    const session = createEchoSession();
    void session.submit('Lisbon to Porto');
    return session;
  }

  if (guide === 'error-handling') {
    const error = failures[variant];
    return createFakeAgentSession({
      status: 'error',
      messages: [{ role: 'user', content: 'Book a room in Porto.' }],
      error,
      onCheckStatus(fake) {
        fake.setError(undefined);
        fake.push({
          role: 'assistant',
          content: 'Already booked. Confirmation P417.',
        });
      },
      onRetry(fake) {
        fake.push({
          role: 'assistant',
          content: 'Room booked. Confirmation P417.',
        });
      },
      onSubmit(_, fake) {
        fake.setError(error);
        return error.kind === 'interrupted' ? 'interrupted' : 'error';
      },
    }).session;
  }

  return createFakeAgentSession({
    messages: [
      { role: 'user', content: 'Lisbon' },
      { role: 'assistant', content: 'First stop, Lisbon. Where next?' },
    ],
    onSubmit(_, fake) {
      fake.push({ role: 'assistant', content: 'Added to your trip.' });
    },
  }).session;
}
