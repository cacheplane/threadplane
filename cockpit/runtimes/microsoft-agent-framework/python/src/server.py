from fastapi import FastAPI
from agent_framework_ag_ui import add_agent_framework_fastapi_endpoint

from .agent import agent
from .subagent_emitter import wrap_agent_run

app = FastAPI(title="cockpit-runtimes-microsoft-agent-framework")
# The wrapper is the SUBAGENT_* injection seam: the endpoint consumes
# protocol_runner.run, and wrap_agent_run merges the delegation tool's
# enqueued child events into that stream (src/subagent_emitter.py).
wrapped_agent = wrap_agent_run(agent)
# agent-framework-ag-ui 1.8 refuses to register an endpoint without an explicit
# authorization mode. This example has no per-caller identity (the dev server
# is local; the hosted one sits behind a single shared internal token), so
# every caller is one principal: threads stay separated by threadId exactly as
# before. A service with real users must pass authorization_scope_resolver.
add_agent_framework_fastapi_endpoint(
    app, wrapped_agent, path="/agent", single_user=True
)


@app.get("/ok")
def ok() -> dict:
    return {"ok": True}
