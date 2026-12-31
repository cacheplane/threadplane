import { lazy, useEffect, useState } from 'react';
import type { A2uiActionMessage } from '@threadplane/a2ui';
import { createFakeAgentSession } from '@threadplane/core/testing';
import { A2uiMessageSurfaces } from '@threadplane/react/a2ui';
import { Chat } from '@threadplane/react/chat';
import { flightSession, type InspectAction } from './guide-flight-data';

const AngularFlight = lazy(() => import('./guide-flight-angular'));
const Catalog = lazy(() => import('./guide-flight-catalog'));
const Surface = lazy(() => import('./guide-flight-surface'));
const Starter = lazy(() => import('./guide-a2ui'));

function ReactFlight({ inspect }: { inspect: InspectAction }) {
  const [fake] = useState(() => createFakeAgentSession(flightSession));
  useEffect(() => () => void fake.session.dispose(), [fake]);

  return (
    <div className="native react">
      <Chat
        session={fake.session}
        generativeUi={{
          renderA2ui: (content) => (
            <A2uiMessageSurfaces content={content} onAction={inspect} />
          ),
        }}
      />
    </div>
  );
}

export default function FlightGuide(props: {
  framework: 'react' | 'angular';
  guide: string;
  variant: string;
}) {
  const [frame, inspect] = useState<A2uiActionMessage>();
  if (props.guide === 'catalog') return <Catalog {...props} />;
  if (props.guide === 'surface-component' || props.guide === 'surface-store')
    return <Surface {...props} />;
  if (props.guide !== 'overview') return <Starter {...props} />;

  const Flight = props.framework === 'angular' ? AngularFlight : ReactFlight;
  return (
    <div className="flight-guide">
      <Flight inspect={inspect} />
      <output aria-live="polite">
        {frame ? (
          <>
            <strong>{frame.action.name}</strong>
            {JSON.stringify(frame.action.context)}
          </>
        ) : (
          'No action sent yet'
        )}
      </output>
    </div>
  );
}
