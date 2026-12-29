"""Structured decision used by the subgraphs orchestrator."""

import langchain_openai
from langchain_core.messages import SystemMessage
from pydantic import BaseModel, Field

# Gate phrase for the router's structured-output call. Kept distinct from the
# other two system prompts so e2e fixture replay can tell the calls apart.
ROUTER_PROMPT = (
    "Delegation Router.\n"
    "Decide whether answering the latest user turn requires a factual "
    "deep dive that should be handed to the research subgraph.\n"
    "Greetings, small talk, and questions about your own capabilities do "
    "NOT require research. Questions about facts, comparisons, or how a "
    "technology works DO.\n"
    "When research is required, restate the request as one focused topic "
    "line for the subgraph."
)


class DelegationDecision(BaseModel):
    """Structured routing decision produced by the `orchestrate` node."""

    needs_research: bool = Field(
        description="True when answering requires a factual deep dive that the research subgraph should handle."
    )
    topic: str = Field(
        default="",
        description="One focused topic line for the subgraph. Empty string when needs_research is false.",
    )


def build_router(decision_type: type[DelegationDecision] = DelegationDecision, *, instructions: str = "",
                 _model_factory=None):
    """Resolve the route and any additional decision fields in a single call."""
    router = (_model_factory or langchain_openai.ChatOpenAI)(
        model="gpt-6.1-terra", tags=["nostream"], reasoning_effort="none"
    ).with_structured_output(decision_type)

    prompt = ROUTER_PROMPT + ("\n\n" + instructions if instructions else "")

    async def decide(messages):
        return await router.ainvoke([SystemMessage(content=prompt), *messages])

    return decide
