import { runtimeChangesScenario } from '../runtime-changes/scenario';

/**
 * Every value the "why do agent UI libraries require a runtime" post's
 * figures show. `scenario.spec.ts` checks the session code against the
 * LangGraph deployment guide, the key rules against
 * `libs/langgraph/src/runtime/`, the header and route names against the
 * LangGraph SDK, and the AG-UI session against the sister post's scenario.
 */

export type Owner = 'library' | 'yours';

export interface PathBox {
  readonly name: string;
  readonly owner: Owner;
  readonly ownerLabel: string;
  readonly runsLoop?: true;
}

export interface PathDesign {
  readonly title: string;
  readonly boxes: readonly PathBox[];
  readonly loop: string;
}

const browser: PathBox = { name: 'Browser', owner: 'yours', ownerLabel: 'Your app, with the library’s UI' };
const agent: PathBox = { name: 'Your agent server', owner: 'yours', ownerLabel: 'Your agent framework' };

const designs: readonly PathDesign[] = [
  {
    title: 'A library server in the path',
    boxes: [
      browser,
      { name: 'The library’s server', owner: 'library', ownerLabel: 'You deploy it. Its code runs there.', runsLoop: true },
      agent,
    ],
    loop: 'The loop runs in the library’s server, or in the agent it forwards to.',
  },
  {
    title: 'The library’s loop in your route',
    boxes: [
      browser,
      { name: 'Your API route', owner: 'library', ownerLabel: 'You deploy it. The library’s loop runs inside.', runsLoop: true },
      { name: 'Model and tools', owner: 'yours', ownerLabel: 'Called from the route' },
    ],
    loop: 'The loop runs in your route, in the library’s code.',
  },
  {
    title: 'Threadplane: the loop stays in your agent',
    boxes: [
      browser,
      { name: 'Your endpoint', owner: 'yours', ownerLabel: 'Auth, keys and limits. Your code.' },
      { ...agent, runsLoop: true },
    ],
    loop: 'The loop runs in your agent, in the framework you already chose.',
  },
];

export interface Hop {
  readonly from: string;
  readonly line: string;
  readonly tone?: 'ok' | 'warn';
}

export interface Setup {
  readonly id: 'direct' | 'proxy' | 'token';
  readonly label: string;
  readonly code: string;
  readonly hops: readonly Hop[];
}

const setups: readonly Setup[] = [
  {
    id: 'direct',
    label: 'Straight to the deployment',
    code: `createSession({
  ...context,
  apiUrl: 'https://your-deployment.langgraph.app',
  assistantId: 'agent',
})`,
    hops: [
      { from: 'Browser', line: 'POST https://your-deployment.langgraph.app/threads/…/runs/stream' },
      { from: 'Browser', line: 'No key to attach. There’s no apiKey option, and the client is built with apiKey: null.' },
      { from: 'Deployment', line: 'Receives no deployment key. A deployment that needs one refuses the run.', tone: 'warn' },
    ],
  },
  {
    id: 'proxy',
    label: 'Through your same-origin route',
    code: `createSession({
  ...context,
  apiUrl: environment.langgraphUrl, // '/api/langgraph'
  assistantId: 'agent',
})`,
    hops: [
      { from: 'Browser', line: 'POST /api/langgraph/threads/…/runs/stream with your app’s session cookie' },
      { from: 'Your route', line: 'Checks the session, then adds x-api-key from your server’s secrets' },
      { from: 'Deployment', line: 'Receives the key from your server. The browser never had it.', tone: 'ok' },
    ],
  },
  {
    id: 'token',
    label: 'With a per-user token',
    code: `createSession({
  ...context,
  apiUrl: environment.langgraphUrl,
  assistantId: 'deployment-runtime',
  clientOptions: {
    defaultHeaders: { Authorization: \`Bearer \${auth.accessToken()}\` },
  },
})`,
    hops: [
      { from: 'Browser', line: 'Authorization: Bearer with the signed-in user’s short-lived token' },
      { from: 'Deployment', line: 'Your authenticate handler checks the token and scopes threads and runs to that user.', tone: 'ok' },
    ],
  },
];

export const runtimeRequiredScenario = {
  designs,
  setups,
  /** The AG-UI session from the sister post: the endpoint it posts runs to is yours. */
  aguiConfig: runtimeChangesScenario.adapters[1].config,
  /** What a library server in the path does, and where each job goes without one. */
  jobs: [
    { job: 'Keep the model and deployment keys', where: 'Your endpoint, or the agent server that already holds them' },
    { job: 'Authenticate the user', where: 'Your endpoint, or LangGraph custom auth on the deployment' },
    { job: 'Check what goes in and out', where: 'Your endpoint. It’s your code.' },
    { job: 'Run the agent loop', where: 'Your agent server' },
    { job: 'Bind tools the browser runs', where: '@threadplane/middleware, inside your graph' },
    { job: 'Keep threads', where: 'LangGraph checkpoints, or a store you own on AG-UI' },
    { job: 'Pick which agent answers', where: 'You. One provideAgent() per agent' },
  ],
} as const;
