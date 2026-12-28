import { useEffect, useState, useRef } from 'react';

import { docsGraph, type SearchState } from './docs-graph';
import {
  product,
  Hero,
  Pair,
  Feature,
  Guides,
  format,
  useFramework,
  Code,
  Examples,
  Switch,
} from '../galleries/product';
const labels = ['Search', 'Review', 'Fork', 'Compare', 'Threads'];
type Framework = SearchState['framework'];
const language = (fw: Framework) => (fw === 'angular' ? 'Angular' : 'React');
const setup = {
  angular: `import { provideAgent } from '@threadplane/angular';
import { createSession } from '@threadplane/langgraph';

export const appConfig = {
  providers: [
    provideAgent({
      createSession: async context =>
        createSession({
          ...context,
          apiUrl: '/api',
          assistantId: 'docs',
        }),
    }),
  ],
};`,
  react: `import type { ReactNode } from 'react';
import { AgentProvider } from '@threadplane/react';
import { createSession } from '@threadplane/langgraph';

export function DocsProvider(
  { children }: { children: ReactNode }
) {
  return (
    <AgentProvider
      createSession={async context =>
        createSession({
          ...context,
          apiUrl: '/api',
          assistantId: 'docs',
        })
      }
    >
      {children}
    </AgentProvider>
  );
}`,
};

// These are the client calls for a deployed graph. The in-page graph
// uses the LangGraph.js API directly and requires no backend.
function sdk(fw: Framework, query: string, tab: number) {
  const angular = fw === 'angular';
  const value = JSON.stringify(query.trim());
  const target = angular ? 'this.agent' : 'session';
  const command = tab === 2 ? 'fork' : 'submit';
  const input = `const query = ${value};
return ${target}.${command}(${tab === 2 ? 'checkpoint, ' : ''}{
  message: query,
  state: { query, framework: '${fw}' },
});`;
  const review = `const request =
  ${target}.${angular ? 'interrupts()' : 'getSnapshot().interrupts'}?.[0];
if (!request) return;

return ${target}.resume([{
  interruptId: request.id,
  status: 'resolved',
  value: path,
}]);`;
  if (tab === 3)
    return `import { createSession } from '@threadplane/langgraph';

async function search(framework: string) {
  const session = createSession({
    apiUrl: '/api', assistantId: 'docs',
  });
  try {
    const query = ${value};
    await session.submit({
      message: query,
      state: { framework, query },
    });
    return session.getSnapshot().state;
  } finally {
    await session.dispose();
  }
}

const matches = await Promise.all([
  search('angular'), search('react'),
]);`;
  if (tab === 4)
    return `import { createSession } from '@threadplane/langgraph';

export async function readThread(threadId: string) {
  const session = createSession({
    apiUrl: '/api',
    assistantId: 'docs',
    threadId,
  });
  try {
    if (!session.load) {
      throw new Error('History unavailable');
    }
    await session.load();
    return session.getSnapshot().state;
  } finally {
    await session.dispose();
  }
}`;
  const types = `import type {
  LangGraphSession,${tab === 2 ? ' CheckpointReference,' : ''}
} from '@threadplane/langgraph';`;
  const body = (tab === 1 ? review : input).replace(/^./gm, '    $&');
  const args = ['', 'path: string', 'checkpoint: CheckpointReference'][tab];
  const method = ['search', 'choose', 'fork'][tab];
  if (angular)
    return `import { Injectable } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
${types}

@Injectable()
export class DocsActions {
  readonly agent = injectAgent<LangGraphSession>();

  ${method}(${args}) {
${body}
  }
}`;
  return `import { useAgentSession } from '@threadplane/react';
${types}

export function useDocsAction() {
  const session = useAgentSession<LangGraphSession>();

  return function ${method}(${args}) {
${body}
  };
}`;
}

function browserCode(
  fw: Framework,
  query: string,
  tab: number,
  id?: string,
  forkId?: string
) {
  const config = `const options = {
  configurable: { thread_id: ${JSON.stringify(id ?? '')} },
};`;
  const input = `{
  framework: '${fw}',
  query: ${JSON.stringify(query.trim())},
  review: ${tab === 1},
}`;
  if (tab === 4)
    return `${config}

const { values } = await graph.getState(options);
const { results, selected } = values;`;
  if (tab === 3)
    return `const matches = await Promise.all(
  ['angular', 'react'].map(framework =>
    graph.invoke({
      framework,
      query: ${JSON.stringify(query.trim())},
      review: false,
    }, {
      configurable: { thread_id: crypto.randomUUID() },
    })
  )
);`;
  if (tab === 2)
    return `${config}

for await (const step of graph.getStateHistory(options)) {
  if (step.next.length) continue;
  const id = step.config.configurable?.checkpoint_id;
  if (id !== ${JSON.stringify(forkId ?? '')}) continue;
  await graph.invoke(${input.replaceAll('\n', '\n  ')}, step.config);
  break;
}`;
  const invoke = `${config}

await graph.invoke(${input}, options);`;
  return tab === 1
    ? invoke +
        `

async function choose(path: string) {
  const { values } = await graph.getState(options);
  const selected = values.results.find(
    result => result.path === path
  );
  if (!selected) return;
  await graph.updateState(options, { selected }, 'rank');
  await graph.invoke(null, options);
}`
    : invoke;
}
type Graph = ReturnType<typeof docsGraph>;
type Snapshot = Awaited<ReturnType<Graph['getState']>>;
type Thread = { id: string; state: SearchState; history: Snapshot[] };
const config = (id: string) => ({ configurable: { thread_id: id } });
function Integration() {
  const fw = useFramework();
  const [topic, select] = useState(0);
  const topics = [
    {
      title: 'Streaming',
      slug: 'streaming',
      description:
        'The session merges message chunks into the transcript. Bind the view to messages and show Stop while a run is in progress.',
      angular: `import { Component } from '@angular/core';
import { injectAgent } from '@threadplane/angular';

@Component({
  selector: 'docs-transcript',
  template: \`
    @for (msg of agent.messages(); track msg.id) {
      <p>{{ msg.content }}</p>
    }
    @if (agent.status() === 'running') {
      <button (click)="agent.stop()">Stop</button>
    }
  \`,
})
export class Transcript {
  readonly agent = injectAgent();
}`,
      react: `import { useAgent, useAgentSession }
  from '@threadplane/react';

export function Transcript() {
  const { messages, status } = useAgent();
  const agent = useAgentSession();

  return (
    <>
      {messages.map(msg => (
        <p key={msg.id}>{msg.content}</p>
      ))}
      {status === 'running' && (
        <button onClick={() => agent.stop()}>
          Stop
        </button>
      )}
    </>
  );
}`,
    },
    {
      title: 'Interrupts',
      slug: 'interrupts',
      description:
        'The browser search pauses before a node. For a deployed graph, call interrupt() in the node and return the selected path with the request ID. Match each pending request when more than one arrives.',
      angular: sdk('angular', '', 1),
      react: sdk('react', '', 1),
    },
    {
      title: 'Forks',
      slug: 'time-travel',
      description:
        'Select a completed root checkpoint on the same thread. Keep the full reference. A branch can run tools again, so check for duplicate side effects before offering a retry.',
      angular: sdk('angular', 'checkpoint history', 2),
      react: sdk('react', 'checkpoint history', 2),
    },
  ];
  const topicData = topics[topic];
  return (
    <Examples title="Connect a deployed graph">
      <div className="lg-pipeline" aria-label="LangGraph integration">
        <div>
          <strong>LangGraph API</strong>
          <code>runs · threads · checkpoints</code>
        </div>
        <div>
          <strong>@threadplane/langgraph</strong>
          <code>createSession()</code>
        </div>
        <div>
          <strong>{language(fw)}</strong>
          <code>{fw === 'angular' ? 'injectAgent()' : 'useAgent()'}</code>
        </div>
      </div>
      <p className="lg-setup">
        Point <code>/api</code> at your LangGraph server and replace{' '}
        <code>docs</code> with your assistant ID. Forward the provider context
        so the session follows the active thread.
      </p>
      <Switch
        names={topics.map((t) => t.title)}
        index={topic}
        onChange={select}
      />
      <div className="pd-cols lg-integration">
        <div>
          <h3>{topicData.title}</h3>
          <p>{topicData.description}</p>
          <a
            href={
              '/docs/' +
              fw +
              '/langgraph/guides/' +
              topicData.slug +
              '?mode=run'
            }
          >
            Run the {language(fw)} example ↗
          </a>
        </div>
        <Code key={topic} sources={{ [fw]: topicData[fw], Setup: setup[fw] }} />
      </div>
    </Examples>
  );
}

function History({
  history,
  index,
  select,
  threadIndex,
  threads,
  switchThread,
}: {
  history: Snapshot[];
  index: number;
  select: (index: number) => void;
  threadIndex: number;
  threads: Thread[];
  switchThread: (index: number) => void;
}) {
  const snapshot = history[index];
  return (
    <Feature title="Checkpoint history">
      <p>
        <span id="lg-checkpoints">Select a step</span> to inspect the saved
        state and the node scheduled to run next.
      </p>
      {threads.length > 1 && (
        <Switch
          names={threads.map((t) => language(t.state.framework))}
          index={threadIndex}
          onChange={switchThread}
        />
      )}
      <div className="pd-cols lg-history">
        <div className="pd-list">
          {history.map(({ metadata, next, config, values }, i) => (
            <button
              key={config.configurable?.checkpoint_id}
              aria-pressed={index === i}
              onClick={() => select(i)}
            >
              <span>Step {metadata?.step}</span>
              <strong>
                {next[0] === '__start__'
                  ? 'Input'
                  : next[0] === 'approve'
                  ? 'Awaiting review'
                  : next.length
                  ? 'Next · ' + next.join(', ')
                  : 'Complete'}
              </strong>
              <span>{values.query}</span>
            </button>
          ))}
        </div>
        <Code
          sources={{
            State: format(snapshot?.values ?? {}),
            Config: format(snapshot?.config ?? {}),
            Metadata: format(snapshot?.metadata ?? {}),
          }}
          limit={16}
        />
      </div>
    </Feature>
  );
}

function Page() {
  const [graph] = useState(docsGraph);
  const [threads, save] = useState<Thread[]>([]);
  const [active, setActive] = useState<Thread[]>([]);
  const [threadIndex, choose] = useState(0);
  const [index, select] = useState(0);
  return (
    <>
      <Hero names={labels} rotate={false}>
        {(tab) => (
          <Search
            graph={graph}
            threads={threads}
            tab={tab}
            publish={(items) => {
              save((prev) => [
                ...items,
                ...prev.filter((t) => !items.some((item) => item.id === t.id)),
              ]);
              setActive(items);
              choose(0);
              select(0);
            }}
          />
        )}
      </Hero>
      <History
        history={active[threadIndex]?.history ?? []}
        threads={active}
        threadIndex={threadIndex}
        index={index}
        select={select}
        switchThread={(i) => {
          choose(i);
          select(0);
        }}
      />
      <Integration />
    </>
  );
}

function Search({
  graph,
  threads,
  publish,
  tab,
}: {
  graph: Graph;
  threads: Thread[];
  publish: (threads: Thread[]) => void;
  tab: number;
}) {
  const fw = useFramework(),
    [query, type] = useState(
      ['streaming', 'human approvals', 'checkpoint history', 'streaming', ''][
        tab
      ]
    );
  const [forkId, setForkId] = useState('');
  const [current, set] = useState<Thread[]>([]),
    [busy, wait] = useState(false),
    [error, fail] = useState(false);
  const origins = current[0]?.history.filter((step) => !step.next.length) ?? [];
  const origin =
    origins.find(
      (step) => step.config.configurable?.checkpoint_id === forkId
    ) ?? origins[0];
  const sequence = useRef(0);
  async function run(
    action: 'load' | 'resume' | 'fork' | 'search',
    value = ''
  ) {
    const token = ++sequence.current;
    wait(true);
    fail(false);
    try {
      const matches = await Promise.all(
        (tab === 3 ? (['angular', 'react'] as const) : [fw]).map(
          async (framework) => {
            const id =
              action === 'load'
                ? value
                : action === 'resume' || action === 'fork'
                ? current[0].id
                : crypto.randomUUID();
            let options: Snapshot['config'] = config(id);
            if (action === 'fork') {
              if (!origin) throw new Error('Choose a completed checkpoint');
              options = origin.config;
            }
            if (action === 'resume') {
              const selected = current[0].state.results.find(
                (r) => r.path === value
              );
              await graph.updateState(options, { selected }, 'rank');
              await graph.invoke(null, options);
            } else if (action !== 'load')
              await graph.invoke(
                { framework, query: value || query.trim(), review: tab === 1 },
                options
              );
            const snapshot = await graph.getState(config(id));
            const history: Snapshot[] = [];
            for await (const step of graph.getStateHistory(config(id))) {
              history.push(step);
              if (history.length === 8) break;
            }
            return { id, state: snapshot.values as SearchState, history };
          }
        )
      );
      if (token === sequence.current) {
        set(matches);
        publish(matches);
      }
    } catch {
      if (token === sequence.current) fail(true);
    } finally {
      if (token === sequence.current) wait(false);
    }
  }
  useEffect(() => {
    if (tab === 4) {
      if (threads[0]) void run('load', threads[0].id);
    } else if (tab === 2) {
      const completed = threads.find(
        (t) => t.state.framework === fw && !t.history[0]?.next.length
      );
      if (completed) void run('load', completed.id);
      else void run('search', 'streaming');
    } else void run('search');
    return () => {
      sequence.current++;
    };
  }, [fw, tab]);
  return (
    <Pair
      sources={{
        [tab > 2 ? 'Session' : language(fw) + ' SDK']: sdk(fw, query, tab),
        'In browser': browserCode(
          fw,
          query,
          tab,
          current[0]?.id,
          origin?.config.configurable?.checkpoint_id
        ),
        Setup: setup[fw],
        State: format(
          current.length === 2
            ? current.map((t) => t.state)
            : current[0]?.state ?? {}
        ),
      }}
    >
      <div className="pd-card lg-docs">
        <div className="lg-title">
          <strong>
            {
              [
                'Search the docs',
                'Choose a result',
                'Fork a checkpoint',
                'Compare docs',
                'Open a thread',
              ][tab]
            }
          </strong>
          <a href="#lg-checkpoints">Checkpoints ↓</a>
        </div>
        {tab === 2 && origins.length > 0 && (
          <label className="lg-origin">
            Start from
            <select
              value={origin?.config.configurable?.checkpoint_id}
              onChange={(e) => setForkId(e.target.value)}
            >
              {origins.map(({ config, metadata, values }) => (
                <option
                  key={config.configurable?.checkpoint_id}
                  value={config.configurable?.checkpoint_id}
                >
                  {values.query} · Step {metadata?.step}
                </option>
              ))}
            </select>
          </label>
        )}
        {tab !== 4 ? (
          <form
            className="pd-line"
            onSubmit={(e) => {
              e.preventDefault();
              void run(tab === 2 ? 'fork' : 'search');
            }}
          >
            <input
              value={query}
              aria-label="Search docs"
              maxLength={120}
              onChange={(e) => type(e.target.value)}
            />
            <button disabled={busy || !query.trim() || (tab === 2 && !origin)}>
              {labels[tab]} →
            </button>
          </form>
        ) : (
          <select
            aria-label="Thread"
            value={current[0]?.id ?? ''}
            onChange={(e) => run('load', e.target.value)}
          >
            {threads.map((t) => (
              <option key={t.id} value={t.id}>
                {t.state.query} · {language(t.state.framework)} ·{' '}
                {t.id.slice(0, 6)}
              </option>
            ))}
          </select>
        )}
        {error && <p role="alert">Unable to run the graph.</p>}
        {current.map(({ id, state }) => (
          <div key={id} className="pd-list">
            <strong>
              {language(state.framework)} · {state.query}
            </strong>
            {!state.results.length && <p>No matching guides</p>}
            {state.results.map((r) =>
              state.review && !state.selected ? (
                <button
                  disabled={busy}
                  key={r.path}
                  onClick={() => run('resume', r.path)}
                >
                  {r.title}
                  <span>Choose</span>
                </button>
              ) : (
                <a
                  key={r.path}
                  href={r.path}
                  className={
                    r.path === state.selected?.path ? 'lg-selected' : undefined
                  }
                >
                  {r.title}
                  <span>{r.path === state.selected?.path ? '✓' : '↗'}</span>
                </a>
              )
            )}
          </div>
        ))}
        <small>
          LangGraph.js runs in this tab. Refreshing clears its threads.
        </small>
      </div>
    </Pair>
  );
}
product('langgraph', Page, () => (
  <Guides
    slug="langgraph"
    entries={[
      [
        'Streaming',
        'streaming',
        'session.stop()',
        'Render a partial reply and let the reader stop the run.',
      ],
      [
        'Interrupts',
        'interrupts',
        'session.resume(responses)',
        'Ask for approval before a tool changes data.',
      ],
      [
        'Time travel',
        'time-travel',
        'session.fork(checkpoint, input)',
        'Branch from a completed checkpoint to compare two answers.',
      ],
      [
        'Persistence',
        'persistence',
        'await session.load?.()',
        'Reopen a saved conversation by thread ID.',
      ],
      [
        'Memory',
        'memory',
        'snapshot.state.memory',
        'Show preferences a graph retrieved from earlier conversations.',
      ],
      [
        'Subgraphs',
        'subgraphs',
        'snapshot.subgraphs',
        'Inspect a child graph without mixing its messages into the main transcript.',
      ],
      [
        'Durable execution',
        'durable-execution',
        'session.joinStream(runId)',
        'Rejoin a running task after a browser reload.',
      ],
      [
        'Testing',
        'testing',
        'new MockAgentTransport()',
        'Test streaming and error states without a live server.',
      ],
      [
        'Deployment',
        'deployment',
        'createSession({ apiUrl, assistantId })',
        'Connect your application to a deployed assistant.',
      ],
    ]}
  />
));
