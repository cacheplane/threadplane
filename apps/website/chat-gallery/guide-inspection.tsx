import { lazy, useEffect, useState } from 'react';
import { createFakeAgentSession } from '@threadplane/core/testing';
import {
  ApprovalCard,
  Chat,
  ChatMessage,
  Trace,
  type RenderInterrupt,
} from '@threadplane/react/chat';
import { ChatDebug, type DebugSelection } from '@threadplane/react/debug';
import {
  booking,
  checkpoints,
  question,
  route,
  trip,
} from './guide-inspection-data';

const Angular = lazy(() => import('./guide-inspection-angular'));

function Route({ variant }: { variant: string }) {
  const step = route[variant as keyof typeof route];
  return (
    <div className="native react tp-chat trip-lookup">
      <ChatMessage role="user">{question}</ChatMessage>
      <Trace
        label={step.label}
        state={step.state}
        meta={step.meta}
        defaultExpanded={step.state === 'done'}
      >
        {step.detail}
      </Trace>
      {step.reply && <ChatMessage role="assistant">{step.reply}</ChatMessage>}
    </div>
  );
}

function Flight({ variant }: { variant: string }) {
  const [session] = useState(
    () => createFakeAgentSession(booking(variant)).session
  );
  useEffect(() => () => void session.dispose(), [session]);
  const render: RenderInterrupt = (request, respond) => (
    <ApprovalCard
      title="Book this flight?"
      autoFocus={false}
      disabled={respond.sending || respond.answered}
      actions={[
        {
          id: 'yes',
          label: 'Book flight',
          onSelect: () => respond.resolve({ approved: true }),
        },
        {
          id: 'no',
          label: 'Decline',
          onSelect: () => respond.resolve({ approved: false }),
        },
      ]}
    >
      {variant === 'details' ? (
        <pre className="trip-fare">
          {JSON.stringify(request.value, null, 2)}
        </pre>
      ) : (
        request.message
      )}
    </ApprovalCard>
  );
  return (
    <div className="native react">
      <Chat session={session} renderInterrupt={render} />
    </div>
  );
}

function Inspector({ history }: { history: boolean }) {
  const [selection, inspect] = useState<DebugSelection>();
  const checkpoint = checkpoints.find(({ id }) => id === selection?.rowKey);
  return (
    <div className="native react tp-chat trip-inspector">
      <ChatMessage role="user">Make that two seats to Portland.</ChatMessage>
      <ChatDebug
        defaultOpen
        defaultDock="bottom"
        defaultTab={history ? 'timeline' : 'state'}
        closeOnOutsideClick={false}
        contextKey="trip"
        current={{ contextKey: 'trip', status: 'ready', values: trip }}
        checkpointPage={
          history
            ? {
                contextKey: 'trip',
                pageGeneration: 1,
                truncated: false,
                rows: [...checkpoints].reverse().map(({ id, label }) => ({
                  rowKey: id,
                  label,
                  inspectable: true,
                })),
              }
            : undefined
        }
        selection={selection}
        inspection={
          selection && checkpoint
            ? { status: 'ready', selection, values: checkpoint.values }
            : { status: 'idle' }
        }
        onInspect={(row) => {
          inspect(row);
        }}
      />
    </div>
  );
}

type Props = { framework: 'angular' | 'react'; guide: string; variant: string };

// A dock owns its document's viewport, resize handles and Escape key.
function DebugFrame({ framework, variant }: Props) {
  const page = `<!doctype html>
<html lang="en" data-theme="light">
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="stylesheet" href="/chat-gallery/tokens.css">
    <link rel="stylesheet" href="/chat-gallery/chat.css">
    <link rel="stylesheet" href="/chat-gallery/debug.css">
    <link rel="stylesheet" href="/chat-gallery/quickstart.css">
    <link rel="stylesheet" href="/chat-gallery/guide.css">
    <script type="module" src="/chat-gallery/quickstart.js"></script>
  </head>
  <body style="margin:0;height:100dvh">
    <tp-quickstart-chat data-group="inspection" data-guide="inspector"
      data-framework="${framework}" data-variant="${
    variant === 'history' ? 'history' : 'state'
  }">
    </tp-quickstart-chat>
  </body>
</html>`;
  return (
    <iframe
      className="trip-inspector-frame"
      title="Portland trip inspector"
      srcDoc={page}
    />
  );
}

export default function Inspection(props: Props) {
  const { framework, guide, variant } = props;
  if (guide === 'chat-debug') return <DebugFrame {...props} />;
  if (framework === 'angular')
    return <Angular key={variant} guide={guide} variant={variant} />;
  if (guide === 'inspector')
    return <Inspector history={variant === 'history'} />;
  if (guide === 'chat-trace') return <Route key={variant} variant={variant} />;
  return <Flight key={variant} variant={variant} />;
}
