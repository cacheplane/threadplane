import { lazy, useState } from 'react';
import type { AgentSession } from '@threadplane/core';
import type { FakeSubmitHandler } from '@threadplane/core/testing';
import { useAgent } from '@threadplane/react';
import type { LocalReply } from '../src/lib/quickstart-example';

const AngularChat = lazy(() => import('./quickstart-angular'));
const ReactChat = lazy(() => import('./quickstart-react'));

const first = 'Start at Powell’s Books.';
const second = ' Walk to the food carts.';

const handlers: Record<LocalReply, FakeSubmitHandler> = {
  async slow(_, fake) {
    const stops = fake.stopCount;
    const reply = fake.stream();
    reply.append(first);
    await new Promise((resolve) => setTimeout(resolve, 3000));
    if (fake.disposed || fake.stopCount !== stops) return 'aborted';
    reply.append(second);
    reply.complete();
    return 'success';
  },
  instant(_, fake) {
    fake.stream({ text: first + second }).complete();
  },
  error(_, fake) {
    fake.setError({
      kind: 'connection',
      message: 'The trip planner is offline.',
      retryable: false,
    });
    return 'error';
  },
};

function SessionDetails({ session }: { session: AgentSession }) {
  const { status, messages } = useAgent(session);
  const last = messages.at(-1);
  const delivery = last?.role === 'assistant' ? last.delivery : undefined;
  const outcome = delivery?.phase === 'complete' ? delivery.outcome : '—';
  const question = 'Plan a day in Portland';

  return (
    <>
      {!messages.length && (
        <div className="local-question">
          <img alt="" width="44" height="44" src="/brand/mark.svg" />
          <button type="button" onClick={() => void session.submit(question)}>
            {question}
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path
                d="M2 8h12m-5-5 5 5-5 5"
                stroke="currentColor"
                strokeWidth="1.5"
                fill="none"
              />
            </svg>
          </button>
        </div>
      )}
      <div className="local-state" role="status" aria-label="Session state">
        <span>
          Status<strong data-value={status}>{status}</strong>
        </span>
        <span>
          Messages<strong>{messages.length}</strong>
        </span>
        <span>
          Outcome<strong data-value={outcome}>{outcome}</strong>
        </span>
      </div>
    </>
  );
}

export default function LocalChat({
  angular,
  reply,
}: {
  angular: boolean;
  reply: LocalReply;
}) {
  const [session, setSession] = useState<AgentSession>();
  const onSubmit = handlers[reply];
  return (
    <div className="local-chat">
      <div className="local-conversation">
        {angular ? (
          <AngularChat
            config={
              reply === 'instant'
                ? { tokens: [first, second], delayMs: 0 }
                : { session: { onSubmit } }
            }
            onSession={setSession}
          />
        ) : (
          <ReactChat config={{ onSubmit }} onSession={setSession} />
        )}
      </div>
      {session && <SessionDetails session={session} />}
    </div>
  );
}
