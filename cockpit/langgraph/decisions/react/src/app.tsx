// eslint-disable-next-line @nx/enforce-module-boundaries -- The isolated consumer copies this internal example layout.
import { ExampleLayout } from '../../../../shared/react-example';
import { useEffect, useRef, useState } from 'react';
import { useAgent } from '@threadplane/react';
import { Chat } from '@threadplane/react/chat';
import { ShownComponentView } from './components';
import {
  createConnectedApplication,
  type decisionsConnection,
} from './connection';
import { OfferedPanel } from './offered-panel';
import { CATALOG } from './tools';

export function DecisionsDemo({
  connection,
  onReady,
}: {
  readonly connection: ReturnType<typeof decisionsConnection>;
  readonly onReady: () => void;
}) {
  const [application, setApplication] = useState(() =>
    createConnectedApplication(connection)
  );
  const [resetting, setResetting] = useState(false);
  const live = useRef(true);
  const snapshot = useAgent(application);
  useEffect(() => {
    onReady();
  }, [onReady]);
  useEffect(
    () => () => {
      void application.dispose();
    },
    [application]
  );
  useEffect(
    () => () => {
      live.current = false;
    },
    []
  );
  async function reset() {
    if (application.getSnapshot().busy || resetting) return;
    setResetting(true);
    await application.dispose();
    if (!live.current) return;
    setApplication(createConnectedApplication(connection));
    setResetting(false);
  }
  const status = snapshot.busy
    ? snapshot.creation === 'pending'
      ? 'Creating conversation…'
      : 'Receiving response…'
    : snapshot.outcome === 'success' && snapshot.canSubmit
    ? 'Response complete.'
    : snapshot.outcome === 'aborted'
    ? 'Stopped. Start a new conversation to continue.'
    : !snapshot.canSubmit
    ? 'Start a new conversation to continue.'
    : 'Ready.';
  return (
    <ExampleLayout
      example="langgraph/decisions"
      className="decisions-demo"
      inspector={<OfferedPanel decisions={snapshot.decisions} catalog={CATALOG} />}
    >
      <header>
        <div>
          <h1>Model decisions</h1>
        </div>
        <button
          type="button"
          disabled={snapshot.busy || resetting}
          onClick={() => void reset()}
        >
          New conversation
        </button>
      </header>
      <p>
        A decision model picks which components the assistant may show. All data is sample data.
      </p>
      <section aria-label="Components">
        <h2>Components</h2>
        {snapshot.shown.length ? (
          <div className="decisions-demo__components">
            {snapshot.shown.map((entry) => <ShownComponentView key={entry.id} entry={entry} />)}
          </div>
        ) : <p>No components yet.</p>}
      </section>
      {/* Chat owns the transcript, the progress view and the composer. The application is its session. */}
      <Chat
        session={application.agent}
        className="decisions-chat"
        label="Message"
        placeholder="Ask about weather, a flight or an airport…"
        disabled={resetting || !snapshot.canSubmit}
        inputFooter={
          <>
            {snapshot.error && <p role="alert">{snapshot.error}</p>}
            <p role="status">{status}</p>
          </>
        }
      />
    </ExampleLayout>
  );
}
