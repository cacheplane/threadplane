"""One correction of an interactive block, inside the turn that asked for it.

The engine is the real one. The model is not: no test here makes a request.
"""

import asyncio
import json
import os
from types import SimpleNamespace

import pytest
from langchain_core.language_models.fake_chat_models import FakeListChatModel
from langchain_core.messages import AIMessage, HumanMessage
from langgraph.checkpoint.memory import InMemorySaver

import src.graph as graph_module
import src.answer_ui_correction as correction
from src.generative_ui import GENERATIVE_UI_FORMAT_KEY
from src.answer_ui_correction import correct_answer_ui_message, engine_command

# CI runs the smoke tests, in a job that has Node and the workspace.
pytestmark = pytest.mark.smoke

GOOD = "function Answer() {\n  return (\n    <stack>\n      <text>Hi</text>\n    </stack>\n  )\n}"
BAD = GOOD.replace("Hi", "{missing}")
FIXED = GOOD.replace("Hi", "Hello")


def answer(program: str) -> str:
    return (
        f"Two examples.\n\n```answer-ui-v1\n{GOOD}\n```\n\nAnd:\n\n"
        f"```answer-ui-v1\n{program}\n```\n\nEnd."
    )


def marked(content, **over) -> AIMessage:
    return AIMessage(
        content,
        id="a1",
        additional_kwargs={GENERATIVE_UI_FORMAT_KEY: "answer-ui", "citations": [{"id": "c"}]},
        response_metadata={"model_name": "m"},
        **over,
    )


@pytest.fixture
def engine(monkeypatch):
    if engine_command() is None:
        if os.environ.get("CI"):
            pytest.fail("CI must run this check: the engine needs Node and node_modules")
        pytest.skip("the engine needs Node and the workspace's node_modules")
    # The machine that runs the tests may be busy. The deadline has its own test.
    monkeypatch.setattr(correction, "CORRECTION_SECONDS", 120.0)


def asker(reply: str):
    asked: list[tuple[str, str]] = []

    async def ask(instructions: str, request: str) -> str:
        asked.append((instructions, request))
        return reply

    return ask, asked


async def test_the_refused_block_is_corrected_and_nothing_else_changes(engine):
    ask, asked = asker(FIXED)
    before = marked(answer(BAD))
    after = await correct_answer_ui_message(before, ask)
    assert after == before.model_copy(update={"content": answer(FIXED)})
    assert before.content == answer(BAD)
    [(instructions, request)] = asked
    assert "Output ONLY a complete plain JSX file" in instructions
    assert "Line 4: Unbound name missing" in request
    assert "Two examples." not in request and "Hi" not in request


async def test_the_text_part_of_a_responses_message_is_corrected(engine):
    reasoning = {"type": "reasoning", "summary": []}
    ask, _ = asker(FIXED)
    after = await correct_answer_ui_message(
        marked([reasoning, {"type": "text", "text": answer(BAD), "annotations": []}]), ask
    )
    assert after.content == [reasoning, {"type": "text", "text": answer(FIXED), "annotations": []}]


async def test_a_block_that_copies_the_former_tag_is_corrected(engine):
    def old(text: str) -> str:
        return text.replace("answer-ui-v1", "threadplane-ui-v1")

    ask, asked = asker(FIXED)
    after = await correct_answer_ui_message(marked(old(answer(BAD))), ask)
    assert after.content == old(answer(FIXED))
    assert len(asked) == 1


async def test_a_sound_answer_asks_no_model(engine):
    ask, asked = asker(FIXED)
    assert await correct_answer_ui_message(marked(answer(GOOD)), ask) is None
    assert asked == []


async def test_a_block_that_fails_when_it_first_runs_is_corrected(engine):
    fails = GOOD.replace("Hi", "{[2].find(n => n > 2).size}")
    ask, asked = asker(FIXED)
    after = await correct_answer_ui_message(marked(answer(fails)), ask)
    assert after.content == answer(FIXED)
    [(_, request)] = asked
    assert "Line 4: Failed when it first ran" in request


async def test_a_reply_that_is_refused_or_is_another_answer_leaves_the_answer(engine):
    other = "\n".join(f"      <text>{n}</text>" for n in range(4))
    for reply in (BAD, GOOD.replace("      <text>Hi</text>", other)):
        ask, asked = asker(reply)
        assert await correct_answer_ui_message(marked(answer(BAD)), ask) is None
        assert len(asked) == 1


async def test_only_an_answer_marked_by_this_graph_is_read(monkeypatch):
    monkeypatch.setattr(correction, "engine_command", lambda: pytest.fail("looked for the engine"))
    ask, asked = asker(FIXED)
    text = answer(BAD)
    call = [{"id": "t", "name": "search", "args": {}}]
    for message in (
        HumanMessage(text),
        AIMessage(text),
        marked("Only words."),
        marked(text, tool_calls=call),
        marked([{"type": "text", "text": text}, {"type": "text", "text": text}]),
    ):
        assert await correct_answer_ui_message(message, ask) is None
    assert asked == []


async def test_a_service_without_the_engine_leaves_the_answer(monkeypatch, tmp_path):
    ask, asked = asker(FIXED)
    # No Node.
    monkeypatch.setenv("PATH", str(tmp_path))
    assert engine_command() is None
    assert await correct_answer_ui_message(marked(answer(BAD)), ask) is None
    # Node, and this directory alone.
    monkeypatch.undo()
    monkeypatch.setattr(correction.shutil, "which", lambda _: "/usr/bin/node")
    monkeypatch.setattr(correction, "__file__", str(tmp_path / "src/answer_ui_correction.py"))
    monkeypatch.delenv("ANSWER_UI_CLI", raising=False)
    assert engine_command() is None
    # The variable names the packaged command, which has to be there.
    cli = tmp_path / "cli.js"
    monkeypatch.setenv("ANSWER_UI_CLI", str(cli))
    assert engine_command() is None
    assert await correct_answer_ui_message(marked(answer(BAD)), ask) is None
    cli.write_text("")
    assert engine_command() == ["/usr/bin/node", str(cli)]
    assert asked == []


async def test_a_slow_or_failing_step_leaves_the_answer(engine, monkeypatch):
    async def slow(*_):
        await asyncio.sleep(60)

    async def fails(*_):
        raise RuntimeError("no model")

    assert await correct_answer_ui_message(marked(answer(BAD)), fails) is None
    monkeypatch.setattr(correction, "_engine", lambda *_: {"request": {"instructions": "i", "input": "r"}})
    monkeypatch.setattr(correction, "CORRECTION_SECONDS", 0.1)
    assert await correct_answer_ui_message(marked(answer(BAD)), slow) is None
    monkeypatch.setattr(correction, "_engine", lambda *_: json.loads("not JSON"))
    assert await correct_answer_ui_message(marked(answer(BAD)), slow) is None


async def test_the_engine_gets_no_secrets(engine, monkeypatch):
    seen = {}
    run = correction.subprocess.run

    def record(*args, **kwargs):
        seen.update(kwargs["env"])
        return run(*args, **kwargs)

    monkeypatch.setenv("OPENAI_API_KEY", "secret")
    monkeypatch.setattr(correction.subprocess, "run", record)
    ask, _ = asker(FIXED)
    await correct_answer_ui_message(marked(answer(GOOD)), ask)
    assert set(seen) == {"PATH"}


def _graph(monkeypatch, correct):
    """The real graph, with a model that answers with a broken block."""
    made = []

    def model(**kwargs):
        made.append(kwargs)
        # Tools are bound by the generate node alone.
        if kwargs.get("streaming"):
            return FakeListChatModel(responses=[answer(BAD)])
        return correct(kwargs)

    threads = SimpleNamespace(get=lambda _: asyncio.sleep(0, {"metadata": {"title": "Set"}}))
    monkeypatch.setattr(graph_module, "ChatOpenAI", model)
    monkeypatch.setattr(graph_module, "bind_client_tools", lambda llm, *_: llm)
    monkeypatch.setattr(graph_module, "get_client", lambda **_: SimpleNamespace(threads=threads))
    return graph_module._compile_graph(checkpointer=InMemorySaver()), made


_INPUT = {"messages": [HumanMessage("Show me", id="u1")], "gen_ui_mode": "answer-ui"}
_CONFIG = {"configurable": {"thread_id": "t"}}


async def test_the_graph_replaces_the_answer_under_its_id_and_streams_no_draft(engine, monkeypatch):
    graph, made = _graph(
        monkeypatch, lambda kwargs: FakeListChatModel(responses=[FIXED], tags=kwargs["tags"])
    )
    streamed, states = "", []
    async for mode, event in graph.astream(_INPUT, _CONFIG, stream_mode=["messages", "values"]):
        if mode == "values":
            states.append(event["messages"])
        else:
            streamed += event[0].content
    # The person sees the answer arrive once, then the state that corrects it.
    # The states before the answer are the question and its mark.
    assert streamed == answer(BAD)
    assert states[2][1].content == answer(BAD)
    human, final = states[-1]
    assert human.id == "u1"
    assert final.content == answer(FIXED)
    assert final.id == states[2][1].id
    assert final.additional_kwargs[GENERATIVE_UI_FORMAT_KEY] == "answer-ui"
    # One answer and one correction, which is bounded and never retried.
    assert len(made) == 2
    assert made[1]["max_retries"] == 0 and made[1]["max_tokens"] <= 4000


async def test_a_run_stopped_during_the_correction_keeps_the_answer(engine, monkeypatch):
    asked = asyncio.Event()

    class Hangs:
        async def ainvoke(self, *_):
            asked.set()
            await asyncio.sleep(600)

    graph, _ = _graph(monkeypatch, lambda _: Hangs())
    run = asyncio.create_task(graph.ainvoke(_INPUT, _CONFIG))
    await asyncio.wait_for(asked.wait(), 120)
    run.cancel()
    with pytest.raises(asyncio.CancelledError):
        await run
    saved = (await graph.aget_state(_CONFIG)).values["messages"]
    assert [m.content for m in saved] == ["Show me", answer(BAD)]
