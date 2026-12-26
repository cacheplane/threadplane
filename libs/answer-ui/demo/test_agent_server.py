"""Tests for agent_server.py, driven through the HTTP route with a scripted model.

They need ag-ui-langgraph, fastapi, httpx, pytest and threadplane-middleware:

    PYTHONPATH=packages/threadplane-middleware/src python -m pytest libs/answer-ui/demo
"""
import asyncio
import json
import logging
import sys
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI
from langchain_core.language_models.fake_chat_models import GenericFakeChatModel
from langchain_core.messages import AIMessage
from langgraph.checkpoint.memory import MemorySaver

sys.path.insert(0, str(Path(__file__).parent))
from agent_server import FAILED, mount_answers  # noqa: E402


class Model(GenericFakeChatModel):
    """Answers "Answer 1.", "Answer 2." and so on, and keeps what it was sent."""

    seen: list = []

    def _generate(self, messages, *args, **kwargs):
        self.seen.append(messages[1:])
        return super()._generate(messages, *args, **kwargs)


class Failing(GenericFakeChatModel):
    def _generate(self, *args, **kwargs):
        raise RuntimeError("401 at https://internal.example/v1 for key-abc")


def command(tmp_path: Path, body: str) -> str:
    """A stand-in for `answer-ui check-message -`."""
    path = tmp_path / "answer-ui"
    path.write_text(f"#!{sys.executable}\nimport sys\ntext = sys.stdin.read()\n{body}\n")
    path.chmod(0o755)
    return str(path)


def server(compiler: str, model=None) -> tuple[FastAPI, Model]:
    app = FastAPI()
    model = model or Model(
        messages=(AIMessage(content=f"Answer {n}.") for n in range(1, 9)), seen=[]
    )
    mount_answers(
        app, model=model, instructions="x", checkpointer=MemorySaver(), compiler=compiler
    )
    return app, model


def post(app: FastAPI, messages: list[dict]) -> list[dict]:
    async def send() -> str:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            response = await client.post("/answers", json={
                "threadId": "t", "runId": "r", "state": {}, "messages": messages,
                "tools": [], "context": [], "forwardedProps": {},
            })
            return response.text

    return [json.loads(line[5:]) for line in asyncio.run(send()).splitlines() if line]


def transcript(events: list[dict]) -> list[dict]:
    return [e for e in events if e["type"] == "MESSAGES_SNAPSHOT"][-1]["messages"]


def texts(messages: list[dict]) -> list[str]:
    return [m["content"] for m in messages]


def user(message_id: str, text: str) -> dict:
    return {"id": message_id, "role": "user", "content": text}


def test_edit_and_regenerate_replace_the_turn(tmp_path):
    app, _ = server(command(tmp_path, ""))
    first = transcript(post(app, [user("u1", "First")]))
    second = transcript(post(app, [*first, user("u2", "Second")]))
    assert texts(second) == ["First", "Answer 1.", "Second", "Answer 2."]

    again = transcript(post(app, second[:3]))
    assert texts(again) == ["First", "Answer 1.", "Second", "Answer 3."]

    edited = transcript(post(app, [*again[:2], user("u3", "Edited")]))
    assert texts(edited) == ["First", "Answer 1.", "Edited", "Answer 4."]


def test_a_stopped_answer_with_two_reasoning_parts_does_not_break_the_thread(tmp_path):
    app, model = server(command(tmp_path, ""))
    post(app, [
        user("u1", "First"),
        {"id": "rs_1", "role": "reasoning", "content": "part one"},
        {"id": "5706019a-3a3e-4a57-9d55-0c3a2b1f7e10", "role": "reasoning", "content": "part two"},
        {"id": "a1", "role": "assistant", "content": "Partial"},
        user("u2", "Second"),
    ])
    sent = model.seen[-1][1]
    assert sent.text == "Partial"
    assert [b["id"] for b in sent.content if b["type"] == "reasoning"] == ["rs_1"]


def test_a_refused_answer_is_logged_on_one_line_and_not_shown(tmp_path, caplog):
    app, _ = server(command(tmp_path, (
        "print('Block 1, line 8: Unknown JSX primitive nope', file=sys.stderr)\n"
        "print('Block 2, line 2: ' + 'x' * 500, file=sys.stderr)\n"
        "sys.exit(1)"
    )))
    with caplog.at_level(logging.INFO):
        events = post(app, [user("u1", "First")])
    assert events[-1]["type"] == "RUN_ERROR"
    assert events[-1]["message"] == FAILED
    assert "nope" not in json.dumps(events)
    [line] = [r.getMessage() for r in caplog.records if r.name == "agent_server"]
    assert line.startswith(
        "Refused an answer of 9 characters: Block 1, line 8: Unknown JSX primitive nope Block 2"
    )
    assert "\n" not in line
    assert len(line) < 260
    assert "Answer 1." not in caplog.text


def test_a_failed_model_call_shows_the_same_sentence(tmp_path, caplog):
    app, _ = server(command(tmp_path, ""), Failing(messages=iter(())))
    events = post(app, [user("u1", "First")])
    assert events[-1]["message"] == FAILED
    assert "internal.example" not in json.dumps(events)
    assert "internal.example" in caplog.text


def test_a_compiler_that_cannot_start_shows_the_same_sentence(tmp_path):
    compiler = command(tmp_path, "")
    app, _ = server(compiler)
    Path(compiler).unlink()
    events = post(app, [user("u1", "First")])
    assert events[-1]["message"] == FAILED
    assert str(tmp_path) not in json.dumps(events)


def test_a_missing_compiler_fails_when_the_route_is_mounted():
    with pytest.raises(RuntimeError, match="answer-ui-missing"):
        server("answer-ui-missing")
