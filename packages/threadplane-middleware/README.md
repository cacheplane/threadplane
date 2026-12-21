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

Version 0.2.0 requires Python 3.11 or later, `langchain-core>=1.9.4` and
`langgraph>=1.3.2`. If you use Python 3.10, recreate your virtual environment
with a supported interpreter before upgrading. Refresh your lockfile so
LangSmith and the LangGraph SDK use `meteorjson` in place of `orjson`.

```bash
python -m pip install "threadplane-middleware>=0.2.0"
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

## Development

```bash
uv audit --locked
uv run --locked --extra test python -m pytest -q
```
