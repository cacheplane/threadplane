<p align="center">
  <img
    src="https://threadplane.ai/assets/hero.svg"
    alt="Threadplane — open-source Angular and React AI chat UI for LangGraph and AG-UI"
    width="100%"
  />
</p>

<p align="center">
  <em>Open-source Angular and React AI chat UI for LangGraph and AG-UI.</em>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@threadplane/angular">
    <img alt="npm version" src="https://img.shields.io/npm/v/@threadplane%2Fangular?color=15253E&labelColor=0A0A0A&style=flat-square" />
  </a>
  <a href="https://angular.dev">
    <img alt="Angular 20 | 21 | 22" src="https://img.shields.io/badge/Angular-20%20%7C%2021%20%7C%2022-15253E?labelColor=0A0A0A&style=flat-square" />
  </a>
  <a href="https://langchain-ai.github.io/langgraph/">
    <img alt="LangGraph" src="https://img.shields.io/badge/LangGraph-SDK-15253E?labelColor=0A0A0A&style=flat-square" />
  </a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/cacheplane/threadplane">
    <img alt="OpenSSF Scorecard" src="https://api.scorecard.dev/projects/github.com/cacheplane/threadplane/badge" />
  </a>
  <a href="https://www.bestpractices.dev/projects/13316">
    <img alt="OpenSSF Best Practices" src="https://www.bestpractices.dev/projects/13316/badge" />
  </a>
  <a href="https://hvtracker.net/agents/threadplane">
    <img alt="HVTrust" src="https://hvtracker.net/badge/threadplane.svg" />
  </a>
</p>

---

**[Try the Angular AI chat demo](https://threadplane.ai/chat)** or
[send a simulated message without a backend](https://threadplane.ai/docs/angular/getting-started/quickstart).
Threadplane streams replies, displays tool calls and collects human approvals
in your Angular or React app. Connect LangGraph or AG-UI to resume threads stored by
your backend. Register your own components for generative UI.

`MIT · Angular 20–22 · React 19 · no account, no cloud`

## Start with React

<!-- react-install:start -->
[Install the React packages](https://threadplane.ai/docs/react/chat/getting-started/installation) from one checkout while we prepare 0.4.0.
Use React and React DOM ^19.2.4.
Start with [a simulated conversation](https://threadplane.ai/docs/react/getting-started/quickstart).
Then connect [LangGraph](https://threadplane.ai/docs/react/langgraph/getting-started/quickstart) or [AG-UI](https://threadplane.ai/docs/react/ag-ui/getting-started/quickstart) by changing the session factory.
<!-- react-install:end -->

```tsx
import { createFakeAgentSession } from '@threadplane/core/testing';
import { AgentProvider } from '@threadplane/react';
import { Chat } from '@threadplane/react/chat';
import '@threadplane/react/chat/styles.css';

async function createSession() {
  return createFakeAgentSession({
    onSubmit(_, fake) {
      const reply = fake.stream();
      reply.append('Let’s start at Powell’s Books.');
      reply.complete();
    },
  }).session;
}

export default function App() {
  return (
    <AgentProvider createSession={createSession}>
      <Chat placeholder="Where would you like to go?" />
    </AgentProvider>
  );
}
```

## Start with Angular

<!-- angular-install:start -->
Use the **0.4.0-rc.3 release candidate** in an Angular 20–22 app. Choose one command.
npm installs the required peers. Keep the lockfile and use matching versions
of the Angular package and adapter. The npm `latest` tags can differ.

```bash
# Try a simulated reply in the browser
npm install --save-exact @threadplane/angular@0.4.0-rc.3

# Connect LangGraph
npm install --save-exact @threadplane/angular@0.4.0-rc.3 @threadplane/langgraph@0.4.0-rc.3

# Connect AG-UI
npm install --save-exact @threadplane/angular@0.4.0-rc.3 @threadplane/ag-ui@0.4.0-rc.3
```

`@threadplane/angular/chat` is an import path for `ChatComponent` inside
`@threadplane/angular`. For the older stable 0.3.7 packages and migration
steps, see the [installation guide](https://threadplane.ai/docs/angular/chat/getting-started/installation).
<!-- angular-install:end -->

**Peer dependencies:**

```
@angular/core              ^20.0.0 || ^21.0.0 || ^22.0.0   # every Angular package here
marked                     ^15.0.0 || ^16.0.0              # @threadplane/angular/chat
rxjs                       ~7.8.0                          # Angular and AG-UI
@langchain/core            ^1.1.33                         # @threadplane/langgraph
@langchain/langgraph-sdk   ^1.7.4                          # @threadplane/langgraph
@ag-ui/client              ^1.0.4                          # @threadplane/ag-ui
```

See the [full Angular peer list](https://threadplane.ai/docs/angular/chat/getting-started/installation).

---

## First success: a chat surface with no backend

Start with the fake agent. It streams a canned reply in the browser, so the UI
can be built and tested before a server, a graph, or an API key exists.

```typescript
// app.config.ts — no server, no LLM, deterministic output
import { ApplicationConfig } from '@angular/core';
import { provideFakeAgent } from '@threadplane/angular/testing';

export const appConfig: ApplicationConfig = {
  providers: [
    provideFakeAgent({ tokens: ['Hello', ' from', ' Threadplane'] }),
  ],
};
```

```typescript
// support-agent.component.ts
import { Component } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent } from '@threadplane/angular/chat';

@Component({
  selector: 'app-root',
  imports: [ChatComponent],
  template: `<chat [agent]="agent" />`,
})
export class SupportAgentComponent {
  protected readonly agent = injectAgent();
}
```

`agent.messages()` and `agent.status()` are Angular Signals. Bind them directly
in a template — no subscriptions, no `async` pipe, no zone.js required. The same
fake agent is what tests run against: swap the transport, never the component.

Walkthrough: [Try without a backend](https://threadplane.ai/docs/angular/chat/getting-started/try-without-a-backend).

---

## One UI, two adapters

Install the matching adapter above. In the application providers, replace
`provideFakeAgent(...)` with one of these providers. The component stays the same.

```typescript
// LangGraph Platform or a local LangGraph dev server
import { provideAgent } from '@threadplane/angular';

provideAgent({
  createSession: (context) =>
    import('@threadplane/langgraph').then(({ createSession }) =>
      createSession({ apiUrl: 'http://localhost:2024', assistantId: 'agent', ...context })
    ),
});
```

```typescript
// AG-UI endpoint
import { provideAgent } from '@threadplane/angular';

provideAgent({
  createSession: (context) =>
    import('@threadplane/ag-ui').then(({ createSession }) =>
      createSession({ url: 'http://localhost:8000/agent', ...context })
    ),
});
```

Which one to pick: [Choosing an adapter](https://threadplane.ai/docs/choosing-an-adapter).

---

## See it running

[Watch Angular stream a reply](https://threadplane.ai/media/docs/streaming-angular.mp4) or [try the chat UI in your browser](https://threadplane.ai/chat).

- [demo.threadplane.ai](https://demo.threadplane.ai) — the LangGraph demo:
  streaming, durable threads, interrupts, subagents, and generative UI.
- [ag-ui.threadplane.ai](https://ag-ui.threadplane.ai) — the same chat surface
  over an AG-UI backend.
- [Generative UI, live in the docs](https://threadplane.ai/docs/angular/chat/guides/generative-ui?mode=run).

---

## Packages

These are the packages used in the examples above. [Migrate from 0.3.7](https://threadplane.ai/docs/angular/chat/migrations/upgrading) to use the session provider.

| Package | Purpose | License |
|---|---|---|
| `@threadplane/angular` | Angular: `provideAgent()` / `injectAgent()` and an `Agent` of Signals; the chat UI at `/chat` (`<chat>`, headless primitives, compositions, interrupts, subagents, generative UI) and the `@json-render/core`-backed render engine at `/render` | MIT |
| `@threadplane/react` | React hooks and providers, chat components, Markdown, Render, A2UI and debugging tools | MIT |
| `@threadplane/content` | Message projection and shared content models | MIT |
| `@threadplane/core` | The framework-neutral `AgentSession` contract every backend session implements | MIT |
| `@threadplane/langgraph` | LangGraph session: `createSession()` streams a LangGraph run into the session contract | MIT |
| `@threadplane/ag-ui` | AG-UI session: `createSession()` bridges any `@ag-ui/client`-compatible backend into the same contract | MIT |
| `@threadplane/a2ui` | A2UI protocol types, streaming parser, and dynamic-value resolver; pure TypeScript, no Angular dependency | MIT |
| `@threadplane/middleware` | Backend middleware for client-declared tools; the `/langgraph` entrypoint targets LangGraph.js | MIT |
| `@threadplane/telemetry` | Explicit Node and browser capture helpers for applications that choose to send events | MIT |

Generated UI renders through a registry you control:

```typescript
import { provideViews, views } from '@threadplane/angular/render';

provideViews(views({ KpiCard: KpiCardComponent, DisruptionsTable: DisruptionsTableComponent }));
```

An agent can render those components and nothing else, so generative UI stays
inside your design system.

---

## Architecture

<p align="center">
  <img
    src="https://threadplane.ai/assets/arch-diagram.svg"
    alt="Threadplane architecture: Angular Component → injectAgent() → StreamManager Bridge → LangGraph Platform, with signals returned reactively"
    width="100%"
  />
</p>

`provideAgent()` creates the agent's internal `BehaviorSubject`s at
injection-context time — once, when the provider factory runs. `injectAgent()`
retrieves the configured agent in any component. The `StreamManager` bridge (the
only file that touches `@langchain/langgraph-sdk` internals) pushes stream events
into those subjects. `toSignal()` converts each subject to an Angular Signal,
also at construction time. Dynamic actions (`submit`, `stop`, `switchThread`)
push into the existing subjects — no new subjects are ever created after
construction. This architecture is required because `toSignal()` must be called
in an injection context and cannot be called again later.

The runtime-neutral `Agent` contract is the stability boundary between adapters
and the chat surface. `@threadplane/angular/chat` consumes `Agent` — not
`LangGraphAgent` — so swapping `@threadplane/langgraph` for
`@threadplane/ag-ui` requires no changes to chat components or templates.

**Reliability:** every pull request runs the "Library — lint / test / build" CI
job across all packages. Testing uses `MockAgentTransport` to swap the transport
layer, so `injectAgent()` itself never needs to be mocked — just substitute the
transport.

---

## The Signals surface

`injectAgent()` is the Angular counterpart to LangGraph's React `useStream()`
hook, projected through the runtime-neutral `Agent` contract.

| Capability | `injectAgent()` (Angular) | `useStream()` (React) |
|---|---|---|
| Streaming state as reactive primitives | Angular Signals | React state |
| Messages signal | `messages()` | `messages` |
| Loading state | `isLoading()` | `isLoading` |
| Error state | `error()` | — |
| Runtime-neutral status | `status()` — `'idle' \| 'running' \| 'error'` | partial |
| Interrupt / human-in-the-loop | `interrupt()` (runtime-neutral) / `langGraphInterrupts()` (raw plural) | `interrupt` / `interrupts` |
| Tool call progress | `toolCalls()` | `toolCalls` |
| Branch / history | `branch()` / `history()` / `experimentalBranchTree()` | `branch` / `history` / `experimental_branchTree` |
| Pending run queue | `queue()` | `queue` |
| Subagent map and lookup | `subagents()` — `Signal<Map<string, Subagent>>` / `getSubagent(toolCallId)` | `subagents` / helper methods |
| Reactive thread switching | `switchThread(id)` | prop |
| Submit | `submit(values, opts?)` | `submit(values, opts?)` |
| Stop | `stop()` | `stop()` |
| Regenerate response | `regenerate(assistantMessageIndex)` | — |
| Reload last submission | `reload()` | — |
| Custom transport (for testing) | `MockAgentTransport` | mock fetch |
| Angular `ResourceRef<T>` compatibility | Full duck-type parity | N/A |
| Angular 20–22 Signals API | Native | N/A |
| SSR / Server Components | Client-side only | React Server Components (React) |

---

## Documentation

- [Try without a backend](https://threadplane.ai/docs/angular/chat/getting-started/try-without-a-backend)
- [LangGraph quickstart](https://threadplane.ai/docs/angular/langgraph/getting-started/quickstart)
- [AG-UI quickstart](https://threadplane.ai/docs/angular/ag-ui/getting-started/quickstart)
- [Choosing an adapter](https://threadplane.ai/docs/choosing-an-adapter)
- [API Reference](https://threadplane.ai/docs/api)
- [Chat introduction](https://threadplane.ai/docs/angular/chat/getting-started/introduction)
- [Human approvals and interrupts](https://threadplane.ai/docs/angular/langgraph/guides/interrupts)
- [Durable threads](https://threadplane.ai/docs/angular/langgraph/guides/persistence)
- [Subgraph and subagent streaming](https://threadplane.ai/docs/angular/langgraph/guides/subgraphs)

### Generated API reference

Run `npm run generate-api-docs` to preview the reference after changing public TypeScript exports or TSDoc. API Extractor reads checked TypeScript declarations and TSDoc directly, without a model. Its output in `apps/website/content/api` drives import-path indexes and symbol pages at `/docs/api`. The output is generated, not committed: `nx lint website`, `nx test website` and `nx build website` regenerate it first (Nx caches it until library sources change). The website build also packages runtime content into the build artifact for search and dynamic routes. Narrative guides remain authored MDX.


---

## License and data handling

Every published package in this repository is released under the **MIT
License** — free for commercial and noncommercial use, modification, and
redistribution with the required notice.

There is no account to create and no Threadplane service between the application
and the agent backend: adapters talk to the endpoint that is configured. How
Threadplane handles data on its own properties is described at
[threadplane.ai/privacy](https://threadplane.ai/privacy).
