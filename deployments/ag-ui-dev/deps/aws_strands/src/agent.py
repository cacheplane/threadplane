"""Meeting scheduler copilot — AWS Strands backend.

A genuinely non-LangGraph AG-UI backend exercising the neutral Agent
contract surfaces measured in the 2026-08-31 runtime-portability matrix:

- messages: streamed assistant text.
- tool calls: ``check_availability`` executes server-side with no pause.
- shared state: SNAPSHOT-only, and honestly so. The Strands bridge never
  emits STATE_DELTA; outbound state exists only where a tool opts in via
  per-tool ``ToolBehavior`` hooks (``state_from_result`` on
  ``check_availability``, ``state_from_args`` and ``state_from_result`` on
  ``book_meeting``), each of
  which emits a full STATE_SNAPSHOT. Because our adapter applies snapshots
  with replacement semantics, a PARTIAL snapshot would clobber sibling
  state keys — so every hook here returns the COMPLETE state object.
- interrupts: ``book_meeting`` parks in ``tool_context.interrupt(...)``;
  the bridge finishes the run with the protocol-standard
  ``RUN_FINISHED.outcome = {type: 'interrupt', interrupts: [...]}`` and
  resumes from the client's top-level ``resume`` entries keyed by
  ``interruptId`` (never the LangGraph bridge's CUSTOM ``on_interrupt``).

- subagents: ``research_availability`` delegates to a tool-less specialist
  ``availability_researcher`` Agent via an async-generator ``@tool`` that
  re-yields the specialist's ``stream_async`` events; a per-tool
  ``ToolBehavior.tool_stream_event_handler`` (src/subagent_emitter.py)
  translates them into standard ``SUBAGENT_*`` + child ``TEXT_MESSAGE_*``
  wire events. (The bridge natively drops inner text deltas and would
  otherwise route delegation through CUSTOM MultiAgentHandoff + STEP_*;
  multi-agent routes also crash the stale PyPI ``ag-ui-strands`` 0.3.0
  wheel — which is why this example installs ``ag-ui-strands`` >= 1.2.0 from PyPI, see
  pyproject.toml and docs/wire-capture-subagents.md.)

Model: Strands' native OpenAI provider on plain ``OPENAI_API_KEY`` by
default, with no AWS credentials involved. ``OPENAI_BASE_URL`` is honored,
which is how the aimock e2e harness intercepts model calls. Set
``STRANDS_MODEL_PROVIDER=bedrock`` to run the same agent on Amazon Bedrock.
See .env.example.
"""

import json
import os
from functools import lru_cache

# Strands wires OpenTelemetry unconditionally and logs exporter noise when
# no collector is listening. Disable the SDK before strands imports. (Env
# override still wins because this is a setdefault; see .env.example.)
os.environ.setdefault("OTEL_SDK_DISABLED", "true")
os.environ.setdefault("OTEL_PYTHON_DISABLED_INSTRUMENTATIONS", "all")

from strands import Agent, tool
from strands.models import Model
from strands.types.tools import ToolContext

from ag_ui_strands import StrandsAgent, StrandsAgentConfig, ToolBehavior

from .subagent_emitter import emit_subagent_events

_SLOTS = {
    "monday": ["09:00", "13:30"],
    "tuesday": ["10:00", "15:00"],
    "wednesday": ["11:00"],
    "thursday": ["09:30", "14:00", "16:30"],
    "friday": ["10:30"],
}

# region demo-state
# Bounded display cache only. Each hook replaces the entire snapshot.
@lru_cache(maxsize=256)
def _schedule(thread_id: str) -> dict:
    return {"availability": None, "booking": None}


def _update(context, **change) -> dict:
    schedule = _schedule(context.input_data.thread_id)
    schedule.update(change)
    return schedule.copy()
# endregion


# region availability-tool
@tool
def check_availability(day: str) -> dict:
    """Look up the open meeting slots for a weekday.

    Args:
        day: Weekday name, e.g. 'Tuesday'.

    Returns:
        A dict with the day and its open slots.
    """
    slots = _SLOTS.get(day.strip().lower(), [])
    return {"day": day, "slots": slots}


async def availability_state(context) -> dict | None:
    """state_from_result hook: mirror the availability lookup into state."""
    result = context.result_data
    if isinstance(result, str):
        try:
            result = json.loads(result)
        except ValueError:
            return None
    if not isinstance(result, dict):
        return None
    return _update(context, availability={"day": result.get("day"), "slots": result.get("slots", [])})
# endregion


# region book-meeting
@tool(context=True)
def book_meeting(topic: str, slot: str, tool_context: ToolContext) -> dict:
    """Book a meeting after a human approves it.

    Args:
        topic: Short description of the meeting purpose.
        slot: The chosen slot, e.g. 'Tuesday 10:00'.

    Returns:
        A fictional booking receipt correlated with the tool call.
    """
    answer = tool_context.interrupt(
        "book_meeting",
        reason={"topic": topic, "slot": slot},
    )
    return _receipt(topic, slot, tool_context.tool_use["toolUseId"], answer)


def _receipt(topic, slot, call_id, answer):
    payload = answer.get("response") if isinstance(answer, dict) else None
    if (not isinstance(payload, dict) or set(payload) != {"approved"}
            or type(payload["approved"]) is not bool or answer.get("cancelled")):
        raise ValueError("An explicit Boolean decision is required")
    if not isinstance(topic, str) or not topic.strip() or not isinstance(slot, str):
        raise ValueError("Invalid meeting")
    day, _, time = slot.partition(" ")
    if time not in _SLOTS.get(day.lower(), ()):
        raise ValueError("Slot unavailable")
    approved = payload["approved"]
    return {
        "decisionId": call_id,
        "topic": topic,
        "slot": slot,
        "status": "booked" if approved else "declined",
        "reservation": f"demo-{call_id}" if approved else None,
        "message": (f"Meeting booked for {slot}: {topic}" if approved
                    else f"The human declined. Meeting NOT booked: {topic}"),
    }
# endregion


# region booking-state
async def booking_state(context) -> dict | None:
    """state_from_args hook: mirror the pending booking into state as the
    tool-call arguments finish streaming (before the interrupt pauses the
    run), so the approval UI can render from shared state."""
    tool_input = context.tool_input
    if isinstance(tool_input, str):
        try:
            tool_input = json.loads(tool_input)
        except ValueError:
            return None
    if not isinstance(tool_input, dict):
        return None
    return _update(context, booking={
        "topic": tool_input.get("topic"),
        "slot": tool_input.get("slot"),
        "decisionId": context.tool_use_id,
        "status": "pending",
    })


async def booking_result_state(context) -> dict | None:
    """Publish only a receipt for this thread's current pending proposal."""
    result = context.result_data
    if isinstance(result, str):
        try:
            result = json.loads(result)
        except ValueError:
            return None
    pending = _schedule(context.input_data.thread_id)["booking"]
    if not pending or pending["status"] != "pending" or pending["decisionId"] != context.tool_use_id:
        return None
    if not isinstance(result, dict) or result.get("status") not in ("booked", "declined"):
        return None
    if any(result.get(key) != pending[key] for key in ("topic", "slot", "decisionId")):
        return None
    return _update(context, booking={**pending, "status": result["status"]})
# endregion


_RESEARCHER_INSTRUCTIONS = (
    "You are an availability researcher. Given attendee names and a date "
    "range, produce a short bullet summary of likely availability windows. "
    "Be concise: 3 bullets max."
)


# region delegation-tool
@tool
async def research_availability(attendees: str, date_range: str):
    """Delegate availability research for the given attendees to a specialist.

    Args:
        attendees: Comma-separated attendee names, e.g. 'Ada, Grace'.
        date_range: The window to research, e.g. 'next week'.

    Returns:
        The specialist's bullet summary of likely availability windows.
    """
    chunks: list[str] = []
    try:
        async for event in availability_researcher.stream_async(
            f"Attendees: {attendees}\nDate range: {date_range}"
        ):
            if isinstance(event, dict) and isinstance(event.get("data"), str):
                chunks.append(event["data"])
            yield event
    except Exception as exc:  # pragma: no cover - not reachable without a live model failure
        # Surface the failure to the emitter (which owns the SUBAGENT_ERROR
        # wire event), then let the tool error propagate to Strands normally.
        yield {"delegation_error": str(exc)}
        raise
    # Strands takes the LAST yielded value as the tool result.
    yield "".join(chunks)
# endregion


_INSTRUCTIONS = """You are a meeting scheduling copilot.

When the user asks to book a meeting:
1. FIRST call `check_availability` with the requested weekday.
2. THEN call `book_meeting` with the meeting topic and ONE chosen slot in
   the form '<Day> <time>' (e.g. 'Tuesday 10:00'). Do not output prose
   alongside the `book_meeting` call — the user will be shown an approval
   card.
3. After the human approves and the tool returns, confirm in one short
   sentence what was booked, naming the topic and slot.

If the human declines, acknowledge in one short sentence that nothing was
booked.

Keep every response brief and factual. Never invent availability — use the
tool.

When the user asks about attendees' availability, delegate that research to
the `research_availability` tool before proposing meeting slots.
"""


# region model
def build_model() -> Model:
    """Pick the model provider from ``STRANDS_MODEL_PROVIDER``.

    ``openai`` (the default) is Strands' native OpenAI provider on plain
    OPENAI_API_KEY, with no AWS credentials. ``bedrock`` is Strands' own
    default provider, Amazon Bedrock, on the standard AWS credential chain.
    """
    provider = os.environ.get("STRANDS_MODEL_PROVIDER", "openai").strip().lower()
    if provider == "bedrock":
        return _build_bedrock_model()
    if provider == "openai":
        return _build_openai_model()
    raise ValueError(
        f"STRANDS_MODEL_PROVIDER must be 'openai' or 'bedrock', got {provider!r}"
    )


def _build_openai_model() -> Model:
    """A placeholder key fails properly at request time (401) instead of at
    module import. OPENAI_BASE_URL redirects the client (used by the aimock
    e2e harness to replay fixtures).
    """
    from strands.models.openai import OpenAIModel

    client_args: dict = {"api_key": os.environ.get("OPENAI_API_KEY", "unset-openai-api-key")}
    base_url = os.environ.get("OPENAI_BASE_URL")
    if base_url:
        client_args["base_url"] = base_url
    model_id = os.environ.get("OPENAI_CHAT_MODEL", "gpt-6-luna")
    # gpt-5/gpt-6 accept function tools on Chat Completions only with
    # reasoning effort "none"; older models reject the parameter.
    params = {"reasoning_effort": "none"} if model_id.startswith(("gpt-5", "gpt-6")) else {}
    return OpenAIModel(client_args=client_args, model_id=model_id, params=params)


def _build_bedrock_model() -> Model:
    """Amazon Bedrock through the Converse API.

    BEDROCK_MODEL_ID is a model id or an inference profile id. The region
    comes from AWS_REGION; the credentials come from the usual AWS chain (a
    profile locally, the execution role on AgentCore Runtime). Client construction
    alone does not verify permission to invoke the chosen model.
    """
    from strands.models import BedrockModel

    return BedrockModel(
        model_id=os.environ.get(
            "BEDROCK_MODEL_ID", "us.anthropic.claude-haiku-4-5-20251001-v1:0"
        ),
        region_name=os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION"),
    )
# endregion


# region specialist
# Tool-less specialist the orchestrator delegates availability research to
# via the `research_availability` async-generator tool above. Its streamed
# events cross the bridge as tool_stream_events and are translated into
# SUBAGENT_* wire events by the emitter registered in ToolBehavior below.
availability_researcher = Agent(
    model=build_model(),
    system_prompt=_RESEARCHER_INSTRUCTIONS,
    name="availability_researcher",
    tools=[],
)
# endregion

BASIC_CATALOG_ID = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json"


class SchedulerAgent(StrandsAgent):
    """Forward the renderer's per-run capabilities privately to the tool."""

    def run(self, input_data, *, invocation_state=None):
        state = input_data.state if isinstance(input_data.state, dict) else {}
        capabilities = state.get("a2ui_renderer_capabilities")
        basic = capabilities.get("1.0") if isinstance(capabilities, dict) else None
        ids = basic.get("supportedCatalogIds") if isinstance(basic, dict) else None
        return super().run(input_data, invocation_state={
            **(invocation_state or {}),
            "meeting_surface": isinstance(ids, list) and BASIC_CATALOG_ID in ids,
        })


@tool(context=True)
def generate_a2ui(topic: str, tool_context: ToolContext) -> str:
    """Display a meeting topic when the user requests an A2UI preview.

    Args:
        topic: Meeting topic to preview without booking a meeting.
    """
    if not tool_context.invocation_state.get("meeting_surface"):
        return "The current renderer does not advertise the A2UI 1.0 Basic catalog."
    return json.dumps({"a2ui_operations": [{
        "version": "1.0",
        "createSurface": {
            "surfaceId": tool_context.tool_use["toolUseId"],
            "catalogId": BASIC_CATALOG_ID,
            "components": [{"id": "root", "component": "Text", "text": {"@path": "/topic"}}],
            "dataModel": {"topic": topic},
        },
    }]})


# region agent-config
agent = SchedulerAgent(
    agent=Agent(
        model=build_model(),
        system_prompt=_INSTRUCTIONS,
        # Explicit registration prevents the bridge from auto-injecting its
        # own generate_a2ui implementation on a forwarded tool request.
        tools=[check_availability, book_meeting, research_availability, generate_a2ui],
    ),
    name="aws-strands",
    description="Books meetings with availability lookup, shared state, and human approval.",
    config=StrandsAgentConfig(
        tool_behaviors={
            "check_availability": ToolBehavior(state_from_result=availability_state),
            "book_meeting": ToolBehavior(
                state_from_args=booking_state,
                state_from_result=booking_result_state,
            ),
            "research_availability": ToolBehavior(
                tool_stream_event_handler=emit_subagent_events,
            ),
        },
    ),
)
# endregion
