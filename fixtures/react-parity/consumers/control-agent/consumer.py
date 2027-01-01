"""Exercise the installed wheel and the npm CLI below a real receiver."""

import asyncio
import json
import subprocess
import sys
from copy import deepcopy
from dataclasses import replace
from importlib.metadata import distribution
from pathlib import Path
from typing import Literal

from langchain_core.messages import AIMessage, HumanMessage
from pydantic import BaseModel, Field
from threadplane.middleware.answer_ui.receiver import (
    Binding, Control, Message, Source, VerifiedPrefix, receive_controls, revision,
)
from threadplane.middleware.langgraph import create_answer_ui, create_control_agent


class Plan(BaseModel, extra="forbid"):
    operation: Literal["count"] = Field(alias="task")


def replay(previous, claim):
    result = subprocess.run(
        ["answer-ui", "replay-controls", "-"],
        input=json.dumps({"previous": previous, "claim": claim}),
        capture_output=True, encoding="utf-8", check=True, timeout=5,
    )
    return json.loads(result.stdout)


async def main():
    package = distribution("threadplane-middleware")
    assert Path(package.locate_file("")).resolve().is_relative_to(Path(sys.prefix).resolve())
    assert json.loads(package.read_text("direct_url.json"))["url"].endswith(".whl")

    first = Message("first", "user", "Show me pairs.")
    previous = {"id": "answer", "content": Path("slider.md").read_text()}
    question = {"id": "next", "content": "How many pairs now?"}
    messages = [AIMessage(**previous), HumanMessage(**question)]
    original = deepcopy(messages)
    binding = Binding("user", "app", "host", "one", "head", question["id"])
    source = {"message": previous["id"], "revision": revision(previous["content"])}
    prefix = VerifiedPrefix(
        binding, (first, Message(role="assistant", **previous)), (binding.branch,),
        (Source(replace(binding, turn=first.id), **source, blocks={0: (Control("Samples", "number"),)}),),
    )

    def claim(value):
        return {**source, "block": 0, "controls": [{"label": "Samples", "value": value}]}

    packet = {
        "input": {"messages": [{**question, "role": "user"}]},
        "threadplane_answer_ui": {
            "version": 1, "settings": [claim(27)],
            "rendered": {**source, "changed": True, "controls": ["number"]},
        },
    }
    readings = replay(previous, claim(27))
    assert readings["controls"][0]["value"] == 27
    assert readings["outputs"] == [{"label": "Pairs", "value": "54"}]
    assert replay(previous, claim(-1)) is None

    ui = create_answer_ui(strict=True, allowed_capabilities=["quantities"])
    answer = create_control_agent(ui=ui, planner=ui.extend_plan(Plan), replay=replay)
    calls = []

    def check_input(request):
        first, last = request[-1].content
        assert first == {"type": "text", "text": question["content"]}
        assert json.loads(last["text"]) == {"untrusted_controls": readings}

    async def plan(request, schema):
        calls.append("plan")
        check_input(request)
        assert schema["required"] == ["task", "benefit", "answerUi"]
        return {
            "task": "count", "answerUi": {"capabilities": ["quantities"]},
            "benefit": {"action": "direct", "change": None, "observe": None},
        }

    async def write(request, business, diagnostics):
        calls.append("write")
        check_input(request)
        assert "Answer directly" in request[0].text
        assert diagnostics["capabilities"] == ("quantities",)
        assert diagnostics["selectionCalls"] == 0
        assert business.operation == "count"
        return {"text": "54 pairs"}

    with receive_controls(packet, enabled=True, transport="native", mode="answer-ui", prefix=prefix) as controls:
        reply = await answer(messages=messages, controls=controls, plan=plan, write=write)
    assert calls == ["plan", "write"]
    assert messages == original
    assert "threadplane_answer_ui" not in packet
    print(json.dumps({"reply": reply, "readings": readings, "digest": ui.prepare().diagnostics["digest"]}))


asyncio.run(main())
