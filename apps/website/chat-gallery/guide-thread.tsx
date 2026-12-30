import { lazy, useEffect, useState } from 'react';
import { createFakeAgentSession } from '@threadplane/core/testing';
import {
  Chat,
  useThreadRouting,
  type ThreadRoutingAdapter,
} from '@threadplane/react/chat';
import { tripSession, trips } from './layout-data';
import { editSession } from './guide-thread-sessions';

const AngularChat = lazy(() => import('./quickstart-angular'));
const ReactChat = lazy(() => import('./quickstart-react'));

type Props = {
  guide: string;
  variant: string;
  framework: 'react' | 'angular';
};

// The preview's address bar has its own history. Back never leaves the guide.
function localHistory() {
  const entries: (string | null)[] = [trips[0].id];
  let index = 0;
  const listeners = new Set<() => void>();
  const adapter: ThreadRoutingAdapter = {
    read: () => entries[index],
    write(id, mode) {
      if (mode === 'push') entries.splice(++index);
      entries[index] = id;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  return {
    adapter,
    canGo: (delta: number) =>
      index + delta >= 0 && index + delta < entries.length,
    go(delta: number) {
      index += delta;
      listeners.forEach((fn) => fn());
    },
  };
}

function RoutedTrips({ framework, variant }: Props) {
  const [history] = useState(localHistory);
  const { threadId, setThreadId } = useThreadRouting({
    adapter: history.adapter,
  });
  return (
    <div className="guide-trips">
      <div className="guide-history">
        {[-1, 1].map((delta) => {
          const label = delta === -1 ? 'Back' : 'Forward';
          return (
            <button
              key={label}
              type="button"
              aria-label={label}
              title={label}
              disabled={!history.canGo(delta)}
              onClick={() => history.go(delta)}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 20 20"
                aria-hidden="true"
              >
                <path
                  d={
                    delta === -1
                      ? 'M16 10H4m5-5-5 5 5 5'
                      : 'M4 10h12m-5-5 5 5-5 5'
                  }
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          );
        })}
        <output aria-label="Preview URL">
          {variant === 'nested' ? '/chat/' : '/'}
          {threadId}
        </output>
      </div>
      <div role="group" aria-label="Saved trips" className="guide-trip-list">
        {trips.map(({ id, title }) => (
          <button
            type="button"
            key={id}
            aria-pressed={id === threadId}
            onClick={() => setThreadId(id)}
          >
            {title}
          </button>
        ))}
      </div>
      {trips.map(({ id }) => (
        <div key={id} className="guide-trip" hidden={id !== threadId}>
          {framework === 'angular' ? (
            <AngularChat config={{ threadId: id, session: tripSession(id) }} />
          ) : (
            <ReactChat config={tripSession(id)} />
          )}
        </div>
      ))}
    </div>
  );
}

function ReactEditor({ versions }: { versions: boolean }) {
  const [session] = useState(
    () => createFakeAgentSession(editSession(versions)).session
  );
  useEffect(() => () => void session.dispose(), [session]);
  return (
    <div className="native react">
      <Chat session={session} messageActions />
    </div>
  );
}

export default function ThreadGuide(props: Props) {
  if (props.guide === 'thread-routing') return <RoutedTrips {...props} />;
  const versions = props.variant === 'versions';
  return (
    <div className="guide-edit" key={props.variant}>
      {props.framework === 'angular' ? (
        <AngularChat config={{ session: editSession(versions) }} />
      ) : (
        <ReactEditor versions={versions} />
      )}
    </div>
  );
}
