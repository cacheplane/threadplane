"""
Render Computed Functions Graph

A LangGraph StateGraph that explains computed functions and prop resolution
for data transformation in render specs.
"""

from pathlib import Path
from langgraph.graph import StateGraph, MessagesState, END
from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage

PROMPTS_DIR = Path(__file__).parent.parent / "prompts"


def build_computed_functions_graph():
    """
    Constructs a graph that explains computed functions.

    The agent responds with guidance on defining custom functions for
    prop resolution, expressions, and data transformation in render specs.
    """
    llm = ChatOpenAI(model="gpt-6.1-terra", streaming=True, reasoning_effort="none")

    async def generate(state: MessagesState) -> dict:
        system_prompt = (PROMPTS_DIR / "computed-functions.md").read_text()
        messages = [SystemMessage(content=system_prompt)] + state["messages"]
        response = await llm.ainvoke(messages)
        return {"messages": [response]}

    graph = StateGraph(MessagesState)
    graph.add_node("generate", generate)
    graph.set_entry_point("generate")
    graph.add_edge("generate", END)

    return graph.compile()


graph = build_computed_functions_graph()
