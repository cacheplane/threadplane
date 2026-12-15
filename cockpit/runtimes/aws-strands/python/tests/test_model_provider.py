"""The model provider is chosen by STRANDS_MODEL_PROVIDER, and the AgentCore
entry serves the two routes AgentCore Runtime's AG-UI contract requires."""

import pytest

from src import agent as agent_module


def test_openai_is_the_default_provider(monkeypatch):
    monkeypatch.delenv("STRANDS_MODEL_PROVIDER", raising=False)
    assert type(agent_module.build_model()).__name__ == "OpenAIModel"


def test_bedrock_provider_reads_model_id_and_region(monkeypatch):
    monkeypatch.setenv("STRANDS_MODEL_PROVIDER", "Bedrock")
    monkeypatch.setenv("BEDROCK_MODEL_ID", "us.example.model-v1:0")
    monkeypatch.setenv("AWS_REGION", "us-east-2")
    # Static placeholder credentials: constructing the client makes no call.
    monkeypatch.setenv("AWS_ACCESS_KEY_ID", "test")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY", "test")
    monkeypatch.delenv("AWS_PROFILE", raising=False)

    model = agent_module.build_model()

    assert type(model).__name__ == "BedrockModel"
    assert model.get_config()["model_id"] == "us.example.model-v1:0"
    assert model.client.meta.region_name == "us-east-2"


def test_unknown_provider_is_rejected(monkeypatch):
    monkeypatch.setenv("STRANDS_MODEL_PROVIDER", "azure")
    with pytest.raises(ValueError, match="STRANDS_MODEL_PROVIDER"):
        agent_module.build_model()


def test_agentcore_entry_serves_the_runtime_contract():
    from src.agentcore import app

    routes = {(route.path, method) for route in app.routes for method in getattr(route, "methods", ())}
    assert ("/invocations", "POST") in routes
    assert ("/ping", "GET") in routes
