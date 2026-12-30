import { lazy, useState } from 'react';
import { AgentProvider, useAgent } from '@threadplane/react';
import { Chat, useChatLifecycle } from '@threadplane/react/chat';
import { createPreviewSession, type SessionView } from './guide-session-data';

const AngularSession = lazy(() => import('./guide-session-angular'));
const generativeUi = { answerUi: false } as const;

function SessionHeader({ variant }: { variant: string }) {
  const chat = useChatLifecycle();
  const { status, error, messages } = useAgent();
  const at = chat?.inputSubmittedAt;
  const delivery = messages.at(-1)?.delivery;
  let label = 'Session';
  let value: string | number = status;

  if (variant === 'count') {
    label = 'Sent from this chat';
    value = chat?.messageCount ?? 0;
  } else if (variant === 'time') {
    label = 'Last sent';
    value = at == null ? '—' : new Date(at).toLocaleTimeString();
  } else if (variant === 'delivery') {
    label = 'Delivery';
    value =
      delivery?.phase === 'complete'
        ? delivery.outcome
        : delivery?.phase ?? '—';
  } else if (error?.recovery) {
    label = 'Recovery';
    value = error.recovery;
  }

  return (
    <div className="guide-session-reading" role="status">
      {label} <strong>{value}</strong>
    </div>
  );
}

function ClientBoundary({ variant }: { variant: string }) {
  const [open, setOpen] = useState(true);
  const keep = variant === 'keep';
  return (
    <div className="guide-session-boundary">
      <div className="guide-session-control">
        <strong>Portugal trip</strong>
        <button type="button" onClick={() => setOpen(!open)}>
          {open ? 'Close chat' : 'Open chat'}
        </button>
      </div>
      {(keep || open) && (
        <AgentProvider
          createSession={() =>
            createPreviewSession({ guide: 'client-boundaries', variant })
          }
        >
          {open && <Chat generativeUi={generativeUi} />}
        </AgentProvider>
      )}
      {!open && (
        <div className="guide-session-closed" role="status">
          <img src="/brand/mark.svg" alt="" width="40" height="40" />
          {keep ? 'Provider still mounted' : 'Provider unmounted'}
        </div>
      )}
    </div>
  );
}

export default function GuideSession({
  framework,
  guide,
  variant,
}: SessionView & { framework: 'angular' | 'react' }) {
  // Inspect another field without resetting the conversation. Recovery cases
  // and provider placements each start with a fresh session.
  const key = guide === 'error-handling' ? variant : guide;
  if (framework === 'angular') {
    return <AngularSession key={key} guide={guide} variant={variant} />;
  }
  return (
    <div className="native react">
      {guide === 'client-boundaries' ? (
        <ClientBoundary key={variant} variant={variant} />
      ) : (
        <AgentProvider
          key={key}
          createSession={() => createPreviewSession({ guide, variant })}
        >
          <Chat
            header={<SessionHeader variant={variant} />}
            generativeUi={generativeUi}
          />
        </AgentProvider>
      )}
    </div>
  );
}
