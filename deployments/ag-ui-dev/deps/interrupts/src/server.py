from fastapi import FastAPI
from ag_ui_langgraph import add_langgraph_fastapi_endpoint
from .edit_forking_agent import EditForkingAgent
from .graph import graph
from .native_agent import NativeRefundAgent

# EditForkingAgent is the ag-ui-langgraph bridge plus one behaviour: an edited
# message replaces its turn instead of being appended after it.
# Raw events repeat the model input, system prompt included, so keep them off.
agent = EditForkingAgent(name="interrupts", graph=graph, emit_raw_events=False)
app = FastAPI(title="cockpit-ag-ui-interrupts")
add_langgraph_fastapi_endpoint(app, agent, path="/agent")
native_agent = NativeRefundAgent(name="interrupts", graph=graph, emit_raw_events=False)
add_langgraph_fastapi_endpoint(app, native_agent, path="/agent/native")


@app.get("/ok")
def ok() -> dict:
    return {"ok": True}
