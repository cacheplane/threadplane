from langchain_core.messages import AIMessage
from langgraph.graph import END, MessagesState, StateGraph


def suggest(state: MessagesState):
    questions = [m for m in state["messages"] if m.type == "human"]
    stop = "Powell's Books" if len(questions) == 1 else "Cannon Beach"
    answer = f"Suggestion {len(questions)}: {stop}."
    return {"messages": [AIMessage(content=answer)]}


builder = StateGraph(MessagesState)
builder.add_node("suggest", suggest)
builder.set_entry_point("suggest")
builder.add_edge("suggest", END)
graph = builder.compile()
