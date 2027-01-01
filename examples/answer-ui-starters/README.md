# Answer UI agent starters

Run the same six-turn packing assistant over native LangGraph or AG-UI. Each starter opens an in-memory server on IPv4 loopback, submits [the conversation](turns.json) through a public Threadplane session and checks every reply. No API key, browser or model service is needed. The fixture providers return scripted responses. The graph, tool, HTTP stream, session and Answer UI compiler all run locally.

**Start with local edits.** Four boxes of six mugs give 24. Moving **Boxes** to seven shows 42 in the sandbox. Ask for two spares and the next calculator starts at four boxes again, showing 26. The third question specifies seven boxes and the agent answers **44** from the conversation alone.

1. [Run one connection](#run-one-starter) to check the graph and message stream.
2. [Choose a writer or planner](#add-the-middleware-to-a-graph) for your existing agent.
3. [Test the displayed result](#verify-a-conversation) after edits and follow-ups.
4. Only if the next turn needs an unspoken setting, [test the receiver separately](#when-a-follow-up-needs-the-edit).

## Run one starter

From the repository root, install the npm dependencies with `npm ci`. For Python also run the setup command in the relevant row. Setup may download dependencies. Replay works offline after setup.

| Agent                         | Python setup                                       | Run                                                    |
| ----------------------------- | -------------------------------------------------- | ------------------------------------------------------ |
| TypeScript · native LangGraph | —                                                  | `npx nx run examples-answer-ui-starters:native-ts`     |
| TypeScript · AG-UI            | —                                                  | `npx nx run examples-answer-ui-starters:ag-ui-ts`      |
| Python · native LangGraph     | `uv sync --frozen --project examples/chat/python`  | `npx nx run examples-answer-ui-starters:native-python` |
| Python · AG-UI                | `uv sync --frozen --project examples/ag-ui/python` | `npx nx run examples-answer-ui-starters:ag-ui-python`  |

Expect six check marks. The first answer is a calculator. The last is the plain answer **6**, even though the fixture planner returns a malformed optional selection. Follow the [client](verify.ts) into [the TypeScript graph](typescript/agent.ts) or [the Python graph](python/agent.py) to trace a turn. For a browser rendering example, try [one message in Angular or React Chat](../../libs/answer-ui/README.md#one-message-with-a-block).

Append `--serve` to one of those commands to leave the server running instead of replaying the conversation. Use the printed URL as `apiUrl` with `assistantId: 'chat'` for native LangGraph or as `url` for AG-UI. See [the session setup](verify.ts). Submit the exact questions from the fixture in order. Stop with Ctrl+C.

Python uses [LangGraph dev](python/langgraph.json) and the [FastAPI bridge](python/ag_ui_server.py). TypeScript uses LangGraph.js with small [native](typescript/native.ts) and [AG-UI](typescript/ag-ui.ts) streaming adapters. The TypeScript adapters support text sends on a single branch and the example’s server tool. They omit deployment features such as authentication, durable history, forks and remote cancellation. Keep all four examples on loopback.

## Add the middleware to a graph

Choose the narrowest integration that fits your graph.

| Existing agent | TypeScript | Python |
| --- | --- | --- |
| Final writer with no tools | `answerUiNode(writer)` | `answer_ui_node(writer)` |
| Writer can call more tools | `answerUiMessages` | `answer_ui_messages` |
| Structured planning call | `ui.extendPlan` | `ui.extend_plan` |

The message helpers prepare input for the existing tool loop. Keep your router and return the original assistant message, including tool calls. A **terminal** writer rejects tool calls. Add that node as the last step before `END`.

```ts
import { answerUiNode } from '@threadplane/middleware/langgraph';

builder.addNode('respond', answerUiNode(writer));
```

```python
from threadplane.middleware.langgraph import answer_ui_node

builder.add_node("respond", answer_ui_node(writer))
```

If you already have a planning call, extend its schema once. Inside the graph node, parse the reply and give the writer a callback returning only this invocation’s selection. Here `task` and `Task` are the app’s original Zod and Pydantic schemas.

```ts
const ui = createAnswerUi({ allowedCapabilities: ['quantities'] });
const planner = ui.extendPlan(task, z);

async function respond(
  state: typeof MessagesAnnotation.State,
  config: RunnableConfig
) {
  const step = planner.parse(await provider.plan(planner.providerSchema));
  const write = answerUiNode(provider.writer, {
    ui,
    system: 'Packing task: ' + step.plan.task,
    selection: () => step.selection,
  });
  return write(state, config);
}
```

```python
ui = create_answer_ui(allowed_capabilities=["quantities"])
planner = ui.extend_plan(Task)

async def respond(state: MessagesState, config: RunnableConfig):
    step = planner.parse(await provider.plan(planner.provider_schema))
    write = answer_ui_node(
        provider.writer, ui=ui, system=f"Packing task: {step.plan.task}",
        selection=lambda *_: step.selection,
    )
    return await write(state, config)
```

Import `createAnswerUi` or `create_answer_ui` alongside the node. The original business schema still validates the task. Turn six deliberately sends a malformed optional selection. The writer still receives its count task with core instructions.

The packing tool runs before the answer node. A trusted server decision can request the quantities instructions after a successful call. Keep plans and instruction text out of graph state and never take selections from client fields or tool output. The middleware adds no model calls.

To use your own model, replace the [TypeScript provider](typescript/provider.ts) or [Python provider](python/provider.py) in your application. Keep the existing server-side client, tool policy and credentials there. Supply the original assistant message with its ID from the writer. The local launcher disables tracing and uses workspace middleware sources in both languages so replay does not depend on a published version.

## Verify a conversation

- `npx nx run examples-answer-ui-starters:test` replays all four connections after both Python setup commands. It checks the prepared capabilities, the server tool call and result, the user history, exact answers and compiled block counts.
- `npx nx run examples-answer-ui-starters:typecheck` checks the TypeScript starters.
- `npx nx run examples-answer-ui-starters:verify-trajectory` uses the native Python setup and builds the local middleware and Answer UI CLI. The [TypeScript](verify-trajectory.mjs) and [Python](verify_trajectory.py) checks replay the recorded answers directly. Expect six turns and three edits in each language.

| Turn | What the replay checks | What the graph checks |
| --- | --- | --- |
| 1 | Four boxes show 24 mugs. Seven show 42. | Core instructions |
| 2 | With two spares the initial 26 changes to 44. | No local edit entered the history |
| 3 | Typing seven yields exactly “44”. | Plain answer, zero blocks |
| 4 | Seven boxes without spares show 42. Eight show 48. | Planner selects `quantities` |
| 5 | The answer is exactly “42”. | The packing tool ran for seven boxes |
| 6 | The answer is exactly “6”. | `malformed` selection falls back to core |

The additional two-turn check deliberately fails `expectControlStatePreserved()` / `expect_control_state_preserved()` when the second calculator resets to four. It passes when the next question explicitly requests seven. This assertion compares displayed settings. It cannot prove an edit reached the server.

For your own regression test, replace the scripted `ask` callback in `recordAnswerUi` / `record_answer_ui` with an adapter that returns just the completed assistant text. Review the questions and answers for sensitive data before saving them. Replay the reviewed strings in CI. Keep the provider callback out of that test.

### Diagnose a turn

Inspect preparation in [the TypeScript provider](typescript/provider.ts) or [the Python provider](python/provider.py). `source`, `capabilities` and `rejections` explain which instructions reached the writer. Compare `catalogVersion` and `digest` across servers if results differ. Check `instructionBytes` for prompt growth. `selectionCalls: 0` means preparation added no model calls. These diagnostics do not tell you whether the answer rendered. Use the trajectory for that.

## When a follow-up needs the edit

All four starter sessions leave `answerUiControls` unset. Keep that default on ordinary endpoints. Sharing an edit requires user consent and an independently verified receiver on each route. A declaration on the client alone cannot authorize sharing.

For your own agent, [install the middleware preview](https://threadplane.ai/docs/shared/middleware/guides/answer-ui#install-the-preview) and [add the matching server replay package](https://threadplane.ai/docs/shared/middleware/guides/answer-ui#answer-a-follow-up-about-an-edit). Keep sharing off until you verify your receiver.

From this checkout, run the [isolated worker example](../answer-ui-integration/README.md#verify-the-planner-and-writer-in-separate-workers) with synthetic values. It exercises both transports, both languages and the fallback when a ticket expires. Compare the [TypeScript](../answer-ui-integration/node/control-worker.ts) and [Python](../answer-ui-integration/control_worker.py) workers. The [installed package check](../../fixtures/react-parity/consumers/control-agent/README.md) verifies both replay results and the same two-turn recording with locally packed packages.

Before enabling a real endpoint, independently check consent and committed history at ingress and in the worker. Inspect traces, logs, streams and checkpoints for leaks. Keep the provider requests and business plan private. For a rollback, [stop sharing while continuing to strip old envelopes](../answer-ui-integration/README.md#rehearse-a-rollback-offline).
