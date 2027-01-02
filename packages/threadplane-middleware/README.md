# threadplane-middleware

LangGraph middleware for binding client-declared tool stubs and routing
client tool calls to `END` so the browser executes them.

This is the Python LangGraph package. For LangGraph.js, use
`@threadplane/middleware` from npm and import `@threadplane/middleware/langgraph`.

## How it works

When a browser client sends a tool catalog (`{name, description, parameters}`
dicts) along with a run request, the graph can expose those tools to the LLM
and route their calls back to the browser instead of executing them
server-side. The browser then executes the call and re-runs the graph with a
`ToolMessage` carrying the result.

The catalog is read from `state["tools"]`, falling back to
`state["client_tools"]` if `tools` is absent.

## Installation

Version 0.4.0rc3 requires Python 3.11 or later, `langchain-core>=1.9.4` and
`langgraph>=1.3.2`. If you use Python 3.10, recreate your virtual environment
with a supported interpreter before upgrading. Refresh your lockfile so
LangSmith and the LangGraph SDK use `meteorjson` in place of `orjson`.

```bash
python -m pip install "threadplane-middleware==0.4.0rc3"
```

## Usage

```python
from langgraph.graph import END, StateGraph
from threadplane.middleware.langgraph import bind_client_tools, route_after_agent

# Server-side tools your graph owns
SERVER_TOOLS = [search_tool, calculator_tool]
base_llm = ChatOpenAI(model="gpt-4o")

def agent_node(state):
    # bind_client_tools must be called per-run inside the node because
    # the client catalog arrives in state and may differ between runs.
    llm = bind_client_tools(base_llm, SERVER_TOOLS, state)
    response = llm.invoke(state["messages"])
    return {"messages": [response]}

def router(state):
    # Returns "tools" for server tool calls, "__end__" otherwise.
    # Map "__end__" to LangGraph's END in add_conditional_edges.
    return route_after_agent(state, [t.name for t in SERVER_TOOLS])

graph = StateGraph(...)
graph.add_node("agent", agent_node)
graph.add_node("tools", ToolNode(SERVER_TOOLS))
graph.add_conditional_edges("agent", router, {"tools": "tools", "__end__": END})
```

### What happens with a client tool call

1. The LLM emits a tool call whose name matches a client-declared tool.
2. `route_after_agent` returns `"__end__"` — the graph run ends.
3. The browser receives the partial output, executes the tool locally, and
   re-runs the graph with a `ToolMessage` containing the result.
4. The LLM continues from there as if it had called a server tool.

### Lower-level helpers

```python
from threadplane.middleware.langgraph import (
    client_tool_specs,   # → list of OpenAI function-tool dicts
    client_tool_names,   # → set[str] of client tool names
    has_client_tool_call,  # → bool
    has_server_tool_call,  # → bool
    last_message,          # → last message from state["messages"]
)
```

### Check A2UI support before sending a surface

When upgrading from A2UI 0.9 or 0.9.1, replace the `a2ui_client_capabilities` import and state key with `a2ui_renderer_capabilities`. Configure the frontend session with `a2uiRendererCapabilities`. Catalog IDs are now grouped by wire version.

```python
from threadplane.middleware.langgraph import a2ui_renderer_capabilities


def supports_basic(state: dict) -> bool:
    caps = a2ui_renderer_capabilities(state)
    basic = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"
    return caps is not None and basic in caps["1.0"]["supportedCatalogIds"]
```

Send plain text if the client does not advertise Basic. Foundation is experimental and needs its own explicit catalog ID in the advertised list.

## Pushing data to the frontend mid-run

```python
from langchain_core.runnables import RunnableConfig
from threadplane.middleware.langgraph import emit_custom_event

async def analysis_node(state, config: RunnableConfig):
    await emit_custom_event("analysis_progress", {"pct": 42}, config=config)
    return state
```

`emit_custom_event(name, value, *, config=None)` wraps LangChain's
`adispatch_custom_event`. An `ag-ui-langgraph` backend consumes the graph
through `astream_events`, and only `adispatch_custom_event` places an event on
that stream — a `get_stream_writer()` write with `stream_mode="custom"` is
silently dropped and never reaches the client. Pass `config` when the node
already receives one; omit it and the ambient run context is used.

## Model decisions

A model decision asks a small classifier model closed questions inside a run,
applies your policy to the answers, and stores a plain record in graph state
under `decisions`. Clients read the records as `agent.decisions()` (Angular) or
`useAgent().decisions` (React).

- **`decisions_reducer`** is the reducer for the `decisions` state key. Records
  append, a record with an existing id replaces it, and only the newest 50 are
  kept. `decisions_reducer_keeping(keep)` returns one with another cap.
- **`conversation_state(messages, *, last=8, max_chars=16000)`** turns LangChain
  messages, or plain dicts, into `{"role", "content", "toolCalls"?}` dicts.
  System messages are dropped, and the compact JSON never exceeds `max_chars`.
  The output is identical to the JavaScript `conversationState`.
- **`decide(definition, *, input, model, ...)`** asks the questions, runs the
  definition's `resolve`, and returns `{"record", "answers", "outcome"}`.
  `adecide` is the same for async nodes. Neither writes anything itself.

The questions and policy helpers (`define_decision`, `yes_no`, `choice`,
`score`, `pick_one`, `pick_many`, `band`) live in `threadplane.middleware.decisions`.

Ask in a node of its own, so the record reaches the client in that step's state
update before any generation starts:

```python
from typing import Annotated

from langchain_core.runnables import RunnableConfig
from langchain_typesafe import TypeSafeClassifier
from langgraph.graph import MessagesState, StateGraph
from threadplane.middleware.decisions import choice, define_decision, pick_one
from threadplane.middleware.langgraph import (
    adecide,
    conversation_state,
    decisions_reducer,
)


class State(MessagesState):
    decisions: Annotated[list[dict], decisions_reducer]


# Built on first use and then reused, so its HTTP clients are shared across
# decisions. Built inside a function, so a constructor that raises (no API key)
# fails open in `adecide` rather than at import.
_classifier: TypeSafeClassifier | None = None


def decision_model() -> TypeSafeClassifier:
    global _classifier
    if _classifier is None:
        _classifier = TypeSafeClassifier(model="jev-1.16.0")
    return _classifier


def resolve(answers):
    picked = pick_one(answers["topic"])
    return {"status": "acted", "selected": [picked]} if picked else {"status": "abstained"}


route = define_decision(
    name="route",
    version="1",
    questions={
        "topic": choice(
            "What is the user asking about?",
            {
                "billing": "Charges, invoices or refunds",
                "bug": "Something in the product is not working",
            },
        ),
    },
    resolve=resolve,
)


async def classify(state: State, config: RunnableConfig):
    result = await adecide(
        route,
        input=conversation_state(state["messages"]),
        model=decision_model,
        config=config,
    )
    return {"decisions": [result["record"]]}


graph = StateGraph(State)
graph.add_node("classify", classify)  # then your agent node
```

Pass the node's `config` whole: it keeps the decision model's run nested under
the node in traces. `decide` and `adecide` call `model.invoke` and
`model.ainvoke` respectively.

`definition` can be a plain dict of the same shape if you do not use
`define_decision`; `decide` only needs `name`, `version` (optional),
`questions` and `resolve` (optional). Without `resolve`, the outcome is
`{"status": "acted"}`.

**Failures are open by default.** A model error, a timeout (`timeout_ms`,
default 2000), a missing answer, an option the definition does not declare, or
a `resolve` that raises or returns something that is not an outcome does not
raise. The result has `outcome={"status": "failed", "reason": "error"}` (or
`"timeout"`), `answers=None`, and a record whose `answers` is `{}`, so the run
carries on and the client still sees what happened. The result's `"error"`
holds what went wrong and is the place to log from; it is never written to the
record. While developing, `on_error="throw"` is the alternative. On a failed
record,
`model` and `requestId` are best-effort: they can be absent when the model
library rejects the answer before returning it. Pass `on_error="throw"`
for a decision that must fail closed; a timeout then raises `TimeoutError`.
Cancelling the task running `adecide` always propagates
`asyncio.CancelledError` and produces no record. `timeout_ms=None`, or a value
that is not finite, sets no timeout; zero or a negative value raises
`ValueError` before the model is called. To enforce the timeout, `decide` runs
`model.invoke` in a worker thread that carries the caller's context; a call
that outlives it is abandoned, not stopped, and its result is discarded. That
thread keeps running until the model client's own timeout ends the call (the
Python classifier client's default is 30 seconds, and it does not retry), so
prefer `adecide` in async nodes, or give the client a shorter timeout.
`adecide` cancels the model call at the timeout and returns without waiting
for it, so a call that ignores cancellation cannot hold the node.

**Pin the model version.** `jev-1.16.0` has a 24-month support guarantee.
`jev-latest` (the classifier's default) moves, and the same conversation can
be answered differently after it does. The record's `model` is the version
that actually answered.

**Records are plain data.** A record holds the answers, the outcome, the model,
the request id, the latency, the input tokens when reported, and the
correlation ids you pass as `correlate={"messageId": ..., "toolCallId": ...}`.
Its keys are camelCase, the same as records written from JavaScript. It never
holds the input. The questions are added only with `include_questions=True`.
Do not store LangChain answer objects in state. Note that LangChain traces a
decision model's full input on its own run in LangSmith.

**Policy defaults are starting points.** The thresholds in `pick_one`,
`pick_many` and `band` are uncalibrated. Check them against labelled examples
from your own traffic before you rely on them.

## Replay recorded answers locally

Install the matching command in your test project with `npm install --save-dev --save-exact @threadplane/answer-ui@0.5.0-rc.11`. An npm script adds `node_modules/.bin` to PATH. Outside npm, pass the path to `node_modules/.bin/answer-ui` as `cli`.

Choose a control by its unique label. Use the visible option text for a menu or choice, a Boolean for a checkbox, a string for a text field and a number for a slider. The checks compare final displayed values, so reordering options preserves the selection when its text stays the same.

Python sends the answer and checks to the local JavaScript compiler and QuickJS sandbox. The optional control replay adapter uses the same command. Ordinary planning runs entirely in Python.

```python
from threadplane.middleware.answer_ui.testing import expect_answer_ui

# turns is a sequence of reviewed question and answer dictionaries.
(
    expect_answer_ui(turns)
    .ask("Each box holds 6 mugs. Give me a calculator starting at 4 boxes.")
    .to_render("input").expect_metric("Mugs", 24)
    .with_control("Boxes").change_to(7)
    .expect_output_to_change().expect_metric("Mugs", 42)
    .follow_up("Keep the calculator and add two spares per order.")
    .expect_metric("Mugs", 26)
    .run()
)
```

Four boxes plus two spare mugs gives 26. The local edit stays in the first reply. Use `expect_control_state_preserved()` before editing the next block to compare all controls edited in the previous turn. Matching values alone cannot verify the transport.

For a follow-up that keeps some controls and adds others, make these checks before the first edit on that turn.

- `expect_control_state_preserved(["Laps", "Pace"])` checks those labels, including untouched controls. If the request specifies a new setting, omit that label and check it with `expect_control_value("Laps", 4)`. A value check also works after an edit.
- `expect_control_range_preserved("Laps")` checks the previous numeric range and step positions. For choices it checks that every previous option remains available. Both turns need directly bound controls with fixed bounds or literal options. A range widened by the renderer to fit an out-of-bounds seed fails this check.
- `expect_new_control_default("Warmup", False)` requires a new, unchecked control. Pass `[False, True]` to allow either initial state while checking previous settings independently.

Use `expect_duration("Time", 255)` for elapsed seconds. It accepts `255 sec`, `4 min 15 sec`, or `4:15` when a visible metric detail identifies minutes and seconds. `expect_metric("Time", "4 min 15 sec")` checks the exact display.

`record_answer_ui(questions, ask)` calls your supplied synchronous test adapter once per question in sequence. Use a fixture adapter for offline recording. Review the question and answer strings before saving the returned list. The [four starters](https://github.com/cacheplane/threadplane/tree/main/examples/answer-ui-starters) include runnable checks.

## Experimental generative UI format selection

This helper is experimental. Its signature may change in a later release.

`select_generative_ui_format` picks the format of the next answer from three
separate inputs: what the user or app asked for, what the client says it can
render, and what this deployment may produce.

```python
from threadplane.middleware.langgraph import select_generative_ui_format

fmt = select_generative_ui_format(
    preference=state.get("gen_ui_mode"),      # untrusted, from submit state
    supported=state.get("gen_ui_formats"),    # app-owned list from the client, or None
    allowed=["a2ui", "json-render"],          # server configuration
    fallback="a2ui",                          # default "markdown"
)
```

The formats are `"a2ui"`, `"json-render"`, `"answer-ui"` and `"markdown"`
(`GenerativeUiFormat`). `allowed` and `fallback` are keyword-only.

- The result is `preference` when it is one of those names, is in
  `allowed`, and `supported` is `None` or contains it.
- A `"markdown"` preference is always honored, whatever `allowed` and
  `supported` say, because every client reads Markdown.
- Otherwise the result is `fallback`. A missing or unknown preference is the
  fallback. It is never silently another format.
- `supported=None` means the client did not advertise, and the preference and
  the fallback are trusted.
- `supported` and `allowed` take any sized collection, such as a list, tuple,
  set, deque or dict keys view. A string, bytes, mapping, iterator or other
  value is not a collection of formats: as `supported` it rules out every
  format but `"markdown"`, and as `allowed` it allows nothing, so the result is
  `"markdown"`.
- `fallback` must be `"markdown"` or in `allowed`. If it is neither, the result
  is `"markdown"`. When `supported` is given and leaves the fallback out, the
  result is `"markdown"` too. In the example above, a client that sends
  `["json-render"]` and asks for nothing gets `"markdown"`, not `"a2ui"`.
- The result is never a format outside `allowed`, or one the client ruled out
  through `supported`, except `"markdown"`. It is
  always a plain `str`, also when the preference is a `str` subclass or enum.

`"intelligent-ui"` is the former name of `"answer-ui"` and still works: either matches
the other, and the result is spelled as `allowed` spells it.

Apart from that former name, names are matched exactly. `gen_ui_mode` and `gen_ui_formats` are your own state
keys; the helper reads no state itself. Advertised support only stops the server
producing something the client cannot read. It has no say in which blocks run on
the client. `a2ui_renderer_capabilities` is separate and unchanged.

`selectGenerativeUiFormat` in `@threadplane/middleware/langgraph` behaves the
same. Both are tested against one shared case table.

## Experimental interactive answers

Use an unbound model in a dedicated terminal node. Catalog v1 is included
in the wheel and requires a compatible `answer-ui-v1` renderer. No Node
installation or additional model call is needed. An existing tool loop
can keep its tool-bound model and use the message helper for each call.

```python
from threadplane.middleware.langgraph import answer_ui_messages, answer_ui_node, create_answer_ui

graph.add_node("answer", answer_ui_node(model))  # Core only
ui = create_answer_ui(allowed_capabilities=["geometry", "records"], default_capabilities=["geometry"])
prepared = ui.prepare()
inputs = answer_ui_messages(messages=state["messages"], system=system, prepared=prepared)
reply = await bound_model.ainvoke(inputs, config=config)
```

For an existing Pydantic planner, extend its provider JSON Schema. Preserve
provider configuration and parse the raw result once. Disable planner streaming
where private deltas would be visible. Only the business result belongs in graph state.

```python
extension = ui.extend_plan(Plan)
raw = await existing_planner(state["messages"], extension.provider_schema, config)
parsed = extension.parse(raw)
prepared = ui.prepare(selection=parsed.selection)
```

The same factory is available at `threadplane.middleware.answer_ui` without
LangGraph imports. `strict=True` requires nullable extension fields.
`intent=True` enables independent enum observations. `ui.selection_schema`
exposes the extension alone. The planner sees the allowed registry and the
writer receives only selected guidance. Use `answer_ui_node(model, ui=ui,
selection=lambda state, config: private_turn(config).selection)` for a terminal
writer. The application owns this private execution scope.

The optional `answerUi` object may contain `capabilities` and, when enabled,
`intent`. Missing or null capabilities use configured defaults. An explicit
empty list selects core only. Unknown and denied groups are filtered.
Observations never choose components. The answer model chooses the format.
Check the value-free diagnostics for source, rejections, catalog digest and
UTF-8 instruction bytes. Specialist guidance adds input tokens.

Keep decisions in the current server execution. Never read them from
browser state, user content, tool arguments or history. A host may bind
a selection to a current `context` by adding a matching `binding` with
`threadId`, `branchId`, `turnId` and a fresh `invocationId`. Discard the
scope on cancellation, completion, branch change or expiry. Keep raw
control values out of graph inputs, prompts, callbacks and traces. The
message helper does not send controls. Keep only the model reply in state.

From the repository root, run `node scripts/react-parity/verify-answer-ui-preparation.mjs`
to compare both implementations against the same offline fixtures.

### Plan an interactive answer and follow up on edits

If your agent already makes a structured plan and writes an answer, wrap
those two private provider requests with `create_control_agent`. It adds a
required `benefit` field alongside `answerUi` in the provider schema. Keep
both names free in your Pydantic model. Without verified readings, the
planner can identify a useful change and its visible effect or return null.
The adapter converts that decision to fixed guidance and discards the
planner's free text from `benefit`. Your Pydantic model still validates the
business plan and the same capability allowlist applies.

For follow-ups, supply the live handle from the [verified receiver](https://github.com/cacheplane/threadplane/blob/main/packages/threadplane-middleware/RECEIVER.md)
and a trusted local replay. Install `@threadplane/answer-ui@0.5.0-rc.11` on
the server. Put the installed `answer-ui` executable on PATH or pass its
path as `cli=`. Omit `replay` to keep ordinary planning entirely in Python.

```python
from threadplane.middleware.langgraph import create_control_agent, create_control_replay


answer = create_control_agent(
    ui=ui, planner=ui.extend_plan(Plan), replay=create_control_replay(timeout=5),
)


async def respond(messages, controls):
    return await answer(
        messages=messages, controls=controls,
        plan=existing_private_plan, write=existing_private_write,
    )
```

Verify consent on the server before enabling the receiver. Run the entire
turn inside its scope below tracing and framework callbacks. Replay checks
the answer and settings. Your application authorizes the user and thread.

`create_control_replay` starts a fresh local CLI process for each eligible
turn. It sends only the preceding answer and verified claim on stdin and
discards stderr. A missing command, timeout (five seconds by default),
invalid output or rejected edit returns `None` without logging. Configure
the executable on the server. Never take its path from a request. On
macOS and Linux the timeout stops the CLI's process group. On Windows
use a direct executable because the timeout stops only the process it
starts. You can also inject your own synchronous `replay(previous, claim)`
returning the same readings or `None`.

`existing_private_plan(messages, schema)` returns the raw plan.
`existing_private_write(messages, plan, diagnostics)` returns the assistant
reply. Both callbacks are async. Keep their input and the plan out of
traces, graph state and events. Return only the reply. You can also pass
the same `context` and `tool_selections` as for `ui.prepare`.

Only the private writer callback receives `diagnostics["presentation"]`.
Its `suggestedAction` is an `AnswerUiPresentation` (`example`, `direct`,
`reuse`, `extend` or `replace`) or `None` when no suggestion applies.
This describes the guidance offered to the writer. The writer still decides
what to render. Its `controlContext` is `verified` when the writer received
replayed readings, `absent` when no handle was supplied, or `fallback` when
a supplied handle could not be used. An ordinary `example` suggestion can
still apply if replay was unavailable before planning.

The adapter runs synchronous replay once in a worker thread. It checks the
previous answer and all edited settings against the result. For a verified
example the planner can answer directly, reuse the controls, extend them or
replace them. An unavailable replay or incomplete snapshot leaves the
readings out of both calls. If the scope expires or the answer changes
during planning, the writer receives default instructions and `plan=None`
because the business plan could repeat a reading.

### Terminal writer behavior

Static instructions and custom synchronous resolvers remain supported.
A resolver receives the last three user turns in chronological order,
limited to 8,192 Unicode code points each.

Route this async node to END. It returns the original assistant message, so the
message keeps the ID its tokens streamed under, and it never checkpoints the
format instructions. The same node works behind `ag-ui-langgraph`, with four things
to set up there: `emit_raw_events=False` on `LangGraphAgent`, which keeps raw model
inputs off the wire, a fixed error sentence, CORS, and an agent that can replace a
turn. The
[server guide](https://github.com/cacheplane/threadplane/blob/main/libs/answer-ui/design/agents.md#python-and-ag-ui)
has a server with all four. Stock chat in `@threadplane/react`
and `@threadplane/angular` runs its blocks with no setup. Client tools are independent.

The node raises `ValueError`, and adds nothing to graph state, when the model
result:

- has tool calls or invalid tool calls,
- has no text,
- was truncated or withheld, as far as its `response_metadata` says so. The
  node reads `finish_reason`, `stop_reason`, `done_reason`, `finishReason` and
  `stopReason`, and rejects the values `length`, `max_tokens`,
  `max_output_tokens`, `model_context_window_exceeded`, `content_filter`,
  `content_filtered`, `guardrail_intervened`, `safety`, `recitation` and
  `refusal` in any letter case. It also rejects `status` `incomplete` and an
  `incomplete_details` that is not `None`. Every key is read, so a normal or
  empty value under one does not hide a truncating value under another. A
  provider that reports truncation under another key or value is not detected,
- has no message ID. An empty or blank ID counts as none, and so does an `lc_` ID that is
  not an `lc_run-` ID, which is the one `langchain-core` generates for a message
  built without an ID. A chat model replaces that with the provider's ID or
  `lc_run--<run id>`.

For server validation pass `compile_message=validate`, where `validate` is
a sync or async function that accepts the Markdown and raises on a compiler failure.
It is validation only and runs after the checks above. The answer has streamed to
the client by then. Behind `ag-ui-langgraph` the client sends the refused text
back with its next message, and the bridge stores it unchecked. The matching preview CLI
reads the message from stdin with `answer-ui check-message -`. Run it with
a process timeout and no shell. This option needs Node at runtime. Without it
the caller owns compilation, and a broken block is contained on the client.

### Optional control handoff

Interactive answers work with controls kept local. Only declare a verified
client receiver after checking the deployed ingress and worker for leaks.
The [receiver guide](https://github.com/cacheplane/threadplane/blob/main/packages/threadplane-middleware/RECEIVER.md)
shows how to strip native LangGraph and AG-UI requests, bind a snapshot to a
committed reply, and add a private copy at the provider boundary. Install
`threadplane-middleware[sqlite]==0.4.0rc3` for encrypted, single-use handoff between
trusted processes on one machine. The receiver is off by default.

## Development

```bash
uv audit --locked
uv run --locked --extra test python -m pytest -q
```

After changing question compilation, conversation state or the classifier package versions, re-record the decision fixtures against the real model with the hand-run `scripts/decisions/live-check.ts` at the repository root (it needs `TYPESAFE_API_KEY`; see its header).
