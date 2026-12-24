from fastapi import FastAPI
from ag_ui_langgraph import add_langgraph_fastapi_endpoint
from .graph import graph
from .streaming.subagent_emitting_agent import SubagentEmittingAgent

# SubagentEmittingAgent subclasses the ag-ui-langgraph bridge and wraps its
# run() generator to expand the graph's `subagent_activity` CUSTOM events into
# the protocol's standard SUBAGENT_STARTED / TEXT_MESSAGE_* (attributed via
# subagentRunId) / SUBAGENT_FINISHED / SUBAGENT_ERROR events, so the chat
# composition renders a live subagent card.
# Raw events repeat the model input, system prompt included, so keep them off.
agent = SubagentEmittingAgent(name="subagents", graph=graph, emit_raw_events=False)
app = FastAPI(title="cockpit-ag-ui-subagents")
add_langgraph_fastapi_endpoint(app, agent, path="/agent")


@app.get("/ok")
def ok() -> dict:
    return {"ok": True}
