"""Standalone AG-UI server for the examples/ag-ui demo.

Wraps the (transport-agnostic) chat graph with ag-ui-langgraph and serves it
over an AG-UI FastAPI endpoint at /agent. Mirrors the cockpit AG-UI pattern.

Auth is OPTIONAL for clone-and-run: the X-Internal-Token check is enforced
only when AG_UI_INTERNAL_TOKEN is set (production), so `uvicorn src.server:app`
works locally with no env beyond OPENAI_API_KEY.
"""
import os
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from langgraph.checkpoint.memory import MemorySaver
from ag_ui_langgraph import add_langgraph_fastapi_endpoint

from .graph import _builder
from .streaming.subagent_emitting_agent import SubagentEmittingAgent

# The exported graph is checkpointer-free for LangGraph Platform (which manages
# persistence). The standalone ag-ui-langgraph endpoint reads graph state via
# aget_state, which requires a checkpointer — so compile a local copy with an
# in-process MemorySaver. Mirrors the cockpit/ag-ui graphs.
graph = _builder.compile(checkpointer=MemorySaver())

AG_UI_INTERNAL_TOKEN = os.environ.get("AG_UI_INTERNAL_TOKEN")

app = FastAPI(title="examples-ag-ui")


@app.middleware("http")
async def require_internal_token(request: Request, call_next):
    if request.url.path == "/ok" or not AG_UI_INTERNAL_TOKEN:
        return await call_next(request)
    if request.headers.get("x-internal-token") != AG_UI_INTERNAL_TOKEN:
        return JSONResponse(status_code=401, content={"detail": "unauthorized"})
    return await call_next(request)


@app.get("/ok")
def ok() -> dict:
    return {"ok": True}


# SubagentEmittingAgent expands the research subagent's `subagent_activity`
# CUSTOM events into the protocol's SUBAGENT_* + subagentRunId-attributed
# content events (see streaming/subagent_emitting_agent.py).
# Raw events repeat the model input, system prompt included, so keep them off.
agent = SubagentEmittingAgent(name="chat", graph=graph, emit_raw_events=False)
add_langgraph_fastapi_endpoint(app, agent, path="/agent")
