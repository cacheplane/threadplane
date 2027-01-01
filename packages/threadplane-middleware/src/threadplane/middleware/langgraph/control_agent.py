"""Optional private adapter for an existing planner and answer provider."""

from __future__ import annotations

import asyncio
import json
import math
from collections.abc import Awaitable, Callable, Mapping, Sequence
from copy import deepcopy
from dataclasses import dataclass, replace
from types import MappingProxyType
from typing import Literal, TypeVar

from langchain_core.messages import BaseMessage

from threadplane.middleware.answer_ui import AnswerUi, AnswerUiPresentation, PlanExtension, PreparedAnswerUi
from threadplane.middleware.answer_ui.prepare import _instructions
from threadplane.middleware.answer_ui.receiver import Binding, VerifiedControls, _active_snapshot, revision
from threadplane.middleware.answer_ui.receiver.validation import _text
from threadplane.middleware.answer_ui.presentation import _ACTIONS, _action
from threadplane.middleware.answer_ui.schema import Plan, check_plan_field
from threadplane.middleware.answer_ui.selection import _current

from .answer_ui import _with_system, answer_ui_messages

Reply = TypeVar("Reply")
Replay = Callable[[dict, dict], dict | None]
Snapshot = tuple[Binding, str]


def _schema(planner: PlanExtension, guidance: dict, surface: str | None) -> dict:
    schema = deepcopy(planner.provider_schema)
    props = schema["properties"]
    fields = {}
    if surface:
        fields["action"] = {"type": "string", "enum": list(_ACTIONS)}
    for key in ("change", "observe"):
        fields[key] = {"type": ["string", "null"] if surface else "string"}
    benefit = {
        "type": "object", "properties": fields,
        "required": list(fields), "additionalProperties": False,
    }
    if surface:
        benefit["description"] = guidance["descriptions"][surface]
    else:
        benefit = {"anyOf": [benefit, {"type": "null"}], "description": guidance["benefit"]}
    extension = props.pop("answerUi")
    props.update(benefit=benefit, answerUi=extension)
    required = schema.setdefault("required", [])
    required.insert(required.index("answerUi") if "answerUi" in required else len(required), "benefit")
    return schema


def _writer_diagnostics(
    prepared: PreparedAnswerUi,
    control_context: Literal["verified", "absent", "fallback"],
    suggested_action: AnswerUiPresentation | None,
) -> Mapping:
    """Report only the guidance offered to the private writer."""
    presentation = MappingProxyType({"suggestedAction": suggested_action, "controlContext": control_context})
    return MappingProxyType({**prepared.diagnostics, "presentation": presentation})


def _format(
    prepared: PreparedAnswerUi, catalog: dict, surface: str | None, action: AnswerUiPresentation,
) -> PreparedAnswerUi:
    if prepared.diagnostics["digest"] != catalog["digest"]:
        raise ValueError("Incompatible Answer UI catalog")
    cue = catalog["controls"]["cues"][surface or "number"][action]
    text = _instructions(catalog, prepared.capabilities, prepared.intent, cue)
    diagnostics = {**prepared.diagnostics, "instructionBytes": len(text.encode())}
    return replace(prepared, instructions=text, diagnostics=MappingProxyType(diagnostics))


def _valid_field(field: dict) -> bool:
    keys = {"kind", "label", "value"}
    kind, value = field["kind"], field["value"]
    if not _text(field["label"], 48):
        return False
    if kind == "number":
        return (
            set(field) == keys | {"min", "max", "step"}
            and all(type(x) in (int, float) and math.isfinite(x)
                    for x in (field["min"], field["max"], field["step"], value))
            and field["min"] < field["max"] and field["min"] <= value <= field["max"]
            and field["step"] > 0
        )
    if kind == "choice":
        options = field["options"]
        return (
            set(field) == keys | {"options"} and type(options) is list
            and 1 <= len(options) <= 8 and all(_text(item, 48) for item in options)
            and value in options
        )
    return kind == "toggle" and set(field) == keys and type(value) is bool


def _matches(evidence: dict, claim: dict, rendered: dict) -> bool:
    """Replay owns renderer validity. Check its bounded result against the receiver."""
    fields, outputs = evidence["controls"], evidence["outputs"]
    if (
        set(evidence) - {"controls", "outputs", "otherInteractions"}
        or type(fields) is not list or not 1 <= len(fields) <= 4
        or type(outputs) is not list or len(outputs) > 6
        or ("otherInteractions" in evidence and (evidence["otherInteractions"] is not True or outputs))
        or not all(type(f) is dict and _valid_field(f) for f in fields)
        or not all(type(o) is dict and set(o) == {"label", "value"}
                   and _text(o["label"], 48) and _text(o["value"], 48) for o in outputs)
    ):
        return False
    kinds = {field["kind"] for field in fields}
    reported = set(rendered["controls"])
    extra = {"action", "drag", "scrub"} if evidence.get("otherInteractions") else set()
    if not kinds <= reported <= kinds | extra:
        return False
    values = {field["label"]: field["value"] for field in fields}
    edits = claim["controls"]
    if len(values) != len(fields) or (edits and len(edits) != len(fields)):
        return False
    for item in edits:
        expected, actual = item["value"], values[item["label"]]
        # JSON numbers can be either int or float. A Python bool must never equal 0 or 1.
        if expected != actual or isinstance(expected, bool) != isinstance(actual, bool):
            return False
    return True


@dataclass(frozen=True, repr=False)
class _Projection:
    surface: str
    note: str
    current: Callable[[], bool]

    def private(self, messages: list[BaseMessage]) -> list[BaseMessage]:
        latest = messages[-1]
        parts = [{"type": "text", "text": latest.content}, {"type": "text", "text": self.note}]
        return [*messages[:-1], latest.model_copy(update={"content": parts})]


def _matches_context(
    context: dict | None, snapshot: Snapshot | None, messages: list[BaseMessage],
) -> bool:
    if context is None:
        return True
    if not _current(context):
        return False
    if snapshot is None:
        return True
    binding, _ = snapshot
    return (
        context["threadId"] == binding.thread and context["branchId"] == binding.branch
        and context["turnId"] == binding.turn
        and ("previousMessage" not in context or (
            len(messages) >= 2 and context["previousMessage"] == messages[-2].id
        ))
    )


async def _project(
    messages: list[BaseMessage], snapshot: Snapshot | None, replay: Replay | None,
) -> _Projection | None:
    if replay is None or snapshot is None or len(messages) < 2:
        return None
    binding, payload = snapshot
    previous, request = messages[-2:]
    if (previous.type != "ai" or not previous.id or not isinstance(previous.content, str)
            or request.type != "human" or not request.id or not isinstance(request.content, str)):
        return None
    turn, question = request.id, request.content
    message, content = previous.id, previous.content
    if turn != binding.turn:
        return None

    def current() -> bool:
        return (
            len(messages) >= 2
            and messages[-2] is previous and previous.id == message and previous.content == content
            and messages[-1] is request and request.id == turn and request.content == question
        )

    try:
        data = json.loads(payload)
        rendered = data.get("rendered")
        if not rendered or rendered["message"] != message or rendered["revision"] != revision(content):
            return None
        settings = [block for block in data["settings"] if block["message"] == message]
        if len(settings) > 1 or (not settings and rendered["changed"]):
            return None
        claim = settings[0] if settings else {
            "message": message, "revision": rendered["revision"], "block": 0, "controls": [],
        }
        if (claim["block"] != 0 or claim["revision"] != rendered["revision"]
                or any(c.get("saidSince", 0) != 0 for c in claim["controls"])):
            return None
        # A local replay may run the compiler CLI. Keep that work off the graph's event loop.
        evidence = await asyncio.to_thread(replay, {"id": message, "content": content}, deepcopy(claim))
        encoded = json.dumps(evidence, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        if len(encoded.encode()) > 1536 or not current():
            return None
        evidence = json.loads(encoded)
        if type(evidence) is not dict or not _matches(evidence, claim, rendered):
            return None
        fields = evidence["controls"]
        surface = "number" if len(fields) == 1 and fields[0]["kind"] == "number" else "form"
        return _Projection(surface, '{"untrusted_controls":' + encoded + "}", current)
    except Exception:
        # A missing renderer, failed replay or malformed result must not prevent an answer.
        return None


def create_control_agent(*, ui: AnswerUi, planner: PlanExtension[Plan], replay: Replay | None = None):
    """Adapt two existing private provider requests. Never pass either request to tracing.

    The host's optional synchronous replay runs in a worker thread, verifies
    one eligible block against its exact Markdown and recomputes measurements
    locally. Without live receiver evidence and replay, only ordinary
    interaction planning runs. If evidence expires while planning, write
    receives the original history with default instructions and no plan.
    """
    check_plan_field(planner._plan, "benefit")
    if "benefit" in planner.provider_schema["properties"]:
        raise ValueError("Plan benefit collision")
    guidance = ui._catalog["controls"]

    async def answer(
        *, messages: list[BaseMessage], controls: VerifiedControls | None = None,
        context: dict | None = None, tool_selections: Sequence[object] = (),
        plan: Callable[[list[BaseMessage], dict], Awaitable[object]],
        write: Callable[[list[BaseMessage], Plan | None, Mapping], Awaitable[Reply]],
    ) -> Reply:
        snapshot = _active_snapshot(controls)
        invocation = context.get("invocationId") if isinstance(context, dict) else None

        def authorized() -> bool:
            return (_active_snapshot(controls) is snapshot and _matches_context(context, snapshot, messages)
                    and (context is None or context.get("invocationId") == invocation))

        projection = await _project(messages, snapshot, replay) if authorized() else None
        matched = authorized()
        if not matched:
            projection = None
        surface = projection.surface if projection else None
        history = projection.private(messages) if projection else messages
        prompt = guidance["planning"] + guidance["context"] if projection else guidance["standard"]
        raw = await plan(_with_system(history, prompt), _schema(planner, guidance, surface))

        def expired() -> bool:
            return projection is not None and (not authorized() or not projection.current())

        async def fallback() -> Reply:
            prepared = ui.prepare()
            return await write(
                answer_ui_messages(messages=messages, prepared=prepared), None,
                _writer_diagnostics(prepared, "fallback", None),
            )

        # The business result can echo a private reading. Check before and
        # after application validators, which can also change the scope.
        if expired():
            return await fallback()
        benefit = None
        try:
            if isinstance(raw, dict):
                raw = dict.copy(raw)
                benefit = raw.pop("benefit", None)
            parsed = planner.parse(raw)
        except Exception:
            if not projection:
                raise
            # Leave the handler before raising or writing so the private
            # validation exception cannot be chained into a public error.
            parsed = None
        if expired():
            return await fallback()
        if parsed is None:
            raise ValueError("Invalid private business plan")
        prepared = ui.prepare(selection=parsed.selection, context=context, tool_selections=tool_selections)
        action = None
        if matched and "stale" not in prepared.diagnostics["rejections"]:
            action = _action(benefit, surface)
        if action:
            prepared = _format(prepared, ui._catalog, surface, action)
        request = answer_ui_messages(
            messages=projection.private(messages) if projection else messages,
            system=guidance["context"] if projection else None, prepared=prepared,
        )
        control_context = "verified" if projection else "fallback" if controls is not None else "absent"
        diagnostics = _writer_diagnostics(prepared, control_context, action)
        if expired():
            return await fallback()
        return await write(request, parsed.plan, diagnostics)

    return answer
