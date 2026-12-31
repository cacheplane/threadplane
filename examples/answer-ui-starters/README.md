# Answer UI agent starters

Run the same six-turn packing assistant over native LangGraph or AG-UI. Each starter opens an in-memory server on IPv4 loopback, submits [the conversation](turns.json) through a public Threadplane session and checks every reply. No API key, browser or model service is needed. The fixture providers return scripted responses. The graph, tool, HTTP stream, session and Answer UI compiler all run locally.

## Run one starter

From the repository root, install the npm dependencies with `npm ci`. For Python also run the setup command in the relevant row. Setup may download dependencies. Replay works offline after setup.

| Agent                         | Python setup                                       | Run                                                    |
| ----------------------------- | -------------------------------------------------- | ------------------------------------------------------ |
| TypeScript · native LangGraph | —                                                  | `npx nx run examples-answer-ui-starters:native-ts`     |
| TypeScript · AG-UI            | —                                                  | `npx nx run examples-answer-ui-starters:ag-ui-ts`      |
| Python · native LangGraph     | `uv sync --frozen --project examples/chat/python`  | `npx nx run examples-answer-ui-starters:native-python` |
| Python · AG-UI                | `uv sync --frozen --project examples/ag-ui/python` | `npx nx run examples-answer-ui-starters:ag-ui-python`  |

Append `--serve` to one of those commands to leave the server running instead of replaying the conversation. Use the printed URL as `apiUrl` with `assistantId: 'chat'` for native LangGraph or as `url` for AG-UI. See [the session setup](verify.ts). Submit the exact questions from the fixture in order. Stop with Ctrl+C.

Python uses [LangGraph dev](python/langgraph.json) and the [FastAPI bridge](python/ag_ui_server.py). TypeScript uses LangGraph.js with small [native](typescript/native.ts) and [AG-UI](typescript/ag-ui.ts) streaming adapters. The TypeScript adapters support text sends on a single branch and the example’s server tool. They omit deployment features such as authentication, durable history, forks and remote cancellation. Keep all four examples on loopback.

## Add the middleware to a graph

Start at [respond in TypeScript](typescript/agent.ts) or [respond in Python](python/agent.py). If your app already has an unbound final writer, the default route only needs the node.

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

- `npx nx run examples-answer-ui-starters:test` replays all four connections. It checks the prepared capabilities, the server tool call and result, the user history, exact answers and compiled block counts.
- `npx nx run examples-answer-ui-starters:typecheck` checks the TypeScript starters.
- `npx nx run examples-answer-ui-starters:verify-trajectory` runs the [TypeScript](verify-trajectory.mjs) and [Python](verify_trajectory.py) assertions against the built Answer UI CLI. It changes the box count from 4 to 7 and checks the visible mug count changes from 24 to 42.

Control sharing stays off. A local edit to seven boxes never reaches these servers. The next calculator starts at four and shows 26 mugs with two spares. Typing seven boxes explicitly yields 44. Only enable synchronization on an independently verified receiver. See the [isolated receiver probe](../answer-ui-integration/README.md) for its scope.
