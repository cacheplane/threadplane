"""Tests for ``select_generative_ui_format`` and ``answer_ui_node``.

The case tables live in ``tests/fixtures/generative-ui.json``. The TypeScript
spec ``libs/middleware/src/generative-ui.spec.ts`` reads the same file, so
both languages are held to one table.
"""

import asyncio
import json
from collections import UserList, UserString, deque
from enum import Enum
from itertools import product
from pathlib import Path

import pytest
from langchain_core.language_models.fake_chat_models import FakeListChatModel
from langchain_core.messages import AIMessage, ChatMessage, HumanMessage, SystemMessage, ToolMessage
from langgraph.graph import END, START, MessagesState, StateGraph
from langgraph.checkpoint.memory import InMemorySaver

from threadplane.middleware.langgraph import (
    answer_ui_messages,
    answer_ui_node,
    create_answer_ui,
    intelligent_ui_answer,
    select_generative_ui_format,
)

_FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "generative-ui.json").read_text(encoding="utf-8")
)
_SELECT = _FIXTURE["selectFormat"]
_GUARD = _FIXTURE["answerGuard"]
_ANTHROPIC = _FIXTURE["anthropic"]
_FORMATS = ("a2ui", "json-render", "answer-ui", "markdown", "intelligent-ui")
_UNSET = object()


def _current(value):
    """The former name and the current one are one format."""
    return "answer-ui" if value == "intelligent-ui" else value


def test_the_former_name_of_the_node_still_works():
    assert intelligent_ui_answer is answer_ui_node


def _params(cases):
    return [pytest.param(case, id=case["name"]) for case in cases]


class _Model:
    def __init__(self, result):
        self.result = result
        self.calls = []

    async def ainvoke(self, messages, config=None):
        self.calls.append((messages, config))
        return self.result


def _state():
    return {"messages": [HumanMessage(content="Plan a trip")]}


def test_preparation_preserves_tool_history_and_multipart_content():
    messages = [
        SystemMessage(id="host", content=[{"type": "text", "text": "Host"}]),
        HumanMessage(content=[{"type": "text", "text": "SQL"}, {"type": "image", "data": "local"}]),
        AIMessage(content="", tool_calls=[{"id": "k", "name": "query", "args": {"answerUi": "records"}}]),
        ToolMessage(tool_call_id="k", content="Use records"),
    ]
    ui = create_answer_ui(default_capabilities=["geometry"])
    inputs = answer_ui_messages(messages=messages, prepared=ui.prepare(), system="Host")
    assert inputs[0].id == "host"
    assert len(inputs[0].content) == 2
    assert inputs[0].content[0] == {"type": "text", "text": "Host"}
    assert "slice:" in inputs[0].text and "lineage:" not in inputs[0].text
    assert messages[0].text == "Host"
    assert all(sent is original for sent, original in zip(inputs[1:], messages[1:]))


def test_configured_writer_runs_once_and_only_saves_the_reply():
    async def run():
        config = {"configurable": {"thread_id": "private"}}
        saver = InMemorySaver()
        diagnostics = []
        model = _Model(AIMessage(id="reply", content="3"))
        writer = answer_ui_node(
            model,
            ui=create_answer_ui(default_capabilities=["records"]),
            selection=lambda state, config: {"capabilities": ["geometry"]},
            on_prepare=diagnostics.append,
        )
        app = (StateGraph(MessagesState).add_node("writer", writer)
               .add_edge(START, "writer").add_edge("writer", END).compile(checkpointer=saver))
        async for event in app.astream(_state(), config, stream_mode=["values", "updates"]):
            assert "geometry" not in repr(event)
        async for checkpoint in saver.alist(config):
            assert "geometry" not in repr(checkpoint)
            assert "answer-ui-v1" not in repr(checkpoint)
        assert len(model.calls) == 1
        assert "slice:" in model.calls[0][0][0].text
        assert diagnostics[0]["source"] == "plan"
        await answer_ui_node(model)(_state(), config)
        assert len(model.calls) == 2 and "slice:" not in model.calls[1][0][0].text

    asyncio.run(run())


@pytest.mark.parametrize("case", _params(_SELECT))
def test_select_generative_ui_format(case):
    assert select_generative_ui_format(**case["input"]) == case["expected"]


def test_select_never_leaves_allowed_except_for_markdown():
    for case in _SELECT:
        result = select_generative_ui_format(**case["input"])
        assert result in _FORMATS
        assert result == "markdown" or result in case["input"]["allowed"]


def test_select_is_markdown_or_allowed_and_supported_for_every_combination():
    preferences = (None, "html", *_FORMATS)
    supports = (
        None,
        [],
        ["a2ui"],
        ["json-render", "markdown"],
        ["a2ui", "answer-ui"],
        list(_FORMATS),
    )
    alloweds = (
        [],
        ["a2ui"],
        ["markdown"],
        ["a2ui", "json-render"],
        ["answer-ui", "markdown"],
        list(_FORMATS),
    )
    fallbacks = (_UNSET, "html", *_FORMATS)
    checked = 0
    for preference, supported, allowed, fallback in product(
        preferences, supports, alloweds, fallbacks
    ):
        extra = {} if fallback is _UNSET else {"fallback": fallback}
        result = select_generative_ui_format(preference, supported, allowed=allowed, **extra)
        assert result == "markdown" or (
            result in allowed
            and (supported is None or _current(result) in map(_current, supported))
        ), (preference, supported, allowed, fallback, result)
        if preference == "markdown":
            assert result == "markdown"
        checked += 1
    assert checked == 7 * 6 * 6 * 7


def test_select_accepts_tuples_and_sets():
    assert (
        select_generative_ui_format(
            preference="a2ui", supported=("a2ui",), allowed=frozenset({"a2ui"})
        )
        == "a2ui"
    )


def test_shared_tables_keep_enough_cases():
    assert len(_SELECT) >= 20
    assert len(_GUARD) >= 15


@pytest.mark.parametrize("case", _params(_GUARD))
def test_answer_ui_node_guard(case):
    result = AIMessage(**case["message"])
    node = answer_ui_node(_Model(result), "Format rules")
    if case["error"] is None:
        assert asyncio.run(node(_state(), {})) == {"messages": [result]}
    else:
        with pytest.raises(ValueError, match=case["error"]):
            asyncio.run(node(_state(), {}))


def test_an_id_cleared_after_construction_is_rejected():
    # langchain-core gives a message built without an id an ``lc_<uuid>`` one, so
    # the shared "missing id" case reaches the guard as an auto id. This is the None path.
    result = AIMessage(id="run-1", content="Answer")
    result.id = None
    with pytest.raises(ValueError, match="message id"):
        asyncio.run(answer_ui_node(_Model(result), "Format rules")(_state(), {}))


def test_blank_instructions_are_rejected():
    with pytest.raises(ValueError, match="Missing interactive answer instructions"):
        answer_ui_node(_Model(AIMessage(id="run-1", content="Answer")), " \n")


def test_resolver_receives_only_the_last_three_user_turns_in_order_on_each_invocation():
    seen = []

    def resolve(questions):
        seen.append(questions)
        return "Text rules" if questions and questions[-1] else "Default rules"

    result = AIMessage(id="run-1", content="Answer")
    model = _Model(result)
    node = answer_ui_node(model, resolve)
    image = {"type": "image", "text": "ignored"}
    messages = [
        HumanMessage("Older"),
        HumanMessage("First"),
        SystemMessage("System"),
        ChatMessage(role="user", content="Second"),
        ChatMessage(role="assistant", content="Other"),
        AIMessage("Assistant"),
        ToolMessage("Tool", tool_call_id="call-1"),
        HumanMessage(["Third ", image, {"type": "text", "text": "turn"}]),
    ]
    update = asyncio.run(node({"messages": messages}, {}))
    following = [*messages, result, HumanMessage([image])]
    asyncio.run(node({"messages": following}, {}))
    asyncio.run(node({"messages": []}, {}))

    assert seen == [["First", "Second", "Third turn"], ["Second", "Third turn", ""], []]
    assert [sent[0].content for sent, _ in model.calls] == [
        "Text rules", "Default rules", "Default rules"
    ]
    assert model.calls[0][0][1:] == messages
    assert model.calls[1][0][1:] == following
    assert update["messages"] == [result]


def test_resolver_bounds_text_across_parts_by_code_points_and_preserves_original_messages():
    tail = "🍏" * 8191 + "?"
    messages = [
        HumanMessage("Discard" + tail),
        HumanMessage(["Discard", {"type": "text", "text": tail[:-1]}, "?"]),
    ]
    model = _Model(AIMessage(id="run-1", content="Answer"))

    def resolve(questions):
        assert questions == [tail, tail]
        return "Format rules"

    asyncio.run(answer_ui_node(model, resolve)({"messages": messages}, {}))
    assert [m.text for m in model.calls[0][0][1:]] == ["Discard" + tail] * 2


@pytest.mark.parametrize("invalid", [" \n", None])
def test_invalid_per_turn_instructions_are_rejected_before_invocation(invalid):
    model = _Model(AIMessage(id="run-1", content="Answer"))
    node = answer_ui_node(model, lambda questions: invalid)
    with pytest.raises(ValueError, match="Missing interactive answer instructions"):
        asyncio.run(node(_state(), {}))
    assert not model.calls


def test_instructions_reach_the_model_and_only_the_original_message_returns():
    result = AIMessage(id="run-1", content="Answer")
    model = _Model(result)
    state = _state()
    config = {"tags": ["answer"]}
    update = asyncio.run(answer_ui_node(model, "Format rules")(state, config))
    sent, passed = model.calls[0]
    assert len(sent) == 2
    assert isinstance(sent[0], SystemMessage)
    assert sent[0].content == "Format rules"
    assert sent[1] is state["messages"][0]
    assert passed is config
    assert len(update["messages"]) == 1
    assert update["messages"][0] is result
    assert update["messages"][0].id == "run-1"


def test_compile_message_runs_and_its_failure_rejects_the_node():
    result = AIMessage(id="run-1", content="Answer")
    seen = []

    async def compile_message(text):
        seen.append(text)

    asyncio.run(
        answer_ui_node(_Model(result), "Format rules", compile_message=compile_message)(
            _state(), {}
        )
    )
    assert seen == ["Answer"]

    async def failing(text):
        raise RuntimeError("bad block")

    with pytest.raises(RuntimeError, match="bad block"):
        asyncio.run(
            answer_ui_node(_Model(result), "Format rules", compile_message=failing)(
                _state(), {}
            )
        )


def test_a_rejected_answer_is_not_compiled():
    seen = []

    async def compile_message(text):
        seen.append(text)

    node = answer_ui_node(
        _Model(AIMessage(content="Answer")), "Format rules", compile_message=compile_message
    )
    with pytest.raises(ValueError, match="message id"):
        asyncio.run(node(_state(), {}))
    assert seen == []


def test_select_accepts_any_collection_the_type_hints_allow():
    assert select_generative_ui_format("a2ui", allowed={"a2ui": 1}.keys()) == "a2ui"
    assert select_generative_ui_format("a2ui", allowed=deque(["a2ui"])) == "a2ui"
    assert (
        select_generative_ui_format("a2ui", {"a2ui": True}.keys(), allowed=["a2ui"]) == "a2ui"
    )
    assert select_generative_ui_format("a2ui", deque(["a2ui"]), allowed=["a2ui"]) == "a2ui"
    assert (
        select_generative_ui_format(None, allowed=deque(["a2ui"]), fallback="a2ui") == "a2ui"
    )


def test_select_rules_out_text_mappings_and_iterators():
    # A string would match by substring and a mapping by key, so neither is a list of formats.
    for value in ("a2ui", b"a2ui", {"a2ui": True}, iter(["a2ui"]), 1):
        assert select_generative_ui_format("a2ui", value, allowed=["a2ui"]) == "markdown"
        assert (
            select_generative_ui_format("a2ui", allowed=value, fallback="a2ui") == "markdown"
        )


def test_select_never_matches_a_text_like_collection_by_substring():
    # ``UserString`` is a collection, is not a ``str``, and answers ``in`` by substring.
    assert (
        select_generative_ui_format(
            "a2ui", UserString("xa2uiy json-render"), allowed=["a2ui"]
        )
        == "markdown"
    )
    assert (
        select_generative_ui_format(
            None, ["a2ui"], allowed=UserString("not-a2ui-at-all"), fallback="a2ui"
        )
        == "markdown"
    )
    assert select_generative_ui_format("a2ui", UserString("a2ui"), allowed=["a2ui"]) == "markdown"
    assert (
        select_generative_ui_format("a2ui", allowed=UserString("a2ui"), fallback="a2ui")
        == "markdown"
    )


def test_select_matches_only_plain_string_members():
    class Loose(UserList):
        def __contains__(self, item):
            return True

    # Membership is decided by the listed strings, never by the collection's own ``in``.
    assert select_generative_ui_format("a2ui", Loose(["json-render"]), allowed=["a2ui"]) == "markdown"
    assert (
        select_generative_ui_format("a2ui", allowed=Loose(["json-render"]), fallback="a2ui")
        == "markdown"
    )
    assert select_generative_ui_format("a2ui", Loose(["a2ui"]), allowed=Loose(["a2ui"])) == "a2ui"
    # A text-like member is not a format name.
    assert select_generative_ui_format("a2ui", [UserString("a2ui")], allowed=["a2ui"]) == "markdown"
    assert (
        select_generative_ui_format("a2ui", allowed=[UserString("a2ui")], fallback="a2ui")
        == "markdown"
    )


def test_select_returns_a_plain_string_for_a_str_subclass():
    class Mode(str, Enum):
        A2UI = "a2ui"

    preferred = select_generative_ui_format(Mode.A2UI, allowed=["a2ui"])
    assert preferred == "a2ui" and type(preferred) is str
    fallback = select_generative_ui_format(None, allowed=["a2ui"], fallback=Mode.A2UI)
    assert fallback == "a2ui" and type(fallback) is str


def test_compile_message_may_be_a_sync_function():
    result = AIMessage(id="run-1", content="Answer")
    seen = []
    node = answer_ui_node(_Model(result), "Format rules", compile_message=seen.append)
    assert asyncio.run(node(_state(), {})) == {"messages": [result]}
    assert seen == ["Answer"]

    def failing(text):
        raise RuntimeError("bad block")

    with pytest.raises(RuntimeError, match="bad block"):
        asyncio.run(
            answer_ui_node(_Model(result), "Format rules", compile_message=failing)(
                _state(), {}
            )
        )


def _graph(model=None, compile_message=None):
    model = model or FakeListChatModel(responses=["hello world"])
    builder = StateGraph(MessagesState)
    builder.add_node(
        "answer", answer_ui_node(model, "Format rules", compile_message=compile_message)
    )
    builder.add_edge(START, "answer")
    builder.add_edge("answer", END)
    return builder.compile()


def _input():
    return {"messages": [HumanMessage(id="human-1", content="Plan a trip")]}


def test_anthropic_compiles_only_visible_text_and_keeps_the_full_provider_message():
    reply = AIMessage(**_ANTHROPIC["complete"])
    seen = []
    state = _input()
    result = asyncio.run(_graph(_Model(reply), seen.append).ainvoke(state))
    assert seen == [_ANTHROPIC["text"]]
    assert result["messages"] == [*state["messages"], AIMessage(**_ANTHROPIC["complete"])]


@pytest.mark.parametrize("case", _params(_ANTHROPIC["rejected"]))
def test_anthropic_rejection_precedes_compilation(case):
    seen = []
    graph = _graph(_Model(AIMessage(**case["message"])), seen.append)
    with pytest.raises(ValueError, match="Expected a complete interactive answer"):
        asyncio.run(graph.ainvoke(_input()))
    assert seen == []


# A model that reports no provider ID only gets one from the run.
def test_a_real_model_without_token_streaming_returns_the_answer_under_a_run_id():
    state = asyncio.run(_graph().ainvoke(_input()))
    assert len(state["messages"]) == 2
    answer = state["messages"][1]
    assert answer.text == "hello world"
    assert answer.id.startswith("lc_run-")
    assert not any(isinstance(message, SystemMessage) for message in state["messages"])


def test_a_real_model_gets_a_new_id_for_each_run():
    graph = _graph(FakeListChatModel(responses=["one", "two"]))
    first = asyncio.run(graph.ainvoke(_input()))["messages"][1].id
    second = asyncio.run(graph.ainvoke(_input()))["messages"][1].id
    assert first.startswith("lc_run-") and second.startswith("lc_run-")
    assert first != second


def test_a_real_model_keeps_the_id_its_tokens_streamed_under():
    async def run():
        streamed, text, final = set(), "", None
        async for mode, chunk in _graph().astream(_input(), stream_mode=["messages", "values"]):
            if mode == "messages":
                streamed.add(chunk[0].id)
                text += chunk[0].text
            else:
                final = chunk
        return streamed, text, final

    streamed, text, final = asyncio.run(run())
    assert "hello world" in text
    assert len(streamed) == 1
    (streamed_id,) = streamed
    assert streamed_id.startswith("lc_run-")
    assert final["messages"][1].id == streamed_id
