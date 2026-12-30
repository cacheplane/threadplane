import { lazy, useEffect, useState } from 'react';
import {
  completeDelivery,
  streamingDelivery,
  type AgentSession,
} from '@threadplane/core';
import { createFakeAgentSession } from '@threadplane/core/testing';
import { useMessageRows } from './guide-message-rows';
import { MessageList } from '@threadplane/react/chat';
import Composition from './guide-composition';

const AngularMessages = lazy(() => import('./guide-messages-angular'));

function snapshot(variant: string) {
  const streaming = variant === 'streaming';
  const text = 'Try **Midtown Beer Garden**.';
  return {
    status: streaming ? 'running' : 'idle',
    messages: [
      {
        id: 'question-1',
        role: 'user',
        content: 'Where should we eat in Portland?',
      },
      {
        id: 'answer-1',
        role: 'assistant',
        content:
          variant === 'complete'
            ? text + ' It’s a short walk from Powell’s.'
            : text,
        delivery: streaming
          ? streamingDelivery('trip-1')
          : completeDelivery(
              'trip-1',
              variant === 'stopped' ? 'aborted' : 'success'
            ),
      },
    ],
  } as const;
}

function ReactMessages({ session }: { session: AgentSession }) {
  const rows = useMessageRows(session);

  return (
    <div className="native react tp-chat">
      <MessageList rows={rows} label="Trip conversation" />
    </div>
  );
}

function MessageModel({
  framework,
  variant,
}: {
  framework: 'angular' | 'react';
  variant: string;
}) {
  const [session] = useState(
    () => createFakeAgentSession(snapshot(variant)).session
  );
  const { messages } = session.getSnapshot();
  useEffect(() => () => void session.dispose(), [session]);
  const { id, delivery } = messages[1];
  return (
    <div className="trip-message-model">
      {framework === 'angular' ? (
        <AngularMessages session={session} />
      ) : (
        <ReactMessages session={session} />
      )}
      <dl
        className="trip-delivery"
        aria-label="Assistant message"
        aria-live="polite"
        aria-atomic="true"
      >
        <div>
          <dt>id</dt>
          <dd>{id}</dd>
        </div>
        <div>
          <dt>generation</dt>
          <dd>{delivery.generation}</dd>
        </div>
        <div>
          <dt>phase</dt>
          <dd className="trip-phase" data-phase={delivery.phase}>
            {delivery.phase}
          </dd>
        </div>
        <div>
          <dt>outcome</dt>
          <dd>{delivery.phase === 'complete' ? delivery.outcome : '—'}</dd>
        </div>
      </dl>
    </div>
  );
}

export default function Concepts({
  guide,
  ...props
}: {
  guide: string;
  framework: 'angular' | 'react';
  variant: string;
}) {
  // The two endings are alternatives. Never rewind a finished Markdown generation.
  return guide === 'message-model' ? (
    <MessageModel key={props.variant} {...props} />
  ) : (
    <Composition {...props} />
  );
}
