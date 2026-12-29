"""The graph chooses its provider on the server, including for helper calls."""
import json
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx2
import pytest
from anthropic import BadRequestError
from langchain_anthropic import ChatAnthropic
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.constants import TAG_NOSTREAM

from scripts.answer_ui_plans import SemanticIntent, build_planner
from src import graph as chat


pytestmark = pytest.mark.smoke


def test_offline_tests_start_with_default_provider_and_no_credentials():
    assert chat.chat_provider() == "openai"
    assert not {"OPENAI_API_KEY", "ANTHROPIC_API_KEY"}.intersection(os.environ)


@pytest.fixture
def anthropic(monkeypatch):
    monkeypatch.setenv("THREADPLANE_CHAT_PROVIDER", "anthropic")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-not-used")
    monkeypatch.setenv("ANTHROPIC_BASE_URL", "http://127.0.0.1:9876")
    monkeypatch.delenv("THREADPLANE_ANTHROPIC_MODEL", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.setattr(chat, "ChatOpenAI", lambda **_: pytest.fail("unexpected OpenAI call"))


@pytest.mark.parametrize(("setting", "value"), [
    ("THREADPLANE_CHAT_PROVIDER", "unknown"),
    ("THREADPLANE_CHAT_PROVIDER", ""),
    ("ANTHROPIC_API_KEY", None),
    ("ANTHROPIC_API_KEY", "  "),
    ("THREADPLANE_ANTHROPIC_MODEL", ""),
    ("ANTHROPIC_BASE_URL", ""),
    ("ANTHROPIC_BASE_URL", "not-a-url"),
    ("ANTHROPIC_BASE_URL", "https://key@example.org"),
    ("ANTHROPIC_BASE_URL", "http://127.0.0.1:9876/v1"),
])
async def test_invalid_config_fails_before_constructing_a_model(anthropic, monkeypatch, setting, value):
    if value is None:
        monkeypatch.delenv(setting)
    else:
        monkeypatch.setenv(setting, value)
    monkeypatch.setattr(chat, "ChatAnthropic", lambda **_: pytest.fail("unexpected Anthropic call"))
    with pytest.raises(ValueError, match=setting):
        await chat.generate({"messages": [HumanMessage("Hello")]}, {})


async def test_recording_factory_receives_only_server_model_and_stream_options(anthropic, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY")
    options = {}

    def model(**kwargs):
        options.update(kwargs)
        return SimpleNamespace(bind_tools=lambda tools: SimpleNamespace(ainvoke=AsyncMock(return_value=AIMessage("Hi"))))

    state = {
        "messages": [HumanMessage("Hello")],
        "model": "gpt-6.2-sol",
        "reasoning_effort": "high",
        "provider": "openai",
        "api_key": "browser-secret",
    }
    await chat.generate(state, {"metadata": {"provider": "openai"}}, _model_factory=model)
    assert options == {"model": "claude-haiku-5-5", "streaming": True}


async def test_anthropic_sends_tool_schemas_and_paired_results_without_fallback(anthropic, monkeypatch):
    """Intercept the real SDK after it has translated LangChain messages and tools."""
    requests = []

    def reject(request):
        requests.append(request)
        return httpx2.Response(400, json={"error": {"type": "invalid_request_error", "message": "fixture miss"}})

    state = {
        "messages": [
            HumanMessage("Plan a trip"),
            AIMessage(content="", tool_calls=[
                {"id": "toolu_1", "name": "add_stop", "args": {"place": "Louvre"}},
                {"id": "toolu_2", "name": "summary", "args": {}},
            ]),
            ToolMessage(content="added", tool_call_id="toolu_1"),
            HumanMessage("Never mind"),
        ],
        "client_tools": [
            {"name": "add_stop", "parameters": {"type": "object", "properties": {"place": {"type": "string"}}}},
            {"name": "summary"},
        ],
        "gen_ui_mode": "a2ui",
        "model": "gpt-6.2-sol",
        "reasoning_effort": "high",
    }
    monkeypatch.setenv("ANTHROPIC_API_URL", "https://unused.invalid")
    async with httpx2.AsyncClient(transport=httpx2.MockTransport(reject)) as client:
        monkeypatch.setattr(chat, "ChatAnthropic", lambda **kw: ChatAnthropic(http_async_client=client, **kw))
        with pytest.raises(BadRequestError, match="fixture miss"):
            await chat.generate(state, {})

    request, = requests
    assert str(request.url) == "http://127.0.0.1:9876/v1/messages"
    assert request.headers["authorization"] == "Bearer test-not-used"
    payload = json.loads(request.content)
    assert payload["model"] == "claude-haiku-5-5" and payload["stream"] is True
    assert "reasoning" not in payload and "output_config" not in payload
    assert "TRIP PLANNER" in payload["system"]
    user, assistant, continuation = payload["messages"]
    assert [user["role"], assistant["role"], continuation["role"]] == ["user", "assistant", "user"]
    assert [b["id"] for b in assistant["content"]] == ["toolu_1", "toolu_2"]
    first, second, follow_up = continuation["content"]
    assert first["tool_use_id"] == "toolu_1" and first["content"] == "added"
    assert second["tool_use_id"] == "toolu_2" and "stopped" in second["content"]
    assert follow_up["text"] == "Never mind"
    tools = {tool["name"]: tool["input_schema"] for tool in payload["tools"]}
    assert tools["add_stop"] == state["client_tools"][0]["parameters"]
    assert "envelopes" in tools["render_a2ui_surface"]["properties"]
    assert all(schema.get("type") == "object" for schema in tools.values())
    assert state["client_tools"][1] == {"name": "summary"}


async def test_semantic_planner_round_trips_a_structured_decision(anthropic, monkeypatch):
    requests = []
    intent = dict(goals=["compare"], subjects=["data"], interaction="read", constraints=[])

    def decide(request):
        requests.append(json.loads(request.content))
        return httpx2.Response(200, json={
            "id": "msg_plan", "type": "message", "role": "assistant", "model": "claude-haiku-5-5",
            "content": [{
                "type": "tool_use", "name": "PlannedDelegation", "id": "toolu_plan",
                "input": {"needs_research": False, "intent": intent},
            }],
            "stop_reason": "tool_use", "usage": {"input_tokens": 12, "output_tokens": 7},
        })

    async with httpx2.AsyncClient(transport=httpx2.MockTransport(decide)) as client:
        monkeypatch.setattr(chat, "ChatAnthropic", lambda **kw: ChatAnthropic(http_async_client=client, **kw))
        planner = build_planner(intent_type=SemanticIntent)
        decision = await planner([HumanMessage("Compare the two columns in plain text.")])
    request, = requests
    assert request["model"] == "claude-haiku-5-5"
    assert request["tool_choice"]["name"] == "PlannedDelegation"
    assert "intent" in request["tools"][0]["input_schema"]["properties"]
    assert not decision.needs_research and decision.intent.model_dump() == intent


async def test_helpers_use_the_server_model_and_read_text_blocks(anthropic, monkeypatch):
    calls = []

    def model(**kwargs):
        calls.append(kwargs)
        result = AIMessage(content=[{"type": "thinking", "thinking": "hidden"}, {"type": "text", "text": "Brief"}])
        return SimpleNamespace(ainvoke=AsyncMock(return_value=result))

    monkeypatch.setenv("THREADPLANE_ANTHROPIC_MODEL", "claude-custom")
    monkeypatch.setattr(chat, "ChatAnthropic", model)
    threads = SimpleNamespace(get=AsyncMock(return_value={}), update=AsyncMock())
    monkeypatch.setattr(chat, "get_client", lambda **_: SimpleNamespace(threads=threads))

    result = await chat.research_node({"topic": "Signals"})
    assert result["messages"][0].text == "Brief"
    assert await chat.generate_json_render_spec.ainvoke({"request": "Form"}) == "Brief"
    assert await chat._ask_for_correction("Fix", "Form") == "Brief"
    await chat.generate_title({"messages": [HumanMessage("Hello")]}, {"configurable": {"thread_id": "thread"}})
    threads.update.assert_awaited_once_with("thread", metadata={"title": "Brief"})
    assert len(calls) == 4
    for kwargs in calls:
        assert kwargs["model"] == "claude-custom"
        assert "reasoning" not in kwargs and "reasoning_effort" not in kwargs
    research, _, correction, title = calls
    assert research["streaming"] is True
    assert research["max_tokens"] == 4096
    assert correction["max_tokens"] == 4000 and correction["max_retries"] == 0
    assert title["max_tokens"] == 64
    assert correction["tags"] == title["tags"] == [TAG_NOSTREAM]
