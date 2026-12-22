"""A renderer opts in per run, including when two clients share a thread."""
import json

import pytest
from langchain_core.messages import AIMessage, HumanMessage
from langgraph.checkpoint.memory import InMemorySaver

from src import graph as chat
from src.schemas.a2ui_v1 import BASIC_CATALOG_ID, FOUNDATION_CATALOG_ID, renderer_catalog
from src.streaming.envelope_tool import A2uiEnvelope


FOUNDATION = {"1.0": {"supportedCatalogIds": [BASIC_CATALOG_ID, FOUNDATION_CATALOG_ID]}}


@pytest.mark.parametrize("capabilities", [
    None, {}, {"1.0": None}, {"1.0": {"supportedCatalogIds": FOUNDATION_CATALOG_ID}},
    {"1.0": {"supportedCatalogIds": [BASIC_CATALOG_ID]}},
    {"0.9": FOUNDATION["1.0"]},
])
def test_basic_is_the_compatible_default(capabilities):
    assert renderer_catalog(capabilities) == BASIC_CATALOG_ID
    prompt = chat.build_system_prompt("a2ui", [], [], capabilities)
    assert BASIC_CATALOG_ID in prompt
    assert FOUNDATION_CATALOG_ID not in prompt


def test_foundation_is_scoped_to_a2ui():
    assert renderer_catalog(FOUNDATION) == FOUNDATION_CATALOG_ID
    assert FOUNDATION_CATALOG_ID not in chat.build_system_prompt("json-render", [], [], FOUNDATION)
    for catalog in (FOUNDATION_CATALOG_ID, BASIC_CATALOG_ID):
        with pytest.raises(ValueError):
            A2uiEnvelope(version="1.0", createSurface={"surfaceId": "s", "catalogId": catalog, "theme": {}})
    with pytest.raises(ValueError):
        A2uiEnvelope(version="1.0", createSurface={"surfaceId": "s", "catalogId": "other"})


async def test_graph_emits_the_requested_catalog_without_leaking_opt_in(monkeypatch):
    prompts = []

    class Model:
        async def ainvoke(self, messages, config):
            # Run each prompt's actual example through the real tool and finalizer.
            prompt = messages[0].content
            prompts.append(prompt)
            args, _ = json.JSONDecoder().raw_decode(prompt.split("Example arguments:\n")[-1])
            return AIMessage(content="", tool_calls=[
                {"id": f"call-{len(prompts)}", "name": "render_a2ui_surface", "args": args},
            ])

    monkeypatch.setattr(chat, "ChatOpenAI", lambda **kwargs: Model())
    monkeypatch.setattr(chat, "bind_client_tools", lambda llm, tools, state: llm)
    monkeypatch.setattr(chat, "get_client", lambda **kwargs: None)
    graph = chat._compile_graph(checkpointer=InMemorySaver())
    config = {"configurable": {"thread_id": "shared"}}
    for capabilities, catalog in [
        ({"a2ui_renderer_capabilities": FOUNDATION}, FOUNDATION_CATALOG_ID),
        ({}, BASIC_CATALOG_ID),
    ]:
        checkpoints = [
            event async for event in graph.astream(
                {"messages": [HumanMessage(content="Show a form")], **capabilities},
                config,
                stream_mode="checkpoints",
            )
        ]
        result = (await graph.aget_state(config)).values
        assert checkpoints[-1]["values"] == result
        assert "a2ui_renderer_capabilities" not in result
        answer = next(m for m in reversed(result["messages"]) if isinstance(m, AIMessage))
        marker, *lines = answer.content.splitlines()
        assert marker == chat.A2UI_PREFIX
        frames = [json.loads(line) for line in lines]
        assert frames[0]["createSurface"]["catalogId"] == catalog
        assert frames == answer.tool_calls[0]["args"]["envelopes"]


async def test_unadvertised_catalog_is_not_published_even_in_a_later_frame():
    response = AIMessage(content="", tool_calls=[
        {"id": "call", "name": "render_a2ui_surface", "args": {}},
    ])
    frames = [
        {"version": "1.0", "createSurface": {"surfaceId": name, "catalogId": catalog}}
        for name, catalog in [("basic", BASIC_CATALOG_ID), ("extra", FOUNDATION_CATALOG_ID)]
    ]
    tool = chat.ToolMessage(tool_call_id="call", content=json.dumps(frames))
    assert await chat.emit_generated_surface({"messages": [response, tool]}) == {}
