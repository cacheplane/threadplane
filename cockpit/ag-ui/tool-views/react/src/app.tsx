// eslint-disable-next-line @nx/enforce-module-boundaries -- The isolated consumer copies this internal example layout.
import { ExampleFooter, ExampleLayout } from '../../../../shared/react-example';
import { useEffect, useState } from 'react';
import { useAgent } from '@threadplane/react';
import {
  ChatInput,
  MessageEditor,
  TextTranscript,
  ToolActivity,
} from '@threadplane/react/chat';
import {
  createConnectedApplication,
  type toolViewsConnection,
} from './connection';
import { WeatherCard } from './weather-card';

export function ToolViewsDemo({
  connection,
  onReady,
}: {
  readonly connection: ReturnType<typeof toolViewsConnection>;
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
      : 'Getting a weather reading…'
    : !snapshot.canSubmit
    ? 'Start a new conversation to continue.'
    : snapshot.outcome === 'success'
    ? 'Response complete.'
    : 'Ready.';
  return (
    <ExampleLayout
      example="ag-ui/tool-views"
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
          <h1>AG-UI weather cards</h1>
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
        Ask for a city’s weather. The agent runs a server tool and the page
        displays its demo reading alongside the conversation.
      </p>
      <section aria-label="Conversation" className="weather-conversation">
        <ol>
          {snapshot.views.map((message, index) => (
            <li key={message.id} data-weather-message={message.id}>
              {/*
                A sent message offers Edit: the new text replaces that turn and
                every turn after it, with their weather cards, here and on the
                server.
              */}
              {message.text && message.id === editing ? (
                <div className="weather-conversation__editor">
                  <span>User</span>
                  <MessageEditor
                    content={message.text.content}
                    notice={
                      snapshot.views
                        .slice(index + 1)
                        .some((later) => later.text?.role === 'user')
                        ? 'Later messages will be removed.'
                        : undefined
                    }
                    disabled={!snapshot.canSubmit}
                    onCancel={() => setEditing(null)}
                    onSend={(text) => {
                      setEditing(null);
                      void application.edit(message.id, text);
                    }}
                  />
                </div>
              ) : (
                message.text && (
                  <TextTranscript
                    messages={[message.text]}
                    label="Message text"
                  />
                )
              )}
              {message.text?.role === 'user' && message.id !== editing && (
                <button
                  type="button"
                  className="weather-conversation__edit"
                  aria-label="Edit message"
                  disabled={!snapshot.canSubmit}
                  onClick={() => setEditing(message.id)}
                >
                  Edit
                </button>
              )}
              {message.tools.map((tool) => (
                <div key={tool.id} data-weather-tool={tool.id}>
                  <WeatherCard reading={tool.weather} />
                  <ToolActivity
                    activity={{
                      id: tool.id,
                      name: tool.name,
                      label: 'Checking the weather',
                      phase: tool.phase,
                      argumentsText: tool.argumentsText,
                      resultText: tool.resultText,
                    }}
                  />
                </div>
              ))}
            </li>
          ))}
        </ol>
      </section>
      <ExampleFooter>
        {snapshot.error && <p role="alert">{snapshot.error}</p>}
        <ChatInput
          label="Message"
          placeholder="Ask for a city’s weather…"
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
        <p role="status" aria-label="Conversation status">{status}</p>
      </ExampleFooter>
    </ExampleLayout>
  );
}
