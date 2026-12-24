"""LangGraph model-decisions graph.

The browser declares four view components as client tools and the
`@threadplane/langgraph` adapter ships the catalog as `input.client_tools`.
Before the chat model runs, a decision model decides which components may be
shown for the user's latest message. The decision is written to the
`decisions` state key as a plain record, and the chat model is bound to the
components it kept. When the decision keeps nothing, or fails, every component
is offered.
"""
import logging
import re
from pathlib import Path

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_core.runnables import RunnableConfig
from langchain_openai import ChatOpenAI
from langchain_typesafe import TypeSafeClassifier
from langgraph.graph import END, StateGraph
from langgraph.graph.message import add_messages
from typing_extensions import Annotated, TypedDict

from threadplane.middleware.decisions import define_decision, pick_many, yes_no
from threadplane.middleware.langgraph import (
    adecide,
    client_tool_specs,
    conversation_state,
    decisions_reducer,
)

PROMPTS_DIR = Path(__file__).parent.parent / "prompts"

KEEP = 0.5
DECISION_MODEL = "jev-1.16.0"
DECISION_NAME = "choose-components"

_logger = logging.getLogger(__name__)
_WHOLE_NUMBER = re.compile(r"^(0|[1-9][0-9]*)$")


class State(TypedDict):
    messages: Annotated[list, add_messages]
    # The @threadplane/langgraph adapter ships the client tool catalog here.
    client_tools: list
    # One record per decision, appended through the decisions reducer.
    decisions: Annotated[list[dict], decisions_reducer]
    # The component names the chat model may call this turn.
    offered: list[str]


def _is_question_id(name: object) -> bool:
    return (
        isinstance(name, str)
        and name != ""
        and "." not in name
        and not _WHOLE_NUMBER.match(name)
    )


def catalog_entries(state: dict) -> list[dict]:
    """The client catalog, keeping dict entries with a non-empty string name.

    Only the first entry of each name is kept, so both nodes read the same
    list and a repeated name is neither asked about nor bound twice.
    """
    seen: set[str] = set()
    entries = []
    for entry in state.get("client_tools") or []:
        if not isinstance(entry, dict):
            continue
        name = entry.get("name")
        if isinstance(name, str) and name != "" and name not in seen:
            seen.add(name)
            entries.append(entry)
    return entries


def askable(catalog: list[dict]) -> list[dict]:
    """Catalog entries whose name can be a question id, first of each name."""
    seen: set[str] = set()
    entries = []
    for entry in catalog:
        name = entry.get("name")
        if _is_question_id(name) and name not in seen:
            seen.add(name)
            entries.append(entry)
    return entries


def component_questions(catalog: list[dict]) -> dict[str, dict]:
    """One yes/no question per askable component, keyed by its name."""
    return {entry["name"]: yes_no(_question(entry)) for entry in askable(catalog)}


def _question(entry: dict) -> str:
    question = f'Would the "{entry["name"]}" component help answer the user\'s latest message?'
    description = entry.get("description")
    if isinstance(description, str) and description != "":
        question += f" It shows: {description}"
    return question


def offered_names(catalog: list[dict], outcome: dict) -> list[str]:
    """The component names the chat model may call, in catalog order.

    A decision that acted offers the components it selected, plus any that
    could not be asked about. Any other outcome offers every component.
    """
    names = [entry["name"] for entry in catalog]
    if outcome.get("status") != "acted":
        return names
    selected = set(outcome.get("selected", []))
    return [name for name in names if name in selected or not _is_question_id(name)]


# Built on first use and then reused, so its HTTP clients are shared. Built
# inside a function so a constructor that raises (no API key) fails open in
# `adecide` instead of failing at import.
_classifier: TypeSafeClassifier | None = None


def decision_model() -> TypeSafeClassifier:
    global _classifier
    if _classifier is None:
        _classifier = TypeSafeClassifier(model=DECISION_MODEL)
    return _classifier


# region choose-components
def _resolve(answers: dict) -> dict:
    kept = pick_many(answers, keep=KEEP)
    return {"status": "acted", "selected": kept} if kept else {"status": "abstained"}


async def choose_components(state: State, config: RunnableConfig) -> dict:
    catalog = catalog_entries(state)
    messages = state["messages"]
    latest = messages[-1] if messages else None
    if not isinstance(latest, HumanMessage):
        return {}
    if not catalog:
        return {"offered": []}
    questions = component_questions(catalog)
    if not questions:
        return {"offered": [entry["name"] for entry in catalog]}

    definition = define_decision(
        name=DECISION_NAME,
        version="1",
        questions=questions,
        resolve=_resolve,
    )
    correlate = {"messageId": latest.id} if isinstance(latest.id, str) else None
    result = await adecide(
        definition,
        input=conversation_state(messages),
        model=decision_model,
        config=config,
        correlate=correlate,
    )
    if result.get("error") is not None:
        # The record carries only the reason; log the error without the input.
        _logger.warning("Component decision failed open: %r", result["error"])
    return {
        "decisions": [result["record"]],
        "offered": offered_names(catalog, result["outcome"]),
    }
# endregion


_base_llm = ChatOpenAI(model="gpt-6.1-terra", streaming=True, reasoning_effort="none")


# region generate
async def generate(state: State) -> dict:
    catalog = catalog_entries(state)
    offered = state.get("offered")
    if offered is None:
        offered = [entry["name"] for entry in catalog]
    specs = [
        spec
        for spec in client_tool_specs({"client_tools": catalog})
        if spec["function"]["name"] in offered
    ]
    llm = _base_llm.bind_tools(specs) if specs else _base_llm
    system = (PROMPTS_DIR / "decisions.md").read_text()
    response = await llm.ainvoke([SystemMessage(content=system)] + state["messages"])
    return {"messages": [response]}
# endregion


def build_decisions_graph():
    builder = StateGraph(State)
    builder.add_node("choose_components", choose_components)
    builder.add_node("generate", generate)
    builder.set_entry_point("choose_components")
    builder.add_edge("choose_components", "generate")
    builder.add_edge("generate", END)
    return builder.compile()


# The graph instance referenced by langgraph.json. `langgraph dev` provides the
# checkpointer, so it compiles without one.
graph = build_decisions_graph()
