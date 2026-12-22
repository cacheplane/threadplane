/**
 * Every value the 0.1.0 release post's figures show. `scenario.spec.ts`
 * checks them against the code at the `v0.1.0` tag (the adapter docs, the
 * `Agent` contract, and `toAgentError` run on each failure below), against
 * today's code where the post says how it works now, and against the post.
 */

/** A thrown value, described so the spec can build it and the figure can show it. */
export type RawFailure =
  | { type: 'error'; name: string; message: string }
  | { type: 'status'; status: number };

export type FailureKind = 'connection' | 'auth' | 'server' | 'aborted';

export const release010Scenario = {
  tag: 'v0.1.0',
  packages: [
    '@threadplane/chat',
    '@threadplane/langgraph',
    '@threadplane/ag-ui',
    '@threadplane/render',
    '@threadplane/a2ui',
    '@threadplane/telemetry',
  ],
  python: { name: 'threadplane-middleware', version: '0.1.0' },
  /** `git rev-list --count v0.0.66..v0.1.0^`: every commit after 0.0.66, before the release commit. */
  commitsAfter0066: 55,
  /** The three commits after 0.0.66 that carried the breaking changes below. */
  breakingCommits: ['f17f456e4', '3f6d73fc5', '62b5aa691'],
  /** The breaking changes the release commit lists. */
  breaking: [
    'provideChat(), ChatConfig and CHAT_CONFIG are gone from @threadplane/chat.',
    '@threadplane/chat no longer lists @langchain/core as a peer.',
    "The middleware's JavaScript router defaults toolsNode to 'server_tools'.",
    'streamErrorAt().classification is now .kind.',
    'LangGraphAgent.interrupt is required.',
  ],
  angular: [20, 21, 22],
  contract: {
    signals: ['messages', 'status', 'isLoading', 'error', 'toolCalls', 'state'],
    methods: ['submit', 'stop', 'retry', 'regenerate'],
    stream: 'events$',
  },
  /**
   * Figure 1: the same component over each adapter, as the tag's adapter
   * guide wrote it. At 0.1.0 only the adapters exported `injectAgent`, so
   * the component imports it from the adapter too.
   */
  adapters: [
    {
      id: 'langgraph',
      label: 'LangGraph',
      package: '@threadplane/langgraph',
      configImport: "import { provideAgent } from '@threadplane/langgraph';",
      componentImport: "import { injectAgent } from '@threadplane/langgraph';",
      providers: [
        'provideAgent({',
        "  apiUrl: 'https://your-langgraph-deployment',",
        "  assistantId: 'your-graph-name',",
        '}),',
      ],
      announcement:
        'The LangGraph adapter is provided. The component body is unchanged.',
    },
    {
      id: 'ag-ui',
      label: 'AG-UI',
      package: '@threadplane/ag-ui',
      configImport: "import { provideAgent } from '@threadplane/ag-ui';",
      componentImport: "import { injectAgent } from '@threadplane/ag-ui';",
      providers: ["provideAgent({ url: 'https://your.agent.endpoint' }),"],
      announcement:
        'The AG-UI adapter is provided. The component body is unchanged.',
    },
  ],
  /** The component's import of ChatComponent, the same for both adapters. */
  chatImport: "import { ChatComponent } from '@threadplane/chat';",
  component: [
    '@Component({ imports: [ChatComponent], template: `<chat [agent]="agent" />` })',
    'export class App {',
    '  protected readonly agent = injectAgent();',
    '}',
  ],
  /** Figure 2: what toAgentError at v0.1.0 makes of each failure. */
  failures: [
    {
      id: 'offline',
      label: 'The network drops',
      raw: { type: 'error', name: 'TypeError', message: 'Failed to fetch' },
      shown: "new TypeError('Failed to fetch')",
      kind: 'connection',
      retryable: true,
      message: "Can't reach the server. Check your connection and try again.",
      ui: 'Show the message and a Retry button.',
    },
    {
      id: 'expired',
      label: 'The session expires',
      raw: { type: 'status', status: 401 },
      shown: '{ status: 401 }',
      kind: 'auth',
      retryable: false,
      message: 'Authentication failed. Check your API key or credentials.',
      ui: 'Send the person to sign in again. Retrying sends the same request.',
    },
    {
      id: 'outage',
      label: 'The server fails',
      raw: { type: 'status', status: 503 },
      shown: '{ status: 503 }',
      kind: 'server',
      retryable: true,
      message: 'The server ran into an error. You can try again.',
      ui: 'Show the message and a Retry button.',
    },
    {
      id: 'missing',
      label: 'The request is rejected',
      raw: { type: 'status', status: 404 },
      shown: '{ status: 404 }',
      kind: 'server',
      retryable: false,
      message: 'The request was rejected (HTTP 404).',
      ui: 'Show the message. Retrying sends the same request.',
    },
    {
      id: 'stop',
      label: 'The person presses stop',
      raw: {
        type: 'error',
        name: 'AbortError',
        message: 'The user aborted a request.',
      },
      shown: "new DOMException('The user aborted a request.', 'AbortError')",
      kind: 'aborted',
      retryable: false,
      message: 'Stopped.',
      ui: 'Nothing. The adapter settles to idle and error() stays undefined.',
    },
  ] satisfies readonly {
    id: string;
    label: string;
    raw: RawFailure;
    shown: string;
    kind: FailureKind;
    retryable: boolean;
    message: string;
    ui: string;
  }[],
} as const;
