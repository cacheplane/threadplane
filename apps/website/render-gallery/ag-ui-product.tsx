import { useState, useEffect, useCallback } from 'react';
import {
  product,
  Hero,
  Pair,
  Feature,
  Guides,
  format,
  useFramework,
  Code,
} from '../galleries/product';
import routeSource from './team-hours.ts.txt';
const cities = [
  'San Francisco',
  'New York',
  'London',
  'Lisbon',
  'Berlin',
  'Chicago',
  'Tokyo',
  'Sydney',
];
const labels = ['Shared state', 'Streaming', 'Client tool'];
type Input = { date: string; hour: number; cities: string[]; mode: string };
type Hours = {
  rows: { city: string; date: string; time: string; hours: number[] }[];
  count: number;
};
type Event = { type: string; delta?: unknown };
const endpoint = "new URL('/api/team-hours', location.origin).href";
const wireListener = `import type { Session } from '@threadplane/ag-ui';

export function inspect(session: Session) {
  const unsubscribe = session.onRawEvent?.(event => {
    console.log(event.type, event);
  });
  return () => unsubscribe?.();
}`;
function sources(
  fw: string,
  request: Input,
  tab: number
): Record<string, string> {
  const data = format(request);
  if (tab === 2)
    return {
      'Client tool': `import { createSession } from '@threadplane/ag-ui';

export async function localTime() {
  const url = ${endpoint};
  let time = '';
  const session = createSession({ url }, {
    local_time: {
      description: 'Format a local time',
      followUp: false,
      parameters: {
        type: 'object',
        properties: { stamp: { type: 'string' } },
        required: ['stamp'],
      },
      handler: ({ stamp }: { stamp: string }) => {
        time = new Date(stamp).toLocaleString();
        return time;
      },
    },
  });
  try {
    await session.submit(JSON.stringify(${data.replaceAll('\n', '\n    ')}));
    return time;
  } finally {
    await session.dispose();
  }
}`,
      Input: data,
    };
  const angular = fw === 'angular';
  const setup = angular
    ? `import { provideAgent } from '@threadplane/angular';
import { createSession } from '@threadplane/ag-ui';

export const appConfig = {
  providers: [
    provideAgent({
      createSession: async context =>
        createSession({
          ...context,
          url: ${endpoint},
        }),
    }),
  ],
};`
    : `import type { ReactNode } from 'react';
import { AgentProvider } from '@threadplane/react';
import { createSession } from '@threadplane/ag-ui';

export function TeamProvider(
  { children }: { children: ReactNode }
) {
  return (
    <AgentProvider
      createSession={async context =>
        createSession({
          ...context,
          url: ${endpoint},
        })
      }
    >
      {children}
    </AgentProvider>
  );
}`;
  const code = angular
    ? `import { Injectable } from '@angular/core';
import { injectAgent } from '@threadplane/angular';

@Injectable({ providedIn: 'root' })
export class TeamHours {
  readonly agent = injectAgent();
  readonly ${
    tab ? 'messages = this.agent.messages' : 'hours = this.agent.state'
  };

  update() {
    const input = ${data.replaceAll('\n', '\n    ')};
    return this.agent.submit(JSON.stringify(input));
  }
}`
    : `import { useAgent, useAgentSession }
  from '@threadplane/react';

export function useTeamHours() {
  const session = useAgentSession();
  const { ${tab ? 'messages' : 'state'} } = useAgent();
  const input = ${data.replaceAll('\n', '\n  ')};

  return {
    ${tab ? 'messages' : 'hours: state'},
    update: () => session.submit(
      JSON.stringify(input)
    ),
  };
}`;
  return { [fw]: code, Setup: setup, Input: data };
}

type Selection = Omit<Input, 'mode'>;
function Team({
  tab,
  record,
  settings,
  update,
}: {
  tab: number;
  record: (e: Event[]) => void;
  settings: Selection;
  update: (settings: Selection) => void;
}) {
  const fw = useFramework();
  const { date, hour, cities: selected } = settings;
  const move = (hour: number) => update({ ...settings, hour });
  const choose = (cities: string[]) => update({ ...settings, cities });
  const pick = (date: string) => update({ ...settings, date });
  const [hours, set] = useState<Hours>(),
    [text, show] = useState(''),
    [error, fail] = useState(''),
    [retry, repeat] = useState(0);
  const mode = ['hours', 'stream', 'local'][tab];
  useEffect(() => {
    record([]);
    fail('');
    show('');
    set(undefined);
    if (!date) return;
    let active = true;
    const events: Event[] = [];
    const timer = setTimeout(async () => {
      const sdk = await import('@threadplane/ag-ui').catch(() => null);
      if (!active) return;
      if (!sdk) {
        fail('Unable to load AG-UI.');
        return;
      }
      const { createSession } = sdk;
      const url = location.origin + '/api/team-hours';
      const session = createSession(
        { url },
        {
          local_time: {
            description: 'Format a local time',
            followUp: false,
            parameters: {
              type: 'object',
              properties: { stamp: { type: 'string' } },
              required: ['stamp'],
            },
            handler: ({ stamp }: { stamp: string }) => {
              const result = new Date(stamp).toLocaleString();
              if (active) show(result);
              return result;
            },
          },
        }
      );

      const unlisten = session.onRawEvent?.((e) => {
        if (active) {
          events.push(e);
          record([...events]);
        }
      });
      const unsubscribe = session.subscribe(() => {
        if (!active) return;
        const snapshot = session.getSnapshot();
        if (tab === 0) set(snapshot.state as Hours);
        const message = snapshot.messages.at(-1);
        if (tab === 1 && message?.role === 'assistant')
          show(String(message.content));
      });
      cleanup = () => {
        unlisten?.();
        unsubscribe();
        void session.dispose();
      };
      session
        .submit(JSON.stringify({ date, hour, cities: selected, mode }))
        .then((status) => {
          if (active && status === 'error') fail('Unable to load team hours.');
        })
        .catch(() => {
          if (active) fail('Unable to reach the endpoint.');
        });
    }, 130);
    let cleanup: (() => void) | undefined;
    return () => {
      active = false;
      clearTimeout(timer);
      cleanup?.();
    };
  }, [date, hour, selected, mode, record, tab, retry]);
  return (
    <Pair sources={sources(fw, { date, hour, cities: selected, mode }, tab)}>
      <div className="pd-card pd-team">
        <div className="pd-line">
          <h3>{['Team hours', 'Shared hours', 'Local time'][tab]}</h3>
          <a href="#ag-events">Inspect events ↓</a>
        </div>
        <div className="pd-line">
          <input
            type="date"
            aria-label="Date"
            value={date}
            onChange={(e) => pick(e.target.value)}
          />
          <strong>{String(hour).padStart(2, '0')}:00 UTC</strong>
        </div>
        <input
          type="range"
          aria-label="UTC hour"
          min={0}
          max={23}
          value={hour}
          aria-valuetext={hour + ':00 UTC'}
          onChange={(e) => move(+e.target.value)}
        />
        {tab !== 2 && (
          <div className="ag-cities">
            {selected.map((city, i) => (
              <select
                key={i}
                aria-label={'City ' + (i + 1)}
                value={city}
                onChange={(e) =>
                  choose(selected.map((v, j) => (j === i ? e.target.value : v)))
                }
              >
                {cities.map((c) => (
                  <option key={c} disabled={selected.includes(c) && c !== city}>
                    {c}
                  </option>
                ))}
              </select>
            ))}
          </div>
        )}
        {error ? (
          <button onClick={() => repeat(retry + 1)}>{error} Retry</button>
        ) : !date ? (
          'Choose a date'
        ) : tab === 0 ? (
          <>
            {hours?.rows?.map((row) => (
              <div key={row.city}>
                <div className="pd-line">
                  <span>{row.city}</span>
                  <b>
                    {row.time}
                    {row.date !== date && (
                      <small>{row.date > date ? ' +1 day' : ' −1 day'}</small>
                    )}
                  </b>
                </div>
                <div className="pd-hours">
                  {row.hours.map((v, i) => (
                    <button
                      key={i}
                      tabIndex={-1}
                      aria-label={row.city + ' ' + v + ':00 (' + i + ':00 UTC)'}
                      title={v + ':00'}
                      aria-pressed={hour === i}
                      className={v >= 9 && v < 18 ? 'work' : ''}
                      onClick={() => move(i)}
                    />
                  ))}
                </div>
              </div>
            ))}
            <div role="status" className="ag-count">
              {hours?.rows?.length === 3 ? (
                <>
                  <b>{hours.count} of 3</b> in working hours{' '}
                  <span>09:00–18:00 local</span>
                </>
              ) : (
                'Loading team hours…'
              )}
            </div>
          </>
        ) : tab === 1 ? (
          <p className="ag-text" role="status">
            {text || 'Checking local times…'}
          </p>
        ) : (
          <>
            <div className="ag-clock" role="status">
              <strong>{text || '…'}</strong>
              {Intl.DateTimeFormat().resolvedOptions().timeZone}
            </div>
          </>
        )}
      </div>
    </Pair>
  );
}
function eventDescription(event: Event) {
  switch (event.type) {
    case 'RUN_STARTED':
      return 'The thread identifies this conversation. The run ID identifies this request.';
    case 'STATE_SNAPSHOT':
      return 'The session starts with an empty list of cities and a count of zero.';
    case 'STATE_DELTA':
      return Array.isArray(event.delta) && event.delta[0]?.path === '/count'
        ? 'Replace the count with the number of cities inside working hours.'
        : 'Append a city at /rows/-. The 24 values are local hours for each UTC hour.';
    case 'TEXT_MESSAGE_START':
      return 'Open a new assistant message. Its ID ties the following chunks to this row.';
    case 'TEXT_MESSAGE_CONTENT':
      return 'Append this delta to the assistant message with the same message ID.';
    case 'TEXT_MESSAGE_END':
      return 'The assistant has finished this message.';
    case 'TOOL_CALL_START':
      return 'The server requests local_time, a tool registered in the browser.';
    case 'TOOL_CALL_ARGS':
      return 'The agent sends a UTC timestamp as a JSON string. Arguments can arrive in several chunks.';
    case 'TOOL_CALL_END':
      return 'The arguments are complete. The browser formats the local time. With followUp set to false, the result starts no additional run.';
    case 'RUN_FINISHED':
      return 'The server closed this run. The session keeps its final snapshot until the next request or disposal.';
    default:
      return '';
  }
}
function Page() {
  const [events, record] = useState<Event[]>([]);
  const [index, select] = useState<number | null>(null);
  const [settings, update] = useState<Selection>(() => ({
    date: new Date().toISOString().slice(0, 10),
    hour: 16,
    cities: cities.slice(0, 3),
  }));
  const reset = useCallback((items: Event[]) => {
    if (!items.length) select(null);
    record(items);
  }, []);
  const automatic = events.findIndex(({ type }) =>
    ['STATE_DELTA', 'TEXT_MESSAGE_CONTENT', 'TOOL_CALL_ARGS'].includes(type)
  );
  const i = index ?? Math.max(0, automatic);
  const selected = events[i];
  return (
    <>
      <Hero names={labels} rotate={false}>
        {(tab) => (
          <Team tab={tab} settings={settings} update={update} record={reset} />
        )}
      </Hero>
      <Feature title="AG-UI events">
        <p id="ag-events">
          Change the hour to send a request to <code>/api/team-hours</code>.
          Select an event to inspect the response. To run this example in
          Next.js, copy the server handler into{' '}
          <code>app/api/team-hours/route.ts</code>.
        </p>
        <div className="pd-cols ag-events">
          <div className="pd-list">
            {events.map((event, n) => (
              <button key={n} aria-pressed={n === i} onClick={() => select(n)}>
                <span>{String(n + 1).padStart(2, '0')}</span>
                {event.type}
                {event.delta instanceof Array && (
                  <span>{event.delta[0]?.path}</span>
                )}
              </button>
            ))}
          </div>
          <div>
            {selected && <p aria-live="polite">{eventDescription(selected)}</p>}
            <Code
              sources={{
                Event: format(selected ?? {}),
                Listener: wireListener,
                Server: routeSource,
              }}
              limit={16}
            />
          </div>
        </div>
      </Feature>
    </>
  );
}
product('ag-ui', Page, () => (
  <Guides
    slug="ag-ui"
    entries={[
      [
        'Client tools',
        'client-tools',
        'createSession({ url }, tools)',
        'Run a tool in the browser and decide when to send its result back.',
      ],
      [
        'Custom events',
        'custom-events',
        'session.onCustomEvent?.(handler)',
        'Show progress during a run without updating shared state.',
      ],
      [
        'Tool views',
        'tool-views',
        'snapshot.toolCalls',
        'Match a server result to its call and render a weather card.',
      ],
      [
        'Interrupts',
        'interrupts',
        'session.resume(responses)',
        'Ask for a decision before the agent continues.',
      ],
      [
        'Subagents',
        'subagents',
        'snapshot.subagents',
        'Follow specialist messages under the parent tool call.',
      ],
      [
        'Citations',
        'citations',
        'bridgeCitationsState',
        'Connect evidence in shared state to the message it supports.',
      ],
      [
        'json-render',
        'json-render',
        'STATE_DELTA',
        'Update a dashboard without replacing its layout.',
      ],
      [
        'Deployment',
        'deployment',
        'createSession({ url })',
        'Route requests through your own backend.',
      ],
      [
        'Testing',
        'testing',
        'session.onRawEvent?.(listener)',
        'Test partial messages and final state against a local HTTP stream.',
      ],
    ]}
  />
));
