"""The model provider is chosen by STRANDS_MODEL_PROVIDER, and the AgentCore
entry serves the two routes AgentCore Runtime's AG-UI contract requires."""

import json

import httpx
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


@pytest.mark.asyncio
async def test_agentcore_serves_health_and_streams_locally(monkeypatch):
    from strands.models.openai import OpenAIModel

    from src.agentcore import app

    async def stream(self, *args, **kwargs):
        yield {"messageStart": {"role": "assistant"}}
        yield {"contentBlockDelta": {"contentBlockIndex": 0, "delta": {"text": "Local reply"}}}
        yield {"contentBlockStop": {"contentBlockIndex": 0}}
        yield {"messageStop": {"stopReason": "end_turn"}}

    monkeypatch.setattr(OpenAIModel, "stream", stream)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        ping = await client.get("/ping", headers={"origin": "https://other.example"})
        assert ping.json()["status"] == "healthy"
        assert "access-control-allow-origin" not in ping.headers
        response = await client.post(
            "/invocations",
            headers={"accept": "text/event-stream"},
            json={
                "threadId": "agentcore-test", "runId": "local",
                "state": {}, "tools": [], "context": [], "forwardedProps": {},
                "messages": [{"role": "user", "content": "Hello", "id": "u"}],
            },
        )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    events = [json.loads(line[5:]) for line in response.text.splitlines() if line.startswith("data:")]
    assert events[0]["type"] == "RUN_STARTED"
    assert events[-1]["type"] == "RUN_FINISHED"
    assert events[-1]["threadId"] == "agentcore-test"
    assert any(event.get("delta") == "Local reply" for event in events)
