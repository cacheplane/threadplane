"""Application-owned replay. Replace with your existing planner and unbound writer."""

import json
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult

TURNS = json.loads((Path(__file__).resolve().parents[1] / "turns.json").read_text())


class Writer(BaseChatModel):
    turn: dict

    @property
    def _llm_type(self):
        return "packing-fixture"

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):
        prompt, *history = messages
        assert prompt.type == "system" and "answer-ui-v1" in prompt.text
        if plan := self.turn.get("plan"):
            assert prompt.text.startswith(f"Packing task: {plan['task']}\n")
        assert all(m.type != "system" for m in history)
        if "after" in self.turn:
            assert history[-2].text == TURNS[self.turn["after"]]["answer"]
        answer = self.turn["answer"]
        if tool := self.turn.get("tool"):
            call = history[-2].tool_calls[0]
            assert call["name"] == tool["name"] and call["args"] == tool["args"]
            assert isinstance(history[-1], ToolMessage) and history[-1].tool_call_id == call["id"]
            assert history[-1].text == tool["output"]
            answer = history[-1].text
        reply = AIMessage(content=answer, id=str(uuid4()))
        return ChatResult(generations=[ChatGeneration(message=reply)])


def provider_for(history):
    question = next(m.text for m in reversed(history) if m.type == "human")
    turn = next((t for t in TURNS if t["question"] == question), None)
    if turn is None:
        raise ValueError("Use a question from turns.json.")

    async def plan(schema):
        assert {"task", "answerUi"} <= schema["properties"].keys()
        return turn["plan"]

    def check(diagnostics):
        expected = turn["expected"]
        assert diagnostics["catalogVersion"] == 1 and len(diagnostics["digest"]) == 64
        assert diagnostics["instructionBytes"] > 0
        assert diagnostics["source"] == expected["source"]
        assert diagnostics["selectionCalls"] == 0
        assert list(diagnostics["capabilities"]) == expected["capabilities"]
        assert list(diagnostics["rejections"]) == expected.get("rejections", [])

    return SimpleNamespace(
        plan=plan if "plan" in turn else None, check=check, writer=Writer(turn=turn),
        pack=turn.get("tool", {}).get("args"),
    )
