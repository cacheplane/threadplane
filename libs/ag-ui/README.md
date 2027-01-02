# @threadplane/ag-ui

The AG-UI backend for [Threadplane](https://github.com/cacheplane/threadplane), the open-source thread-plane for agents. `createSession()` runs any AG-UI-compatible backend behind the framework-neutral `AgentSession` contract from `@threadplane/core`: messages, status, tool calls, interrupts, child agents and client tools, published as owned, frozen snapshots.

<p align="center">
  <a href="https://www.npmjs.com/package/@threadplane/ag-ui">
    <img alt="npm version" src="https://img.shields.io/npm/v/@threadplane%2Fag-ui?color=15253E&labelColor=0A0A0A&style=flat-square" />
  </a>
  <a href="https://opensource.org/licenses/MIT">
    <img alt="MIT" src="https://img.shields.io/badge/License-MIT-15253E?labelColor=0A0A0A&style=flat-square" />
  </a>
</p>

Use the framework-neutral session directly or connect it to [Angular](https://threadplane.ai/docs/angular/ag-ui/getting-started/quickstart) or [React](https://threadplane.ai/docs/react/ag-ui/getting-started/quickstart).

> Running on LangGraph Platform? See [`@threadplane/langgraph`](https://www.npmjs.com/package/@threadplane/langgraph): the same session contract with checkpoints, branches and saved threads.

## Install

Use matching versions of the AG-UI client adapter and Threadplane core. The commands below track this package build. For versions available on npm stable, see the [standalone setup](https://threadplane.ai/integrations/strands-agents#connect).

```bash
npm install --save-exact @threadplane/ag-ui@0.5.0-rc.11 @threadplane/core@0.5.0-rc.11
```

For Angular, install the matching binding. Keep `@angular/router`, `@angular/common` and `@angular/core` on the same Angular version.

```bash
npm install --save-exact @threadplane/angular@0.5.0-rc.11 @threadplane/ag-ui@0.5.0-rc.11
```

See the [installation guide](https://threadplane.ai/docs/angular/ag-ui/getting-started/installation) for the Angular provider.

**Peer dependencies:**

```
@threadplane/core   same version as this package
@ag-ui/client       ^1.0.4
rxjs                ~7.8.0
```

RxJS is the stream type of the AG-UI client itself. This package uses it only for `FakeAgent`.

## Strands Agents

[Connect an existing Python agent](https://threadplane.ai/integrations/strands-agents#connect) or run the [local TypeScript, Angular and React example](https://github.com/cacheplane/threadplane/tree/main/examples/strands) without model credentials. The example uses Strands 1.72.0, ag-ui-strands 1.2.1 and matching versions of the Threadplane packages.

The Python bridge exposes the agent over AG-UI. Use the same `createSession` client in each framework. The [approval walkthrough](https://threadplane.ai/integrations/strands-agents#approval) shows how the starter handles a paused tool.

1. **Review.** The [Strands tool](https://github.com/cacheplane/threadplane/blob/main/examples/strands/server.py) calls `tool_context.interrupt`. Read `interruptSession(session.getSnapshot())` and validate the pending interrupt against its tool call. The starter matches the slot and decision ID in `metadata.reason`.
2. **Resume.** Recheck the proposal on click. Save the decision ID before sending. Pass the original opaque pause ID to `session.resume` and resolve the interrupt by its own ID. The [client](https://github.com/cacheplane/threadplane/blob/main/examples/strands/src/approval.ts) sends the tool’s decision payload in a new run on the same thread.
3. **Restore.** Persist the thread ID and [session record](https://github.com/cacheplane/threadplane/blob/main/examples/strands/src/session.ts) in the app and the Strands checkpoint on the server. Wait for `session.ready` before rendering a recovered proposal.
4. **Verify.** Check the successful resumed run and matching tool result. If a decision was sent and the response was lost, read the application’s receipt by thread and decision ID. A missing receipt leaves the outcome unknown. Never automatically resend the decision.

## Quick start

A session is a plain object with `getSnapshot()`, `subscribe()` and commands. It makes no request until a command is called.

```ts
import { createSession } from '@threadplane/ag-ui';

const session = createSession({ url: 'https://your-backend.example/agent' });

const release = session.subscribe(() => {
  console.log(session.getSnapshot().messages);
});
await session.submit('Plan a visit');
release();
await session.dispose();
```

Pass `{ agent }` instead of `{ url }` to run over an AG-UI client agent you built, HTTP or not.

In Angular, hand the factory to the one provider and inject the agent. Its snapshot fields are Signals:

```ts
// app.config.ts
import type { ApplicationConfig } from '@angular/core';
import { provideAgent } from '@threadplane/angular';

export const appConfig: ApplicationConfig = {
  providers: [
    provideAgent({
      createSession: (context) =>
        import('@threadplane/ag-ui').then(({ createSession }) =>
          createSession({ url: 'https://your-backend.example/agent', ...context })
        ),
    }),
  ],
};
```

The factory returns a Promise, so this package loads on demand, out of the initial bundle. Spreading `context` is all the wiring there is. It carries the selected thread (`threadId`, or `null` for a new conversation) and the agent's `onThreadId`. An AG-UI thread is named on the client: for a new conversation the session generates the id and reports it, so `agent.threadId()` is filled automatically as soon as the session exists, and `agent.switchThread(id)` or `agent.switchThread(null)` creates the next session the same way. No application code calls `context.onThreadId`.

In React, create the session and pass it to `useAgent(session)` from `@threadplane/react`, or pass a factory to its `AgentProvider`, as the [README of `@threadplane/react`](https://github.com/cacheplane/threadplane/blob/main/libs/react/README.md) shows.

## Exports

The package root is the whole public surface. Everything is exported from `@threadplane/ag-ui`; the session behaviour behind each name is described in the [session reference](https://github.com/cacheplane/threadplane/blob/main/libs/ag-ui/src/runtime/README.md).

**The session**

- `createSession(options, tools?)` and its types `SessionOptions`, `DeclaredSessionOptions`, `SessionCommonOptions`, `HttpSessionSource`, `AgentSessionSource`, `Session`, `ClientToolSession`, `ResumeOptions`.
- The option groups `SessionCommonOptions` is composed from: `DurabilityOptions` (`persistence`, `replay`) and `InstrumentOptions` (`telemetry`, `devtools`, `developmentTools`, `developmentRuntime`, `reportOperationFailure`, `a2uiRendererCapabilities`), with `SessionAgent`, `OperationFailureReporter` and `OperationFailureCode`.
- What a submit accepts: `SubmitInput`, `SubmitState`, `ApplicationState`.

**The snapshot**

- `SessionSnapshot`, `SessionInterrupt`, `SessionInputBlock`, `InputBlock`, `Observation`, `Transcript`, `SessionLifecycle`, `SessionLifecycleSource`.
- Child agents and the evidence behind them: `SessionSubagent`, `Subagents`, `SubagentObservation`, `ChildStart`, `ChildFinish`, `ChildError`.
- The last run's evidence: `OwnedRootTerminal`, `OwnedLegacyInterrupt`.
- With client tools: `ClientToolSessionSnapshot`, `ClientToolCall`, `ClientToolBlocker`.

**Selectors over a snapshot**

- `projectMessages`, `projectToolCalls`, `projectStreamingToolCalls` and `Projectable`: core messages and tool calls.
- `projectTextTranscript` and `TextTranscriptRow`: plain text rows.
- `bridgeCitationsState(thread, messages)`: attaches `state.citations` to messages held outside a session. A session already does this for the messages it publishes.

**Pauses and their answers**

- `decisionState(snapshot)` and `DecisionState`: the pending decision and its phase.
- `interruptSession(snapshot)` and `InterruptSession`: the full interrupt batch and how far its answer has got.
- `Decision`, `DecisionRun`, `NativeDecision`, `NativeResponse`, `InterruptResponse`, `OwnedInterrupt`, `PauseId`, `CommandProps`, `InterruptMode`, `InterruptTransport`.

**Restoring a thread**

- `httpReplay(options)` with `HttpReplayOptions`, `ReplaySource`, `ReplaySubscribable`: replays a thread from the backend when a session is created.
- Saved threads: `SessionPersistence`, `ThreadRecord`, `ThreadContent`, `SavedPause`, `ReconcileAnswer`.

**Host hooks**

- `SessionTelemetrySink`, `SessionTelemetryEvent`, `SessionTelemetryProperties`, `SessionRequestType`, `SessionDevtools`, `ScriptedRun`, `SessionDevelopmentToolsFactory`, `SessionDevelopmentTools`.

**Testing**

- `FakeAgent` and `FakeAgentScript`: an in-process AG-UI agent that streams a canned or scripted reply. Pass it as `createSession({ agent: new FakeAgent() })`; the real session projects its events. Not for production use. For a session with no agent at all, use `createFakeAgentSession` from `@threadplane/core/testing`.

`@threadplane/ag-ui/development-install` is the one secondary entry. It exports `installationToken`, described under "Installation collection" below.

## Removed in this release

The Angular adapter this package used to contain is gone: `toAgent`, `provideAgent` and `injectAgent` (now in `@threadplane/angular`, taking `createSession`), `provideFakeAgent`, `AgUiAgent` and its option types, and the legacy interrupt-persistence types. `httpReplay`, `interruptSession`, `bridgeCitationsState` and `FakeAgent` remain, as the session's own versions.

## Documentation

- [Session reference](https://github.com/cacheplane/threadplane/blob/main/libs/ag-ui/src/runtime/README.md)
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

MIT. See [LICENSE.md](./LICENSE.md).

## Development browser collection

A session reports nothing by itself. It calls the `telemetry` sink a host passes to `createSession`, and is inert when none is given. See the
[telemetry controls and collection details](https://github.com/cacheplane/threadplane/tree/main/libs/telemetry#automatic-development-runtime-collection)
and [Privacy](https://threadplane.ai/privacy).
