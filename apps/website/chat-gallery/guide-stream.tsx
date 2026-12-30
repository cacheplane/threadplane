import { lazy, useEffect, useState } from 'react';
import { createFakeAgentSession } from '@threadplane/core/testing';
import { useAgent } from '@threadplane/react';
import { Chat, type MessageGenerativeUi } from '@threadplane/react/chat';

const AngularStream = lazy(() => import('./guide-stream-angular'));

const responses = {
  markdown: [
    'Start at **Port',
    'land** Union Station.\n\n',
    '1. Walk to the river.\n2. Follow the trail south.',
  ],
  spec: [
    '{"root":"a","elements":{',
    '"a":{"type":"Stop","props":{"city":"Port',
    'land","time":"9:15 AM"}}}}',
  ],
};

const ui: MessageGenerativeUi = {
  progressive: true,
  skeletonLabel: 'Building your itinerary…',
  registry: {
    Stop: ({ props }) => (
      <div className="trip-stop">
        <span>Union Station</span>
        <strong>{String(props['city'] ?? '…')}</strong>
        <span>{String(props['time'] ?? '…')}</span>
      </div>
    ),
  },
};

// Keep the last append separate from completion so the reader can see
// the finished card while delivery is still in progress.
function start(spec: boolean) {
  const chunks = spec ? responses.spec : responses.markdown;
  let next = 0;
  let advance: () => void;
  const { session } = createFakeAgentSession({
    onSubmit(_, fake) {
      const stream = fake.stream();
      next = 0;
      advance = () => {
        if (next === chunks.length) stream.complete();
        else stream.append(chunks[next++]);
      };
      advance();
    },
  });
  void session.submit(
    spec ? 'When does my train leave?' : 'Plan a walk from Union Station.'
  );
  return {
    session,
    step: () => next,
    count: chunks.length,
    advance: () => advance(),
  };
}

export default function Stream({
  framework,
  spec,
}: {
  framework: 'angular' | 'react';
  spec: boolean;
}) {
  const [run] = useState(() => start(spec));
  const { session } = run;
  const { status, messages } = useAgent(session);
  useEffect(() => () => void session.dispose(), [session]);
  const delivery = messages.at(-1)?.delivery;
  const label =
    delivery?.phase === 'complete'
      ? delivery.outcome === 'aborted'
        ? 'Stopped'
        : 'Complete'
      : 'Streaming';
  return (
    <div className="guide-stream">
      <div className="guide-stream-bar">
        <span role="status">
          {label} · {run.step()} / {run.count}
        </span>
        {status === 'running' && (
          <button type="button" onClick={run.advance}>
            {run.step() === run.count ? 'Finish' : 'Next chunk'}
          </button>
        )}
      </div>
      {framework === 'angular' ? (
        <AngularStream session={session} />
      ) : (
        <div className="native react">
          <Chat session={session} generativeUi={ui} />
        </div>
      )}
    </div>
  );
}
