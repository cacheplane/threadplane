import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import {
  createComponent,
  type ApplicationRef,
  type ComponentRef,
} from '@angular/core';
import { ChatSubagentCardComponent } from '@threadplane/angular/chat';
import { SubagentCard, sessionSubagents } from '@threadplane/react/chat';
import { completeDelivery, type AgentSubagent } from '@threadplane/core';
import { UI_CANDIDATE_VERSION } from '../src/lib/installation';
import { useApplication } from '../galleries/application';
import {
  product,
  Hero,
  Pair,
  Feature,
  Examples,
  Example,
  Gallery,
  format,
  useFramework,
  Switch,
  Code,
  type Sources,
} from '../galleries/product';
import { Pair as Component } from './gallery';
import {
  catalog,
  previewFor,
  messages,
  replies,
  tokenDelay,
  markdown,
  threads,
  checkpoints,
  details,
  messageFrame,
  reasoning,
  apiLink,
  type Name,
  type PreviewState,
} from './examples';
import { snippets } from './snippets';
import { runs } from './runs';

const chat = {
  angular: `import { Component, OnDestroy } from '@angular/core';
import {
  ChatComponent, mockAgent
} from '@threadplane/angular/chat';
import { chatSession } from './session';

@Component({
  selector: 'app-trip-chat',
  imports: [ChatComponent],
  template: '<chat [agent]="agent" />',
})
export class TripChat implements OnDestroy {
  readonly agent = mockAgent({
    ...chatSession, commands: []
  });

  ngOnDestroy() {
    void this.agent.fake.session.dispose();
  }
}`,
  react: `import { AgentProvider } from '@threadplane/react';
import { Chat } from '@threadplane/react/chat';
import { createFakeAgentSession } from '@threadplane/core/testing';
import '@threadplane/react/chat/styles.css';
import { chatSession } from './session';

async function createSession() {
  return createFakeAgentSession(chatSession).session;
}

export function TripChat() {
  return (
    <AgentProvider createSession={createSession}>
      <Chat />
    </AgentProvider>
  );
}`,
};

// Functions don't survive JSON serialization. Show the submit handler alongside
// the same seed messages, reply strings and token delay as the live session.
const sessionCode = `import type { FakeAgentSessionInit } from '@threadplane/core/testing';

const replies = ${format(replies)};

export const chatSession: FakeAgentSessionInit = {
  messages: ${format(messages).replaceAll('\n', '\n  ')},
  async onSubmit(_, fake) {
    const stops = fake.stopCount;
    const stream = fake.stream();
    const i = (fake.submits.length - 1) % replies.length;
    for (const token of replies[i].split(/(?<= )/)) {
      await new Promise(resolve => setTimeout(resolve, ${tokenDelay}));
      if (fake.disposed || fake.stopCount !== stops) {
        return 'aborted';
      }
      stream.append(token);
    }
    stream.complete();
    return 'success';
  },
};`;

const subagentCode = {
  angular: `import { Component, input } from '@angular/core';
import type { AgentSubagent } from '@threadplane/core';
import { ChatSubagentCardComponent } from '@threadplane/angular/chat';

@Component({
  selector: 'app-tasks',
  imports: [ChatSubagentCardComponent],
  template: \`
    @for (child of children(); track child.id) {
      <chat-subagent-card [subagent]="child" />
    }
  \`,
})
export class Tasks {
  readonly children = input.required<readonly AgentSubagent[]>();
}`,
  react: `import type { AgentSubagent } from '@threadplane/core';
import {
  SubagentCard, sessionSubagents
} from '@threadplane/react/chat';
import '@threadplane/react/chat/styles.css';

type Props = { tasks: readonly AgentSubagent[] };

export function Tasks({ tasks }: Props) {
  return sessionSubagents(tasks).map(child => (
    <SubagentCard
      key={child.id}
      subagent={child}
    />
  ));
}`,
};

function Preview({
  app,
  name,
  onState,
}: {
  app: ApplicationRef;
  name: Name;
  onState?: (s: PreviewState) => void;
}) {
  const [message, set] = useState('');
  const fw = useFramework();
  const example = catalog.examples.find((e) => e.name === name);
  if (!example) throw new Error('No example registered for ' + name);
  return (
    <div data-chat={name}>
      <Component
        app={app}
        framework={fw}
        example={example}
        onAction={set}
        theme="light"
        initial={onState && name === 'ToolActivity' ? 'error' : undefined}
        onState={onState}
      />
      {message && <output>{message}</output>}
    </div>
  );
}
function AngularCard({
  app,
  agent,
}: {
  app: ApplicationRef;
  agent: AgentSubagent;
}) {
  const host = useRef<HTMLDivElement>(null);
  const card = useRef<ComponentRef<ChatSubagentCardComponent> | null>(null);
  useLayoutEffect(() => {
    if (!host.current) return;
    const ref = createComponent(ChatSubagentCardComponent, {
      hostElement: host.current.appendChild(document.createElement('div')),
      environmentInjector: app.injector,
    });
    card.current = ref;
    app.attachView(ref.hostView);
    return () => {
      app.detachView(ref.hostView);
      ref.destroy();
      card.current = null;
    };
  }, [app]);
  useLayoutEffect(() => {
    card.current?.setInput('subagent', agent);
    card.current?.changeDetectorRef.detectChanges();
  }, [agent]);
  return <div ref={host} className="native angular" />;
}

function Run({
  app,
  index,
  paused,
}: {
  app: ApplicationRef;
  index: number;
  paused: boolean;
}) {
  const fw = useFramework(),
    [step, set] = useState(0),
    [tab, select] = useState(0);
  const run = runs[index],
    last = run.steps.length - 1;
  useEffect(() => {
    if (!paused && step < last) {
      const timer = setTimeout(() => set(step + 1), 4000);
      return () => clearTimeout(timer);
    }
  }, [paused, step, last]);
  const [, title, body, states, rows] = run.steps[step];
  const agents: AgentSubagent[] = run.tasks.map(
    ([name, description, content], i) => {
      const id = 'reply-' + i;
      return {
        id: 'agent-' + i,
        name,
        description,
        status: (['pending', 'running', 'complete'] as const)[states[i]],
        toolCalls: [],
        messages:
          states[i] === 2
            ? [
                {
                  id,
                  role: 'assistant',
                  content,
                  delivery: completeDelivery(id, 'success'),
                },
              ]
            : [],
      };
    }
  );
  const complete = agents.filter((child) => child.status === 'complete').length;
  return (
    <div className="pd-pair">
      <div className="pd-stage">
        <div className="pd-view preview-frame">
          <p className="pd-question">{run.prompt}</p>
          {fw === 'angular'
            ? agents.map((agent) => (
                <AngularCard key={agent.id} agent={agent} app={app} />
              ))
            : sessionSubagents(agents).map((agent) => (
                <div className="native react" key={agent.id}>
                  <SubagentCard subagent={agent} />
                </div>
              ))}
        </div>
      </div>
      <div className="pd-code pd-run">
        <div className="pd-line">
          <Switch names={['Run', 'Code']} index={tab} onChange={select} />
          <span>
            Example run · {complete} of {agents.length} complete
          </span>
        </div>
        {tab ? (
          <Code sources={{ [fw]: subagentCode[fw], State: format(agents) }} />
        ) : (
          <>
            <div className="pd-pick">
              {run.steps.map(([label], i) => (
                <button
                  key={i}
                  aria-pressed={i === step}
                  onClick={() => set(i)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="chat-progress" aria-hidden="true">
              {agents.map((agent) => (
                <span key={agent.id} data-status={agent.status} />
              ))}
            </div>
            <h3>{title}</h3>
            <p>{body}</p>
            {rows?.map((row) => (
              <div className="pd-line" key={row}>
                {row.split('|').map((v) => (
                  <span key={v}>{v}</span>
                ))}
              </div>
            ))}
            <div className="pd-line chat-steps">
              <button disabled={!step} onClick={() => set(step - 1)}>
                ← Back
              </button>
              <button onClick={() => set(step === last ? 0 : step + 1)}>
                {step === last ? 'Start over' : 'Next →'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
const names: Name[] = ['Chat', 'Markdown', 'ApprovalCard', 'ThreadList'];
function code(name: Name, fw: 'angular' | 'react'): Sources {
  const binding = { [fw]: snippets[name][fw] };
  switch (name) {
    case 'Chat':
      return { [fw]: chat[fw], 'session.ts': sessionCode };
    case 'A2uiMessageSurfaces':
      return { ...binding, JSON: format(messageFrame) };
    case 'ThreadList':
      return { ...binding, Threads: format(threads) };
    case 'Markdown':
      return { Markdown: markdown, ...binding };
    case 'Timeline':
      return {
        ...binding,
        Checkpoints: format(
          fw === 'react' ? [...checkpoints].reverse() : checkpoints
        ),
      };
    case 'ApprovalCard':
      return {
        ...binding,
        Inputs:
          fw === 'react'
            ? `const details = "${details}";
const actions = [
  { id: 'approve', label: 'Save',
    onSelect: () => select('Saved in this preview') },
  { id: 'cancel', label: 'Cancel',
    onSelect: () => select('Save canceled') },
];`
            : `readonly details = "${details}";
readonly request = this.details;
readonly decision = signal('');

decide(action: string) {
  this.decision.set(action === 'approve'
    ? 'Saved in this preview' : 'Save canceled');
}`,
      };
    default:
      return binding;
  }
}
function Page() {
  const app = useApplication(),
    fw = useFramework(),
    [state, set] = useState<PreviewState>('error'),
    [group, setGroup] = useState<PreviewState>('complete');
  if (!app) return null;
  const display = (name: Name) => {
    return (
      <Pair sources={code(name, fw)}>
        <Preview app={app} name={name} />
      </Pair>
    );
  };
  return (
    <>
      <Hero
        names={[
          'Planning',
          'Research',
          'Chat',
          'Markdown',
          'Approval',
          'Threads',
        ]}
        duration={(i) => (i < 2 ? runs[i].steps.length * 4000 + 1000 : 9500)}
      >
        {(i, paused) =>
          i < 2 ? (
            <Run app={app} index={i} paused={paused} />
          ) : (
            display(names[i - 2])
          )
        }
      </Hero>
      <Feature title="What happens when a tool fails?">
        <p>
          Expand the seat check to see the arguments and error. Retry switches
          this example to a successful result. In your app, the retry handler
          decides whether to run the tool again.
        </p>
        <div className="pd-cols">
          <div className="pd-view preview-frame">
            <Preview name="ToolActivity" app={app} onState={set} />
          </div>
          <Code
            sources={{
              Activity: format(previewFor(state).item),
              ...code('ToolActivity', fw),
            }}
          />
        </div>
      </Feature>
      <Examples title="A train from Lisbon to Porto">
        <Example title="Find seats">
          <p className="chat-caption">
            Compare the activity list as the second tool runs, fails or returns
            a receipt. Each call keeps its own ID and status.{' '}
            <a href={apiLink('ToolActivityGroup', fw)}>
              ToolActivityGroup API ↗
            </a>
          </p>
          <Pair
            sources={{
              ...code('ToolActivityGroup', fw),
              Activities: format(
                JSON.parse(JSON.stringify(previewFor(group).group))
              ),
              Reasoning: reasoning,
            }}
          >
            <Preview app={app} name="ToolActivityGroup" onState={setGroup} />
          </Pair>
        </Example>
        <Example title="Choose a train">
          <p className="chat-caption">
            Use the JSON tab as the message source. The button sends a{' '}
            <code>selectTrain</code> action to your handler. A2UI 1.0 in chat
            requires matching {UI_CANDIDATE_VERSION} packages.{' '}
            <a href={'/docs/' + fw + '/chat/a2ui/overview'}>Connect A2UI ↗</a>
          </p>
          {display('A2uiMessageSurfaces')}
        </Example>
        <Example title="Review the run">
          <p className="chat-caption">
            Select a checkpoint to highlight a step in the run. The Checkpoints
            tab shows the destination and seat count captured at each step.{' '}
            <a href={apiLink('Timeline', fw)}>Timeline API ↗</a>
          </p>
          {display('Timeline')}
        </Example>
      </Examples>
    </>
  );
}
function Catalog() {
  const app = useApplication(),
    fw = useFramework();
  return (
    app && (
      <Gallery
        library="chat"
        items={catalog.examples}
        render={(e) => <Preview app={app} name={e.name} />}
        code={(e) => code(e.name, fw)}
      />
    )
  );
}
product('chat', Page, Catalog);
