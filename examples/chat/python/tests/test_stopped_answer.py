"""An answer stopped while the model wrote it, and what still says it may run.

A cancelled run saves nothing of the step it was in, so the mark ``generate``
puts on its answer is lost with it. The client then saves the text it showed.
The mark on the question, saved by a step of its own, is what is left.
"""

import asyncio
from types import SimpleNamespace

import pytest
from langchain_core.language_models import FakeListChatModel
from langchain_core.messages import AIMessage, HumanMessage
from langgraph.checkpoint.memory import InMemorySaver

import src.graph as graph_module
from scripts.answer_ui_benchmarks import GENERATIVE_UI_FORMAT_KEY, with_control_settings

pytestmark = pytest.mark.smoke

_CONFIG = {"configurable": {"thread_id": "t"}}
_MARK = {GENERATIVE_UI_FORMAT_KEY: "answer-ui"}


class _Hangs:
    def __init__(self, asked: asyncio.Event):
        self.asked = asked

    async def ainvoke(self, *_, **__):
        self.asked.set()
        await asyncio.sleep(600)


def _graph(monkeypatch, *models):
    """The real graph. Each call of the generate node takes the next model."""
    left = list(models)
    threads = SimpleNamespace(get=lambda _: asyncio.sleep(0, {"metadata": {"title": "Set"}}))
    monkeypatch.setattr(graph_module, "ChatOpenAI", lambda **_: left.pop(0))
    monkeypatch.setattr(graph_module, "bind_client_tools", lambda llm, *_: llm)
    monkeypatch.setattr(graph_module, "get_client", lambda **_: SimpleNamespace(threads=threads))
    return graph_module._compile_graph(checkpointer=InMemorySaver()), left


def _answers(text: str):
    return FakeListChatModel(responses=[text])


async def _stop(graph, asked, state, config=_CONFIG):
    run = asyncio.create_task(graph.ainvoke(state, config))
    await asyncio.wait_for(asked.wait(), 30)
    run.cancel()
    with pytest.raises(asyncio.CancelledError):
        await run


async def _saved(graph) -> list:
    return (await graph.aget_state(_CONFIG)).values["messages"]


def _marks(messages) -> list:
    return [m.additional_kwargs.get(GENERATIVE_UI_FORMAT_KEY) for m in messages]


@pytest.mark.parametrize(
    ("state", "metadata"),
    [({"gen_ui_mode": "answer-ui"}, {}), ({}, {"gen_ui_mode": "answer-ui"})],
    ids=["submitted", "regenerated"],
)
async def test_a_run_stopped_while_it_answers_leaves_a_marked_question(monkeypatch, state, metadata):
    asked = asyncio.Event()
    graph, left = _graph(monkeypatch, _Hangs(asked), _answers("Sure."))
    config = {**_CONFIG, "metadata": metadata}
    await _stop(graph, asked, {"messages": [HumanMessage("Show me", id="u1")], **state}, config)
    saved = await _saved(graph)
    assert [(m.id, m.content) for m in saved] == [("u1", "Show me")]
    assert _marks(saved) == ["answer-ui"]

    # The client saves the text it showed, and the conversation goes on with
    # one answer to the next question.
    await graph.aupdate_state(_CONFIG, {"messages": [AIMessage("Half an answer", id="a1")]})
    await graph.ainvoke({"messages": [HumanMessage("Thanks", id="u2")], "gen_ui_mode": "a2ui"}, _CONFIG)
    saved = await _saved(graph)
    assert [m.content for m in saved] == ["Show me", "Half an answer", "Thanks", "Sure."]
    assert _marks(saved) == ["answer-ui", None, None, None]
    assert left == []


@pytest.mark.parametrize("mode", ["a2ui", "json-render", "markdown", None])
async def test_a_question_asked_in_another_format_is_not_marked(monkeypatch, mode):
    asked = asyncio.Event()
    graph, _ = _graph(monkeypatch, _Hangs(asked))
    await _stop(graph, asked, {"messages": [HumanMessage("Show me", id="u1")], "gen_ui_mode": mode})
    assert _marks(await _saved(graph)) == [None]


def test_the_controls_of_a_stopped_answer_reach_the_next_turn():
    block = {"message": "a1", "block": 0, "controls": [{"label": "MPG", "value": 31}], "shows": []}
    asked = HumanMessage("Gas?", id="u1", additional_kwargs=_MARK)
    stopped = AIMessage("Half an answer", id="a1")
    follow = HumanMessage("With what I set", id="u2")
    assert "MPG" in with_control_settings([asked, stopped, follow], [block])[2].content
    # The mark speaks for the answers to that question alone.
    other = HumanMessage("Plain?", id="u0")
    for thread in ([other, stopped, follow], [asked, other, stopped, follow]):
        assert with_control_settings(thread, [block]) == thread
