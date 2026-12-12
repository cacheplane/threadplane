"""
Render Registry Graph

A LangGraph StateGraph that explains defineAngularRegistry() for mapping
type strings to Angular component classes.
"""

from pathlib import Path
from langgraph.graph import StateGraph, MessagesState, END
from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage

PROMPTS_DIR = Path(__file__).parent.parent / "prompts"


def build_registry_graph():
    """
    Constructs a graph that explains defineAngularRegistry.

    The agent responds with guidance on creating and using component
    registries for render spec type resolution.
    """
    llm = ChatOpenAI(model="gpt-6.1-terra", streaming=True, reasoning_effort="none")

    async def generate(state: MessagesState) -> dict:
        system_prompt = (PROMPTS_DIR / "registry.md").read_text()
        messages = [SystemMessage(content=system_prompt)] + state["messages"]
        response = await llm.ainvoke(messages)
        return {"messages": [response]}

    graph = StateGraph(MessagesState)
    graph.add_node("generate", generate)
    graph.set_entry_point("generate")
    graph.add_edge("generate", END)

    return graph.compile()


graph = build_registry_graph()
