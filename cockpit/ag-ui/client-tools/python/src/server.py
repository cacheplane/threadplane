from fastapi import FastAPI
from ag_ui_langgraph import add_langgraph_fastapi_endpoint
from .edit_forking_agent import EditForkingAgent
from .graph import graph

# EditForkingAgent is the ag-ui-langgraph bridge plus one behaviour: an edited
# message replaces its turn instead of being appended after it.
# Raw events repeat the model input, system prompt included, so keep them off.
agent = EditForkingAgent(name="client-tools", graph=graph, emit_raw_events=False)
app = FastAPI(title="cockpit-ag-ui-client-tools")
add_langgraph_fastapi_endpoint(app, agent, path="/agent")


@app.get("/ok")
def ok() -> dict:
    return {"ok": True}
