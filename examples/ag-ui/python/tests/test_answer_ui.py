"""Exercise the real graph with a scripted model boundary and no remote provider."""

from unittest.mock import AsyncMock, Mock

import pytest
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

import src.graph as chat
from src.streaming.subagent_emitting_agent import SubagentEmittingAgent

pytestmark = pytest.mark.smoke


@pytest.mark.parametrize("mode, render", [
    (None, "render_a2ui_surface"), ("unknown", "render_a2ui_surface"),
    ("a2ui", "render_a2ui_surface"), ("json-render", "generate_json_render_spec"),
    ("markdown", None), ("answer-ui", None),
])
async def test_one_model_call_binds_only_the_allowed_tools(monkeypatch, mode, render):
    model = Mock()
    model.bind_tools.return_value = model
    reply = AIMessage(content="Answer", id="stable", additional_kwargs={"retained": True})
    model.ainvoke = AsyncMock(return_value=reply)
    monkeypatch.setattr(chat, "ChatOpenAI", lambda **kwargs: model)
    messages = [HumanMessage("SQL, draw a cube.")]
    private = {"answer_ui_settings": [{"shows": ["private control"]}],
               "threadplane_answer_ui": {"version": 1, "settings": ["private control"]}}
    state = {
        "gen_ui_mode": mode, "messages": messages, **private,
        "tools": [{"name": "client", "description": "Client tool", "parameters": {"type": "object"}}],
    }
    result = await chat.generate(state, {"metadata": private})
    assert result == {"messages": [reply]} and result["messages"][0] is reply
    assert reply.id == "stable" and reply.additional_kwargs["retained"] is True
    assert model.ainvoke.await_count == 1
    args = model.ainvoke.call_args
    system, *received = args.args[0]
    assert received == messages and "private control" not in repr(args)
    assert "search_documents" in system.text and "research" in system.text
    tools = [t["function"]["name"] if isinstance(t, dict) else t.name
             for t in model.bind_tools.call_args.args[0]]
    assert tools == ["search_documents", "request_approval", "research", *([render] if render else []), "client"]
    assert bool(args.kwargs["config"]["callbacks"]) == (render == "render_a2ui_surface")
    assert ("schema-generation tool" in system.text) == bool(render)
    assert ("answer-ui-v1" in system.text) == (mode == "answer-ui")
    assert ("Markdown only" in system.text) == (mode == "markdown")
    assert ("generative_ui_format" in reply.additional_kwargs) == (mode == "answer-ui")
    if mode == "answer-ui":
        assert "slice:" not in system.text and "lineage:" not in system.text
        assert reply.additional_kwargs["generative_ui_format"] == "answer-ui"
    assert SubagentEmittingAgent.allowed_ui_modes == ("a2ui", "json-render", "answer-ui", "markdown")


async def test_installed_preparation_runs_on_both_sides_of_server_search(monkeypatch):
    factory = Mock()
    factory.return_value.prepare.return_value.instructions = "Neutral core"
    monkeypatch.setattr(chat.middleware, "create_answer_ui", factory, raising=False)
    model = Mock()
    model.bind_tools.return_value = model
    model.ainvoke = AsyncMock(side_effect=[
        AIMessage(content="", id="request", tool_calls=[
            {"name": "search_documents", "args": {"query": "angular signals"}, "id": "search"}
        ]),
        AIMessage(content="Signals [^ng-signals-overview]", id="reply"),
    ])
    monkeypatch.setattr(chat, "ChatOpenAI", lambda **kwargs: model)
    result = await chat.graph.ainvoke({"messages": [HumanMessage("Angular signals")], "gen_ui_mode": "answer-ui"})
    assert model.ainvoke.await_count == 2
    assert factory.return_value.prepare.call_count == 2
    for call in model.ainvoke.await_args_list:
        assert call.args[0][0].text.endswith("Neutral core")
    tool, answer = result["messages"][-2:]
    assert isinstance(tool, ToolMessage) and tool.tool_call_id == "search"
    assert answer.id == "reply" and result["citations"]["reply"]
    assert answer.additional_kwargs["generative_ui_format"] == "answer-ui"
    assert "Neutral core" not in repr(result)
