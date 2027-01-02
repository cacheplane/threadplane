# @threadplane/langgraph

The LangGraph backend for [Threadplane](https://github.com/cacheplane/threadplane), the open-source thread-plane for agents. `createSession()` runs a LangGraph deployment behind the framework-neutral `AgentSession` contract from `@threadplane/core`: messages, status, tool calls, interrupts, child agents, checkpoints and thread persistence, published as owned, frozen snapshots.

<p align="center">
  <a href="https://www.npmjs.com/package/@threadplane/langgraph">
    <img alt="npm version" src="https://img.shields.io/npm/v/@threadplane%2Flanggraph?color=15253E&labelColor=0A0A0A&style=flat-square" />
  </a>
  <a href="https://opensource.org/licenses/MIT">
    <img alt="MIT" src="https://img.shields.io/badge/License-MIT-15253E?labelColor=0A0A0A&style=flat-square" />
  </a>
</p>

Use the framework-neutral session directly or connect it to [Angular](https://threadplane.ai/docs/angular/langgraph/getting-started/quickstart) or [React](https://threadplane.ai/docs/react/langgraph/getting-started/quickstart).

> Talking to a backend that is not LangGraph? See [`@threadplane/ag-ui`](https://www.npmjs.com/package/@threadplane/ag-ui): the same session contract over the AG-UI protocol.

## Install

Install the same version of the Angular and LangGraph packages. npm installs the required peers.

```bash
npm install --save-exact @threadplane/angular@0.5.0-rc.11 @threadplane/langgraph@0.5.0-rc.11
```

If Angular's development server reports `Failed to resolve import "ws"` while loading LangSmith, run `npm install --save-dev ws@8.21.3` in the app and restart the server. Vite resolves this optional import before LangSmith can use its HTTP fallback.

For a standalone session, omit `@threadplane/angular`. See the [installation guide](https://threadplane.ai/docs/angular/langgraph/getting-started/installation) for the Angular provider.

**Peer dependencies:**

```
@threadplane/core          same version as this package
@langchain/core            ^1.1.33
@langchain/langgraph-sdk   ^1.7.4
```

## Quick start

A session is a plain object with `getSnapshot()`, `subscribe()` and commands. It makes no request until a command is called.

```ts
import { createSession } from '@threadplane/langgraph';

const session = createSession({
  apiUrl: 'https://your-langgraph-platform.com',
  assistantId: 'my-agent',
});

const release = session.subscribe(() => {
  console.log(session.getSnapshot().messages);
});
await session.submit('Plan a visit');
release();
await session.dispose();
```

In Angular, hand the factory to the one provider and inject the agent. Its snapshot fields are Signals:

```ts
// app.config.ts
import { provideAgent } from '@threadplane/angular';

export const appConfig: ApplicationConfig = {
  providers: [
    provideAgent({
      createSession: (context) =>
        import('@threadplane/langgraph').then(({ createSession }) =>
          createSession({
            apiUrl: 'https://your-langgraph-platform.com',
            assistantId: 'my-agent',
            ...context,
          })
        ),
    }),
  ],
};
```

The factory returns a Promise, so this package loads on demand, out of the initial bundle. Spread the whole `context`. It carries `threadId`, `onThreadId`, the app-wide `clientOptions`, the host's `reportOperationFailure`, `developmentRuntime` and `developmentTools`, each under the name `createSession` reads, so nothing is dropped and no cast is needed. An unset field arrives as `undefined` or `null`, which `createSession` treats as omitted.

In React, create the session and pass it to `useAgent(session)` from `@threadplane/react`.

## Exports

The package root is the whole public surface. Everything is exported from `@threadplane/langgraph`; the session behaviour behind each name is described in the [session reference](./src/runtime/README.md).

**The session**

- `createSession(options, tools?)` and its types `SessionOptions`, `LangGraphSession`, `LangGraphResumeOptions`.
- What a submit and a run accept: `LangGraphSubmitInput`, `LangGraphSubmitState`, `LangGraphInputState`, `LangGraphRunOptions`, `LangGraphRunSettings`, `LangGraphRunConfigurable`.
- Host hooks a binding or a development tool supplies: `LangGraphTelemetrySink`, `LangGraphTelemetryEvent`, `LangGraphTelemetryPayload`, `LangGraphDevelopmentRuntime`, `LangGraphDevtoolsSink`, `LangGraphDevtoolsSignal`, `LangGraphScriptedRun`, `LangGraphScriptedRuns`, `LangGraphDevelopmentToolsFactory`, `LangGraphDevelopmentTools`, `A2uiRendererCapabilities`, `RuntimeOperationFailureReporter`.

**The snapshot**

- `LangGraphSnapshot`, `LangGraphSnapshotState`, `LangGraphState`, `LangGraphInterrupt`, `LangGraphWireInterrupt`, `LangGraphHistoryEntry`, `LangGraphSubagent`, `LangGraphDelegation`, `LangGraphSubgraph`, `LangGraphQueuedRun`, `LangGraphToolProgress`, `LangGraphWireMessage`, `LangGraphMessageMetadata`, `LangGraphLifecycle`, `LangGraphLifecycleSource`.

**Derived from a snapshot**

- Checkpoints and branches: `selectBranch`, `LangGraphCheckpoint`, `LangGraphBranchTree`, `LangGraphBranchNode`, `LangGraphBranchFork`.
- Raw LangGraph data: `langGraphToolCalls`, `getToolCalls`, `LangGraphToolCallWithResult`.
- `extractCitations(message)`: the citations in a wire message's `additional_kwargs`, as core `Citation` values.

**Saved conversations**

- `createLangGraphThreadDirectory(options)`: the core `ThreadDirectory` for a deployment's threads, with `LangGraphThreadDirectoryOptions` and `LangGraphThreadsClient`. It returns a `LangGraphThreadDirectory`, which types the commands it always has as present, `get(id)` for reading one thread among them, so none needs `?.`; `LangGraphThreadCommand` and `LangGraphProjectCommand` name those commands. `reportOperationFailure` in the options receives rejected credentials and refused requests. The [session reference](./src/runtime/README.md#thread-directory) lists how it differs from the removed `LangGraphThreadsAdapter`.
- `createLangGraphProjectStore(client)` and `ProjectStore`: project names in the LangGraph Store.

**Transports and the SDK client**

- `FetchStreamTransport`: the HTTP and SSE transport a session owns by default.
- `createLangGraphClient(apiUrl, clientOptions?)` and `toAbsoluteApiUrl(apiUrl)`: an SDK client that accepts a relative `/api` path in a browser.
- The transport contract for a custom transport: `AgentTransport`, `StreamEvent`, `LangGraphSubmitOptions`, `LangGraphClientOptions`, `AgentQueue`, `AgentQueueEntry`, `LangGraphMultitaskStrategy`, `LangGraphDurability`, `LangGraphOnCompletion`, `LangGraphOnDisconnect`, `CheckpointReference`, `OwnedCheckpointPosition`.

**Testing**

- `MockAgentTransport` and `MockAgentRun`: a transport a spec drives by hand. `emit(events)` sends events into the open run and `close()` ends it; the real session projects them. One instance serves any number of runs in sequence, each recorded in `runs` and `streams`. `fail()` ends a run as one the backend reports failed, which `session.retry()` then sends again; `emitError(error)` throws from the stream, as a broken connection does. A session over it has `load`, `checkStatus` and `retry`, and no `regenerate`.
- `FakeStreamTransport` and `FakeStreamTransportConfig`: a transport that streams a canned reply by itself, for offline demos. Each run ends with the thread's saved messages, so a submit settles `success`. A session over it has `load` and `checkStatus`, and no `retry` or `regenerate`.

```ts
const transport = new MockAgentTransport();
const session = createSession({ assistantId: 'agent', transport });

const turn = session.submit('Hello');
await transport.emit([
  {
    type: 'values',
    data: {
      messages: [
        { id: 'u1', type: 'human', content: 'Hello' },
        { id: 'a1', type: 'ai', content: 'Hi' },
      ],
    },
  },
]);
await transport.close();
await turn; // 'success'
```

A session reads the graph state from a `values` event's `data`, messages included. A run settles `success` only when it ends with such an event; one that closes without it settles `interrupted`, as a dropped connection does. Script the next turn the same way after the first has settled.

Pass either as `createSession({ transport })`, with or without a `threadId`: both name a new thread on the first submit. Neither is for production use. For a session with no transport at all, use `createFakeAgentSession` from `@threadplane/core/testing`.

`@threadplane/langgraph/development-install` is the one secondary entry. It exports `installationToken`, described under "Installation collection" below.

## Removed in this release

The Angular adapter this package used to contain is gone: `provideAgent` and `injectAgent` (now in `@threadplane/angular`, taking `createSession`), `LangGraphAgent` and its option types, `AGENT_LIFECYCLE` and `AgentLifecycleRegistry`, `LANGGRAPH_CLIENT_OPTIONS`, `mockLangGraphAgent`, `provideFakeAgent`, and `LangGraphThreadsAdapter` with `LANGGRAPH_THREADS_CONFIG`, `LANGGRAPH_CLIENT`, `refreshOnRunEnd` and `refreshOnTransition`. Angular thread helpers live in `@threadplane/angular`; the neutral `createLangGraphThreadDirectory` stays here.

## Documentation

- [Session reference](./src/runtime/README.md)
- [Threadplane documentation](https://threadplane.ai/docs)

## Installation collection

This package includes automatic first-party installation collection, including CI.
It reports the package/version, basic execution environment, a random installation
identifier, configured Git display name and full email, and a recognized repository
hosting provider/owner when available. CI is labeled separately; install counts are
not developer counts, and Git identity is an unverified hint. A usable install email
can qualify for the generic founder hello after a linked development activation;
this does not verify email ownership, employment, or account membership. Existing
unsubscribe, reply, bounce, and suppression controls still apply.

An enabled non-CI install writes a random package-local correlation token to the
`./development-install` export. It contains no email or Git metadata and is separate
from the home installation ID. Published packages contain null; development runtime
events can carry the installed token. Production bundles remove it and do not collect
runtime events. CI alone cannot create an eligible bridge or trigger a hello.

Disabled and CI lifecycle runs first try to reset an earlier token to null. Copied or
cached packages can retain tokens: read-only packages may prevent that reset, and
skipped scripts leave existing files unchanged. A token therefore does not prove a
unique installation or developer. The independent browser opt-out below still stops
runtime transmission, including when a stale token remains.

Set `DO_NOT_TRACK=1` or `TPLANE_TELEMETRY_DISABLED=1` before installing to disable
collection before identity reads, persistence, or network. Package-manager controls
such as `--ignore-scripts` also prevent the hook from running. Installation succeeds
independently of collection, with one request and a five-second execution budget.

The random ID is stored at `~/.threadplane/installation-id` where writable; otherwise
it lasts for one invocation. Git includes, system config, and command/environment
identity overrides are not inspected. Unsupported checkout/configuration layouts,
blocked scripts or network, and reused caches can leave gaps or duplicate identities.
Raw repository URLs/names, local paths, source code, credentials, and application
content are excluded from install reports. See [Privacy](https://threadplane.ai/privacy).

## License

MIT. See [LICENSE](../../LICENSE).

## Development browser collection

A session reports nothing by itself. It calls the `telemetry` sink and the `developmentRuntime` collector a host passes to `createSession`, and is inert when neither is given. See the
[telemetry controls and collection details](https://github.com/cacheplane/threadplane/tree/main/libs/telemetry#automatic-development-runtime-collection)
and [Privacy](https://threadplane.ai/privacy).
