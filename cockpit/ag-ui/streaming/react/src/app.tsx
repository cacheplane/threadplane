// eslint-disable-next-line @nx/enforce-module-boundaries -- The isolated consumer copies this internal example layout.
import { ExampleFooter, ExampleLayout } from '../../../../shared/react-example';
import { useEffect, useState } from 'react';
import { useAgent } from '@threadplane/react';
import { ChatInput, MessageEditor } from '@threadplane/react/chat';
import {
  createConnectedApplication,
  type streamingConnection,
} from './connection';

export function StreamingDemo({
  connection,
  onReady,
}: {
  readonly connection: ReturnType<typeof streamingConnection>;
  readonly onReady: () => void;
}) {
  const [application] = useState(() => createConnectedApplication(connection));
  const [draft, setDraft] = useState('');
  // The sent message whose text is open in the editor, if any.
  const [editing, setEditing] = useState<string | null>(null);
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
  useEffect(() => {
    setDraft('');
    setEditing(null);
  }, [snapshot.viewGeneration]);
  const status = snapshot.busy
    ? snapshot.activity === 'replacing'
      ? 'Starting new conversation…'
      : 'Receiving response…'
    : !snapshot.canSubmit
    ? 'Start a new conversation to continue.'
    : snapshot.outcome === 'success'
    ? 'Response complete.'
    : 'Ready.';
  return (
    <ExampleLayout
      example="ag-ui/streaming"
      className="streaming-demo"
      about={
        <section aria-label="Runtime connection">
          <h3>Runtime connection</h3>
          <p>{connection.label}</p>
        </section>
      }
    >
      <header>
        <div>
          <h1>AG-UI streaming</h1>
        </div>
        <button
          type="button"
          disabled={snapshot.busy}
          onClick={() => void application.newConversation()}
        >
          New conversation
        </button>
      </header>
      <p>
        Watch an ordinary text reply arrive from the connected AG-UI agent. This
        example keeps the current conversation until you start a
        new one. Tools, pauses and uncertain outcomes require a new
        conversation.
      </p>
      {/*
        Plain text rows, shown literally. A sent message offers Edit: the new
        text replaces that turn and every turn after it, here and on the server.
      */}
      <section aria-label="Conversation">
        <ol role="list" className="streaming-demo__rows">
          {snapshot.rows.map((row, index) => (
            <li key={row.id}>
              <strong>{row.role === 'user' ? 'User' : 'Assistant'}</strong>
              {row.id === editing ? (
                <MessageEditor
                  content={row.content}
                  notice={
                    index < snapshot.rows.length - 2
                      ? 'Later messages will be removed.'
                      : undefined
                  }
                  disabled={!snapshot.canSubmit}
                  onCancel={() => setEditing(null)}
                  onSend={(text) => {
                    setEditing(null);
                    void application.edit(row.id, text);
                  }}
                />
              ) : (
                <p>{row.content}</p>
              )}
              {row.role === 'user' && row.id !== editing && (
                <button
                  type="button"
                  className="streaming-demo__edit"
                  aria-label="Edit message"
                  disabled={!snapshot.canSubmit}
                  onClick={() => setEditing(row.id)}
                >
                  Edit
                </button>
              )}
            </li>
          ))}
        </ol>
      </section>
      <ExampleFooter>
        {snapshot.error && <p role="alert">{snapshot.error}</p>}
        <ChatInput
          label="Message"
          placeholder="Ask a fictional streaming question…"
          value={draft}
          onValueChange={setDraft}
          disabled={!snapshot.canSubmit}
          busy={snapshot.busy}
          onStop={snapshot.busy ? () => void application.stop() : undefined}
          onSubmit={(text) => {
            if (!application.getSnapshot().canSubmit) return false;
            void application.submit(text);
            if (!application.getSnapshot().busy) return false;
            return true;
          }}
        />
        <p role="status">{status}</p>
      </ExampleFooter>
    </ExampleLayout>
  );
}
