"""
Render State Management Graph

A LangGraph StateGraph that explains signalStateStore usage with
JSON Pointer paths for reactive state management in Angular.
"""

from pathlib import Path
from langgraph.graph import StateGraph, MessagesState, END
from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage

PROMPTS_DIR = Path(__file__).parent.parent / "prompts"


def build_state_management_graph():
    """
    Constructs a graph that explains signalStateStore.

    The agent responds with guidance on using signalStateStore for
    reactive state management with JSON Pointer paths.
    """
    llm = ChatOpenAI(model="gpt-6.1-terra", streaming=True, reasoning_effort="none")

    async def generate(state: MessagesState) -> dict:
        system_prompt = (PROMPTS_DIR / "state-management.md").read_text()
        messages = [SystemMessage(content=system_prompt)] + state["messages"]
        response = await llm.ainvoke(messages)
        return {"messages": [response]}

    graph = StateGraph(MessagesState)
    graph.add_node("generate", generate)
    graph.set_entry_point("generate")
    graph.add_edge("generate", END)

    return graph.compile()


graph = build_state_management_graph()
