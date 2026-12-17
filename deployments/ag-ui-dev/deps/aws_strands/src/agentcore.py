"""The same agent, served in the shape Amazon Bedrock AgentCore Runtime expects.

AgentCore Runtime's AG-UI protocol contract is a container that listens on
port 8080, takes runs on ``POST /invocations`` and answers ``GET /ping``.
``create_strands_app`` builds exactly that, so this module adds no protocol
code of its own. ``server.py`` stays the entry for every other host.

Run it locally with::

    STRANDS_MODEL_PROVIDER=bedrock uv run uvicorn src.agentcore:app --port 8080
"""

from ag_ui_strands import create_strands_app

from .agent import agent

# The container receives requests from the runtime, never directly from a browser.
app = create_strands_app(agent, path="/invocations", ping_path="/ping", cors_enabled=False)
