"""Optional private adapter for an existing planner and answer provider."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Awaitable, Callable, Mapping, Sequence
from copy import deepcopy
from dataclasses import dataclass, replace
from types import MappingProxyType
from typing import Literal, TypeVar

from langchain_core.messages import BaseMessage

from threadplane.middleware.answer_ui import AnswerUi, AnswerUiPresentation, PlanExtension, PreparedAnswerUi
from threadplane.middleware.answer_ui.prepare import _instructions
from threadplane.middleware.answer_ui.control_replay import Replay, _matches, _MAX_READINGS
from threadplane.middleware.answer_ui.presentation import _ACTIONS, _action
from threadplane.middleware.answer_ui.receiver import Binding, VerifiedControls, _active_snapshot, revision
from threadplane.middleware.answer_ui.receiver.validation import _text
from threadplane.middleware.answer_ui.schema import Plan, check_plan_field
from threadplane.middleware.answer_ui.selection import _current

from .answer_ui import _with_system, answer_ui_messages

Reply = TypeVar("Reply")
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


@dataclass(frozen=True, repr=False)
class _Projection:
    surface: str
    question: str
    note: str
    current: Callable[[], bool]

    def private(self, messages: list[BaseMessage]) -> list[BaseMessage]:
        latest = messages[-1]
        parts = [{"type": "text", "text": self.question}, {"type": "text", "text": self.note}]
        return [*messages[:-1], latest.model_copy(update={"content": parts})]


def _matches_follow_up(context: dict, messages: list[BaseMessage]) -> bool:
    return (
        _current(context) and _text(context.get("previousMessage"), 256) and len(messages) >= 2
        and messages[-2].type == "ai" and messages[-2].id == context["previousMessage"]
        and messages[-1].type == "human" and messages[-1].id == context["turnId"]
    )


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


def _single_text(content: object) -> str | None:
    """Preserve exact Markdown. Never join parts or skip non-text content."""
    if isinstance(content, str):
        return content
    if not isinstance(content, list) or len(content) != 1:
        return None
    block = content[0]
    if (isinstance(block, dict) and block.keys() == {"type", "text"}
            and block["type"] == "text" and isinstance(block["text"], str)):
        return block["text"]
    return None


async def _project(
    messages: list[BaseMessage], snapshot: Snapshot | None, replay: Replay | None,
) -> _Projection | None:
    if replay is None or snapshot is None or len(messages) < 2:
        return None
    binding, payload = snapshot
    previous, request = messages[-2:]
    if previous.type != "ai" or not previous.id or request.type != "human" or request.id != binding.turn:
        return None
    turn, question = request.id, _single_text(request.content)
    message, content = previous.id, _single_text(previous.content)
    if question is None or content is None:
        return None

    def current() -> bool:
        return (
            len(messages) >= 2
            and messages[-2] is previous and previous.type == "ai" and previous.id == message
            and _single_text(previous.content) == content
            and messages[-1] is request and request.type == "human" and request.id == turn
            and _single_text(request.content) == question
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
        if len(encoded.encode()) > _MAX_READINGS or not current():
            return None
        evidence = json.loads(encoded)
        if type(evidence) is not dict or not _matches(evidence, claim, rendered):
            return None
        fields = evidence["controls"]
        surface = "number" if len(fields) == 1 and fields[0]["kind"] == "number" else "form"
        return _Projection(surface, question, '{"untrusted_controls":' + encoded + "}", current)
    except Exception:
        # A missing renderer, failed replay or malformed result must not prevent an answer.
        return None


async def _private_request(stage: str, call: Callable[[], Awaitable[Reply]]) -> Reply:
    """Provider failures can include the complete private request."""
    failure: BaseException
    try:
        return await call()
    except asyncio.CancelledError:
        failure = asyncio.CancelledError(f"Private {stage} failed")
    except Exception:
        failure = RuntimeError(f"Private {stage} failed")
    # Raise outside the handler so neither cause nor context retains the request.
    raise failure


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
        binding = dict(context) if context and _matches_follow_up(context, messages) else None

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
        planning = _with_system(history, prompt)
        schema = _schema(planner, guidance, surface)
        if projection:
            raw = await _private_request("planner", lambda: plan(planning, schema))
        else:
            raw = await plan(planning, schema)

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
        # Only the host can bind a parsed selection to this planning turn.
        selection = parsed.selection
        if (binding and matched and authorized() and _matches_follow_up(binding, messages)
                and isinstance(selection, dict) and "binding" not in selection
                and isinstance(selection.get("intent"), dict) and selection["intent"].get("followUp") is not None):
            selection = {**selection, "binding": binding}
        prepared = ui.prepare(selection=selection, context=context, tool_selections=tool_selections)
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
        if projection:
            return await _private_request("writer", lambda: write(request, parsed.plan, diagnostics))
        return await write(request, parsed.plan, diagnostics)

    return answer
