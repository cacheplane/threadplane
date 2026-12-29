# /// script
# requires-python = ">=3.12,<3.14"
# dependencies = [
#   "ag-ui-langgraph==0.1.0",
#   "ag-ui-protocol==1.0.0",
#   "langgraph==1.3.5",
#   "langchain-openai==1.2.2",
#   "threadplane-middleware==0.2.0",
#   "fastapi==0.136.3",
#   "uvicorn==0.49.0",
# ]
# ///
"""Run with uv run agent.py. Local development only, with in-memory threads."""

import os
from getpass import getpass
from pathlib import Path

import uvicorn

from ag_ui_langgraph import LangGraphAgent, add_langgraph_fastapi_endpoint
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from langchain_core.messages import SystemMessage
from langchain_openai import ChatOpenAI
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, MessagesState, StateGraph
from threadplane.middleware.langgraph import bind_client_tools


class State(MessagesState):
    tools: list


model = ChatOpenAI(
    model=os.getenv("OPENAI_MODEL") or input("OpenAI model ID: ").strip(),
    api_key=os.getenv("OPENAI_API_KEY") or getpass("OpenAI API key: "),
)
instructions = (
    "Help plan a day in Portland, Oregon. Keep replies concise. "
    "For coffee, call getCafe once if available. Use its result to answer."
)
answer_ui = Path(__file__).with_name("answer-ui.txt")
if answer_ui.is_file():
    instructions += "\n" + answer_ui.read_text(encoding="utf-8")
    instructions += (
        "\nFor a group coffee budget include one answer-ui-v1 block. "
        "Use a Coffees slider from 1 to 8 starting at 2 and a Total metric."
    )
prompt = SystemMessage(content=instructions)


async def reply(state: State):
    # AG-UI sends the browser's catalog on each request.
    chat = bind_client_tools(model, [], state) if state.get("tools") else model
    answer = await chat.ainvoke([prompt, *state["messages"]])
    return {"messages": [answer]}


builder = StateGraph(State)
builder.add_node("reply", reply)
builder.add_edge(START, "reply")
# End the run here. Chat executes any client tool and sends back its result.
builder.add_edge("reply", END)
graph = builder.compile(checkpointer=MemorySaver())

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:4200", "http://localhost:5173",
                   "http://127.0.0.1:4200", "http://127.0.0.1:5173"],
    allow_methods=["POST"],
    allow_headers=["*"],
)
agent = LangGraphAgent(name="chat", graph=graph, emit_raw_events=False)
add_langgraph_fastapi_endpoint(app, agent, path="/agent")

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8000)
