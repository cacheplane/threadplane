# Threadplane v0.4.0

Threadplane is an open-source UI layer for AI agents. Use it to show tool progress, keep track of durable threads, request human approval and render interfaces with your own components. The backend owns execution, storage and authorization.

LangGraph and AG-UI adapters implement the same AgentSession contract. Choose a backend at https://threadplane.ai/docs/choosing-an-adapter and try working examples at https://threadplane.ai/docs/examples.

- Angular uses published packages and an injected agent. Start at https://threadplane.ai/docs/angular/getting-started/quickstart.
- For React, install @threadplane/react from npm with matching versions of @threadplane/core and @threadplane/content. Start at https://threadplane.ai/docs/react/getting-started/quickstart. Pass a session factory to AgentProvider and read the snapshot with useAgent(). If you already own a session, pass it to useAgent(session) and dispose of it when you’re done.

Supported Angular majors: 20, 21, and 22.
Use React 19 for the React guides.

The generated API reference is https://threadplane.ai/docs/api. Choose the exact import path before a symbol: `/docs/api/<entrypoint>/<ExportName>`. It includes published Angular packages and labeled development/source-build surfaces; consult the entrypoint status before choosing installation instructions. Narrative walkthroughs remain under each library’s guides.

## Learn through one conversation

Use https://threadplane.ai/docs/react/langgraph/concepts/conversation-turns or https://threadplane.ai/docs/angular/langgraph/concepts/conversation-turns to follow a trip-planning conversation through submission, streaming, tools, generated UI, state, and persistence. The canonical application is `examples/chat`; cockpit examples isolate capabilities and retain their own domains and backend behavior.

A user turn is one intention plus the work that answers it. It may span multiple model calls, backend runs, and HTTP requests. A thread identifies saved conversation state; a checkpoint is a saved state version; retaining an ID alone does not retain history. Keep unsent drafts and local selections separate from backend state.

Both frameworks run on one framework-neutral `AgentSession` contract from `@threadplane/core`. `@threadplane/langgraph` and `@threadplane/ag-ui` each export `createSession()` and contain no framework code. Angular gives that factory to `provideAgent({ createSession })` from `@threadplane/angular` and reads the result with `injectAgent()`: the injected `Agent` is the session's snapshot fields as signals plus its commands, such as `agent.messages()`, `agent.status()` and `agent.submit('Plan a visit')`. The agent creates and disposes its sessions. In React, use `AgentProvider` or supply the session directly to `useAgent(session)`.

Docs teach the capability before walking focused application code. Stream completion, tool completion, saved-history confirmation, and a UI control closing are distinct events; describe each according to the actual backend and example.

## React

Let's start with [a simulated conversation](https://threadplane.ai/docs/react/getting-started/quickstart).
In a project with React and React DOM `^19.2.4`, [install the three packages](https://threadplane.ai/docs/react/chat/getting-started/installation) at the same version.

```sh
npm install --save-exact @threadplane/react@0.4.0 @threadplane/core@0.4.0 @threadplane/content@0.4.0
```

Ready to connect your agent? Keep the same chat and install the adapter for your server.

```sh
# LangGraph
npm install --save-exact @threadplane/langgraph@0.4.0

# AG-UI
npm install --save-exact @threadplane/ag-ui@0.4.0

# Add this if your agent returns A2UI surfaces
npm install --save-exact @threadplane/a2ui@0.4.0
```

Follow the [LangGraph](https://threadplane.ai/docs/react/langgraph/getting-started/quickstart) or [AG-UI](https://threadplane.ai/docs/react/ag-ui/getting-started/quickstart) quickstart to change the session factory.

Use `AgentProvider` from `@threadplane/react` to create and dispose a session.
For a simulated reply, return `createFakeAgentSession({ onSubmit }).session` from an async factory using `@threadplane/core/testing`.
For a server, forward the factory context to the adapter's `createSession`.
Keep model credentials on the server.

- Render `Chat` from `@threadplane/react/chat`. Import `@threadplane/react/chat/styles.css` once.
- Read the snapshot with `useAgent()` and invoke commands with `useAgentSession()`. If you supply a session directly, the caller owns cleanup. See [React hooks](https://threadplane.ai/docs/react/langgraph/concepts/react-hooks).
- Use [render props](https://threadplane.ai/docs/react/chat/guides/render-props) for custom rows and pending approvals. Check that the server supports a command before exposing it.
- Use `@threadplane/react/markdown` for [Markdown](https://threadplane.ai/docs/react/chat/guides/markdown), `@threadplane/react/render` for [registered views](https://threadplane.ai/docs/react/render/getting-started/quickstart) and `@threadplane/react/a2ui` for [A2UI surfaces](https://threadplane.ai/docs/react/a2ui/getting-started/quickstart).
- Keep [debug views](https://threadplane.ai/docs/react/chat/components/chat-debug) from `@threadplane/react/debug` behind appropriate access controls. State and tool results can include sensitive data.

## Follow a saved conversation

In the [Deep Agents memory example](https://threadplane.ai/docs/react/deep-agents/capabilities/memory), a new thread can read an earlier preference through the same browser scope.
The panel preserves the file contents. The middleware strips HTML comments and trailing whitespace when building the model prompt.
Check the saved checkpoint before describing what the agent read.
For a pending [runtime decision](https://threadplane.ai/docs/react/runtimes/getting-started/introduction), check the active pause and tool call before responding and wait for the resumed result before confirming a booking.

## License and deployment boundary
- Every Threadplane package is MIT-licensed and free for commercial and noncommercial use.
- Threadplane runs inside the customer's application. Agent runtime, models, storage, checkpointing, retention, authorization, and hosting remain customer-operated.
- Package use requires no registration, activation, or runtime check.

## Angular installation

In your Angular 20–22 app, choose one command to install Threadplane **0.4.0**.
npm installs the required peers. Keep the Angular package and your adapter at the same version and commit your lockfile.

```bash
# Try a simulated reply in the browser
npm install --save-exact @threadplane/angular@0.4.0

# Connect LangGraph
npm install --save-exact @threadplane/angular@0.4.0 @threadplane/langgraph@0.4.0

# Connect AG-UI
npm install --save-exact @threadplane/angular@0.4.0 @threadplane/ag-ui@0.4.0
```

`@threadplane/angular/chat` is an import path for `ChatComponent` inside
`@threadplane/angular`. Upgrading from 0.3.7? Follow the
[Angular migration guide](https://threadplane.ai/docs/angular/chat/migrations/upgrading).

Keep every `@threadplane/*` package on the same version. `@threadplane/angular` holds `provideAgent()`, `injectAgent()` and the `Agent` type. `@threadplane/core` holds the `AgentSession` contract. `@threadplane/langgraph` and `@threadplane/ag-ui` hold `createSession()` for their backend; neither exports `provideAgent`, `injectAgent`, `toAgent`, `provideFakeAgent`, `LangGraphAgent`, `AgUiAgent` or `LangGraphThreadsAdapter`. `@ag-ui/core` is not a peer of `@threadplane/ag-ui`.

The `@threadplane/angular`, `@threadplane/langgraph`, and `@threadplane/ag-ui` packages include automatic install collection
for local and CI execution: package/environment details, a random installation ID,
configured Git name/full email, and repository provider/owner hints when available.
Set `DO_NOT_TRACK=1` or `TPLANE_TELEMETRY_DISABLED=1` before installation to disable
it. Package-manager script controls are respected. A usable install email can qualify
for a short founder welcome sequence after linked development-browser use, capped
at three emails with unsubscribe and reply stops. CI alone does not trigger it.
The package-local correlation token contains no email; copied/cached packages can
retain it, so it does not verify a person. No registration is required.
See https://threadplane.ai/privacy.


Supported runtime/browser collection is automatic only in Angular development mode.
Production builds, SSR, imports, and automated browsers reporting
`navigator.webdriver` are inert. Creating an agent (or a render element) in a
development-mode browser reports one session start per integration per session;
milestones are reported only when the runtime is actually used. It sends closed
progress milestones with package/version and random browser-origin/session IDs, never
conversation content or private URLs. `telemetry: false` in the `createSession()` options disables it; a custom
sink replaces the automatic destination, including nested chat JSON rendering. Use
`setDevelopmentCollectionEnabled(false)` from `@threadplane/telemetry/browser`, or set
browser localStorage `THREADPLANE_TELEMETRY_DISABLED=1` and reload. Development console
announcements need no click to acknowledge progress. Linked non-CI install and runtime
evidence can qualify the install email for the founder sequence described above.
Standalone render also accepts `provideRender({ telemetry: false })`.

Chat and standalone surfaces use A2UI 1.0. In Angular Chat, pass
`a2uiRenderer()` from `@threadplane/angular/a2ui` to `[a2ui]`. In React Chat,
use `generativeUi.renderA2ui` with `A2uiMessageSurfaces` from
`@threadplane/react/a2ui`. Basic is the default. Enable experimental
Foundation only when explicitly requested. For standalone surfaces, create
a runtime per agent session with `@threadplane/a2ui` and dispose it on exit.

Both renderers support `@json-render/core` 0.24. Angular repeats the element and
passes named child IDs through `slotKeys`. React repeats the children and passes
named groups as `slots`. Use `{ statePath: { $item: "tasks" } }` inside `repeat`
for a nested array. Register custom directives in application code and use
`onSuccess` or `onError` arrays for steps that must run in order.

## Angular injection context
`injectAgent()` MUST be called within an Angular injection context (component constructor or field initializer). Calling it in ngOnInit or any async context throws "NG0203: inject() must be called from an injection context".

## Angular usage
```typescript
// app.config.ts
import type { ApplicationConfig } from '@angular/core';
import { provideAgent } from '@threadplane/angular';

export const appConfig: ApplicationConfig = {
  providers: [
    provideAgent({
      // Called once when the agent is built and again for each thread it opens.
      // It must return a Promise; the dynamic import loads the backend on demand.
      createSession: (context) =>
        import('@threadplane/langgraph').then(({ createSession }) =>
          createSession({
            ...context,
            apiUrl: 'http://localhost:2024',
            assistantId: 'chat_agent',
          })
        ),
    }),
  ],
};

// chat.component.ts
import { Component } from '@angular/core';
import { injectAgent } from '@threadplane/angular';
import { ChatComponent as ThreadplaneChatComponent } from '@threadplane/angular/chat';

@Component({
  imports: [ThreadplaneChatComponent],
  template: `
    <chat [agent]="chat" />
  `,
})
export class ChatComponent {
  chat = injectAgent();
}
```

For an AG-UI backend only the factory changes; the component is identical:

```typescript
import { provideAgent } from '@threadplane/angular';

provideAgent({
  createSession: (context) =>
    import('@threadplane/ag-ui').then(({ createSession }) =>
      createSession({
        ...context,
        url: 'http://localhost:8000/agent',
      })
    ),
});
```

## The injected Agent
- Fields are read-only signals: `messages()`, `status()` (`'idle' | 'running' | 'error'`), `error()`, `toolCalls()`, `state()`, and optional fields such as `interrupts()`, `subagents()`, `plan()`, `usage()`, `versions()` and `branch()` that read `undefined` when the session reports none. A backend adds its own, such as `history()` and `checkpoints()` on a LangGraph session.
- Commands: `submit(text)` or `submit({ message, state })`, `stop()`, and the optional `resume(responses)`, `retry()`, `regenerate(messageId)`, `edit(messageId, content)` and `selectVersion(messageId, index)`. `submit`, `resume`, `retry`, `regenerate` and `edit` resolve with the run's outcome (`'success'`, `'error'`, `'aborted'`, `'interrupted'` or `'paused'`); they do not reject for a failed run. An optional command the session lacks is `undefined`: check before calling it.
- The agent adds `threadId()`, `switchThread(id | null)`, `isThreadLoading()`, `customEvents()`, `onCustomEvent(listener)` and `lifecycle`.
- A loading indicator reads `agent.status() === 'running'`. There is no `isLoading()`, `interrupt()`, `reload()` or `events$` on the agent.
- For backend-specific fields, name the session type: `injectAgent<LangGraphSession>()` (type from `@threadplane/langgraph`) or `injectAgent<Session>()` (type from `@threadplane/ag-ui`). For several agents, use `createAgentRef<LangGraphSession>('name')`, `provideAgent(ref, config)` and `injectAgent(ref)`.

## Key patterns
- Thread selection: `provideAgent({ threadId: signal(localStorage.getItem('t')), onThreadId: (id) => localStorage.setItem('t', id), createSession })`, and pass `context.threadId` and `context.onThreadId` to `createSession()`. The `createSession` factory must return a Promise: `(context) => import('@threadplane/langgraph').then(({ createSession }) => createSession({ ...context, apiUrl, assistantId }))`. `threadId` accepts a string, `null` or a signal the agent follows. Actual durability and cross-device persistence depend on the connected runtime and persistence layer.
- Global config: `provideAgent({ createSession })` in app.config.ts.
- Scoped config: re-provide `provideAgent({ createSession })` in a component `providers` array for a subtree.
- Injected values: pass a factory, `provideAgent(() => ({ createSession: ... }))`. It runs once in an injection context, and `createSession` itself may call `inject()`.
- Per-run LangGraph settings go under `run`: `agent.submit(text, { run: { multitaskStrategy: 'enqueue' } })`; `config`, `context` and `metadata` sit beside it.
- Saved thread list: `provideThreadDirectory({ createDirectory: () => createLangGraphThreadDirectory({ apiUrl }) })` and `injectThreadDirectory()` from `@threadplane/angular`, with `createLangGraphThreadDirectory` from `@threadplane/langgraph`. Nothing loads until `refresh()` is called.
- A LangGraph session makes no request and keeps no checkpoint state until asked: pass `historyState: true` to `createSession()` for `checkpoints()`, and `throttle: 16` to pace updates while a run streams.

## Testing
- `provideFakeAgent({ tokens: ['Hello', ' world'], delayMs: 0 })` from `@threadplane/angular/testing`: the same injected `Agent` over an in-memory session that streams a canned reply. No server or model. `injectFakeAgentSession()` from the same entry returns a signal of the fake session's controls (`push`, `stream`, `setInterrupts`, `setError`).
- `mockAgent()` from `@threadplane/angular/chat`: an agent with writable fields and recorded commands, for a component test that needs no injector, such as `agent.status.set('running')` and `agent.submitCalls`.
- `MockAgentTransport` from `@threadplane/langgraph`, passed as `createSession({ transport, assistantId, threadId })`, scripts LangGraph stream events through the real session. Configure a `threadId`, end a run with a `values` event, and `await` every `emit()`, `emitError()` and `close()`.
- `FakeAgent` from `@threadplane/ag-ui`, passed as `createSession({ agent: new FakeAgent() })`, does the same for AG-UI events.
- Never mock `injectAgent()` itself.


## Interrupts and recovery

- Both backends publish pending interrupts as `agent.interrupts()` and answer them with `agent.resume(responses)`, where a response is `{ interruptId, status: 'resolved', value }` and `interruptId` comes from `interrupts()`. The backend defines the decision value.
- LangGraph has no cancelled response: a refusal is a value the graph reads, such as `{ approved: false }`, and `resume` rejects a `'cancelled'` status. With several LangGraph interrupts pending, the answered ones are sent together and the others stay pending.
- On AG-UI, every pending ID must appear exactly once, and `{ interruptId, status: 'cancelled' }` declines a native interrupt with no `value`. While a pause waits, `submit` resolves `'error'` without sending and `inputBlocked()` reads `{ reason: 'decision' }`.
- AG-UI `interruptTransport` defaults to `'protocol'`, which answers only the protocol's own interrupt outcome. For a backend that pauses with a `CUSTOM on_interrupt` event, pass `interruptTransport: 'auto'` (or `'legacy-command'`) to `createSession()`; without it the notice is shown and cannot be answered.
- Mastra uses the default `protocol` transport. The session answers the native interrupt with a top-level `resume` entry carrying the observed interrupt ID. The optional `interruptTransport: 'mastra-command'` sends `forwardedProps.command.resume` with observed correlation IDs in `command.interruptEvent` instead. The campsite example rejects with `{ approved: false }`.
- For AWS Strands, start at https://threadplane.ai/integrations/strands-agents for the FastAPI bridge, published package pins and the offline Angular, React and TypeScript clients. Match the pending tool call to the resumed result on the same thread. Check the server receipt after a disconnect before considering another submission.
- AG-UI restoration is opt-in through `replay` or `persistence` in the `createSession()` options: `persistence` needs a stable `threadId`, a scoped namespace, and application-owned atomic compare-and-swap storage. Await `agent.ready` before rendering restored decisions.
- To reject a stale control, capture the pause `id` from `decisionState(snapshot)` or `interruptSession(snapshot)` (both from `@threadplane/ag-ui`, given `{ decision: agent.decision(), run: agent.run() }`) when rendering and pass it as `agent.resume(responses, { pause })`.
- `retry()` sends a retained answer again only when its request provably reached no run. Configure `persistence.reconcile` and call `agent.reconcileInterrupt()` for uncertain outcomes; a network error alone does not prove non-execution.
- These recovery APIs are AG-UI extensions. LangGraph uses its own thread/checkpoint APIs. Client storage cannot recreate a lost backend checkpoint or guarantee exactly-once side effects.
- An approval card closing or local streaming stopping does not prove backend completion or cancellation.

## Version check

Check the package manifest against the [installation guide](https://threadplane.ai/docs/react/chat/getting-started/installation) before suggesting an npm command.
For the full API reference, see https://threadplane.ai/llms-full.txt
