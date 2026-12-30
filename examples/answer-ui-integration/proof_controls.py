"""Common Python worker adapter for the loopback proof, never for public ingress."""

import json
import re
from dataclasses import replace
from pathlib import Path

from pydantic import BaseModel
from threadplane.middleware.answer_ui.receiver import (
    Binding,
    Control,
    Message,
    Source,
    VerifiedPrefix,
    revision,
)
from threadplane.middleware.langgraph import answer_ui_messages, create_answer_ui

HERE = Path(__file__).resolve().parent
SLIDER = (HERE / "slider.md").read_text().rstrip()
PANEL = json.loads(
    (HERE.parents[1] / "fixtures/generative-ui/answer-ui-trajectory.json").read_text()
)
CUBE = json.loads((HERE / "cube.json").read_text())
UI = create_answer_ui()


class Plan(BaseModel):
    subject: str


PLANNER = UI.extend_plan(Plan)


class BrokerClient:
    """The broker authenticates one per-worker secret and derives the scope."""

    def __init__(self, client):
        self.client = client

    async def redeem(self, binding, reference):
        response = await self.client.post(
            "/redeem",
            json={
                "thread": binding.thread,
                "turn": binding.turn,
                "branch": binding.branch,
                "ref": reference,
            },
        )
        if response.status_code == 200:
            return response.json()["controls"]
        return None


def committed_prefix(thread, turn, branch, stored):
    # The worker process and bearer token are dedicated to one synthetic
    # principal/deployment pair. The broker verifies the actual credentials.
    binding = Binding("fixture", "loopback", "scripted", thread, branch, turn)
    messages = tuple(
        Message(m.id, {"human": "user", "ai": "assistant"}[m.type], m.content) for m in stored
    )
    # The ingress requires the completed writer event. Independently match
    # the exact scripted answer and its authorized prompt at the real parent.
    sources = ()
    if (
        len(messages) >= 2
        and messages[-2].role == "user"
        and messages[-2].content == "Show slider"
        and messages[-1].role == "assistant"
        and messages[-1].content == SLIDER
    ):
        sources = (
            Source(
                replace(binding, turn=messages[-2].id),
                messages[-1].id,
                revision(SLIDER),
                {0: (Control("Samples", "number"),)},
            ),
        )
    elif (
        len(messages) == 4
        and [m.role for m in messages] == ["user", "assistant", "user", "assistant"]
        and messages[0].content == PANEL["initial"]
        and messages[1].content == PANEL["block"]
        and messages[2].content in {case["message"] for case in PANEL["cases"]}
        and messages[3].content == PANEL["acknowledgement"]
    ):
        # The latest committed checkpoint includes the original panel and
        # the subsequent acknowledgement. Only the first reply owns a block.
        sources = (
            Source(
                replace(binding, turn=messages[0].id),
                messages[1].id,
                revision(PANEL["block"]),
                {0: (Control("Panel width", "number"),)},
            ),
        )
    return VerifiedPrefix(binding, messages, (branch,), sources)


def writer_messages(messages):
    """Prepare before the model call without putting the plan in graph state."""
    if messages[0].content == CUBE["prompts"][0]:
        turn = len(messages) // 2
        parsed = PLANNER.parse(
            {
                "subject": "space",
                "answerUi": {"capabilities": CUBE["selections"][turn]},
            }
        )
        prepared = UI.prepare(selection=parsed.selection)
        assert prepared.diagnostics["source"] == "plan"
        assert prepared.capabilities == (("geometry",) if turn != 1 else ())
    elif messages[0].content == PANEL["initial"]:
        prepared = UI.prepare()
        assert prepared.diagnostics["source"] == "core"
    else:
        return messages
    assert prepared.diagnostics["selectionCalls"] == 0
    assert not prepared.diagnostics["rejections"]
    request = answer_ui_messages(messages=messages, prepared=prepared)
    assert request[0].type == "system" and request[0].content == prepared.instructions
    assert request[1:] == messages
    return request


def _private_envelope(messages, controls):
    private = controls.provider_messages(messages)
    assert private[:-1] == messages[:-1]
    prompt, note = private[-1].content
    assert prompt == {"type": "text", "text": messages[-1].content}
    assert note["type"] == "text"
    return json.loads(note["text"])["untrusted_controls"]


def _panel_answer(messages, controls):
    turn = len(messages) // 2 - 1
    if turn == 0:
        assert controls is None
        return PANEL["block"], None
    assert messages[2].content == PANEL["block"]
    middle = messages[3].content
    assert middle in {case["message"] for case in PANEL["cases"]}
    if turn == 1:
        assert controls is None
        return PANEL["acknowledgement"], None
    assert turn == 2 and messages[4].content == PANEL["acknowledgement"]
    assert messages[5].content == PANEL["question"] and controls is not None
    envelope = _private_envelope(messages, controls)
    assert "rendered" not in envelope
    (block,) = envelope["settings"]
    assert block["message"] == messages[2].id and block["block"] == 0
    (control,) = block["controls"]
    width, since = control["value"], control["saidSince"]
    assert control["label"] == "Panel width" and width == 731 and since in (0, 1)
    # Resolve precedence from the actual provider request. A later neutral
    # message keeps the slider value. The fixture's expected total stays out.
    typed = re.fullmatch(r"Use (\d+) px per panel\.", middle)
    latest = int(typed[1]) if typed and since else width
    return str(3 * latest), revision(str(width))


def scripted_answer(messages, controls):
    """Verify the actual provider input below callbacks, then return a scripted reply."""
    if messages[0].type == "system":
        assert len(messages) in (2, 4, 6)
        assert all(m.type == "human" for m in messages[1::2])
        assert all(m.type == "ai" for m in messages[2::2])
        assert messages[0].content.startswith("Respond in Markdown.")
        if messages[1].content == PANEL["initial"]:
            return _panel_answer(messages, controls)
        assert controls is None
        turn = len(messages) // 2 - 1
        assert [m.content for m in messages[1::2]] == CUBE["prompts"][: turn + 1]
        assert [m.content for m in messages[2::2]] == CUBE["replies"][:turn]
        assert ("slice: {offset?:N}" in messages[0].content) == (turn != 1)
        if turn >= 1:
            assert "2.25" in messages[3].content and CUBE["replies"][1] == "3"
        return CUBE["replies"][turn], None
    if controls is None:
        return (SLIDER if messages[-1].content == "Show slider" else "Plain."), None
    envelope = _private_envelope(messages, controls)
    value = envelope["settings"][0]["controls"][0]["value"]
    if type(value) is not int or not 10_000_000 <= value <= 99_999_999:
        raise ValueError("Unexpected synthetic control")
    return "Applied.", revision(str(value))
