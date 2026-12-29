import json

import pytest


@pytest.fixture(autouse=True)
def offline_model_environment(request, monkeypatch):
    """Keep tests with fake OpenAI clients offline even in an Anthropic shell."""
    if request.node.get_closest_marker("live_model"):
        return
    for name in (
        "THREADPLANE_CHAT_PROVIDER", "THREADPLANE_ANTHROPIC_MODEL",
        "OPENAI_API_KEY", "OPENAI_API_BASE", "OPENAI_BASE_URL",
        "ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "ANTHROPIC_API_URL",
        "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_CUSTOM_HEADERS",
    ):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("LANGSMITH_TRACING", "false")
    monkeypatch.setenv("LANGCHAIN_TRACING_V2", "false")


@pytest.fixture
def recording_flags(tmp_path):
    budget = tmp_path / "budget.json"
    budget.write_text(json.dumps(dict(maxCalls=25, maxTokens=10_000_000, maxCostMicros=100_000_000,
                                      maxOutputTokens=1500, extraInputTokens=2048,
                                      inputMicrosPerMillion=1_000_000, outputMicrosPerMillion=3_000_000)))
    return ["--stage", "dev", "--recordings", str(tmp_path / "recordings.db"), "--budget", str(budget)]
