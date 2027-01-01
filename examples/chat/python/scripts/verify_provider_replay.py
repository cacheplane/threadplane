"""Exercise the graph from verify-providers.ts, including the actual streaming clients."""

import asyncio
import json
import os
import sys
from dataclasses import replace
from functools import partial
from typing import Literal
from unittest.mock import patch
from urllib.parse import urlparse

from langchain_core.callbacks import BaseCallbackHandler
from langchain_core.messages import AIMessageChunk, HumanMessage, ToolMessage
from pydantic import BaseModel
from threadplane.middleware.answer_ui.receiver import (
    Binding,
    Control,
    Message,
    Source,
    VerifiedPrefix,
    receive_controls,
    revision,
)
from threadplane.middleware.langgraph import create_answer_ui, create_control_agent

from src import graph as chat
from src.generative_ui import marked_answer_ui


def local_only(event, args):
    if event == "socket.connect" and args[1][0] not in {"127.0.0.1", "::1"}:
        raise RuntimeError("Provider replay must stay on loopback")


class PublicCallback(BaseCallbackHandler):
    """Observe the real LangChain boundary on the one control-bearing request."""

    raise_error = True
    calls = 0

    def on_chat_model_start(self, serialized, messages, **kwargs):
        self.calls += 1
        assert messages[0][-1].content == "At that distance, what is the fuel cost?"
        assert "untrusted_controls" not in repr((serialized, messages, kwargs))


async def follow_up(history):
    initial, answer = history
    question = "At that distance, what is the fuel cost?"
    label = "Trip distance (miles)"
    assert f'label="{label}"' in answer.text.split("```answer-ui-v1")[1]
    # The completed, marked writer response is the fixture's committed parent.
    turn = Binding("demo", "local", "worker", "trip", "after-answer", "follow-up")
    origin = replace(turn, turn=initial.id)
    source = Source(origin, answer.id, revision(answer.text), {0: (Control(label, "number"),)})
    prefix = VerifiedPrefix(
        turn,
        (
            Message(initial.id, "user", str(initial.text)),
            Message(answer.id, "assistant", str(answer.text)),
        ),
        (turn.branch,),
        (source,),
    )
    envelope = {
        "version": 1,
        "settings": [
            {
                "message": answer.id,
                "revision": source.revision,
                "block": 0,
                "controls": [{"label": label, "value": 450, "saidSince": 0}],
            }
        ],
    }
    packet = {
        "input": {"messages": [{"type": "human", "id": turn.turn, "content": question}]},
        "threadplane_answer_ui": envelope,
    }
    callback = PublicCallback()
    with receive_controls(
        packet, transport="native", prefix=prefix, mode="answer-ui", enabled=True
    ) as controls:
        assert controls is not None and "threadplane_answer_ui" not in packet
        user = HumanMessage(**packet["input"]["messages"][0])
        provider = chat.ChatAnthropic if chat.chat_provider() == "anthropic" else chat.ChatOpenAI
        serialize = provider._get_request_payload

        # Replay only. Both locked clients serialize their request here, after
        # LangChain callbacks. Only the serializer sees a copy with the note.
        def payload(model, input_, **kwargs):
            private = controls.provider_messages(input_)
            prompt, note = private[-1].content
            assert prompt == {"type": "text", "text": question}
            assert json.loads(note["text"]) == {"untrusted_controls": envelope}
            return serialize(model, private, **kwargs)

        with patch.object(provider, "_get_request_payload", payload):
            result = await chat.graph.ainvoke(
                {"messages": [*history, user], "gen_ui_mode": "answer-ui"},
                config={"callbacks": [callback]},
            )
    assert callback.calls == 1
    original = [user]
    assert controls.provider_messages(original) is original
    assert [m.content for m in result["messages"][:-1]] == [
        initial.content,
        answer.content,
        question,
    ]
    assert "untrusted_controls" not in repr(result)
    assert marked_answer_ui(result["messages"][-1])
    assert result["messages"][-1].text == "$60."


async def calculators():
    initial = HumanMessage("Give me two quick road trip calculators: fuel cost and drive time.")
    state = {"messages": [initial], "gen_ui_mode": "answer-ui"}
    streamed = []
    async for kind, data in chat.graph.astream(state, stream_mode=["messages", "values"]):
        if kind == "messages" and isinstance(data[0], AIMessageChunk):
            streamed.append(data[0].text)
        if kind == "values":
            history = data["messages"]
    answer = history[-1]
    assert marked_answer_ui(answer)
    assert answer.text.count("```answer-ui-v1") == 2
    assert "".join(streamed) == answer.text

    await follow_up(history)


async def search(mode):
    result = await chat.graph.ainvoke(
        {
            "messages": [HumanMessage("cite your sources on angular signals")],
            "gen_ui_mode": mode,
        }
    )
    call, tool, reply = result["messages"][-3:]
    assert isinstance(tool, ToolMessage) and tool.name == "search_documents"
    assert tool.tool_call_id == call.tool_calls[0]["id"]
    assert "ng-signals-overview" in reply.text and reply.additional_kwargs["citations"]
    assert marked_answer_ui(reply) == (mode == "answer-ui")


class Plan(BaseModel):
    subject: Literal["cube"]


async def planned_answers():
    """One structured planning request and one existing writer call per case."""
    ui = create_answer_ui()
    extension = ui.extend_plan(Plan)
    name = chat.anthropic_model() if chat.chat_provider() == "anthropic" else "gpt-6.2-sol"
    model = chat.chat_model(model=name)
    respond = create_control_agent(ui=ui, planner=extension)
    for valid, task, question in (
        (True, "show a cube section", "Show a cube section."),
        (False, "count the faces of a cube", "How many faces does a cube have? Just the number."),
    ):
        # Only ordinary messages are passed to the traced fixture clients.
        async def plan(inputs, schema):
            assert inputs[-1].text == question
            planner = model.with_structured_output(schema, method="function_calling")
            return await planner.ainvoke([inputs[0], HumanMessage(f"Plan how to {task}.")])

        async def write(inputs, business, diagnostics):
            assert business.subject == "cube"
            assert diagnostics["selectionCalls"] == 0
            assert diagnostics["source"] == ("plan" if valid else "core")
            assert diagnostics["capabilities"] == (("geometry",) if valid else ())
            assert diagnostics["rejections"] == (() if valid else ("malformed",))
            assert ("Include a working example" in inputs[0].text) == valid
            return await model.ainvoke(inputs)

        reply = await respond(messages=[HumanMessage(question)], plan=plan, write=write)
        assert not reply.tool_calls
        if valid:
            assert reply.text.startswith("```answer-ui-v1") and "<slice offset={1.5}" in reply.text
        else:
            assert reply.text == "6"


async def replay():
    if os.getenv("AIMOCK_MODE", "replay") != "replay":
        raise RuntimeError("Provider verification requires fixture replay")
    for key in ("OPENAI_BASE_URL", "ANTHROPIC_BASE_URL"):
        if urlparse(os.environ[key]).hostname not in ("127.0.0.1", "localhost", "::1"):
            raise RuntimeError("Use the local aimock runner")
    sys.addaudithook(local_only)
    prepared = create_answer_ui().prepare()
    assert prepared.diagnostics["source"] == "core" and prepared.diagnostics["selectionCalls"] == 0
    with patch.object(chat, "chat_model", partial(chat.chat_model, max_retries=0)):
        if sys.argv[1:] == ["--plans"]:
            await planned_answers()
            await search("answer-ui")
        elif not sys.argv[1:]:
            await calculators()
            await search("markdown")
        else:
            raise ValueError("Unknown replay lane")


if __name__ == "__main__":
    asyncio.run(replay())
