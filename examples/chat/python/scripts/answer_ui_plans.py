"""Optional observations on the existing routing and search decisions."""

import json
from pathlib import Path
from runpy import run_path
from typing import Literal, get_args

from pydantic import BaseModel, ConfigDict, Field, ValidationError, create_model

import src.graph as chat
from scripts.answer_ui_recordings import recording_factory
from scripts.answer_ui_benchmarks import ANSWER_UI_CATALOG_PATH

ROUTER_PATH = Path(__file__).resolve().parents[4] / "cockpit/langgraph/subgraphs/python/src/delegation.py"

PLANNER_INSTRUCTIONS = (
    "Also plan the final answer independently of research. A block is a working interactive UI. "
    "Choose block when the user wants just the tool, prose+block for a finding with a working "
    "example, and prose for text, code or a single reading. Follow the latest request."
)
SEMANTIC_INSTRUCTIONS = (
    "Also describe what the user wants from the current turn, independently of research. "
    "Use history to resolve references. Give priority to the latest request. "
    "Record only expressed constraints and actions the user wants to perform."
)


class Presentation(BaseModel):
    """How to answer the latest request after the work is complete."""

    model_config = ConfigDict(extra="forbid")
    format: Literal["prose", "prose+block", "block", "defer"] = Field(description=(
        "Use prose for a single result, definition, small fix or copyable text/code. "
        "Use prose+block for an explanation, comparison or decision that benefits from "
        "a working example the reader can change. Use block for a standalone view. "
        "Honor the latest constraints. Defer if uncertain."
    ))
    capabilities: list[Literal[
        "encoding", "kinematics", "execution", "records", "revision",
        "quantities", "color", "geometry", "direction",
    ]] = Field(description="Only specialist components needed for this answer. Use [] for core or prose.")

    def bind(self, turn_id):
        if self.format == "defer":
            return None
        return lambda invocation_id: {
            "version": 1, "turnId": turn_id, "invocationId": invocation_id, **self.model_dump(),
        }


class _SemanticObservation(BaseModel):
    """The user's purpose and subject matter, independent of how to answer."""

    model_config = ConfigDict(extra="forbid")

    def bind(self, turn_id):
        return lambda invocation_id: {
            "version": 2, "turnId": turn_id, "invocationId": invocation_id, **self.model_dump(),
        }


def _intent_schema():
    # Draw the agent vocabulary from the host's portable catalog.
    policy = json.loads(ANSWER_UI_CATALOG_PATH.read_bytes())["semantic"]

    def options(key):
        return Literal[tuple(policy[key])]

    return create_model(
        "SemanticIntent", __base__=_SemanticObservation,
        goals=(list[options("goals")], Field(min_length=1, max_length=3, description="Primary purpose first.")),
        subjects=(list[options("subjects")], Field(max_length=3, description="Topics essential to this request.")),
        interaction=(options("interaction"), Field(description=(
            "An action for the user, read for an explicit static request, unspecified when unstated."
        ))),
        constraints=(list[options("constraints")], Field(max_length=3, description="Explicit limits only.")),
    )


SemanticIntent = _intent_schema()


# The caller must supply the field. A null value records silence, and only
# an explicit request for static output translates to the host's "read".
_actions = tuple(value for value in get_args(SemanticIntent.model_fields["interaction"].annotation)
                 if value not in ("read", "unspecified"))


class ExplicitIntent(SemanticIntent):
    interaction: Literal[*_actions, "static_only"] | None = Field(description=(
        "Null unless explicitly requested. Use static_only only for an explicit output restriction."
    ))

    def bind(self, turn_id):
        action = {None: "unspecified", "static_only": "read"}.get(self.interaction, self.interaction)
        return SemanticIntent(**{**self.model_dump(), "interaction": action}).bind(turn_id)


def _planner_model(**kwargs):
    # The shared router supplies OpenAI-specific defaults. Keep its non-streaming
    # tag, but run the planner on the same Anthropic model as the answer.
    if chat.chat_provider() == "anthropic":
        kwargs = dict(model=chat.anthropic_model(), tags=kwargs["tags"])
    return (recording_factory() or chat.chat_model)(**kwargs)


def build_planner(*, intent_type=None):
    # The cockpit and this example both own a top-level package called src.
    # Load just the standalone router without importing either graph again.
    module = run_path(str(ROUTER_PATH))
    fields = {"intent": (intent_type, ...)} if intent_type else {"presentation": (Presentation, ...)}
    decision = create_model("PlannedDelegation", __base__=module["DelegationDecision"], **fields)
    instructions = SEMANTIC_INSTRUCTIONS if intent_type else PLANNER_INSTRUCTIONS
    return module["build_router"](decision, instructions=instructions, _model_factory=_planner_model)


class SearchPlan(BaseModel):
    query: str
    presentation: Presentation


class SearchIntent(BaseModel):
    query: str
    intent: SemanticIntent


class ExplicitSearchIntent(BaseModel):
    query: str
    intent: ExplicitIntent


# Only the model's schema changes. The actual search still receives just a query.
planned_search = chat.search_documents.model_copy(update={"args_schema": SearchPlan})
semantic_search = chat.search_documents.model_copy(update={"args_schema": SearchIntent})
explicit_search = chat.search_documents.model_copy(update={"args_schema": ExplicitSearchIntent})


def proposal_type(search):
    if search is planned_search:
        return Presentation
    return search.args_schema.model_fields["intent"].annotation


def take_search_plan(message, search=planned_search):
    """Detach the proposal from this fresh response before tool execution or reuse."""
    model = proposal_type(search)
    field = "presentation" if model is Presentation else "intent"
    plans = []
    for call in message.tool_calls:
        raw = call["args"].pop(field, None)
        other = "presentation" if field == "intent" else "intent"
        if other in call["args"]:
            del call["args"][other]
            raw = None
        try:
            plans.append(model.model_validate(raw))
        except ValidationError:
            plans.append(None)
    # LangChain can retain provider-specific copies alongside parsed calls.
    message.additional_kwargs.pop("tool_calls", None)
    if isinstance(message.content, list):
        message.content = [part for part in message.content if not isinstance(part, dict)
                           or part.get("type") not in ("tool_call", "function_call", "tool_use")]
    # Never select a winner based on parallel tool order.
    if plans and all(plan == plans[0] for plan in plans):
        return plans[0]
    return None
