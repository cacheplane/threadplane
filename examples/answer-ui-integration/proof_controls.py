"""Common Python worker adapter for the loopback proof, never for public ingress."""

import hashlib
import json
from dataclasses import replace
from pathlib import Path

from threadplane.middleware.answer_ui.receiver import (
    Binding,
    Control,
    Message,
    Source,
    VerifiedPrefix,
    revision,
)

SLIDER = (Path(__file__).parent / "slider.md").read_text().rstrip()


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
    return VerifiedPrefix(binding, messages, (branch,), sources)


def provider_digest(messages, controls):
    """Simulate a non-echoing provider. Inspect only the copied request."""
    if controls is None:
        return None
    private = controls.provider_messages(messages)
    envelope = json.loads(private[-1].content[-1]["text"])["untrusted_controls"]
    value = envelope["settings"][0]["controls"][0]["value"]
    if type(value) is not int or not 10_000_000 <= value <= 99_999_999:
        raise ValueError("Unexpected synthetic control")
    return hashlib.sha256(str(value).encode()).hexdigest()
