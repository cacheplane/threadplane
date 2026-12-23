# Changelog

## [0.1.0]

### Added

- Model decisions in `@threadplane/middleware/langgraph`. `decide(definition, { input, model, config?, timeoutMs = 2000, onError = 'fallback', correlate?, includeQuestions? })` asks a LangChain decision model the definition's closed questions, runs its `resolve` policy, and returns `{ record, answers, outcome }`; return `{ decisions: [record] }` from the node. Failures are open by default: an error, a timeout, a missing or undeclared answer, or a failing policy resolves with `outcome: { status: 'failed', reason: 'error' | 'timeout' }` and the swallowed error on the result's `error` (never on the record), and `onError: 'throw'` opts into propagation. `decisionsChannel()` declares the `decisions` state channel (newest 50 kept), and `conversationState()` turns LangChain messages into the plain JSON a decision model receives. Records are plain data and never hold the input. The `@langchain/core` peer range is unchanged at `^1.0.0`; an app that uses a LangChain decision model brings `@langchain/core` 1.4.0 or later itself.
- Durable client tool execution stores: `createInMemoryClientToolExecutionStore()`, `createPostgresClientToolExecutionStore()`, and the `THREADPLANE_CLIENT_TOOL_EXECUTIONS_SCHEMA` and `THREADPLANE_CLIENT_TOOL_EXECUTIONS_MIGRATION` SQL. A store implements `acquire(key, invocation)` and `settle(key, { invocation, token, result })`, so only the owner of an invocation can complete it. If you ran a store from source before this release, read the README's "PostgreSQL setup and cutover" section first.

### Breaking

- `routeAfterAgent()` and `clientToolsRouter()` now default `toolsNode` to `'server_tools'` instead of `'tools'`. The old default could never work: `clientToolsChannel()` declares a `tools` state channel, and LangGraph.js shares one namespace between channel names and node names, so `addNode('tools', …)` throws *"tools is already being used as a state attribute"* on exactly the graphs these helpers are for. Any graph that relied on the old default was already passing `{ toolsNode: 'server_tools' }` (or an equivalent override) to work around it. Rename your server tool node to `server_tools` and drop the override, or keep the override pointing at whatever name your node uses. There is no shim.

  The Python package's `route_after_agent()` keeps `tools_node="tools"`; Python LangGraph does not share that namespace.
