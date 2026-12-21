import { runtimeSwapScenario } from '../runtime-swap/scenario';

/**
 * Every value the "what changes when the runtime changes" post's figures
 * show. `scenario.spec.ts` checks the code against the adapter guide
 * (`apps/website/content/docs/choosing-an-adapter/index.mdx`), the pause
 * rules against `libs/ag-ui/src/runtime/interrupt-mode.ts` and a running
 * session, and the shared runtime facts against the runtime-swap post's
 * scenario, which records what each runtime sent.
 */

export type AdapterId = 'langgraph' | 'agui';
export type BackendId = 'bridge' | 'outcome' | 'both';
export type Transport = 'protocol' | 'auto';

export interface AdapterCase {
  readonly id: AdapterId;
  readonly label: string;
  readonly config: string;
  /** 1-based lines of `config` that differ from the other adapter's. */
  readonly changed: readonly number[];
  readonly changedLabel: string;
  readonly backend: string;
  readonly announcement: string;
}

const langgraphConfig = `import { createSession } from '@threadplane/langgraph';

export const appConfig: ApplicationConfig = {
  providers: [
    provideAgent({
      createSession: async (context) =>
        createSession({
          apiUrl: 'https://your-langgraph-deployment',
          assistantId: 'your-graph-name',
          threadId: context.threadId,
          onThreadId: context.onThreadId,
        }),
    }),
  ],
};`;

const aguiConfig = `import { createSession } from '@threadplane/ag-ui';

export const appConfig: ApplicationConfig = {
  providers: [
    provideAgent({
      createSession: async (context) =>
        createSession({
          url: 'https://your.agent.endpoint',
          threadId: context.threadId ?? undefined,
        }),
    }),
  ],
};`;

const component = `@Component({ imports: [ChatComponent], template: \`<chat [agent]="agent" />\` })
export class App {
  protected readonly agent = injectAgent();
}`;

const adapters: readonly AdapterCase[] = [
  {
    id: 'langgraph',
    label: 'LangGraph',
    config: langgraphConfig,
    changed: [1, 8, 9, 10, 11],
    changedLabel: '5 lines differ',
    backend: 'A LangGraph deployment that serves your graph by name.',
    announcement: 'The session comes from @threadplane/langgraph. The component is unchanged.',
  },
  {
    id: 'agui',
    label: 'AG-UI',
    config: aguiConfig,
    changed: [1, 8, 9],
    changedLabel: '3 lines differ',
    backend: 'One endpoint that accepts a run and streams AG-UI events back.',
    announcement: 'The session comes from @threadplane/ag-ui. The component is unchanged.',
  },
];

export interface PauseResult {
  readonly status: string;
  readonly tone: 'ok' | 'warn';
  readonly detail: string;
  readonly resume?: string;
}

const nativeResume = `resume: [
  { interruptId, status: 'resolved', payload: decision },
]`;

const commandResume = `forwardedProps: {
  command: { resume: decision },
}`;

const answered = (detail: string, resume: string): PauseResult => ({
  status: 'Paused for approval',
  tone: 'ok',
  detail,
  resume,
});

const [strands, , mastra] = runtimeSwapScenario.runtimes;

export interface PauseBackend {
  readonly id: BackendId;
  readonly label: string;
  readonly sends: string;
  readonly results: Readonly<Record<Transport, PauseResult>>;
}

const backends: readonly PauseBackend[] = [
  {
    id: 'bridge',
    label: 'LangGraph via the AG-UI bridge',
    sends: 'CUSTOM on_interrupt',
    results: {
      protocol: {
        status: 'Observed, not answered',
        tone: 'warn',
        detail:
          'The default transport answers only the protocol’s own interrupt outcome. The notice is observed, agent.interrupts() stays empty, and there’s nothing to approve.',
      },
      auto: answered('The notice becomes one entry in agent.interrupts(). Approve sends the decision the way the bridge reads it.', commandResume),
    },
  },
  {
    id: 'outcome',
    label: 'AWS Strands or Microsoft Agent Framework',
    sends: strands.signal,
    results: {
      protocol: answered('The outcome becomes an entry in agent.interrupts(). Approve sends one top-level resume entry per pending interrupt.', nativeResume),
      auto: answered('Same as the default: the protocol’s own outcome is always answered natively.', nativeResume),
    },
  },
  {
    id: 'both',
    label: mastra.name,
    sends: mastra.signal,
    results: {
      protocol: answered('The default answers the outcome and leaves the notice alone.', nativeResume),
      auto: answered('The outcome wins over the notice in the same run.', nativeResume),
    },
  },
];

export const runtimeChangesScenario = {
  component,
  componentLabel: 'Unchanged',
  adapters,
  /** Figure 2: how each kind of AG-UI backend pauses, and what each transport does with it. */
  pause: {
    transports: [
      { id: 'protocol', label: "'protocol' (the default)" },
      { id: 'auto', label: "'auto'" },
    ] as const,
    backends,
  },
  /** The one line the LangGraph-bridge approval example adds to the shared AG-UI config. */
  bridgeLine: "interruptTransport: 'auto',",
  sharedConfig: runtimeSwapScenario.sharedConfig,
  /** The adapter guide's "What changes when I switch adapters?" table, verbatim. */
  tasks: [
    {
      task: 'Stream a reply',
      langgraph: 'Observe graph output as the run advances.',
      agui: 'Follow the events emitted by your endpoint.',
    },
    {
      task: 'Restore a conversation',
      langgraph: 'Load a thread from saved checkpoints.',
      agui: 'Verify the runtime retains history and supports restoring it by thread ID.',
    },
    {
      task: 'Ask for approval',
      langgraph: 'Resume a paused graph with the requested decision.',
      agui: 'Match the decision to the pending interrupt supported by your runtime.',
    },
    {
      task: 'Test the UI locally',
      langgraph: 'Simulate a session before connecting a graph.',
      agui: 'Script a sequence of protocol events.',
    },
  ],
} as const;
