"""Only synthetic values. No credentials, network, provider, or tracing."""

import asyncio
import json
import pickle
from copy import copy, deepcopy
from dataclasses import replace

import pytest
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from threadplane.middleware.answer_ui.receiver import (
    Binding,
    Control,
    MemoryControlStore,
    Message,
    Source,
    VerifiedControls,
    VerifiedPrefix,
    queue_controls,
    receive_controls,
    revision,
    worker_controls,
)


BINDING = Binding("alice", "dev", "worker", "thread", "head", "next")
SOURCE = Source(
    replace(BINDING, turn="first"),
    "answer",
    revision("width\n"),
    {
        0: (
            Control("Width", "number"),
            Control("On", "toggle"),
            Control("Unit", "choice", ("cm", "in")),
        )
    },
)
PREFIX = VerifiedPrefix(
    BINDING,
    (Message("first", "user", "Show"), Message("answer", "assistant", "width\n")),
    ("head",),
    (SOURCE,),
)
OPTIONS = dict(prefix=PREFIX, mode="answer-ui", enabled=True)
PRIVATE = "threadplane_answer_ui"


def snapshot():
    source = {"message": "answer", "revision": SOURCE.revision}
    return {
        "version": 1,
        "rendered": {**source, "changed": True, "controls": ["number", "toggle", "choice"]},
        "settings": [
            {
                **source,
                "block": 0,
                "controls": [
                    {"label": "Width", "value": 731, "saidSince": 0},
                    {"label": "On", "value": True},
                    {"label": "Unit", "value": "cm"},
                ],
            }
        ],
    }


def agui():
    return {
        "threadId": "thread",
        "forwardedProps": {PRIVATE: snapshot(), "ordinary": "keep"},
        "state": {"app": 1},
        "messages": [
            {"id": "first", "role": "user", "content": "Show"},
            {"id": "answer", "role": "assistant", "content": "width\n"},
            {"id": "next", "role": "user", "content": "Use"},
        ],
    }


def native():
    return {
        PRIVATE: snapshot(),
        "config": {"configurable": {"app": 1}},
        "input": {"messages": [{"id": "next", "type": "human", "content": "Use"}]},
    }


def test_private_provider_copy_and_expired_scope():
    packet = agui()
    original = packet["forwardedProps"][PRIVATE]
    messages = [
        HumanMessage(id="next", content=[{"type": "text", "text": "Use"}]),
        AIMessage(id="tool", content="", tool_calls=[{"name": "load", "id": "t", "args": {}}]),
        ToolMessage(content="done", tool_call_id="t"),
    ]
    with receive_controls(packet, transport="agui", **OPTIONS) as controls:
        assert packet["forwardedProps"] == {"ordinary": "keep"}
        assert packet["state"] == {"app": 1}
        assert '"value":731' not in repr(controls)
        original["settings"][0]["controls"].clear()
        request = controls.provider_messages(messages)
        assert request[1:] == messages[1:]
        assert request[0].content[:-1] == messages[0].content
        assert json.loads(request[0].content[-1]["text"]) == {"untrusted_controls": snapshot()}
        assert "731" not in repr(messages)
        other = [HumanMessage(id="other", content="Other")]
        assert controls.provider_messages(other) is other
    assert controls.provider_messages(messages) is messages


def test_only_the_live_receiver_handle_can_append_controls():
    messages = [HumanMessage(id="next", content="Use")]
    with receive_controls(native(), transport="native", **OPTIONS) as live:
        forged = VerifiedControls("next", json.dumps(snapshot()))
        others = [copy(live), deepcopy(live), forged]
        assert "731" in live.provider_messages(messages)[0].text
        for handle in others:
            assert handle.provider_messages(messages) is messages
        assert b"731" not in pickle.dumps(live)
    for handle in [live, *others]:
        assert handle.provider_messages(messages) is messages


@pytest.mark.parametrize(
    "patch",
    [
        {},
        {"enabled": False},
        {"enabled": 1},
        {"mode": "markdown"},
        {"prefix": None},
        {"prefix": replace(PREFIX, ancestry=("sibling",))},
        {"prefix": replace(PREFIX, binding=replace(BINDING, principal=""))},
        {"prefix": replace(PREFIX, binding=replace(BINDING, thread="other"))},
        {"prefix": replace(PREFIX, binding=replace(BINDING, deployment="other"))},
        {"prefix": replace(PREFIX, binding=replace(BINDING, worker="other"))},
        {"prefix": replace(PREFIX, binding=replace(BINDING, turn="other"))},
        {
            "prefix": replace(
                PREFIX,
                sources=(replace(SOURCE, binding=replace(SOURCE.binding, branch="sibling")),),
            )
        },
        {"prefix": replace(PREFIX, sources=(SOURCE, SOURCE))},
        {"prefix": replace(PREFIX, sources=())},
        {
            "prefix": replace(
                PREFIX, messages=(PREFIX.messages[0], Message("answer", "assistant", "width"))
            )
        },
    ],
)
def test_unverified_and_default_off_always_strip(patch):
    packet = agui()
    options = {**OPTIONS, **patch} if patch else {"prefix": PREFIX, "mode": "answer-ui"}
    with receive_controls(packet, transport="agui", **options) as controls:
        assert controls is None
        assert "731" not in repr(packet)


@pytest.mark.parametrize(
    "tamper",
    [
        lambda p: p["messages"][1].update(content="forged"),
        lambda p: p["messages"][0].update(subagentRunId="child"),
        lambda p: p["messages"].pop(1),
        lambda p: p.update(resume=[{"value": "yes"}]),
        lambda p: p.update(resume=False),
        lambda p: p["forwardedProps"].update(command={"resume": False}),
        lambda p: p.update(forwarded_props={PRIVATE: snapshot()}),
        lambda p: p["state"].update(tp_ref="forged"),
        lambda p: p["state"].update(nested={"threadplaneAnswerUi": snapshot()}),
        lambda p: p["state"].update(answer_ui_settings=[731]),
        lambda p: p["forwardedProps"].update(answer_ui_rendered={"marker": 731}),
    ],
)
def test_no_controls_for_forged_history_continuations_or_reserved_aliases(tamper):
    packet = agui()
    tamper(packet)
    with receive_controls(packet, transport="agui", **OPTIONS) as controls:
        assert controls is None
        assert "731" not in repr(packet) and "tp_ref" not in repr(packet)


@pytest.mark.parametrize(
    "change",
    [
        lambda e, b, c: e.update(version=True),
        lambda e, b, c: e.update(version=2),
        lambda e, b, c: e.update(extra=True),
        lambda e, b, c: e.update(rendered=None),
        lambda e, b, c: e["rendered"].update(revision=revision("width")),
        lambda e, b, c: e["rendered"].update(controls=["text"]),
        lambda e, b, c: e["rendered"].update(changed=1),
        lambda e, b, c: e["settings"].append(b),
        lambda e, b, c: b.update(block=True),
        lambda e, b, c: b.update(block=1),
        lambda e, b, c: b.update(shows=["not public"]),
        lambda e, b, c: b.update(revision=revision("width")),
        lambda e, b, c: b.update(controls=[]),
        lambda e, b, c: b["controls"].append(c),
        lambda e, b, c: c.update(saidSince=-1),
        lambda e, b, c: c.update(saidSince=1),
        lambda e, b, c: c.update(saidSince=0.0),
        lambda e, b, c: c.update(label="Unknown"),
        lambda e, b, c: c.update(value=False),
        lambda e, b, c: c.update(value=float("nan")),
        lambda e, b, c: c.update(value="free text"),
        lambda e, b, c: b["controls"][1].update(value=1),
        lambda e, b, c: b["controls"][2].update(value="free text"),
        lambda e, b, c: b["controls"][2].update(value="\ud800"),
    ],
)
def test_strict_wire_format(change):
    packet = native()
    envelope = packet[PRIVATE]
    block = envelope["settings"][0]
    change(envelope, block, block["controls"][0])
    with receive_controls(packet, transport="native", **OPTIONS) as controls:
        assert controls is None
        assert PRIVATE not in packet


def test_rendered_only_or_older_used_settings_but_no_stale_rendered():
    packet = native()
    packet[PRIVATE]["settings"] = []
    with receive_controls(packet, transport="native", **OPTIONS) as controls:
        assert controls
    prefix = replace(
        PREFIX,
        messages=(
            *PREFIX.messages,
            Message("later", "user", "again"),
            Message("second", "assistant", "text"),
        ),
        binding=replace(BINDING, branch="later"),
        ancestry=("head", "later"),
    )
    with receive_controls(
        native(), transport="native", prefix=prefix, mode="answer-ui", enabled=True
    ) as c:
        assert c is None
    packet = native()
    packet[PRIVATE].pop("rendered")
    packet[PRIVATE]["settings"][0]["controls"][0]["saidSince"] = 1
    with receive_controls(
        packet, transport="native", prefix=prefix, mode="answer-ui", enabled=True
    ) as c:
        assert c


def test_limits_even_when_source_allows_more():
    for size, count, ok in [(80, 1, True), (81, 1, False), (80, 24, False), (3, 25, False)]:
        labels = ["🎛" * (size - 1) + str(i).zfill(2) for i in range(count)]
        source = replace(SOURCE, blocks={0: tuple(Control(label, "number") for label in labels)})
        packet = native()
        packet[PRIVATE].pop("rendered")
        packet[PRIVATE]["settings"][0]["controls"] = [
            {"label": label, "value": 2} for label in labels
        ]
        with receive_controls(
            packet,
            transport="native",
            prefix=replace(PREFIX, sources=(source,)),
            mode="answer-ui",
            enabled=True,
        ) as c:
            assert bool(c) == ok


def test_display_only_kinds_cannot_send_values():
    source = replace(SOURCE, blocks={0: (Control("View", "drag"),)})
    options = {**OPTIONS, "prefix": replace(PREFIX, sources=(source,))}
    for settings in (
        [],
        [
            {
                "message": "answer",
                "revision": SOURCE.revision,
                "block": 0,
                "controls": [{"label": "View", "value": "typed"}],
            }
        ],
    ):
        packet = native()
        packet[PRIVATE]["rendered"]["controls"] = ["drag"]
        packet[PRIVATE]["settings"] = settings
        with receive_controls(packet, transport="native", **options) as controls:
            assert bool(controls) == (not settings)


def test_queue_and_authenticated_worker():
    async def run():
        now = [1.0]
        store = MemoryControlStore(capacity=1, clock=lambda: now[0])
        packet = native()
        async with queue_controls(packet, store=store, **OPTIONS) as ref:
            assert ref and len(ref) == 64
            # A random hexadecimal reference can itself contain the digits 731.
            assert "731" not in repr(packet).replace(ref, "")
            assert packet["input"]["tp_ref"] == ref
            assert packet["checkpoint"] == {"checkpoint_id": "head"}
            assert packet["config"]["configurable"] == {"app": 1}
            async with queue_controls(native(), store=store, **OPTIONS) as full:
                assert full is None
            for key in ("principal", "thread", "branch", "turn", "deployment", "worker"):
                mismatch = replace(BINDING, **{key: "other"})
                assert await store.redeem(mismatch, ref) is None

            async def redeem():
                async with worker_controls(ref, store=store, **OPTIONS) as controls:
                    return bool(controls)

            assert sorted(await asyncio.gather(redeem(), redeem())) == [False, True]
            assert not await redeem()
        assert "tp_ref" not in packet["input"]
        async with queue_controls(native(), store=store, **OPTIONS) as ticket:
            assert ticket
            now[0] += 60
            assert await store.redeem(BINDING, ticket) is None
        with pytest.raises(asyncio.CancelledError):
            async with queue_controls(native(), store=store, **OPTIONS) as lost:
                assert lost
                raise asyncio.CancelledError
        assert await store.redeem(BINDING, lost) is None
        store.close()

    asyncio.run(run())


def test_outage_and_disabled_worker():
    class Failure:
        async def issue(self, *args):
            raise OSError

        async def redeem(self, *args):
            raise OSError

    async def run():
        packet = native()
        async with queue_controls(packet, store=Failure(), **OPTIONS) as ticket:
            assert ticket is None and "731" not in repr(packet)
        async with worker_controls("a" * 64, store=Failure(), **OPTIONS) as controls:
            assert controls is None

    asyncio.run(run())


def test_worker_revalidates_the_parent_and_fails_closed_after_a_correction():
    async def run():
        store = MemoryControlStore()
        async with queue_controls(native(), store=store, **OPTIONS) as ref:
            corrected = replace(
                PREFIX,
                messages=(
                    PREFIX.messages[0],
                    Message("answer", "assistant", "changed"),
                ),
            )
            async with worker_controls(
                ref,
                store=store,
                prefix=corrected,
                mode="answer-ui",
                enabled=True,
            ) as controls:
                assert controls is None
            assert await store.redeem(BINDING, ref) is None
        async with queue_controls(native(), store=store, **OPTIONS) as ref:
            async with worker_controls(
                ref,
                store=store,
                prefix=PREFIX,
                mode="answer-ui",
            ) as controls:
                assert controls is None
        assert await store.redeem(BINDING, ref) is None
        store.close()

    asyncio.run(run())


@pytest.mark.parametrize("enabled", [True, False])
@pytest.mark.parametrize(
    "key",
    [
        "threadplane_answer_ui",
        "threadplaneAnswerUi",
        "answer_ui_rendered",
        "answer_ui_settings",
        "untrusted_controls",
        "tp_mode",
        "tp_ref",
    ],
)
def test_private_fields_in_metadata_and_config_are_consumed_before_submission(key, enabled):
    async def run():
        packet = native()
        packet["metadata"] = {"trace": "public", "nested": [{key: snapshot()}]}
        packet["config"]["configurable"][key] = snapshot()
        store = MemoryControlStore()
        async with queue_controls(
            packet, store=store, prefix=PREFIX, mode="answer-ui", enabled=enabled
        ) as ref:
            assert ref is None and "731" not in repr(packet)
            assert packet["metadata"] == {"trace": "public", "nested": [{}]}
            assert packet["config"] == {"configurable": {"app": 1}}
            assert "tp_ref" not in packet["input"]
        store.close()

    asyncio.run(run())


@pytest.mark.parametrize(
    "patch",
    [
        {"checkpoint": {"checkpoint_id": "sibling"}},
        {"checkpoint_id": "sibling"},
        {"config": {"configurable": {"checkpoint_map": {"": "sibling"}}}},
        {"config": {"configurable": {"thread_id": "other"}}},
        {"config": {"configurable": {"checkpoint_id": "sibling"}}},
        {"webhook": "https://example.invalid"},
    ],
)
def test_ambiguous_native_dispatch_never_issues_a_ticket(patch):
    async def run():
        packet = {**native(), **patch}
        store = MemoryControlStore()
        async with queue_controls(packet, store=store, **OPTIONS) as ref:
            assert ref is None and "731" not in repr(packet)
            assert all(packet[key] == value for key, value in patch.items())
        store.close()

    asyncio.run(run())
