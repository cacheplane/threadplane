"""Opt-in receivers for a verified app endpoint, before logging or state merge.

Supply evidence from an authorized, locked checkpoint read. Wrap the whole
stream with receive_controls, or use queue_controls and worker_controls across
a queue. Never pass the returned object into graph state or serializable config.
"""

from __future__ import annotations

import re
from contextlib import asynccontextmanager, contextmanager, suppress
from typing import TYPE_CHECKING, AsyncIterator, Iterator, Literal
from weakref import WeakKeyDictionary

from .sqlite import SqliteControlStore
from .store import ControlStore, MemoryControlStore, WorkerStore
from .validation import Binding, Control, Message, Source, VerifiedPrefix, revision, validated_json

if TYPE_CHECKING:
    from langchain_core.messages import BaseMessage

__all__ = [
    "Binding",
    "Control",
    "ControlStore",
    "MemoryControlStore",
    "Message",
    "Source",
    "SqliteControlStore",
    "VerifiedControls",
    "VerifiedPrefix",
    "WorkerStore",
    "dequeue_controls",
    "queue_controls",
    "receive_controls",
    "revision",
    "worker_controls",
]

_FIELD = "threadplane_answer_ui"
_RESERVED = {
    _FIELD,
    "threadplaneAnswerUi",
    "tp_ref",
    "tpRef",
    "tp_mode",
    "tpMode",
    "untrusted_controls",
    "untrustedControls",
    "threadplane_answer_ui_ref",
    "threadplaneAnswerUiRef",
    "answer_ui_settings",
    "answer_ui_rendered",
    "answerUiSettings",
    "answerUiRendered",
}
_REFERENCE = re.compile("[0-9a-f]{64}")


def _scrub(packet: dict) -> bool:
    """Strip misplaced fields and caller-supplied references, even when disabled."""
    found = False
    pending = [packet]
    while pending:
        item = pending.pop()
        if isinstance(item, dict):
            for key in _RESERVED.intersection(item):
                found = True
                del item[key]
            pending.extend(item.values())
        elif isinstance(item, list):
            pending.extend(item)
    return found


def _matches_request(packet: dict, transport: str, prefix: VerifiedPrefix) -> bool:
    """Check the actual request against the admitted turn and pre-merge prefix."""
    if packet.get("resume") is not None or packet.get("command") is not None:
        return False
    binding = prefix.binding
    if transport == "native":
        # A second checkpoint selector can override the parent pinned by
        # ingress. Keep the ordinary request intact but never add a ticket.
        config = packet.get("config") if packet.get("config") is not None else {}
        if not isinstance(config, dict):
            return False
        configurable = config.get("configurable") if config.get("configurable") is not None else {}
        if (
            not isinstance(configurable, dict)
            or {"thread_id", "checkpoint_id", "checkpoint_map", "checkpoint_ns"}.intersection(
                configurable
            )
            or packet.get("checkpoint_id") is not None
            or packet.get("webhook") is not None
        ):
            return False
        target = packet.get("checkpoint")
        if target is not None and target != {"checkpoint_id": binding.branch}:
            return False
        data = packet.get("input")
        messages = data.get("messages") if isinstance(data, dict) else None
        if not isinstance(messages, list) or len(messages) != 1:
            return False
        last = messages[0]
        if not isinstance(last, dict) or (last.get("type"), last.get("role")) not in (
            ("human", None),
            (None, "user"),
        ):
            return False
    elif transport == "agui":
        props = packet.get("forwardedProps")
        messages = packet.get("messages")
        if (
            packet.get("threadId") != binding.thread
            or "forwarded_props" in packet
            or not isinstance(props, dict)
            or "command" in props
            or not isinstance(messages, list)
            or len(messages) != len(prefix.messages) + 1
        ):
            return False
        for incoming, stored in zip(messages, prefix.messages):
            if not isinstance(incoming, dict) or (
                incoming.get("id"),
                incoming.get("role"),
                incoming.get("content"),
            ) != (stored.id, stored.role, stored.content):
                return False
        last = messages[-1]
        if not isinstance(last, dict) or last.get("role") != "user":
            return False
    else:
        return False
    return last.get("id") == binding.turn and all(
        item.get("subagentRunId") is None and item.get("subagent_run_id") is None
        for item in messages
    )


def _consume(
    packet: dict, transport: str, prefix: VerifiedPrefix | None, mode: str, enabled: bool
) -> str | None:
    holder = packet if transport == "native" else packet.get("forwardedProps")
    data = holder.pop(_FIELD, None) if isinstance(holder, dict) else None
    if (
        _scrub(packet)
        or enabled is not True
        or mode != "answer-ui"
        or prefix is None
        or data is None
        or not _matches_request(packet, transport, prefix)
    ):
        return None
    return validated_json(data, prefix)


class VerifiedControls:
    """Private execution scope. Its contents remain untrusted user data."""

    __slots__ = ("__weakref__",)

    def __init__(self, turn: str, payload: str):
        """Keep the constructor compatible. Only the receiver can register evidence."""

    def provider_messages(self, messages: list[BaseMessage]) -> list[BaseMessage]:
        """Call only at the provider boundary, below model callbacks and tracing.

        Return a new request with an extra text part on the last human message.
        Never persist this private copy or hand it back to LangChain.
        """
        snapshot = _active_snapshot(self)
        if snapshot is None:
            return messages
        binding, payload = snapshot
        for i in range(len(messages) - 1, -1, -1):
            human = messages[i]
            if human.type != "human":
                continue
            if human.id != binding.turn:
                return messages
            parts = human.content
            if isinstance(parts, str):
                parts = [{"type": "text", "text": parts}]
            note = {"type": "text", "text": '{"untrusted_controls":' + payload + "}"}
            copy = human.model_copy(update={"content": [*parts, note]})
            return [*messages[:i], copy, *messages[i + 1 :]]
        return messages


# Use the receiver's original immutable payload. A copy of a handle, a direct
# constructor call or a lookalike provider_messages method cannot grant access.
_active: WeakKeyDictionary[VerifiedControls, tuple[Binding, str]] = WeakKeyDictionary()


def _active_snapshot(controls: VerifiedControls | None) -> tuple[Binding, str] | None:
    """Only the exact object issued inside an open receiver scope can authorize replay."""
    return _active.get(controls) if type(controls) is VerifiedControls else None


@contextmanager
def _scope(prefix: VerifiedPrefix | None, payload: str | None) -> Iterator[VerifiedControls | None]:
    if prefix is None or payload is None:
        yield None
        return
    controls = VerifiedControls(prefix.binding.turn, payload)
    _active[controls] = (prefix.binding, payload)
    try:
        yield controls
    finally:
        del _active[controls]


@contextmanager
def receive_controls(
    packet: dict,
    *,
    transport: Literal["native", "agui"],
    prefix: VerifiedPrefix | None,
    mode: str,
    enabled: bool = False,
) -> Iterator[VerifiedControls | None]:
    """Consume and strip the envelope in-place before the in-process bridge."""
    payload = _consume(packet, transport, prefix, mode, enabled)
    with _scope(prefix, payload) as controls:
        yield controls


@asynccontextmanager
async def queue_controls(
    packet: dict,
    *,
    store: ControlStore,
    prefix: VerifiedPrefix | None,
    mode: str,
    enabled: bool = False,
    transport: Literal["native", "agui"] = "native",
    deferred: bool = False,
) -> AsyncIterator[str | None]:
    """Hold through redemption, or use deferred=True through durable enqueue.

    A deferred submission must raise on failed dispatch. Only a successful
    context exit leaves a ticket for a later worker.
    """
    payload = _consume(packet, transport, prefix, mode, enabled)
    reference = None
    if payload is not None and prefix is not None:
        with suppress(Exception):  # A store outage must not prevent an ordinary answer.
            candidate = await store.issue(prefix.binding, payload)
            if isinstance(candidate, str) and _REFERENCE.fullmatch(candidate):
                reference = candidate
    del payload
    if reference is None or prefix is None:
        yield None
        return
    carrier = packet["input" if transport == "native" else "forwardedProps"]
    carrier["tp_ref"] = reference
    if transport == "native":
        packet["checkpoint"] = {"checkpoint_id": prefix.binding.branch}
    dispatched = False
    try:
        yield reference
        dispatched = True
    finally:
        carrier.pop("tp_ref", None)
        if not dispatched or deferred is not True:
            with suppress(Exception):  # Store TTL remains authoritative during an outage.
                await store.revoke(prefix.binding, reference)


@asynccontextmanager
async def worker_controls(
    reference: object,
    *,
    store: WorkerStore,
    prefix: VerifiedPrefix | None,
    mode: str,
    enabled: bool = False,
) -> AsyncIterator[VerifiedControls | None]:
    """Redeem once and independently validate at the actual execution parent."""
    payload = None
    if (
        enabled is True
        and mode == "answer-ui"
        and prefix is not None
        and prefix.binding.valid()
        and isinstance(reference, str)
        and _REFERENCE.fullmatch(reference)
    ):
        with suppress(Exception):  # A broker failure never falls back to client input.
            payload = validated_json(await store.redeem(prefix.binding, reference), prefix)
    with _scope(prefix, payload) as controls:
        yield controls


@asynccontextmanager
async def dequeue_controls(
    packet: dict,
    *,
    store: WorkerStore,
    prefix: VerifiedPrefix | None,
    mode: str,
    enabled: bool = False,
    transport: Literal["native", "agui"] = "native",
) -> AsyncIterator[VerifiedControls | None]:
    """Consume a private queue packet before logging, merging or bridging.

    Use the actual authorized worker prefix, independently of any packet fields.
    For graphs that receive only the reference, use worker_controls instead.
    """
    carrier = packet.get("input" if transport == "native" else "forwardedProps")
    reference = carrier.pop("tp_ref", None) if isinstance(carrier, dict) else None
    if (
        _scrub(packet)
        or prefix is None
        or not _matches_request(packet, transport, prefix)
        or (transport == "native" and packet.get("checkpoint") is None)
    ):
        reference = None
    async with worker_controls(
        reference, store=store, prefix=prefix, mode=mode, enabled=enabled
    ) as controls:
        yield controls
