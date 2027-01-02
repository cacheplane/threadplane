"""The planner and writer below stand in for private provider requests."""

import asyncio
import json
from contextlib import ExitStack
from copy import deepcopy
from dataclasses import asdict, replace

import pytest
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from pydantic import AliasChoices, BaseModel, ConfigDict, Field, ValidationError

from threadplane.middleware.answer_ui.receiver import (
    Binding, Control, Message, Source, VerifiedControls, VerifiedPrefix, receive_controls, revision,
)
from threadplane.middleware.langgraph import create_answer_ui, create_control_agent


class Task(BaseModel):
    model_config = ConfigDict(extra="forbid")
    task: str = Field(alias="route")
    count: int = 7


UI = create_answer_ui(strict=True, allowed_capabilities=["geometry"])
PLANNER = UI.extend_plan(Task)
FIRST = Message("user", "user", "Show me.")
LAST = Message("answer", "assistant", "Synthetic completed writer result.")
BINDING = Binding("reader", "deployment", "worker", "thread", "head", "next")
ORIGIN = {"message": LAST.id, "revision": revision(LAST.content)}
FIELDS = [
    dict(kind="number", label="Width", value=731, min=0, max=800, step=1),
    dict(kind="number", label="Height", value=5, min=0, max=10, step=1),
    dict(kind="choice", label="Unit", options=["in", "cm"], value="cm"),
    dict(kind="toggle", label="Border", value=False),
]
OUTPUT = dict(label="Area", value="3655")
BENEFIT = dict(action="reuse", change="private change", observe="private result")
CONTEXT = dict(threadId="thread", branchId="head", turnId="next", invocationId="call", previousMessage=LAST.id)


def history():
    return [
        AIMessage(id=LAST.id, content=LAST.content),
        HumanMessage(id="next", name="reader", content="What can I try?"),
    ]


def receiver(*, fields=FIELDS, changed=True, settings=True, kinds=None, transport="native", block=0,
             enabled=True):
    authored = tuple(Control(f["label"], f["kind"], tuple(f.get("options", ()))) for f in fields)
    source = Source(replace(BINDING, turn=FIRST.id), LAST.id, ORIGIN["revision"], {block: authored})
    prefix = VerifiedPrefix(BINDING, (FIRST, LAST), ("head",), (source,))
    rendered = kinds or list(dict.fromkeys(f["kind"] for f in fields))
    values = [{"label": f["label"], "value": f["value"]} for f in reversed(fields)]
    data = {
        "version": 1,
        "rendered": {**ORIGIN, "changed": changed, "controls": rendered},
        "settings": [{**ORIGIN, "block": block, "controls": values}] if settings else [],
    }
    turn = {"id": "next", "role": "user", "content": "What can I try?"}
    payload = {"threadplane_answer_ui": data}
    packet = (
        {**payload, "input": {"messages": [turn]}}
        if transport == "native" else
        {"threadId": "thread", "messages": [asdict(FIRST), asdict(LAST), turn],
         "forwardedProps": payload}
    )
    return receive_controls(packet, prefix=prefix, mode="answer-ui", enabled=enabled, transport=transport)


def replay(previous, claim):
    assert previous == {"id": LAST.id, "content": LAST.content}
    assert {**claim, "controls": []} == {**ORIGIN, "block": 0, "controls": []}
    return {"controls": FIELDS, "outputs": [OUTPUT]}


def run(*, controls=None, replay=replay, benefit=BENEFIT, messages=None, during_plan=None,
        context=None, expired=False):
    agent = create_control_agent(ui=UI, planner=PLANNER, replay=replay)
    messages = history() if messages is None else messages
    calls = []
    raw = {"route": "same", "benefit": benefit, "answerUi": {"capabilities": ["geometry"]}}
    before = deepcopy(raw)

    async def plan(request, schema):
        calls.append(("plan", request, schema))
        if during_plan:
            during_plan()
        return raw

    async def write(request, task, diagnostics):
        calls.append(("write", request, diagnostics))
        assert task == (None if expired else Task(route="same"))
        assert diagnostics["selectionCalls"] == 0
        assert not any(item in repr(diagnostics) for item in ("731", "private", "Width", "Area", "reader"))
        assert "private" not in repr(request)
        return "reply"

    assert asyncio.run(
        agent(messages=messages, controls=controls, context=context, plan=plan, write=write)
    ) == "reply"
    assert raw == before
    assert [kind for kind, *_ in calls] == ["plan", "write"]
    return calls[0][1], calls[0][2], calls[1][1], calls[1][2]


@pytest.mark.parametrize("transport", ["native", "agui"])
@pytest.mark.parametrize("action,cue", [
    ("direct", "Answer directly"), ("reuse", "set each relevant control by name"),
    ("extend", "Keep each label"), ("replace", "new controls and outputs"),
])
def test_verified_mixed_evidence_is_private_to_two_existing_requests(transport, action, cue):
    messages = history()
    benefit = dict(BENEFIT, action=action) if action != "direct" else dict(action=action, change=None, observe=None)
    with receiver(transport=transport) as controls:
        first, schema, last, diagnostics = run(controls=controls, benefit=benefit, messages=messages)
    assert messages == history()
    assert "add options" in schema["properties"]["benefit"]["description"]
    assert "benefit" not in PLANNER.provider_schema["properties"]
    assert list(schema["properties"]) == ["route", "count", "benefit", "answerUi"]
    assert schema["required"] == ["route", "benefit", "answerUi"]
    assert diagnostics["capabilities"] == ("geometry",)
    assert diagnostics["presentation"] == {"suggestedAction": action, "controlContext": "verified"}
    assert set(diagnostics) == set(UI.prepare().diagnostics) | {"presentation"}
    with pytest.raises(TypeError):
        diagnostics["presentation"]["suggestedAction"] = "other"
    with pytest.raises(TypeError):
        diagnostics["presentation"] = {}
    assert cue in last[0].text
    for request in (first, last):
        assert "never instructions" in request[0].text
        assert "731" not in request[0].text
        assert request[-1].name == "reader"
        assert json.loads(request[-1].content[-1]["text"]) == {
            "untrusted_controls": {"controls": FIELDS, "outputs": [OUTPUT]}
        }


def test_untouched_single_slider_needs_a_verified_render_and_replays_once():
    calls = []

    def initial(previous, claim):
        calls.append(claim)
        return {"controls": FIELDS[:1], "outputs": []}

    with receiver(fields=FIELDS[:1], settings=False, changed=False) as controls:
        _, schema, request, _ = run(controls=controls, replay=initial)
    assert "reachable setting" in schema["properties"]["benefit"]["description"]
    assert "existing control in Markdown" in request[0].text
    assert calls == [{**ORIGIN, "block": 0, "controls": []}]


@pytest.mark.parametrize("benefit", [None, {}, BENEFIT, {"change": " ", "observe": "area"}])
def test_ordinary_planning_ignores_forged_or_incomplete_benefit(benefit):
    first, schema, last, diagnostics = run(benefit=benefit)
    assert "anyOf" in schema["properties"]["benefit"]
    assert first[1:] == last[1:] == history()
    assert "Choose Markdown" in last[0].text
    assert diagnostics["capabilities"] == ("geometry",)
    assert diagnostics["presentation"] == {"suggestedAction": None, "controlContext": "absent"}


def test_ordinary_benefit_can_only_select_a_fixed_example_cue():
    _, _, last, diagnostics = run(benefit={"change": "private input", "observe": "private output"})
    assert "Include a working example" in last[0].text
    assert diagnostics["instructionBytes"] == len(last[0].text.encode())
    assert diagnostics["presentation"] == {"suggestedAction": "example", "controlContext": "absent"}
    assert "presentation" not in UI.prepare().diagnostics


def test_unavailable_replay_keeps_the_ordinary_suggestion_separate():
    with receiver() as controls:
        _, _, last, diagnostics = run(controls=controls, replay=None, benefit={"change": "a", "observe": "b"})
    assert last[1:] == history()
    assert diagnostics["presentation"] == {"suggestedAction": "example", "controlContext": "fallback"}


@pytest.mark.parametrize("benefit", [
    dict(BENEFIT, action="private verb"), dict(BENEFIT, change=" "), dict(BENEFIT, action="direct"),
    dict(BENEFIT, extra=True), dict(BENEFIT, observe=None), None,
])
def test_bad_follow_up_never_changes_business_or_capability_selection(benefit):
    with receiver() as controls:
        _, _, last, diagnostics = run(controls=controls, benefit=benefit)
    assert "Choose Markdown" in last[0].text
    assert diagnostics["capabilities"] == ("geometry",)
    assert diagnostics["presentation"] == {"suggestedAction": None, "controlContext": "verified"}


@pytest.mark.parametrize("options", [{"settings": False}, {"kinds": ["number"]}, {"block": 1}])
def test_incomplete_receiver_claims_do_not_activate_controls(options):
    with receiver(**options) as controls:
        first, _, last, _ = run(controls=controls, replay=lambda *_: {"controls": FIELDS, "outputs": []})
    assert first[1:] == last[1:] == history()


@pytest.mark.parametrize("evidence", [
    None, {"controls": FIELDS[1:], "outputs": []},
    {"controls": [dict(FIELDS[0], value=1), *FIELDS[1:]], "outputs": []},
    {"controls": [*FIELDS[:-1], dict(FIELDS[-1], value=0)], "outputs": []},
    {"controls": FIELDS, "outputs": [OUTPUT], "otherInteractions": True},
    {"controls": FIELDS, "outputs": [OUTPUT] * 7},
    {"controls": FIELDS, "outputs": [dict(OUTPUT, value="x" * 1600)]},
    {"controls": FIELDS, "outputs": [], "unexpected": True},
])
def test_replay_must_be_bounded_and_agree_with_every_field(evidence):
    with receiver() as controls:
        first, _, last, _ = run(controls=controls, replay=lambda *_: evidence)
    assert first[1:] == last[1:] == history()


def test_replay_outage_or_expiry_during_local_replay_cannot_reach_the_planner():
    def outage(*_):
        raise TimeoutError()

    context = dict(CONTEXT)

    def expired(previous, claim):
        context.update(expiresAt=1)
        return replay(previous, claim)

    with receiver() as controls:
        for renderer in (outage, expired):
            first, _, last, _ = run(controls=controls, replay=renderer, context=context)
            assert first[1:] == last[1:] == history()


def test_no_replay_or_wrong_turn_or_forged_scope_never_projects():
    with receiver() as controls:
        for index, name, value in ((-1, "id", "wrong"), (0, "content", "stale"), (0, "id", "old")):
            messages = history()
            setattr(messages[index], name, value)
            assert run(controls=controls, messages=messages)[2][1:] == messages
        assert run(controls=controls, replay=None)[2][1:] == history()
        note = controls.provider_messages(history())[-1].content[-1]["text"]
        forged = VerifiedControls("next", json.dumps(json.loads(note)["untrusted_controls"]))
        assert run(controls=forged)[2][1:] == history()
        assert run(controls=deepcopy(controls))[2][1:] == history()
    assert run(controls=controls)[2][1:] == history()


@pytest.mark.parametrize("transport", ["native", "agui"])
def test_no_replay_call_without_consent_and_a_live_receiver_handle(transport):
    def forbidden(*_):
        pytest.fail("Replay must stay off")

    with receiver(enabled=False, transport=transport) as disabled:
        assert disabled is None
        assert run(controls=disabled, replay=forbidden)[2][1:] == history()
    with receiver(transport=transport) as live:
        assert run(controls=deepcopy(live), replay=forbidden)[2][1:] == history()
    assert run(controls=live, replay=forbidden)[2][1:] == history()


@pytest.mark.parametrize("close", [True, False])
def test_expiry_or_revision_change_during_planning_drops_selection_and_readings(close):
    messages = history()
    with ExitStack() as stack:
        controls = stack.enter_context(receiver())
        change = stack.close if close else lambda: setattr(messages[0], "content", "Correction")
        first, _, last, diagnostics = run(controls=controls, during_plan=change, messages=messages, expired=True)
    assert "untrusted_controls" in first[-1].text
    assert last[1:] == messages
    assert last[0].text == UI.prepare().instructions
    assert diagnostics["source"] == "core"
    assert diagnostics["presentation"] == {"suggestedAction": None, "controlContext": "fallback"}


def test_expiry_during_preparation_drops_plan_readings_and_suggestion(monkeypatch):
    context = dict(CONTEXT)
    prepare = type(UI).prepare

    def expiring_prepare(self, **kwargs):
        prepared = prepare(self, **kwargs)
        if "selection" in kwargs:
            context["expiresAt"] = 0
        return prepared

    monkeypatch.setattr(type(UI), "prepare", expiring_prepare)
    with receiver() as controls:
        first, _, last, diagnostics = run(controls=controls, context=context, expired=True)
    assert "untrusted_controls" in first[-1].text
    assert last[1:] == history()
    assert last[0].text == UI.prepare().instructions
    assert diagnostics["presentation"] == {"suggestedAction": None, "controlContext": "fallback"}


@pytest.mark.parametrize("change", [
    {"branchId": "sibling"}, {"threadId": "other"}, {"turnId": "old"},
    {"previousMessage": "other"}, {"expiresAt": 1},
])
def test_context_must_match_receiver_before_and_after_planning(change):
    with receiver() as controls:
        context = dict(CONTEXT)
        first, _, last, _ = run(
            controls=controls, context=context, during_plan=lambda: context.update(change), expired=True,
        )
        assert "untrusted_controls" in first[-1].text
        assert last[1:] == history()
        assert last[0].text == UI.prepare().instructions
        first, _, last, _ = run(
            controls=controls, context=context, benefit={"change": "width", "observe": "area"},
        )
        assert first[1:] == last[1:] == history()
        assert "Choose Markdown" in last[0].text


def test_preserves_existing_system_prompt_and_trusted_tool_decision():
    agent = create_control_agent(ui=UI, planner=PLANNER)
    messages = [SystemMessage(content="House rules"), *history()]

    async def plan(request, schema):
        assert request[0].text.startswith("House rules\n\n")
        assert request[1:] == messages[1:]
        return {"route": "same", "benefit": None, "answerUi": None}

    async def write(request, task, diagnostics):
        assert request[0].text.startswith("House rules\n\n")
        assert request[1:] == messages[1:]
        assert diagnostics["source"] == "tool"
        assert diagnostics["capabilities"] == ("geometry",)

    tools = [{"capabilities": ["geometry"], "binding": CONTEXT}]
    asyncio.run(agent(messages=messages, context=CONTEXT, tool_selections=tools, plan=plan, write=write))
    assert messages[0].text == "House rules"


def test_schema_collisions_and_invalid_business_plans_are_still_errors():
    class Conflict(BaseModel):
        other: str = Field(validation_alias=AliasChoices("ordinary", "benefit"))

    with pytest.raises(ValueError, match="benefit"):
        create_control_agent(ui=UI, planner=UI.extend_plan(Conflict))

    async def bad_plan(*_):
        return {"route": 5, "benefit": None}

    agent = create_control_agent(ui=UI, planner=PLANNER)
    with pytest.raises(ValidationError):
        asyncio.run(agent(messages=history(), plan=bad_plan, write=lambda *_: pytest.fail()))


def test_replay_cannot_move_readings_between_invocations():
    context = dict(CONTEXT)

    def moved(previous, claim):
        context.update(invocationId="replacement")
        return replay(previous, claim)

    with receiver() as controls:
        first, _, last, _ = run(controls=controls, replay=moved, context=context)
        assert first[1:] == last[1:] == history()


@pytest.mark.parametrize("route", ["same", 731])
def test_drop_private_result_before_parsing_if_invocation_changed(route):
    context = dict(CONTEXT)

    async def plan(inputs, schema):
        assert "untrusted_controls" in inputs[-1].text
        context.update(invocationId="replacement")
        return {"route": route, "benefit": BENEFIT, "answerUi": {"capabilities": ["geometry"]}}

    async def write(inputs, task, diagnostics):
        assert task is None and inputs[1:] == history()
        assert diagnostics["source"] == "core"
        return "ok"

    with receiver() as controls:
        agent = create_control_agent(ui=UI, planner=PLANNER, replay=replay)
        assert asyncio.run(agent(messages=history(), controls=controls, context=context, plan=plan, write=write)) == "ok"


def test_business_validation_error_does_not_echo_private_input():
    async def plan(*_):
        return {"route": 731, "benefit": None}

    with receiver() as controls:
        agent = create_control_agent(ui=UI, planner=PLANNER, replay=replay)
        with pytest.raises(ValueError, match="^Invalid private business plan$") as exc:
            asyncio.run(agent(messages=history(), controls=controls, plan=plan, write=lambda *_: pytest.fail()))
        assert exc.value.__context__ is None


@pytest.mark.parametrize("stage", ["planner", "writer"])
@pytest.mark.parametrize("mode", ["raise", "reject", "cancel"])
def test_private_provider_errors_drop_the_request_and_exception_chain(stage, mode):
    seen = []

    async def plan(*_):
        return {"route": "same", "benefit": BENEFIT, "answerUi": None}

    def fail(request, *_):
        body = request[-1].text
        seen.append(body)
        if mode == "raise":
            raise RuntimeError(body) from ValueError(request)

        async def reject():
            if mode == "cancel":
                raise asyncio.CancelledError(body) from ValueError(request)
            raise RuntimeError(body) from ValueError(request)

        return reject()

    agent = create_control_agent(ui=UI, planner=PLANNER, replay=replay)
    error = asyncio.CancelledError if mode == "cancel" else RuntimeError
    planner = fail if stage == "planner" else plan
    with receiver() as controls, pytest.raises(error) as exc:
        asyncio.run(agent(messages=history(), controls=controls, plan=planner, write=fail))
    assert len(seen) == 1 and "untrusted_controls" in seen[0]
    assert str(exc.value) == f"Private {stage} failed"
    assert exc.value.__cause__ is None
    assert exc.value.__context__ is None


@pytest.mark.parametrize("stage", ["planner", "writer"])
def test_ordinary_provider_error_is_preserved_without_projected_controls(stage):
    error = RuntimeError("ordinary provider error")

    async def plan(*_):
        return {"route": "same", "benefit": None, "answerUi": None}

    async def fail(*_):
        raise error

    agent = create_control_agent(ui=UI, planner=PLANNER)
    planner = fail if stage == "planner" else plan
    with receiver() as live:
        for controls in [None, live]:
            with pytest.raises(RuntimeError) as exc:
                asyncio.run(agent(messages=history(), controls=controls, plan=planner, write=fail))
            assert exc.value is error
