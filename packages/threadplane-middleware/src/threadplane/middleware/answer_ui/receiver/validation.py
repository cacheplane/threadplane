"""The application supplies authenticated, committed history and writer evidence."""

from __future__ import annotations

import hashlib
import json
import math
import re
from dataclasses import dataclass
from typing import Literal, Mapping

MAX_BYTES = 8192
_MAX_INTEGER = 2**53 - 1
_INVALID = re.compile(r"[\x00-\x1f\x7f-\x9f\ud800-\udfff]")


@dataclass(frozen=True, slots=True)
class Binding:
    """All six fields come from the trusted host, including worker identity."""

    principal: str
    deployment: str
    worker: str
    thread: str
    branch: str  # exact checkpoint, not a display name
    turn: str  # the admitted user's message ID in this execution

    def valid(self) -> bool:
        return all(
            _text(field, 256)
            for field in (
                self.principal,
                self.deployment,
                self.worker,
                self.thread,
                self.branch,
                self.turn,
            )
        )


@dataclass(frozen=True, slots=True, repr=False)
class Message:
    """One committed root message before merging any caller input."""

    id: str
    role: Literal["user", "assistant"]
    content: str


@dataclass(frozen=True, slots=True)
class Control:
    """One eligible, authored control. Choices have a fixed set of options."""

    label: str
    kind: Literal["number", "toggle", "choice", "action", "drag", "scrub"]
    options: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class Source:
    """Record from a completed writer, scoped to its output checkpoint."""

    binding: Binding
    message: str
    revision: str
    blocks: Mapping[int, tuple[Control, ...]]


@dataclass(frozen=True, slots=True)
class VerifiedPrefix:
    """Host-owned history at the effective parent, with root-to-parent lineage.

    Only include successful, public writer results and their eligible blocks.
    Exclude unfinished runs, child messages and any block with private inputs.
    Never infer this evidence from an incoming transcript or client metadata.
    """

    binding: Binding
    messages: tuple[Message, ...]
    ancestry: tuple[str, ...]
    sources: tuple[Source, ...]


def revision(markdown: str) -> str:
    """Hash the exact final Markdown without normalization."""
    return hashlib.sha256(markdown.encode("utf-8")).hexdigest()


def _text(value: object, limit: int = 160) -> bool:
    return (
        type(value) is str
        and 0 < len(value) <= limit
        and bool(value.strip())
        and not _INVALID.search(value)
        and len(value.encode("utf-16-le")) <= 2 * limit
    )


def _index(value: object) -> bool:
    return type(value) is int and 0 <= value <= _MAX_INTEGER


def _matches(control: Control, value: object) -> bool:
    if control.kind == "number":
        return type(value) in (float, int) and math.isfinite(value)
    if control.kind == "toggle":
        return type(value) is bool
    return control.kind == "choice" and _text(value) and value in control.options


def _eligible(prefix: VerifiedPrefix) -> dict[str, tuple[Source, int]]:
    """Join authenticated writer evidence with the exact active parent history."""
    active = prefix.binding
    if (
        not active.valid()
        or not prefix.ancestry
        or prefix.ancestry[-1] != active.branch
        or len(set(prefix.ancestry)) != len(prefix.ancestry)
    ):
        return {}
    messages = {}
    users = 0
    prompt = None
    for message in prefix.messages:
        if (
            not _text(message.id, 256)
            or message.id in messages
            or message.id == active.turn
            or type(message.content) is not str
        ):
            return {}
        if message.role == "user":
            users += 1
            prompt = message.id
        elif message.role != "assistant":
            return {}
        messages[message.id] = (message, prompt, users)

    eligible = {}
    for source in prefix.sources:
        origin = source.binding
        if (
            not origin.valid()
            or origin.principal != active.principal
            or origin.thread != active.thread
            or origin.deployment != active.deployment
            or origin.worker != active.worker
            or origin.branch not in prefix.ancestry
            or source.message not in messages
        ):
            continue
        message, prompt, at = messages[source.message]
        if (
            source.message in eligible
            or prompt != origin.turn
            or message.role != "assistant"
            or not message.content
            or revision(message.content) != source.revision
        ):
            return {}
        eligible[source.message] = (source, users - at)
    return eligible


def _valid_block(block: dict, source: Source, age: int) -> bool:
    controls = block["controls"]
    if (
        set(block) != {"message", "revision", "block", "controls"}
        or block["revision"] != source.revision
        or not _index(block["block"])
        or type(controls) is not list
        or not 1 <= len(controls) <= 24
    ):
        return False
    authored = source.blocks.get(block["block"], ())
    by_label = {item.label: item for item in authored}
    if len(by_label) != len(authored):
        return False
    for item in controls:
        if type(item) is not dict or set(item) - {"label", "value", "saidSince"}:
            return False
        label = item["label"]
        since = item.get("saidSince", 0)
        if not _text(label) or not _index(since) or since > age:
            return False
        control = by_label.pop(label, None)
        if control is None or not _matches(control, item["value"]):
            return False
    return True


def _valid_rendered(rendered: dict, source: Source, previous: Message) -> bool:
    if (
        type(rendered) is not dict
        or set(rendered) != {"message", "revision", "controls", "changed"}
        or rendered["message"] != previous.id
        or rendered["revision"] != source.revision
        or type(rendered["changed"]) is not bool
    ):
        return False
    kinds = rendered["controls"]
    authored = {c.kind for block in source.blocks.values() for c in block}
    return (
        type(kinds) is list
        and 1 <= len(kinds) <= 6
        and len(kinds) == len(set(kinds))
        and set(kinds)
        <= authored.intersection({"number", "toggle", "choice", "action", "drag", "scrub"})
    )


def validated_json(data: object, prefix: VerifiedPrefix) -> str | None:
    """Return an immutable bounded copy or decline the entire snapshot."""
    if (
        type(data) is not dict
        or set(data) - {"version", "settings", "rendered"}
        or type(data.get("version")) is not int
        or data["version"] != 1
        or type(data.get("settings")) is not list
        or len(data["settings"]) > 8
        or (not data["settings"] and "rendered" not in data)
    ):
        return None
    try:
        eligible = _eligible(prefix)
        if "rendered" in data:
            previous = prefix.messages[-1]
            source, _ = eligible[previous.id]
            if not _valid_rendered(data["rendered"], source, previous):
                return None
        seen = set()
        for block in data["settings"]:
            if type(block) is not dict:
                return None
            key = (block["message"], block["block"])
            source, age = eligible[block["message"]]
            if key in seen or not _valid_block(block, source, age):
                return None
            seen.add(key)
        text = json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        return text if len(text.encode("utf-8")) <= MAX_BYTES else None
    except (KeyError, TypeError, ValueError, IndexError, OverflowError):
        # Missing, malformed or ambiguous evidence is never a run failure.
        return None
