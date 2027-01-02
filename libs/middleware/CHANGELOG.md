# Changelog

## [0.2.0-rc.2]

- Attach follow-up intent only when the previous assistant and current user message IDs match the active turn. Replay text supplied as a string or one plain text block.
- Require the original live receiver handle to attach verified settings. Private planner and writer failures preserve cancellation while removing request details and nested errors.
- Use `@threadplane/answer-ui@0.5.0-rc.11` for the matching control replay and continuity checks.

## [0.2.0-rc.1]

- Use `createControlAgent` with an existing planner and writer to answer follow-ups about verified controls. Share settings only with a verified receiver and a trusted replay. Keep the private writer context out of traces and graph state.
- Inspect `diagnostics.presentation` for the suggested action and the availability of verified controls. The planner can suggest a presentation independently of intent and capability groups. The writer decides what to render.
- Test recorded conversations with `@threadplane/answer-ui@0.5.0-rc.10`. Check selected values, retained ranges and options, additional defaults and elapsed time across turns.

## [0.2.0-rc.0]

### Added

- Use `createAnswerUi` to prepare the capabilities selected by your existing planner or tool. The optional intent field is independent of selection.
- Replay recorded replies with `@threadplane/middleware/answer-ui/testing` and the `@threadplane/answer-ui@0.5.0-rc.8` command. Check visible results after editing controls and on the following turn.
- On Node 22.13 or newer, `@threadplane/middleware/answer-ui/receiver` supports native LangGraph and AG-UI. Synchronization requires an explicitly verified endpoint. Its optional SQLite store passes one-use tickets between trusted workers on the same host.

### Changed

- Intelligent UI is now called Answer UI. `intelligentUIAnswer` is `answerUiNode`, and the format `'intelligent-ui'` is `'answer-ui'`. In the Python package, `intelligent_ui_answer` is `answer_ui_node`. The old names keep working. `selectGenerativeUiFormat` reads both format names as one format and answers with the name that `allowed` uses, so a graph that allows `'intelligent-ui'` needs no change.

## [0.1.0]

### Added

- Model decisions in `@threadplane/middleware/langgraph`. `decide(definition, { input, model, config?, timeoutMs = 2000, onError = 'fallback', correlate?, includeQuestions? })` asks a LangChain decision model the definition's closed questions, runs its `resolve` policy, and returns `{ record, answers, outcome }`; return `{ decisions: [record] }` from the node. Failures are open by default: an error, a timeout, a missing or undeclared answer, or a failing policy resolves with `outcome: { status: 'failed', reason: 'error' | 'timeout' }` and the swallowed error on the result's `error` (never on the record), and `onError: 'throw'` opts into propagation. `decisionsChannel()` declares the `decisions` state channel (newest 50 kept), and `conversationState()` turns LangChain messages into the plain JSON a decision model receives. Records are plain data and never hold the input. The `@langchain/core` peer range is unchanged at `^1.0.0`; an app that uses a LangChain decision model brings `@langchain/core` 1.4.0 or later itself.
- Durable client tool execution stores: `createInMemoryClientToolExecutionStore()`, `createPostgresClientToolExecutionStore()`, and the `THREADPLANE_CLIENT_TOOL_EXECUTIONS_SCHEMA` and `THREADPLANE_CLIENT_TOOL_EXECUTIONS_MIGRATION` SQL. A store implements `acquire(key, invocation)` and `settle(key, { invocation, token, result })`, so only the owner of an invocation can complete it. If you ran a store from source before this release, read the README's "PostgreSQL setup and cutover" section first.
- Experimental: `selectGenerativeUiFormat({ preference?, supported?, allowed, fallback? })` and the `GenerativeUiFormat` type (`'a2ui' | 'json-render' | 'intelligent-ui' | 'markdown'`) in `@threadplane/middleware/langgraph`. The result is the preference when it is a known format, is in `allowed`, and `supported` is undefined or contains it; otherwise the fallback (default `'markdown'`). A missing or unknown preference is the fallback. A `'markdown'` preference is always honored, whatever `allowed` and `supported` say. When `supported` is given and leaves the fallback out, the result is `'markdown'`; an undefined `supported` trusts the preference and the fallback. The result is never outside `allowed`, and never a format the client ruled out through `supported`, except `'markdown'`. The Python package's `select_generative_ui_format(preference=None, supported=None, *, allowed, fallback="markdown")` behaves the same, and both are tested against one shared case table.
- `intelligentUIAnswer(model, instructions, { compile? })`, an experimental final node for a dedicated interactive answer route, and `intelligent_ui_answer(model, instructions, *, compile_message=None)` in the Python package. The node returns the model's original message so the streamed assistant ID is preserved, and never checkpoints the instructions. It rejects a result with tool calls, no text, a truncating reason in `response_metadata`, or no message ID (empty, blank, or a LangChain auto-generated `lc_` ID that is not an `lc_run-` ID). Truncation is read from `finish_reason`, `stop_reason`, `done_reason`, `finishReason` and `stopReason` (values `length`, `max_tokens`, `max_output_tokens`, `model_context_window_exceeded`, `content_filter`, `content_filtered`, `guardrail_intervened`, `safety`, `recitation`, `refusal`, in any letter case; every key is read, so one never hides another), from `status: 'incomplete'`, and from a non-null `incomplete_details`; other spellings are not detected. In TypeScript, a chat model result that has no ID because the run did not stream messages is given `run-<run id>`, so the node works under `graph.invoke()` as the Python node does. It is meant for `@threadplane/intelligent-ui`, a private preview package that is not on npm yet; the node itself does not depend on it.

### Breaking

- `routeAfterAgent()` and `clientToolsRouter()` now default `toolsNode` to `'server_tools'` instead of `'tools'`. The old default could never work: `clientToolsChannel()` declares a `tools` state channel, and LangGraph.js shares one namespace between channel names and node names, so `addNode('tools', …)` throws *"tools is already being used as a state attribute"* on exactly the graphs these helpers are for. Any graph that relied on the old default was already passing `{ toolsNode: 'server_tools' }` (or an equivalent override) to work around it. Rename your server tool node to `server_tools` and drop the override, or keep the override pointing at whatever name your node uses. There is no shim.

  The Python package's `route_after_agent()` keeps `tools_node="tools"`; Python LangGraph does not share that namespace.
