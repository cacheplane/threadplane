"""The same graph runs on LangGraph and the AG-UI bridge."""

from typing import Annotated, Literal
from uuid import uuid4

from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableConfig
from langchain_core.tools import tool
from langgraph.graph import END, START, MessagesState, StateGraph
from langgraph.types import Command
from pydantic import BaseModel, ConfigDict, Field
from threadplane.middleware.langgraph import answer_ui_node, create_answer_ui

from provider import provider_for


class Task(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    task: Literal["calculator", "count"]


@tool
def pack(boxes: Annotated[int, Field(strict=True, ge=1, le=12)]) -> str:
    """Count mugs in full boxes."""
    return str(boxes * 6)


async def gather(state: MessagesState) -> Command[Literal["respond", "packed"]]:
    args = provider_for(state["messages"]).pack
    if args is None:
        return Command(goto="respond")
    call = dict(type="tool_call", id=str(uuid4()), name=pack.name, args=args)
    result = await pack.ainvoke(call)
    request = AIMessage(content="", id=str(uuid4()), tool_calls=[call])
    return Command(update={"messages": [request, result]}, goto="packed")


ui = create_answer_ui(allowed_capabilities=["quantities"])
planner = ui.extend_plan(Task)


def respond(packed: bool):
    async def answer(state: MessagesState, config: RunnableConfig):
        provider = provider_for(state["messages"])
        step = planner.parse(await provider.plan(planner.provider_schema)) if provider.plan else None
        write = answer_ui_node(
            provider.writer, ui=ui, selection=lambda *_: step.selection if step else None,
            system=f"Packing task: {step.plan.task}" if step else None,
            tool_selections=lambda *_: [{"capabilities": ["quantities"]}] if packed else [],
            on_prepare=provider.check,
        )
        return await write(state, config)

    return answer


builder = StateGraph(MessagesState).add_node("gather", gather)
builder.add_node("respond", respond(False))
builder.add_node("packed", respond(True))
builder.add_edge(START, "gather")
builder.add_edge("packed", END)
builder.add_edge("respond", END)
graph = builder.compile()
